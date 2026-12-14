import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "../../../apps/api/src/app.ts";
import { computePaperAnalytics, validateRepository } from "../src/index.ts";
import type { QuestionPaper } from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("all 150+ KPSC papers reconcile dual keys with zero placeholders", async () => {
  const analytics = await computePaperAnalytics(repoRoot);
  assert.ok(analytics.totals.papers_total >= 150, `Expected >=150 papers, got ${analytics.totals.papers_total}`);
  assert.ok(analytics.totals.questions_total >= 14000, `Expected >=14000 questions, got ${analytics.totals.questions_total}`);
  assert.ok(analytics.totals.changed_total >= 12);
  assert.ok(analytics.totals.cancelled_total >= 29);
  assert.ok(analytics.topic_weightage.length >= 30, `Expected >=30 active syllabus topics, got ${analytics.topic_weightage.length}`);
  assert.ok(
    analytics.topic_weightage[0]!.share_percent <= 25,
    `Top topic ${analytics.topic_weightage[0]!.topic_id} has suspiciously high share ${analytics.topic_weightage[0]!.share_percent}%`,
  );

  const paperFiles = (await readdir(path.join(repoRoot, "content", "papers"))).filter((f) => f.endsWith(".json"));
  assert.equal(paperFiles.length, analytics.totals.papers_total);
  for (const fname of paperFiles) {
    const raw = await readFile(path.join(repoRoot, "content", "papers", fname), "utf-8");
    assert.ok(!raw.includes("[OCR pending"), `${fname} still contains [OCR pending placeholder`);
    assert.ok(!raw.includes("[Option "), `${fname} still contains [Option placeholder`);
    assert.ok(!raw.includes('"Option A"'), `${fname} still contains dummy "Option A" placeholder`);
    assert.ok(!raw.includes('"Option B"'), `${fname} still contains dummy "Option B" placeholder`);
    const doc = JSON.parse(raw) as QuestionPaper;
    for (const q of doc.questions) {
      assert.ok(
        q.explanation?.en && q.explanation.en.trim().length > 10 && q.explanation?.ml && q.explanation.ml.trim().length > 10,
        `${fname} ${q.question_id} missing bilingual explanation`,
      );
    }
  }

  const tbFiles = (await readdir(path.join(repoRoot, "content", "textbooks"))).filter((f) => f.endsWith(".json"));
  assert.ok(tbFiles.length >= 72, `Expected >=72 textbooks, got ${tbFiles.length}`);
  for (const tbName of tbFiles) {
    const tbDoc = JSON.parse(await readFile(path.join(repoRoot, "content", "textbooks", tbName), "utf-8")) as {
      chapters?: unknown[];
    };
    assert.ok(
      (tbDoc.chapters?.length ?? 0) >= 3,
      `${tbName} collapsed to ${tbDoc.chapters?.length ?? 0} chapters (expected >=3 curated chapters)`,
    );
  }

  const uni = analytics.papers.find((p) => p.paper_id === "university-board-assistant-2026-091-m");
  assert.ok(uni);
  assert.equal(uni.total_questions, 100);
  assert.equal(uni.changed_count, 2);
  assert.equal(uni.cancelled_count, 3);
  assert.deepEqual(
    uni.cancelled_questions.map((q) => q.qno_series_a),
    [3, 12, 69],
  );
  assert.deepEqual(
    uni.changed_questions.map((q) => q.qno_series_a),
    [20, 99],
  );

  const lgs = analytics.papers.find((p) => p.paper_id === "sslc-lgs-2026-062-m");
  assert.ok(lgs);
  assert.equal(lgs.total_questions, 100);
  assert.equal(lgs.changed_count, 1);
  assert.equal(lgs.cancelled_count, 0);
  assert.deepEqual(
    lgs.changed_questions.map((q) => q.qno_series_a),
    [80],
  );
});

