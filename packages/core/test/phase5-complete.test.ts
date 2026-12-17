import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateRepository } from "../src/index.ts";
import type { QuestionPaper } from "../src/types.ts";
import { buildScorecardShareText } from "../../../apps/web/src/lib/scorecardCanvas.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("validateRepository passes with 0 errors and 0 warnings across all 483+ files", async () => {
  const report = await validateRepository(repoRoot);
  assert.equal(report.ok, true, `Validation errors: ${report.errors.join("; ")}`);
  assert.equal(report.errors.length, 0);
  assert.equal(report.warnings.length, 0, `Expected 0 validation warnings, got: ${report.warnings.join("; ")}`);
  assert.ok(report.stats.textbooks >= 72, `Expected >=72 textbooks (incl. NCERT Maths), got ${report.stats.textbooks}`);
});

test("grounded distractor notes and reverse textbook chapter PYQ capsules are populated", async () => {
  const paperFiles = (await readdir(path.join(repoRoot, "content", "papers"))).filter((f) => f.endsWith(".json"));
  let distractorQuestions = 0;
  for (const fname of paperFiles) {
    const doc = JSON.parse(await readFile(path.join(repoRoot, "content", "papers", fname), "utf8")) as QuestionPaper;
    for (const q of doc.questions) {
      if (q.distractor_notes && Object.keys(q.distractor_notes).length > 0) {
        distractorQuestions++;
      }
    }
  }
  assert.ok(
    distractorQuestions >= 4500,
    `Expected >=4500 PYQs with grounded distractor_notes, found ${distractorQuestions}`,
  );

  const tbPublicDir = path.join(repoRoot, "apps", "web", "public", "data", "textbooks");
  const tbShards = (await readdir(tbPublicDir)).filter((f) => f.endsWith(".json") && f !== "index.json");
  assert.ok(tbShards.length >= 72, `Expected >=72 textbook public shards, found ${tbShards.length}`);

  let totalChapterPyqs = 0;
  for (const f of tbShards) {
    const doc = JSON.parse(await readFile(path.join(tbPublicDir, f), "utf8")) as {
      chapter_pyqs?: Record<string, unknown[]>;
    };
    if (doc.chapter_pyqs) {
      for (const arr of Object.values(doc.chapter_pyqs)) {
        totalChapterPyqs += arr.length;
      }
    }
  }
  assert.ok(
    totalChapterPyqs >= 1500,
    `Expected >=1500 reverse chapter_pyqs entries across textbook shards, got ${totalChapterPyqs}`,
  );
});

