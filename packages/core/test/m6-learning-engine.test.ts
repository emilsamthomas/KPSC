import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "../../../apps/api/src/app.ts";
import { closeAuthDbForTests, registerPublicMember } from "../src/auth.ts";
import {
  assembleExamMock,
  createEmptyProgressSnapshot,
  createInitialSm2State,
  detectWeakTopics,
  generateFlashcardsFromLessons,
  generateStudyPlan,
  getDueFlashcards,
  reconcileProgressSnapshots,
  scheduleSm2Review,
  scoreMockAttempt,
  type MockQuestionItem,
} from "../src/index.ts";
import type { ExamConfig, LessonDocument } from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("SM-2 scheduler computes intervals, respects EF >= 1.3 floor, resets lapses, and generates flashcards", async () => {
  const s0 = createInitialSm2State("card-1", "2026-12-06T00:00:00.000Z");
  const s1 = scheduleSm2Review(s0, 4, "2026-12-06T00:00:00.000Z");
  assert.equal(s1.repetitions, 1);
  assert.equal(s1.interval_days, 1);
  assert.equal(s1.due_at.slice(0, 10), "2026-12-07");

  const s2 = scheduleSm2Review(s1, 4, "2026-12-07T00:00:00.000Z");
  assert.equal(s2.repetitions, 2);
  assert.equal(s2.interval_days, 6);

  const s3 = scheduleSm2Review(s2, 5, "2026-12-13T00:00:00.000Z");
  assert.equal(s3.repetitions, 3);
  assert.ok(s3.interval_days >= 14);
  assert.ok(s3.ease_factor >= 1.3);

  // Repeated blackout quality=0 clamps ease >= 1.3 and resets interval=1
  let lapsed = s3;
  for (let i = 0; i < 6; i++) {
    lapsed = scheduleSm2Review(lapsed, 0, "2026-12-20T00:00:00.000Z");
  }
  assert.equal(lapsed.repetitions, 0);
  assert.equal(lapsed.interval_days, 1);
  assert.equal(lapsed.ease_factor, 1.3);

  const lessonsDir = path.join(repoRoot, "content", "lessons");
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(lessonsDir)).filter((f) => f.endsWith(".json"));
  const lessons: LessonDocument[] = await Promise.all(
    files.map((f) => readFile(path.join(lessonsDir, f), "utf8").then((s) => JSON.parse(s) as LessonDocument)),
  );
  const cards = generateFlashcardsFromLessons(lessons);
  const expectedCards = lessons
    .filter((l) => l.workflow_state === "published")
    .reduce((sum, l) => sum + l.key_facts_table.length, 0);
  assert.equal(cards.length, expectedCards);
  assert.ok(cards.length >= 280, `Expected at least 280 flashcards, found ${cards.length}`);

  const dueBefore = getDueFlashcards(cards.slice(0, 2), { [cards[0]!.card_id]: s1 }, "2026-12-06T12:00:00.000Z");
  assert.equal(dueBefore.length, 1);
  assert.equal(dueBefore[0]!.card_id, cards[1]!.card_id);
});