test("computePaperAnalytics detects canonical repeated questions across multi-paper fixtures", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m4-analytics-"));
  try {
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    await cp(path.join(repoRoot, "content", "modules"), path.join(tmpDir, "content", "modules"), {
      recursive: true,
    });
    await cp(path.join(repoRoot, "content", "sources"), path.join(tmpDir, "content", "sources"), {
      recursive: true,
    });
    await cp(path.join(repoRoot, "content", "papers"), path.join(tmpDir, "content", "papers"), {
      recursive: true,
    });

    const dupPaper: QuestionPaper = {
      paper_id: "fixture-repeat-paper-2025",
      exam_ids: ["sslc-prelims-ldc"],
      category_numbers: ["207/2023"],
      year: 2025,
      exam_date: "2025-05-10",
      question_paper_code: "050-2025-M",
      series_variants: ["A"],
      sources: {
        paper_source_id: "kpsc-qp-sslc-lgs-2026-062-2026-m",
        final_key_source_id: "kpsc-key-sslc-lgs-2026-062-2026-m-final",
      },
      summary: { total_questions: 1, changed_count: 0, cancelled_count: 0 },
      questions: [
        {
          question_id: "fixture-repeat-q1",
          canonical_group_id: "cg-shared-daiva-dasakam",
          number_by_series: { A: 1 },
          stem: { en: "Who composed Daiva Dasakam?" },
          options: {
            A: { en: "Chattampi Swamikal" },
            B: { en: "Sree Narayana Guru" },
            C: { en: "Ayyankali" },
            D: { en: "Vagbhatananda" },
          },
          provisional_answer: "B",
          final_answer: "B",
          key_status: "unchanged",
          topic_ids: ["kerala-renaissance-reformers"],
          direct_from_textbook: true,
          parse_confidence: 1.0,
          review_status: "verified",
        },
      ],
    };

    const uniPath = path.join(tmpDir, "content", "papers", "university-board-assistant-2026-091-m.json");
    const uni = JSON.parse(await readFile(uniPath, "utf8")) as QuestionPaper;
    uni.questions[0]!.canonical_group_id = "cg-shared-daiva-dasakam";

    await Promise.all([
      writeFile(uniPath, JSON.stringify(uni, null, 2)),
      writeFile(path.join(tmpDir, "content", "papers", "fixture-repeat-paper-2025.json"), JSON.stringify(dupPaper, null, 2)),
    ]);

    const analytics = await computePaperAnalytics(tmpDir);
    const shared = analytics.top_repeated.find((g) => g.canonical_group_id === "cg-shared-daiva-dasakam");
    assert.ok(shared);
    assert.equal(shared.occurrence_count, 2);
    assert.equal(shared.papers.length, 2);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("validator catches mismatched key consistency and invalid exam or source references", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m4-val-"));
  try {
    await cp(path.join(repoRoot, "schemas"), path.join(tmpDir, "schemas"), { recursive: true });
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    await cp(path.join(repoRoot, "content"), path.join(tmpDir, "content"), { recursive: true });

    const targetPath = path.join(tmpDir, "content", "papers", "sslc-lgs-2026-062-m.json");
    const doc = JSON.parse(await readFile(targetPath, "utf8")) as QuestionPaper;
    doc.questions[0]!.key_status = "unchanged";
    doc.questions[0]!.provisional_answer = "A";
    doc.questions[0]!.final_answer = "B";
    doc.exam_ids = ["non-existent-exam"];
    await writeFile(targetPath, JSON.stringify(doc, null, 2));

    const res = await validateRepository(tmpDir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('unknown exam_id "non-existent-exam"')));
    assert.ok(res.errors.some((e) => e.includes("marked unchanged but provisional")));
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("API serves open /api/analytics/advanced/papers and public /papers HTML omits full textbook pages", async () => {
  const publicRes = await handleApiRequest(
    {
      method: "GET",
      pathname: "/api/analytics/advanced/papers",
      searchParams: new URLSearchParams(),
      role: "public",
    },
    repoRoot,
  );
  assert.equal(publicRes.status, 200);

  const memberRes = await handleApiRequest(
    {
      method: "GET",
      pathname: "/api/analytics/advanced/papers",
      searchParams: new URLSearchParams(),
      role: "member",
    },
    repoRoot,
  );
  assert.equal(memberRes.status, 200);
  const totals = memberRes.body.totals as { papers_total?: number; questions_total?: number };
  assert.ok((totals.papers_total ?? 0) >= 50);
  assert.ok((totals.questions_total ?? 0) >= 5000);

  const distPapersHtml = path.join(repoRoot, "apps", "web", "dist", "papers", "index.html");
  const papersStat = await stat(distPapersHtml);
  assert.ok(
    papersStat.size < 150 * 1024,
    `Expected sharded /papers/index.html < 150 KB for 3G speed, got ${Math.round(papersStat.size / 1024)} KB`,
  );
  const publicCatalogStat = await stat(path.join(repoRoot, "apps", "web", "public", "data", "catalog.json"));
  assert.ok(
    publicCatalogStat.size < 300 * 1024,
    `Expected sharded public/data/catalog.json < 300 KB, got ${Math.round(publicCatalogStat.size / 1024)} KB`,
  );
  const html = await readFile(distPapersHtml, "utf8");
  assert.ok(html.includes("KPSC Final Answer Key"));
});
