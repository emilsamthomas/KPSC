import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "../../../apps/api/src/app.ts";
import { GoogleDriveStorageAdapter } from "../../storage/src/index.ts";
import { applyOcrCorrection, buildSafeFtsMatchQuery, searchTextbooksFts } from "../src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("buildSafeFtsMatchQuery sanitizes punctuation and boolean injection safely", () => {
  assert.equal(buildSafeFtsMatchQuery(""), null);
  assert.equal(buildSafeFtsMatchQuery(".*[(   "), null);
  assert.equal(buildSafeFtsMatchQuery('" OR 1=1 <script>'), '"or" AND "1" AND "1" AND "script"');
  assert.equal(buildSafeFtsMatchQuery("ചട്ടമ്പിസ്വാമിക\u0D33\u0D4D\u200D"), '"ചട്ടമ്പിസ്വാമികൾ"');
});

test("all SCERT & NCERT textbooks + KPSC assets exist in Google Drive manifest and FTS5 returns ranked bilingual hits", async () => {
  const adapter = new GoogleDriveStorageAdapter({
    manifestPath: path.join(repoRoot, "config", "gdrive-manifest.json"),
  });
  const tbDir = path.join(repoRoot, "content", "textbooks");
  const tbFiles = (await readdir(tbDir)).filter((f) => f.endsWith(".json"));
  assert.ok(tbFiles.length >= 60, `Expected >=60 SCERT+NCERT textbooks, got ${tbFiles.length}`);

  const seenBoards = new Set<string>();
  for (const file of tbFiles) {
    const doc = JSON.parse(await readFile(path.join(tbDir, file), "utf8")) as {
      board: string;
      object_storage_key: string;
    };
    seenBoards.add(doc.board);
    assert.equal(await adapter.hasObject(doc.object_storage_key), true, `Missing in Drive manifest: ${doc.object_storage_key}`);
  }
  assert.ok(seenBoards.has("scert_kerala"), "Expected scert_kerala textbooks in content/textbooks");
  assert.ok(seenBoards.has("ncert"), "Expected ncert textbooks in content/textbooks");

  // Verify live ephemeral stream from Google Drive for a verified KPSC final answer key (~54 KB)
  const keyKey = "keys/sslc-lgs_2026_062-2026-m_final.pdf";
  const keyEntry = await adapter.getEntry(keyKey);
  assert.ok(keyEntry?.gdrive_file_id);
  const pdfBytes = await adapter.getObject(keyKey);
  assert.equal(new TextDecoder().decode(pdfBytes.subarray(0, 5)), "%PDF-");
  assert.equal(createHash("sha256").update(pdfBytes).digest("hex"), keyEntry.sha256);

  const dbPath = path.join(repoRoot, "storage", "fts", "kpsc_library.sqlite");
  await stat(dbPath);

  const enHits = searchTextbooksFts(dbPath, "Humanism Renaissance", { medium: "en" });
  assert.ok(enHits.length > 0);
  assert.ok(enHits[0]!.textbook_id.includes("social"));

  const mlHits = searchTextbooksFts(dbPath, "നവോത്ഥാനം", { medium: "ml" });
  assert.ok(mlHits.length > 0);

  const ncertHits = searchTextbooksFts(dbPath, "Constitution Constituent Assembly", { medium: "en" });
  assert.ok(ncertHits.some((h) => h.textbook_id.startsWith("ncert-")), "Expected NCERT hits in unified FTS5 index");

  // Adverse inputs never throw
  assert.deepEqual(searchTextbooksFts(dbPath, ""), []);
  assert.deepEqual(searchTextbooksFts(dbPath, ".*[( \""), []);
});

test("API enforces fail-closed role gates for FTS5 search and OCR verification", async () => {
  const pubStatus = await handleApiRequest(
    { method: "GET", pathname: "/api/public/status", searchParams: new URLSearchParams(), role: "public" },
    repoRoot,
  );
  assert.equal(pubStatus.status, 200);

  const publicSearch = await handleApiRequest(
    {
      method: "GET",
      pathname: "/api/textbooks/search",
      searchParams: new URLSearchParams({ q: "Humanism" }),
      role: "public",
    },
    repoRoot,
  );
  assert.equal(publicSearch.status, 200);
  assert.ok(Array.isArray(publicSearch.body.hits) && publicSearch.body.hits.length > 0);

  const memberSearch = await handleApiRequest(
    {
      method: "GET",
      pathname: "/api/textbooks/search",
      searchParams: new URLSearchParams({ q: "Humanism" }),
      role: "member",
    },
    repoRoot,
  );
  assert.equal(memberSearch.status, 200);
  assert.ok(Array.isArray(memberSearch.body.hits) && memberSearch.body.hits.length > 0);

  const contribQueue = await handleApiRequest(
    {
      method: "GET",
      pathname: "/api/reviewer/queue",
      searchParams: new URLSearchParams(),
      role: "contributor",
    },
    repoRoot,
  );
  assert.equal(contribQueue.status, 403);

  const reviewerQueue = await handleApiRequest(
    {
      method: "GET",
      pathname: "/api/reviewer/queue",
      searchParams: new URLSearchParams({ type: "ocr_error" }),
      role: "reviewer",
    },
    repoRoot,
  );
  assert.equal(reviewerQueue.status, 200);
  assert.ok(Array.isArray(reviewerQueue.body.items));
});

test("applyOcrCorrection verifies permissions and persists manual correction in isolated repo copy", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-ocr-review-"));
  try {
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    await cp(path.join(repoRoot, "content", "textbooks"), path.join(tmpDir, "content", "textbooks"), {
      recursive: true,
    });
    await cp(path.join(repoRoot, "content", "queues"), path.join(tmpDir, "content", "queues"), {
      recursive: true,
    });

    await assert.rejects(() =>
      applyOcrCorrection(tmpDir, {
        role: "member",
        textbookId: "scert-kl-std10-social1-part1-ml",
        pageNo: 10,
        correctedText: "തിരുത്തിയ പാഠഭാഗം",
        reviewerId: "user-1",
      }),
    );

    const res = await applyOcrCorrection(tmpDir, {
      role: "reviewer",
      textbookId: "scert-kl-std10-social1-part1-ml",
      pageNo: 10,
      correctedText: "മെഡിചി ഫ്ലോറൻസ് ചട്ടമ്പിസ്വാമിക\u0D33\u0D4D\u200D",
      reviewerId: "rev-lead",
    });
    assert.equal(res.textbookId, "scert-kl-std10-social1-part1-ml");
    const savedGt = await readFile(
      path.join(tmpDir, "storage", "incoming", "ground_truth", "scert-kl-std10-social1-part1-ml_page_10.txt"),
      "utf8",
    );
    assert.ok(savedGt.includes("ചട്ടമ്പിസ്വാമികൾ"));
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("public static dist never leaks full textbook body text", async () => {
  const distDir = path.join(repoRoot, "apps", "web", "dist");
  async function scanDir(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    const out: string[] = [];
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...(await scanDir(full)));
      else if (/\.(html|js|json)$/i.test(e.name)) out.push(full);
    }
    return out;
  }
  const files = await scanDir(distDir);
  assert.ok(files.length >= 2);
  const sampleBodySentence =
    "The rapid spread of Bubonic Plague disrupted economic activity across Italian cities";
  for (const f of files) {
    const raw = await readFile(f, "utf8");
    assert.equal(raw.includes(sampleBodySentence), false, `Found gated textbook body text in ${f}`);
  }
});