test("Govt dossiers, Mains studio data, programmatic SEO routes, and KPSC watcher self-test pass", async () => {
  const dossiersDoc = JSON.parse(
    await readFile(path.join(repoRoot, "content", "dossiers", "govt-dossiers.json"), "utf8"),
  ) as { dossiers: Array<{ url: string }> };
  assert.ok(dossiersDoc.dossiers.length >= 5);
  for (const d of dossiersDoc.dossiers) {
    assert.ok(
      /(?:\.gov\.in|\.nic\.in|niyamasabha\.org)/i.test(d.url),
      `Unexpected dossier URL: ${d.url}`,
    );
  }

  const mainsDoc = JSON.parse(
    await readFile(path.join(repoRoot, "content", "mains", "mains-studio.json"), "utf8"),
  ) as {
    model_answers: Array<{ rubric: string[] }>;
    translation_precis_drills: unknown[];
    essay_blueprints: unknown[];
  };
  assert.ok(mainsDoc.model_answers.length >= 12);
  for (const a of mainsDoc.model_answers) {
    assert.ok(a.rubric.length >= 4);
  }
  assert.ok(mainsDoc.translation_precis_drills.length >= 8);
  assert.ok(mainsDoc.essay_blueprints.length >= 6);

  // Verify static built HTML routes stay within 3G size budgets (< 120 KB)
  const distDir = path.join(repoRoot, "apps", "web", "dist");
  for (const route of [
    "key-challenge",
    "dossiers",
    "mains",
    "exams",
    path.join("exams", "sslc-prelims-ldc"),
    path.join("topics", "kerala-renaissance-reformers"),
  ]) {
    const info = await stat(path.join(distDir, route, "index.html"));
    assert.ok(info.size > 1000 && info.size < 120 * 1024, `/${route}/index.html size ${info.size} out of bounds`);
  }

  // Verify /exams/ hub index plus all 18 exams and all 56 topics were emitted cleanly
  const examEntries = await readdir(path.join(distDir, "exams"));
  assert.ok(examEntries.includes("index.html"), "Expected /exams/index.html Syllabus Hub page");
  const examHtmlDirs = examEntries.filter((name) => name !== "index.html");
  const topicHtmlDirs = await readdir(path.join(distDir, "topics"));
  assert.equal(examHtmlDirs.length, 18);
  assert.equal(topicHtmlDirs.length, 56);

  const sitemap = await readFile(path.join(repoRoot, "apps", "web", "public", "sitemap.xml"), "utf8");
  assert.ok(sitemap.includes("/dossiers/"));
  assert.ok(sitemap.includes("/mains/"));
  assert.ok(sitemap.includes("/key-challenge/"));
  assert.ok(sitemap.includes("/exams/sslc-prelims-ldc/"));
  assert.ok(sitemap.includes("/topics/kerala-renaissance-reformers/"));
  assert.equal(sitemap.includes("/workspace"), false);
  assert.equal(sitemap.includes("/join"), false);

  // Check OpenGraph preview image and rich JSON-LD structured data on exams & topics
  const ogStat = await stat(path.join(repoRoot, "apps", "web", "public", "og-card.png"));
  assert.ok(ogStat.size > 5 * 1024 && ogStat.size < 200 * 1024, `og-card.png size ${ogStat.size} out of bounds`);

  for (const seoRoute of [
    path.join(distDir, "exams", "sslc-prelims-ldc", "index.html"),
    path.join(distDir, "topics", "kerala-renaissance-reformers", "index.html"),
  ]) {
    const html = await readFile(seoRoute, "utf8");
    assert.ok(html.includes("og-card.png"), `${seoRoute} missing og:image`);
    assert.ok(html.includes("summary_large_image"), `${seoRoute} missing twitter:card summary_large_image`);
    for (const schemaType of ["Course", "Quiz", "FAQPage", "BreadcrumbList"]) {
      assert.ok(
        new RegExp(`"@type"\\s*:\\s*"${schemaType}"`).test(html),
        `${seoRoute} missing JSON-LD @type=${schemaType}`,
      );
    }
  }

  // Verify WhatsApp/Telegram bilingual scorecard text formatter
  const shareTxt = buildScorecardShareText({
    title: "LDC Prelims Mock 2026",
    netScore: 68.33,
    maxScore: 100,
    scaled100: 68.3,
    correct: 72,
    wrong: 11,
    skipped: 17,
    penaltyLost: 3.67,
    accuracy: 87,
    safeTarget100: 65,
    weakTopics: [{ label: "indian-history-ancient", pct: 40 }],
  });
  assert.ok(shareTxt.includes("Safe Zone") && shareTxt.includes("https://kpsc-self-study.web.app"));

  // Check 3G payload ceilings
  const shellStat = await stat(path.join(repoRoot, "apps", "web", "public", "data", "index-shell.json"));
  assert.ok(shellStat.size < 300 * 1024, `index-shell.json exceeded 300 KB: ${shellStat.size}`);
  const papersStat = await stat(path.join(distDir, "papers", "index.html"));
  assert.ok(papersStat.size < 150 * 1024, `/papers/index.html exceeded 150 KB: ${papersStat.size}`);

  // Run KPSC watcher self-test cleanly (including PR body builder)
  const out = execFileSync("node", [path.join(repoRoot, "pipelines", "ts", "check-kpsc-updates.mjs"), "--self-test"], {
    encoding: "utf8",
  });
  assert.ok(out.includes("Self-test passed") && out.includes("PR body verified"));
});
