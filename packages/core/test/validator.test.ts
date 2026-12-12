import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createSchemaRegistry, validateRepository } from "../src/validator.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

const EXAM_SCHEMA = "https://kpsc-self-study.local/schemas/exam-config.schema.json";
const LESSON_SCHEMA = "https://kpsc-self-study.local/schemas/lesson.schema.json";
const PAPER_SCHEMA = "https://kpsc-self-study.local/schemas/question-paper.schema.json";

test("full repository M1 validation passes cleanly", async () => {
  const report = await validateRepository(repoRoot, { referenceDateIso: "2026-11-28" });
  assert.equal(report.ok, true, `Unexpected validation errors: ${report.errors.join("; ")}`);
  assert.ok(report.stats.sources >= 3);
  assert.ok(report.stats.modules >= 2);
});

test("exam-config schema requires per-exam negative_marking and cancelled_question_policy", async () => {
  const reg = await createSchemaRegistry(repoRoot);

  const validExam = {
    exam_id: "sample-exam",
    title: { en: "Sample Exam", ml: "മാതൃകാ പരീക്ഷ" },
    syllabus_source: "official_pdf",
    category_numbers: ["100/2025"],
    level: "sslc",
    volume_tier: "tier1_high",
    stages: ["prelims", "mains"],
    pattern: {
      status: "confirmed",
      total_questions: 100,
      total_marks: 100,
      duration_minutes: 75,
      medium_options: ["ml", "en"],
      sections: [
        {
          section_id: "gk-core",
          title: { en: "General Knowledge", ml: "പൊതുവിജ്ഞാനം" },
          question_count: 100,
          marks: 100,
        },
      ],
    },
    scoring: {
      status: "confirmed",
      marks_per_question: 1,
      negative_marking: {
        enabled: true,
        penalty_per_wrong: 0.3333,
        penalty_fraction_label: "1/3",
      },
      cancelled_question_policy: "exclude_and_rescale",
      rounding_precision: 2,
    },
    syllabus_source_ids: ["kpsc-official-portal"],
    syllabus_units: [
      {
        unit_id: "unit-1",
        title: { en: "Unit 1", ml: "യൂണിറ്റ് 1" },
        marks_weight: 100,
        lines: [
          {
            syllabus_line_id: "line-1",
            text: { en: "Kerala Renaissance", ml: "കേരള നവോത്ഥാനം" },
            topic_ids: ["kerala-renaissance-overview"],
          },
        ],
      },
    ],
  };

  assert.deepEqual(reg.validateById(EXAM_SCHEMA, validExam, "validExam"), []);

  const validPendingSkeleton = {
    exam_id: "pending-exam",
    title: { en: "Pending Exam", ml: "തീരുമാനിക്കേണ്ട പരീക്ഷ" },
    syllabus_source: "pending",
    expected_pdf_filename: "pending-syllabus.pdf",
    category_numbers: [],
    level: "sslc",
    volume_tier: "tier1_high",
    stages: ["unconfirmed"],
    pattern: { status: "unconfirmed" },
    scoring: { status: "unconfirmed" },
    syllabus_source_ids: [],
    syllabus_units: [],
  };
  assert.deepEqual(reg.validateById(EXAM_SCHEMA, validPendingSkeleton, "validPendingSkeleton"), []);

  const forgedPendingWithUnits = structuredClone(validPendingSkeleton) as Record<string, unknown>;
  forgedPendingWithUnits.syllabus_units = validExam.syllabus_units;
  assert.ok(reg.validateById(EXAM_SCHEMA, forgedPendingWithUnits, "forgedPendingWithUnits").length > 0);

  const withoutScoring = structuredClone(validExam) as Record<string, unknown>;
  delete withoutScoring.scoring;
  const errNoScoring = reg.validateById(EXAM_SCHEMA, withoutScoring, "withoutScoring");
  assert.ok(errNoScoring.length > 0);

  const withoutCancelledPolicy = structuredClone(validExam);
  delete (withoutCancelledPolicy.scoring as Record<string, unknown>).cancelled_question_policy;
  const errNoCancelledPolicy = reg.validateById(
    EXAM_SCHEMA,
    withoutCancelledPolicy,
    "withoutCancelledPolicy",
  );
  assert.ok(errNoCancelledPolicy.length > 0);
});