test("scoreMockAttempt enforces confirmed per-exam policies and keeps unconfirmed scoring null", () => {
  const baseQuestions: MockQuestionItem[] = [
    {
      question_id: "q1",
      topic_ids: ["t1"],
      stem: { en: "Q1" },
      options: { A: { en: "A" }, B: { en: "B" }, C: { en: "C" }, D: { en: "D" } },
      correct_option: "A",
    },
    {
      question_id: "q2",
      topic_ids: ["t1"],
      stem: { en: "Q2" },
      options: { A: { en: "A" }, B: { en: "B" }, C: { en: "C" }, D: { en: "D" } },
      correct_option: "B",
    },
    {
      question_id: "q3",
      topic_ids: ["t2"],
      stem: { en: "Q3" },
      options: { A: { en: "A" }, B: { en: "B" }, C: { en: "C" }, D: { en: "D" } },
      correct_option: "C",
    },
    {
      question_id: "q4",
      topic_ids: ["t2"],
      stem: { en: "Q4" },
      options: { A: { en: "A" }, B: { en: "B" }, C: { en: "C" }, D: { en: "D" } },
      correct_option: "CANCELLED",
      key_status: "cancelled",
    },
  ];
  const responses = [
    { question_id: "q1", selected_option: "A" as const }, // correct
    { question_id: "q2", selected_option: "A" as const }, // wrong
    { question_id: "q3", selected_option: null }, // unanswered
    { question_id: "q4", selected_option: "D" as const }, // cancelled
  ];

  const makeExam = (scoring: ExamConfig["scoring"]): ExamConfig => ({
    exam_id: "test-exam",
    title: { en: "Test Exam", ml: "ടെസ്റ്റ്" },
    syllabus_source: "official_pdf",
    category_numbers: ["001/2026"],
    level: "sslc",
    volume_tier: "tier1_high",
    stages: ["prelims"],
    pattern: { status: "unconfirmed" },
    scoring,
    syllabus_source_ids: [],
    syllabus_units: [],
  });

  // 1) Unconfirmed scoring returns raw counts + net_score: null
  const resUnconfirmed = scoreMockAttempt(makeExam({ status: "unconfirmed" }), baseQuestions, responses);
  assert.equal(resUnconfirmed.scoring_status, "unconfirmed");
  assert.equal(resUnconfirmed.correct_count, 1);
  assert.equal(resUnconfirmed.wrong_count, 1);
  assert.equal(resUnconfirmed.unanswered_count, 1);
  assert.equal(resUnconfirmed.cancelled_count, 1);
  assert.equal(resUnconfirmed.net_score, null);
  assert.ok(resUnconfirmed.warning?.includes("unconfirmed"));

  // 2) Confirmed: exclude_reduce_max_marks with -1/3 negative marking
  const resReduce = scoreMockAttempt(
    makeExam({
      status: "confirmed",
      marks_per_question: 1,
      negative_marking: { enabled: true, penalty_per_wrong: 1 / 3, penalty_fraction_label: "1/3" },
      cancelled_question_policy: "exclude_reduce_max_marks",
      rounding_precision: 2,
    }),
    baseQuestions,
    responses,
  );
  assert.equal(resReduce.net_score, 0.67);
  assert.equal(resReduce.max_marks, 3);

  // 3) Confirmed: exclude_and_rescale with -0.25 negative marking -> (1 - 0.25) * (4/3) = 1.0
  const resRescale = scoreMockAttempt(
    makeExam({
      status: "confirmed",
      marks_per_question: 1,
      negative_marking: { enabled: true, penalty_per_wrong: 0.25, penalty_fraction_label: "1/4" },
      cancelled_question_policy: "exclude_and_rescale",
      rounding_precision: 2,
    }),
    baseQuestions,
    responses,
  );
  assert.equal(resRescale.net_score, 1);
  assert.equal(resRescale.max_marks, 4);

  // 4) Confirmed: award_full_marks without negative marking -> 1 + 1 = 2 / 4
  const resAward = scoreMockAttempt(
    makeExam({
      status: "confirmed",
      marks_per_question: 1,
      negative_marking: { enabled: false, penalty_per_wrong: 0, penalty_fraction_label: "0" },
      cancelled_question_policy: "award_full_marks",
      rounding_precision: 2,
    }),
    baseQuestions,
    responses,
  );
  assert.equal(resAward.net_score, 2);
  assert.equal(resAward.max_marks, 4);
});

test("detectWeakTopics, assembleExamMock, generateStudyPlan, and reconcileProgressSnapshots compose cleanly", async () => {
  const lgsExam = JSON.parse(
    await readFile(path.join(repoRoot, "content", "exams", "sslc-lgs.json"), "utf8"),
  ) as ExamConfig;
  const lessonsDir = path.join(repoRoot, "content", "lessons");
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(lessonsDir)).filter((f) => f.endsWith(".json"));
  const lessons: LessonDocument[] = await Promise.all(
    files.map((f) => readFile(path.join(lessonsDir, f), "utf8").then((s) => JSON.parse(s) as LessonDocument)),
  );

  const weak = detectWeakTopics(
    [
      { topic_id: "kerala-renaissance-reformers", attempted: 10, correct: 3 },
      { topic_id: "constitution-preamble-salient-features", attempted: 10, correct: 9 },
    ],
    lessons,
  );
  assert.equal(weak[0]!.topic_id, "kerala-renaissance-reformers");
  assert.equal(weak[0]!.status, "weak");
  assert.ok(weak[0]!.recommended_lesson_ids.includes("lesson-kerala-renaissance-major-reformers"));
  assert.equal(weak[1]!.status, "strong");

  const pool: MockQuestionItem[] = lessons.flatMap((l) =>
    l.practice_mcqs.map((m) => ({
      question_id: `${l.lesson_id}:${m.mcq_id}`,
      module_id: l.module_id,
      topic_ids: [l.topic_id],
      stem: m.stem,
      options: m.options,
      correct_option: m.correct_option,
    })),
  );
  const assembled = assembleExamMock(lgsExam, pool);
  assert.equal(assembled.assembled_count, 100);

  const plan = generateStudyPlan({
    targetExams: [lgsExam],
    lessons,
    completedLessonIds: ["lesson-kerala-renaissance-foundations"],
    weakTopics: weak,
    dueFlashcardsCount: 15,
    hoursPerDay: 2,
    startDateIso: "2026-12-07",
    examDateIso: "2027-01-15",
  });
  assert.equal(plan.total_days, 7);
  assert.equal(plan.days[0]!.total_minutes, 120);
  assert.ok(plan.days[0]!.blocks.some((b) => b.block_type === "sm2_review"));
  assert.ok(plan.days[0]!.blocks.some((b) => b.block_type === "weak_topic_remediation"));
  assert.ok(plan.days[2]!.blocks.some((b) => b.block_type === "mock_revision"));

  const localSnap = createEmptyProgressSnapshot("usr-1", "2026-12-06T12:00:00.000Z");
  localSnap.completed_lesson_ids = ["lesson-a"];
  localSnap.sm2_states["card-1"] = createInitialSm2State("card-1", "2026-12-06T12:00:00.000Z");

  const remoteSnap = createEmptyProgressSnapshot("usr-1", "2026-12-06T10:00:00.000Z");
  remoteSnap.completed_lesson_ids = ["lesson-b"];
  remoteSnap.mock_attempts.push({
    attempt_id: "att-1",
    exam_id: "sslc-lgs",
    submitted_at: "2026-12-06T10:00:00.000Z",
    scoring_status: "unconfirmed",
    correct_count: 5,
    wrong_count: 2,
    net_score: null,
  });

  const merged = reconcileProgressSnapshots(localSnap, remoteSnap);
  assert.deepEqual(merged.completed_lesson_ids, ["lesson-a", "lesson-b"]);
  assert.ok(merged.sm2_states["card-1"]);
  assert.equal(merged.mock_attempts.length, 1);
});

