import {
  STRONG_ACCURACY_THRESHOLD,
  WEAK_ACCURACY_THRESHOLD,
} from "./study-state.ts";
import type {
  BilingualText,
  CancelledQuestionPolicy,
  ExamConfig,
  LessonDocument,
  OptionalBilingualText,
} from "./types.ts";

export interface MockQuestionItem {
  question_id: string;
  module_id?: string;
  topic_ids: string[];
  stem: OptionalBilingualText | BilingualText;
  options: {
    A: OptionalBilingualText | BilingualText;
    B: OptionalBilingualText | BilingualText;
    C: OptionalBilingualText | BilingualText;
    D: OptionalBilingualText | BilingualText;
  };
  correct_option: "A" | "B" | "C" | "D" | "CANCELLED";
  key_status?: "unchanged" | "changed" | "cancelled";
  explanation?: OptionalBilingualText | BilingualText;
  citation_ids?: string[];
}

export interface MockAttemptResponse {
  question_id: string;
  selected_option: "A" | "B" | "C" | "D" | null;
}

export interface TopicBreakdown {
  topic_id: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  cancelled: number;
}

export interface MockScoreResult {
  exam_id: string;
  scoring_status: "confirmed" | "unconfirmed";
  cancelled_question_policy: CancelledQuestionPolicy | null;
  total_questions: number;
  active_questions: number;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  cancelled_count: number;
  gross_marks: number | null;
  negative_penalty_marks: number | null;
  net_score: number | null;
  max_marks: number | null;
  percentage: number | null;
  warning?: string;
  topic_breakdown: TopicBreakdown[];
}

export interface AssembledMock {
  exam_id: string;
  title: BilingualText;
  pattern_status: ExamConfig["pattern"]["status"];
  scoring_status: ExamConfig["scoring"]["status"];
  duration_minutes: number;
  target_questions: number;
  assembled_count: number;
  questions: MockQuestionItem[];
}

export interface TopicAccuracyInput {
  topic_id: string;
  attempted: number;
  correct: number;
}

export interface WeakTopicInsight {
  topic_id: string;
  attempted: number;
  correct: number;
  accuracy: number;
  status: "weak" | "needs_review" | "strong";
  recommended_lesson_ids: string[];
}

function roundTo(value: number, precision: number): number {
  const factor = Math.pow(10, precision);
  const scaled = value * factor;
  const nudge = scaled >= 0 ? 1e-12 : -1e-12;
  return Math.round(scaled + nudge) / factor;
}

/**
 * Scores a mock test strictly according to `ExamConfig.scoring`.
 * When `scoring.status === "unconfirmed"`, returns raw counts and `net_score: null`
 * instead of guessing negative marking or cancelled-question policies.
 */
export function scoreMockAttempt(
  exam: ExamConfig,
  questions: MockQuestionItem[],
  responses: MockAttemptResponse[],
): MockScoreResult {
  const selectedById = new Map<string, "A" | "B" | "C" | "D" | null>();
  for (const r of responses) {
    selectedById.set(r.question_id, r.selected_option);
  }

  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  let cancelled = 0;

  const topicMap = new Map<string, TopicBreakdown>();

  for (const q of questions) {
    const picked = selectedById.get(q.question_id) ?? null;
    const isCancelled = q.correct_option === "CANCELLED" || q.key_status === "cancelled";

    let outcome: "correct" | "wrong" | "unanswered" | "cancelled";
    if (isCancelled) {
      cancelled++;
      outcome = "cancelled";
    } else if (!picked) {
      unanswered++;
      outcome = "unanswered";
    } else if (picked === q.correct_option) {
      correct++;
      outcome = "correct";
    } else {
      wrong++;
      outcome = "wrong";
    }

    for (const tid of q.topic_ids) {
      const tb = topicMap.get(tid) ?? {
        topic_id: tid,
        total: 0,
        correct: 0,
        wrong: 0,
        unanswered: 0,
        cancelled: 0,
      };
      tb.total++;
      tb[outcome]++;
      topicMap.set(tid, tb);
    }
  }

  const total = questions.length;
  const active = Math.max(0, total - cancelled);
  const topicBreakdown = Array.from(topicMap.values()).sort((a, b) =>
    a.topic_id.localeCompare(b.topic_id),
  );

  if (exam.scoring.status !== "confirmed") {
    return {
      exam_id: exam.exam_id,
      scoring_status: "unconfirmed",
      cancelled_question_policy: null,
      total_questions: total,
      active_questions: active,
      correct_count: correct,
      wrong_count: wrong,
      unanswered_count: unanswered,
      cancelled_count: cancelled,
      gross_marks: null,
      negative_penalty_marks: null,
      net_score: null,
      max_marks: null,
      percentage: null,
      warning:
        "Exam scoring rules are still marked unconfirmed; returning raw counts without assumed negative marking or cancellation rescaling.",
      topic_breakdown: topicBreakdown,
    };
  }

  const cfg = exam.scoring;
  const mpq = cfg.marks_per_question;
  const penaltyPerWrong = cfg.negative_marking.enabled ? cfg.negative_marking.penalty_per_wrong : 0;
  const prec = cfg.rounding_precision;

  const baseGross = correct * mpq;
  const basePenalty = wrong * penaltyPerWrong;
  const rawActiveNet = baseGross - basePenalty;

  let grossMarks: number;
  let penaltyMarks: number;
  let netScore: number;
  let maxMarks: number;

  if (cfg.cancelled_question_policy === "award_full_marks") {
    const rawWithCancelled = baseGross + cancelled * mpq;
    grossMarks = roundTo(rawWithCancelled, prec);
    penaltyMarks = roundTo(basePenalty, prec);
    netScore = roundTo(rawWithCancelled - basePenalty, prec);
    maxMarks = roundTo(total * mpq, prec);
  } else if (cfg.cancelled_question_policy === "exclude_reduce_max_marks") {
    grossMarks = roundTo(baseGross, prec);
    penaltyMarks = roundTo(basePenalty, prec);
    netScore = roundTo(rawActiveNet, prec);
    maxMarks = roundTo(active * mpq, prec);
  } else {
    // exclude_and_rescale: rescale net marks over active questions proportionally to total_questions
    const scale = active > 0 ? total / active : 0;
    grossMarks = roundTo(baseGross * scale, prec);
    penaltyMarks = roundTo(basePenalty * scale, prec);
    netScore = roundTo(rawActiveNet * scale, prec);
    maxMarks = roundTo(total * mpq, prec);
  }

  const percentage = maxMarks > 0 ? roundTo((netScore / maxMarks) * 100, 2) : 0;

  return {
    exam_id: exam.exam_id,
    scoring_status: "confirmed",
    cancelled_question_policy: cfg.cancelled_question_policy,
    total_questions: total,
    active_questions: active,
    correct_count: correct,
    wrong_count: wrong,
    unanswered_count: unanswered,
    cancelled_count: cancelled,
    gross_marks: grossMarks,
    negative_penalty_marks: penaltyMarks,
    net_score: netScore,
    max_marks: maxMarks,
    percentage,
    topic_breakdown: topicBreakdown,
  };
}

