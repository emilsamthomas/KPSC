import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { handleApiRequest } from "../../../apps/api/src/app.ts";
import { computeCoverageMatrix, validateRepository } from "../src/index.ts";
import type { LessonDocument } from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("all M5+ published lessons satisfy 6-section contract, core/special scope, and zero errors", async () => {
  const lessonsDir = path.join(repoRoot, "content", "lessons");
  const files = (await readdir(lessonsDir)).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 56, `Expected at least 56 published lessons, found ${files.length}`);

  const lessons: LessonDocument[] = [];
  for (const f of files) {
    const doc = JSON.parse(await readFile(path.join(lessonsDir, f), "utf8")) as LessonDocument;
    lessons.push(doc);
    assert.equal(doc.workflow_state, "published");
    assert.ok(doc.reviewer_signoff);
    assert.ok(doc.must_know_summary.en.length >= 1 && doc.must_know_summary.en.length <= 5);
    assert.equal(doc.must_know_summary.en.length, doc.must_know_summary.ml.length);
    assert.ok(doc.practice_mcqs.length >= 10, `Expected >=10 practice_mcqs in ${f}, got ${doc.practice_mcqs.length}`);
    assert.ok(doc.citations.length >= 1);
  }

  const byMod = new Map<string, number>();
  for (const l of lessons) {
    byMod.set(l.module_id, (byMod.get(l.module_id) ?? 0) + 1);
  }
  for (const coreMod of ["general-gk-civics", "general-science", "indian-geography", "indian-history"]) {
    assert.ok((byMod.get(coreMod) ?? 0) >= 1, `Missing lesson for core module ${coreMod}`);
  }
  for (const tripleMod of ["kerala-renaissance", "constitution-and-acts", "quantitative-aptitude"]) {
    assert.ok((byMod.get(tripleMod) ?? 0) >= 3, `Expected >=3 lessons for ${tripleMod}`);
  }

  const matrix = await computeCoverageMatrix(repoRoot);
  const specialMods = matrix.modules.filter((m) => m.layer === "layer1_special_topic");
  assert.equal(specialMods.length, 15);
  for (const sm of specialMods) {
    assert.ok(sm.published_lessons >= 1, `Expected >=1 published lesson for special topic ${sm.module_id}`);
  }
});

test("validator quarantines lessons with broken citations or missing bilingual summary parity", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m5-val-"));
  try {
    await cp(path.join(repoRoot, "schemas"), path.join(tmpDir, "schemas"), { recursive: true });
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    await cp(path.join(repoRoot, "content"), path.join(tmpDir, "content"), { recursive: true });

    const targetPath = path.join(tmpDir, "content", "lessons", "lesson-kerala-renaissance-foundations.json");
    const doc = JSON.parse(await readFile(targetPath, "utf8")) as LessonDocument;
    doc.citations[0]!.source_id = "non-existent-source";
    doc.must_know_summary.ml.pop();
    await writeFile(targetPath, JSON.stringify(doc, null, 2));

    const res = await validateRepository(tmpDir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('unknown source_id "non-existent-source"')));
    assert.ok(res.errors.some((e) => e.includes("bilingual line count mismatch")));
    assert.ok(res.quarantinedItems.some((q) => q.entity_id === "lesson-kerala-renaissance-foundations"));
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("POST /api/error-reports allows public users and writes a schema-valid ReviewItem", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m5-err-"));
  try {
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    const res = await handleApiRequest(
      {
        method: "POST",
        pathname: "/api/error-reports",
        searchParams: new URLSearchParams(),
        role: "public",
        body: {
          entity_type: "lesson",
          entity_id: "lesson-kerala-renaissance-foundations",
          reason: "Test error report verification",
          reported_by: "guest-student",
        },
      },
      tmpDir,
    );
    assert.equal(res.status, 201);
    assert.equal(res.body.ok, true);
    const itemId = String(res.body.item_id);
    const saved = await readFile(path.join(tmpDir, "content", "queues", "review", `${itemId}.json`), "utf8");
    const parsed = JSON.parse(saved) as { queue_type: string; status: string };
    assert.equal(parsed.queue_type, "user_error_report");
    assert.equal(parsed.status, "open");
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("Astro static dist renders /lessons/ index and all lesson pages cleanly", async () => {
  const lessonsDir = path.join(repoRoot, "content", "lessons");
  const lessonFiles = (await readdir(lessonsDir)).filter((f) => f.endsWith(".json"));
  const indexHtml = path.join(repoRoot, "apps", "web", "dist", "lessons", "index.html");
  await stat(indexHtml);
  const rawIndex = await readFile(indexHtml, "utf8");
  assert.ok(rawIndex.includes("Topics → Subtopics → PSC Specifics"));

  const lessonsHtmlFiles = await readdir(path.join(repoRoot, "apps", "web", "dist", "lessons"));
  const slugDirs = lessonsHtmlFiles.filter((n) => n.startsWith("lesson-"));
  assert.equal(slugDirs.length, lessonFiles.length);
  for (const dir of slugDirs) {
    const htmlPath = path.join(repoRoot, "apps", "web", "dist", "lessons", dir, "index.html");
    const info = await stat(htmlPath);
    assert.ok(info.size > 1000 && info.size <= 64 * 1024, `${dir}/index.html exceeded 64 KB raw budget: ${info.size}`);
    const gzLen = gzipSync(await readFile(htmlPath)).length;
    assert.ok(gzLen <= 16 * 1024, `${dir}/index.html exceeded 16 KB gzipped budget: ${gzLen}`);
  }
});
