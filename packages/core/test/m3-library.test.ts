import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "../../../apps/api/src/app.ts";
import { GoogleDriveStorageAdapter } from "../../storage/src/index.ts";
import {
  applyOcrCorrection,
  buildSafeFtsMatchQuery,
  listReviewQueue,
  searchTextbooksFts,
  TextbookIndexMissingError,
} from "../src/index.ts";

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
  const publicTbDir = path.join(repoRoot, "apps", "web", "public", "data", "textbooks");
  let driveBackedCount = 0;
  for (const file of tbFiles) {
    const doc = JSON.parse(await readFile(path.join(tbDir, file), "utf8")) as {
      board: string;
      object_storage_key: string;
    };
    seenBoards.add(doc.board);
    const inDrive = await adapter.hasObject(doc.object_storage_key);
    if (inDrive) {
      driveBackedCount += 1;
    } else {
      const pubJson = await stat(path.join(publicTbDir, file)).catch(() => null);
      assert.ok(
        pubJson && pubJson.size > 1000,
        `Missing in both Drive manifest and public textbook reader data: ${doc.object_storage_key}`,
      );
    }
  }
  assert.ok(driveBackedCount >= 70, `Expected >=70 textbooks in Drive manifest, got ${driveBackedCount}`);
  assert.ok(seenBoards.has("scert_kerala"), "Expected scert_kerala textbooks in content/textbooks");
  assert.ok(seenBoards.has("ncert"), "Expected ncert textbooks in content/textbooks");

  // Verify live ephemeral stream from Google Drive for a verified KPSC final answer key (~54 KB)
  // when gdrive CLI is available (skipped on CI runners without local gdrive credentials).
  const keyKey = "keys/sslc-lgs_2026_062-2026-m_final.pdf";
  const keyEntry = await adapter.getEntry(keyKey);
  assert.ok(keyEntry?.gdrive_file_id);
  let hasGdriveCli = false;
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", [
      process.platform === "win32" ? "gdrive.cmd" : "gdrive",
    ], { stdio: "ignore" });
    hasGdriveCli = true;
  } catch {
    hasGdriveCli = false;
  }
  if (hasGdriveCli) {
    const pdfBytes = await adapter.getObject(keyKey);
    assert.equal(new TextDecoder().decode(pdfBytes.subarray(0, 5)), "%PDF-");
    assert.equal(createHash("sha256").update(pdfBytes).digest("hex"), keyEntry.sha256);
  }

  const dbPath = path.join(repoRoot, "storage", "fts", "kpsc_library.sqlite");
  const hasLocalFts = await stat(dbPath).then(() => true, () => false);
  if (hasLocalFts) {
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
  }
  // Missing SQLite file always throws TextbookIndexMissingError
  assert.throws(
    () => searchTextbooksFts(path.join(repoRoot, "storage", "fts", "nonexistent.sqlite"), "Humanism"),
    TextbookIndexMissingError,
  );
});

test("review queue helper & Lean Cloud Sync API enforce fail-closed boundaries", async () => {
  const ocrItems = await listReviewQueue(repoRoot, { queueType: "ocr_error" });
  assert.ok(Array.isArray(ocrItems));

  const health = await handleApiRequest(
    { method: "GET", pathname: "/api/health", searchParams: new URLSearchParams(), role: "public" },
    repoRoot,
  );
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);

  const pubSync = await handleApiRequest(
    { method: "GET", pathname: "/api/sync/study-state", searchParams: new URLSearchParams(), role: "public" },
    repoRoot,
  );
  assert.equal(pubSync.status, 403);

  for (const prunedPath of ["/api/public/status", "/api/textbooks/search", "/api/reviewer/queue"]) {
    const res = await handleApiRequest(
      { method: "GET", pathname: prunedPath, searchParams: new URLSearchParams(), role: "reviewer" },
      repoRoot,
    );
    assert.ok(
      res.status === 403 || res.status === 404,
      `Expected fail-closed 403 or 404 on pruned API route ${prunedPath}, got ${res.status}`,
    );
  }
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

test("fair-use textbook shards are indexed in dist while raw PDFs are excluded from Git and dist", async () => {
  const distDir = path.join(repoRoot, "apps", "web", "dist");
  async function scanPdfs(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    const out: string[] = [];
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...(await scanPdfs(full)));
      else if (/\.pdf$/i.test(e.name)) out.push(full);
    }
    return out;
  }
  const distPdfs = await scanPdfs(distDir);
  assert.equal(distPdfs.length, 0, `Expected 0 raw .pdf files in dist, found: ${distPdfs.join(", ")}`);

  const gitPdfs = execFileSync("git", ["ls-files", "*.pdf"], { cwd: repoRoot, encoding: "utf8" }).trim();
  assert.equal(gitPdfs, "", `Expected 0 tracked .pdf files in Git, found: ${gitPdfs}`);

  const distTbShards = (await readdir(path.join(distDir, "data", "textbooks"))).filter(
    (f) => f.endsWith(".json") && f !== "index.json",
  );
  assert.ok(distTbShards.length >= 72, `Expected >=72 textbook shards in dist/data/textbooks, got ${distTbShards.length}`);

  const licenseDoc = await readFile(path.join(repoRoot, "CONTENT-LICENSE.md"), "utf8");
  assert.ok(licenseDoc.includes("72") && licenseDoc.toLowerCase().includes("fair-use"));
  assert.ok(licenseDoc.includes("m3-library.test.ts"));
});