test("Lean Cloud Sync API persists study-state bookmarks & sm2_snapshot without regression", async () => {
  const pubSync = await handleApiRequest(
    { method: "GET", pathname: "/api/sync/study-state", searchParams: new URLSearchParams(), role: "public" },
    repoRoot,
  );
  assert.equal(pubSync.status, 403, "Expected 403 for public GET /api/sync/study-state");

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m6-sync-"));
  try {
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    const reg = await registerPublicMember(tmpDir, {
      handle: "member.sync",
      passphrase: "sync-strong-password",
    });

    const syncPost = await handleApiRequest(
      {
        method: "POST",
        pathname: "/api/sync/study-state",
        searchParams: new URLSearchParams(),
        role: "member",
        authUser: reg.user,
        body: {
          state: {
            version: 1,
            updated_at: "2026-12-15T10:00:00.000Z",
            profile: { selected_exams: ["sslc-prelims-ldc"], daily_hours: 3 },
            bookmarks: [
              {
                question_id: "q-bm-1",
                lesson_id: "lesson-kerala-renaissance-foundations",
                topic_id: "kerala-renaissance-reformers",
                module_id: "kerala-renaissance",
                stem_en: "Bookmarked Q1?",
                stem_ml: "",
                correct_option: "A",
                correct_text_en: "1888",
                correct_text_ml: "",
                explanation_en: "Aruvippuram",
                explanation_ml: "",
                saved_at: "2026-12-15T10:00:00.000Z",
              },
            ],
            sm2_snapshot: {
              version: 1,
              updated_at: "2026-12-15T10:00:00.000Z",
              sm2_states: {
                "card-1": { card_id: "card-1", repetitions: 2, interval_days: 6, ease_factor: 2.5 },
              },
            },
            error_log: [],
          },
        },
      },
      tmpDir,
    );
    assert.equal(syncPost.status, 200);

    const syncGet = await handleApiRequest(
      {
        method: "GET",
        pathname: "/api/sync/study-state",
        searchParams: new URLSearchParams(),
        role: "member",
        authUser: reg.user,
      },
      tmpDir,
    );
    assert.equal(syncGet.status, 200);
    const gotState = syncGet.body.state as {
      bookmarks: Array<{ question_id: string }>;
      sm2_snapshot?: { sm2_states?: Record<string, unknown> };
    };
    assert.equal(gotState.bookmarks.length, 1);
    assert.equal(gotState.bookmarks[0]?.question_id, "q-bm-1");
    assert.ok(gotState.sm2_snapshot?.sm2_states?.["card-1"]);

    // Second sync with empty bookmarks / omitted sm2_snapshot must preserve existing server items
    const syncPost2 = await handleApiRequest(
      {
        method: "POST",
        pathname: "/api/sync/study-state",
        searchParams: new URLSearchParams(),
        role: "member",
        authUser: reg.user,
        body: {
          state: {
            version: 1,
            profile: {
              exam_id: "sslc-prelims-ldc",
              exam_date: "2027-06-30",
              hours_per_day: 2,
              language: "bilingual",
              onboarded: true,
              updated_at: "2026-12-15T11:00:00.000Z",
            },
            bookmarks: [],
            error_log: [],
          },
        },
      },
      tmpDir,
    );
    assert.equal(syncPost2.status, 200);
    const mergedState = syncPost2.body.state as {
      bookmarks: Array<{ question_id: string }>;
      sm2_snapshot?: { sm2_states?: Record<string, unknown> };
    };
    assert.equal(mergedState.bookmarks.length, 1);
    assert.ok(mergedState.sm2_snapshot?.sm2_states?.["card-1"]);
  } finally {
    closeAuthDbForTests(tmpDir);
    await rm(tmpDir, { recursive: true, force: true });
  }

  // Static Astro routes + shards
  for (const rel of [
    "practice/index.html",
    "flashcards/index.html",
    "mocks/index.html",
    "planner/index.html",
    "data/flashcards.json",
    "data/practice-bank.json",
  ]) {
    await stat(path.join(repoRoot, "apps", "web", "dist", rel));
  }
});