/**
 * Assembles an exam-aligned mock paper drawing deterministically from matching module sections first.
 */
export function assembleExamMock(
  exam: ExamConfig,
  pool: MockQuestionItem[],
  options: { maxQuestions?: number } = {},
): AssembledMock {
  const rawTarget =
    typeof options.maxQuestions === "number" && Number.isFinite(options.maxQuestions)
      ? Math.max(0, Math.floor(options.maxQuestions))
      : exam.pattern.status === "confirmed"
        ? exam.pattern.total_questions
        : Math.min(25, pool.length);
  const targetQuestions = Math.min(rawTarget, pool.length);
  const rawDuration = exam.pattern.status === "confirmed" ? exam.pattern.duration_minutes : 30;
  const durationMinutes = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 30;

  const picked: MockQuestionItem[] = [];
  const usedIds = new Set<string>();

  if (exam.pattern.status === "confirmed") {
    const byModule = new Map<string, MockQuestionItem[]>();
    for (const q of pool) {
      if (!q.module_id) continue;
      const list = byModule.get(q.module_id);
      if (list) list.push(q);
      else byModule.set(q.module_id, [q]);
    }
    for (const sec of exam.pattern.sections) {
      const secLimit = Math.min(sec.question_count, Math.max(0, targetQuestions - picked.length));
      let added = 0;
      for (const modId of sec.module_ids ?? []) {
        if (added >= secLimit) break;
        for (const q of byModule.get(modId) ?? []) {
          if (added >= secLimit) break;
          if (usedIds.has(q.question_id)) continue;
          picked.push(q);
          usedIds.add(q.question_id);
          added++;
        }
      }
    }
  }

  // Top up remaining slots deterministically from the broader pool
  for (const q of pool) {
    if (picked.length >= targetQuestions) break;
    if (usedIds.has(q.question_id)) continue;
    picked.push(q);
    usedIds.add(q.question_id);
  }

  return {
    exam_id: exam.exam_id,
    title: exam.title,
    pattern_status: exam.pattern.status,
    scoring_status: exam.scoring.status,
    duration_minutes: durationMinutes,
    target_questions: targetQuestions,
    assembled_count: picked.length,
    questions: picked,
  };
}

/**
 * Detects weak and borderline syllabus topics from accuracy metrics and links remedial lessons.
 */
export function detectWeakTopics(
  topicStats: TopicAccuracyInput[],
  lessons: LessonDocument[] = [],
  thresholds: { weakBelow?: number; strongAtOrAbove?: number } = {},
): WeakTopicInsight[] {
  const weakBelow = thresholds.weakBelow ?? WEAK_ACCURACY_THRESHOLD;
  const strongAt = thresholds.strongAtOrAbove ?? STRONG_ACCURACY_THRESHOLD;

  const lessonsByTopic = new Map<string, string[]>();
  for (const lesson of lessons) {
    if (lesson.workflow_state !== "published") continue;
    const list = lessonsByTopic.get(lesson.topic_id) ?? [];
    list.push(lesson.lesson_id);
    lessonsByTopic.set(lesson.topic_id, list);
  }

  return topicStats
    .filter((t) => t.attempted > 0)
    .map((t) => {
      const accuracy = roundTo(t.correct / t.attempted, 4);
      const status: WeakTopicInsight["status"] =
        accuracy < weakBelow ? "weak" : accuracy >= strongAt ? "strong" : "needs_review";
      return {
        topic_id: t.topic_id,
        attempted: t.attempted,
        correct: t.correct,
        accuracy,
        status,
        recommended_lesson_ids: (lessonsByTopic.get(t.topic_id) ?? []).slice(0, 3),
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy || b.attempted - a.attempted || a.topic_id.localeCompare(b.topic_id));
}
