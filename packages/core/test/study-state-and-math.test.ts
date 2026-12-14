import assert from "node:assert/strict";
import test from "node:test";
import { generateMathQuestion, MATH_CATEGORIES } from "../../../apps/web/src/lib/mathGenerator.ts";
import {
  BOOKMARKS_MAX_ENTRIES,
  mergeStudyEngineStates,
  sanitizeStudyEngineState,
  type StudyEngineState,
} from "../src/study-state.ts";

function makeBookmark(id: string, createdAt = "2026-12-15T00:00:00.000Z") {
  return {
    question_id: id,
    lesson_id: "lesson-1",
    topic_id: "topic-1",
    module_id: "mod-1",
    stem_en: `Stem for ${id}`,
    stem_ml: "",
    correct_option: "A" as const,
    correct_text_en: "Option A",
    correct_text_ml: "",
    explanation_en: "Explanation",
    explanation_ml: "",
    created_at: createdAt,
  };
}

function makeBaseState(overrides: Partial<StudyEngineState> = {}): StudyEngineState {
  return {
    version: 1,
    profile: {
      exam_id: "sslc-prelims-ldc",
      exam_date: "2027-06-30",
      hours_per_day: 2,
      language: "bilingual",
      onboarded: true,
      updated_at: "2026-12-15T10:00:00.000Z",
    },
    topic_stats: {},
    error_log: [],
    bookmarks: [],
    auto_cards: [],
    lesson_revisits: {},
    daily_log: {},
    selected_exams: ["sslc-prelims-ldc"],
    mains_rubric: {},
    ...overrides,
  };
}

test("mergeStudyEngineStates preserves bookmarks across second sync, enforces 500 cap, and prevents graduated mistake regression", () => {
  const existing = makeBaseState({
    profile: {
      exam_id: "sslc-prelims-ldc",
      exam_date: "2027-06-30",
      hours_per_day: 2,
      language: "bilingual",
      onboarded: true,
      updated_at: "2026-12-15T12:00:00.000Z",
    },
    bookmarks: [makeBookmark("bm-old", "2026-12-15T09:00:00.000Z")],
    sm2_snapshot: {
      version: 1,
      updated_at: "2026-12-15T12:00:00.000Z",
      sm2_states: {
        cardA: {
          card_id: "cardA",
          repetitions: 3,
          ease_factor: 2.5,
          interval_days: 6,
          due_at: "2026-12-21T00:00:00.000Z",
        },
      },
    },
    error_log: [
      {
        question_id: "q-grad",
        lesson_id: "l1",
        topic_id: "t1",
        module_id: "m1",
        stem_en: "Graduated Q?",
        stem_ml: "",
        chosen_option: "B",
        correct_option: "A",
        correct_text_en: "Ans A",
        correct_text_ml: "",
        explanation_en: "Exp",
        explanation_ml: "",
        wrong_count: 1,
        consecutive_correct: 2,
        graduated: true,
        graduated_at: "2026-12-15T11:30:00.000Z",
        created_at: "2026-12-14T10:00:00.000Z",
        updated_at: "2026-12-15T11:30:00.000Z",
      },
    ],
  });

  // Incoming stale device state has un-graduated error from earlier timestamp & empty bookmarks
  const incoming = makeBaseState({
    profile: {
      exam_id: "sslc-prelims-ldc",
      exam_date: "2027-06-30",
      hours_per_day: 2,
      language: "bilingual",
      onboarded: true,
      updated_at: "2026-12-15T10:30:00.000Z",
    },
    bookmarks: [],
    error_log: [
      {
        question_id: "q-grad",
        lesson_id: "l1",
        topic_id: "t1",
        module_id: "m1",
        stem_en: "Graduated Q?",
        stem_ml: "",
        chosen_option: "B",
        correct_option: "A",
        correct_text_en: "Ans A",
        correct_text_ml: "",
        explanation_en: "Exp",
        explanation_ml: "",
        wrong_count: 1,
        consecutive_correct: 0,
        graduated: false,
        created_at: "2026-12-14T10:00:00.000Z",
        updated_at: "2026-12-14T10:00:00.000Z",
      },
    ],
  });

  const merged = mergeStudyEngineStates(existing, incoming);
  assert.equal(merged.bookmarks.length, 1);
  assert.equal(merged.bookmarks[0]?.question_id, "bm-old");
  assert.ok(merged.sm2_snapshot?.sm2_states?.cardA);
  assert.equal(merged.error_log[0]?.graduated, true, "Stale device state must not un-graduate mistake");
  assert.equal(merged.error_log[0]?.consecutive_correct, 2);

  // Sanitization enforces 500-bookmark ceiling
  const manyBookmarks = Array.from({ length: 540 }, (_, i) =>
    makeBookmark(`bm-${i}`, `2026-12-15T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`),
  );
  const sanitized = sanitizeStudyEngineState(makeBaseState({ bookmarks: manyBookmarks }));
  assert.ok(sanitized);
  assert.equal(sanitized.bookmarks.length, BOOKMARKS_MAX_ENTRIES);
});

test("generateMathQuestion produces clean stems, bounded clock angles, prefixed distractors, and distinct options across all 8 topics", () => {
  assert.equal(MATH_CATEGORIES.length, 8);
  for (const cat of MATH_CATEGORIES) {
    for (let s = 1; s <= 10; s++) {
      const q = generateMathQuestion(cat.id, s * 37 + 13);
      assert.ok(["A", "B", "C", "D"].includes(q.correct_option));
      assert.equal(
        /wait|todo|debug|hack/i.test(`${q.stem_en} ${q.formula} ${q.steps.join(" ")}`),
        false,
        `Debug artifact in ${cat.id}`,
      );
      const opts = [q.options.A, q.options.B, q.options.C, q.options.D];
      assert.equal(new Set(opts).size, 4, `Duplicate options in ${cat.id} seed ${s}: ${opts.join(" | ")}`);

      const correctVal = q.options[q.correct_option];
      if (correctVal.startsWith("Rs.")) {
        assert.ok(
          opts.every((o) => o.startsWith("Rs.")),
          `Expected currency prefix preserved across all distractors in ${cat.id}: ${opts.join(" | ")}`,
        );
      }

      if (cat.id === "clock_angle") {
        const deg = parseFloat(correctVal);
        assert.ok(deg > 0 && deg <= 180, `Expected obtuse/acute interior angle <= 180°, got ${correctVal}`);
      }
    }
  }
});