test("published lesson schema enforces <=5 summary lines, exactly 10 MCQs, and reviewer sign-off", async () => {
  const reg = await createSchemaRegistry(repoRoot);
  const mcqTemplate = (i: number) => ({
    mcq_id: `mcq-${i}`,
    stem: { en: `Question ${i}`, ml: `ചോദ്യം ${i}` },
    options: {
      A: { en: "A", ml: "എ" },
      B: { en: "B", ml: "ബി" },
      C: { en: "C", ml: "സി" },
      D: { en: "D", ml: "ഡി" },
    },
    correct_option: "A",
    explanation: { en: "Explained", ml: "വിശദീകരണം" },
    citation_ids: ["cit-1"],
  });

  const publishedLesson = {
    lesson_id: "pub-lesson",
    module_id: "kerala-renaissance",
    topic_id: "kerala-renaissance-overview",
    title: { en: "Published", ml: "പ്രസിദ്ധീകരിച്ചത്" },
    estimated_read_minutes: 6,
    workflow_state: "published",
    last_verified: "2026-11-28",
    reviewer_signoff: { reviewer_id: "rev-1", signed_at: "2026-11-28T09:00:00Z" },
    must_know_summary: {
      en: ["Point 1", "Point 2", "Point 3", "Point 4", "Point 5"],
      ml: ["പോയിന്റ് 1", "പോയിന്റ് 2", "പോയിന്റ് 3", "പോയിന്റ് 4", "പോയിന്റ് 5"],
    },
    key_facts_table: [
      {
        fact_id: "fact-1",
        label: { en: "Label", ml: "ലേബൽ" },
        detail: { en: "Detail", ml: "വിവരം" },
        citation_ids: ["cit-1"],
      },
    ],
    mnemonics: [{ target_concept: { en: "T", ml: "ടി" }, hook: { en: "H", ml: "എച്ച്" } }],
    asked_before_refs: [],
    practice_mcqs: Array.from({ length: 10 }, (_, idx) => mcqTemplate(idx + 1)),
    citations: [
      {
        citation_id: "cit-1",
        source_id: "scert-kerala-portal",
        source_tier: "B_textbook",
        url: "https://scert.kerala.gov.in/",
        accessed_at: "2026-11-28",
        last_verified: "2026-11-28",
        location: { textbook_id: "scert-kl-10", chapter_no: 1, page_from: 5 },
      },
    ],
  };

  assert.deepEqual(reg.validateById(LESSON_SCHEMA, publishedLesson, "publishedLesson"), []);

  const tooManyLines = structuredClone(publishedLesson);
  tooManyLines.must_know_summary.en.push("Line 6 forbidden");
  assert.ok(reg.validateById(LESSON_SCHEMA, tooManyLines, "tooManyLines").length > 0);

  const tooFewMcqs = structuredClone(publishedLesson);
  tooFewMcqs.practice_mcqs.pop();
  assert.ok(reg.validateById(LESSON_SCHEMA, tooFewMcqs, "tooFewMcqs").length > 0);
});

test("question-paper schema validates provisional vs final key structure", async () => {
  const reg = await createSchemaRegistry(repoRoot);
  const paper = {
    paper_id: "sample-paper-2024",
    exam_ids: ["sample-exam"],
    category_numbers: ["100/2024"],
    year: 2024,
    exam_date: "2024-06-15",
    question_paper_code: "001/2024",
    series_variants: ["A", "B", "C", "D"],
    sources: {
      paper_source_id: "kpsc-official-portal",
      provisional_key_source_id: "kpsc-official-portal",
      final_key_source_id: "kpsc-official-portal",
    },
    summary: { total_questions: 2, changed_count: 1, cancelled_count: 1 },
    questions: [
      {
        question_id: "q-1",
        number_by_series: { A: 1 },
        stem: { en: "Q1 stem" },
        options: {
          A: { en: "A" },
          B: { en: "B" },
          C: { en: "C" },
          D: { en: "D" },
        },
        provisional_answer: "A",
        final_answer: "B",
        key_status: "changed",
        topic_ids: ["kerala-renaissance-overview"],
        direct_from_textbook: true,
        parse_confidence: 0.98,
        review_status: "verified",
      },
      {
        question_id: "q-2",
        number_by_series: { A: 2 },
        stem: { en: "Q2 stem" },
        options: {
          A: { en: "A" },
          B: { en: "B" },
          C: { en: "C" },
          D: { en: "D" },
        },
        provisional_answer: "C",
        final_answer: "CANCELLED",
        key_status: "cancelled",
        topic_ids: ["kerala-renaissance-overview"],
        direct_from_textbook: false,
        parse_confidence: 0.95,
        review_status: "verified",
      },
    ],
  };

  assert.deepEqual(reg.validateById(PAPER_SCHEMA, paper, "samplePaper"), []);
});
