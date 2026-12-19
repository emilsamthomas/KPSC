import type { StudyEngineState } from "./study-state.ts";

export type ReadinessBand =
  | "not_ready"
  | "foundation"
  | "borderline_cutoff"
  | "exam_ready"
  | "top_rank";

export interface ReadinessFactor {
  id: "coverage" | "accuracy" | "stamina" | "mistakes" | "recency";
  label: string;
  weight_pct: number;
  score_0_100: number;
  detail: string;
}

export interface HonestReadinessReport {
  exam_id: string;
  exam_title: string;
  score: number; // 0-100 honest score (after confidence cap)
  uncapped_score: number;
  band: ReadinessBand;
  band_label: string;
  confidence_cap_applied: boolean;
  confidence_cap_reason: string | null;
  estimated_net_score_100: number;
  general_cutoff_benchmark: number;
  cutoff_gap_marks: number; // negative = below cutoff, positive = above cutoff
  total_attempts: number;
  timed_mocks_completed: number;
  unresolved_mistakes: number;
  overdue_cards: number;
  factors: ReadinessFactor[];
  bottleneck: {
    summary: string;
    action_label: string;
    action_href: string;
  };
}

export interface ExamReadinessTargetMeta {
  exam_id: string;
  title_en: string;
  topic_ids: string[];
  general_cutoff_benchmark?: number;
}

export const DEFAULT_GENERAL_CUTOFFS: Record<string, number> = {
  "degree-prelims": 58,
  "secretariat-assistant-mains": 74,
  "sslc-prelims-ldc": 75,
  "sslc-lgs": 75,
  "kas-prelims-mains": 54,
  "university-board-assistant": 72,
  "company-corporation-board-assistant": 72,
  "sub-inspector-police": 66,
  "police-cpo-fire-excise": 66,
  "civil-excise-officer": 68,
  "beat-forest-officer": 68,
  "plus-two-prelims": 58,
  "village-field-assistant": 74,
  "lp-up-school-teacher": 68,
  "junior-cooperative-inspector": 66,
  "technical-overseer-civil": 60,
  "hsa-social-science": 65,
  "departmental-account-test": 50,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getBand(score: number): { band: ReadinessBand; label: string } {
  if (score >= 85) return { band: "top_rank", label: "Top-Rank Competitive" };
  if (score >= 75) return { band: "exam_ready", label: "Exam-Ready" };
  if (score >= 60) return { band: "borderline_cutoff", label: "Borderline Cutoff" };
  if (score >= 40) return { band: "foundation", label: "Foundation Stage" };
  return { band: "not_ready", label: "Not Ready Yet" };
}

/**
 * Computes an anti-vanity, transparent 0-100 Honest Readiness Score for a target KPSC exam.
 */
export function computeHonestReadiness(
  state: StudyEngineState,
  target: ExamReadinessTargetMeta,
  nowMs: number = Date.now(),
): HonestReadinessReport {
  const cutoff =
    target.general_cutoff_benchmark ?? DEFAULT_GENERAL_CUTOFFS[target.exam_id] ?? 68;

  const topicIds = target.topic_ids.length > 0 ? target.topic_ids : Object.keys(state.topic_stats);
  const topicSet = new Set(topicIds);

  // Gather topic stats relevant to this exam (or all stats if exam has no explicit topic list)
  const relevantStats = Object.values(state.topic_stats).filter((st) =>
    topicSet.size > 0 ? topicSet.has(st.topic_id) : true,
  );

  // 1. Syllabus Coverage (25%)
  const denomTopics = Math.max(1, target.topic_ids.length || 12);
  let coveredCredits = 0;
  let totalAttempts = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let newestSeenMs = 0;
  let weakestTopic: { topic_id: string; lesson_id: string; acc: number } | null = null;

  for (const st of relevantStats) {
    totalAttempts += st.attempts;
    totalCorrect += st.correct;
    totalWrong += st.wrong;
    if (st.attempts >= 10) coveredCredits += 1;
    else if (st.attempts >= 5) coveredCredits += 0.5;
    else if (st.attempts >= 1) coveredCredits += 0.2;

    const seenMs = Date.parse(st.last_seen || "");
    if (!Number.isNaN(seenMs) && seenMs > newestSeenMs) newestSeenMs = seenMs;

    if (st.attempts >= 3) {
      const acc = st.correct / Math.max(1, st.attempts);
      if (!weakestTopic || acc < weakestTopic.acc) {
        weakestTopic = { topic_id: st.topic_id, lesson_id: st.lesson_id, acc };
      }
    }
  }

  const coverageScore = Math.round(clamp((coveredCredits / denomTopics) * 100, 0, 100));

  // 2. Negative-Marked Accuracy (30%) — KPSC +1 / -0.333 rule with sample-size damping
  const rawNetRatio =
    totalAttempts > 0 ? (totalCorrect - totalWrong / 3) / totalAttempts : 0;
  const sampleDamping = clamp(totalAttempts / 100, 0, 1);
  const accuracyScore = Math.round(clamp(rawNetRatio * 100 * (0.35 + 0.65 * sampleDamping), 0, 100));

  // 3. Timed Exam Stamina & Mock Benchmark (15%)
  const examMocks = (state.mock_attempts ?? []).filter(
    (m) => m.exam_id === target.exam_id || m.total_questions >= 50,
  );
  const timedMocksCompleted = examMocks.length;
  let staminaScore = 0;
  let avgMockNet100: number | null = null;
  if (timedMocksCompleted > 0) {
    const recentMocks = examMocks.slice(-5);
    const normScores = recentMocks.map((m) =>
      m.max_score > 0 ? clamp((m.net_score / m.max_score) * 100, 0, 100) : 0,
    );
    avgMockNet100 = normScores.reduce((a, b) => a + b, 0) / normScores.length;
    const mockVolumeFactor = clamp(timedMocksCompleted / 3, 0.35, 1);
    staminaScore = Math.round(clamp(avgMockNet100 * mockVolumeFactor, 0, 100));
  }

  // 4. Mistake Vault Health (15%)
  const unresolvedMistakes = (state.error_log ?? []).filter((e) => !e.graduated).length;
  const sm2States = Object.values(state.sm2_snapshot?.sm2_states ?? {});
  const overdueCards = sm2States.filter((c) => {
    const dueMs = Date.parse(c.due_at || "");
    return !Number.isNaN(dueMs) && dueMs <= nowMs;
  }).length;
  const mistakePenalty = Math.min(75, unresolvedMistakes * 3.5) + Math.min(25, overdueCards * 1.2);
  const mistakesScore =
    totalAttempts === 0
      ? 20
      : Math.round(clamp(100 - mistakePenalty, 0, 100));

  // 5. Recency & Decay (15%)
  let recencyScore = 0;
  let daysSinceActive = 999;
  const recentDayKeys = Object.keys(state.daily_log ?? {}).sort().reverse();
  if (recentDayKeys.length > 0) {
    const lastDayMs = Date.parse(`${recentDayKeys[0]}T00:00:00Z`);
    if (!Number.isNaN(lastDayMs)) {
      daysSinceActive = Math.max(0, Math.floor((nowMs - lastDayMs) / 86_400_000));
    }
  } else if (newestSeenMs > 0) {
    daysSinceActive = Math.max(0, Math.floor((nowMs - newestSeenMs) / 86_400_000));
  }
  if (daysSinceActive <= 2) recencyScore = 100;
  else if (daysSinceActive <= 5) recencyScore = 85;
  else if (daysSinceActive <= 10) recencyScore = 65;
  else if (daysSinceActive <= 14) recencyScore = 45;
  else if (daysSinceActive <= 30) recencyScore = 20;
  else recencyScore = 0;

  const uncappedScore = Math.round(
    coverageScore * 0.25 +
      accuracyScore * 0.3 +
      staminaScore * 0.15 +
      mistakesScore * 0.15 +
      recencyScore * 0.15,
  );

  // Anti-Vanity Confidence Cap
  let confidenceCapApplied = false;
  let confidenceCapReason: string | null = null;
  let finalScore = uncappedScore;

  if (timedMocksCompleted < 2 || totalAttempts < 100) {
    if (finalScore > 45) {
      finalScore = 45;
    }
    confidenceCapApplied = true;
    const missingParts: string[] = [];
    if (totalAttempts < 100) missingParts.push(`${100 - totalAttempts} more verified Qs`);
    if (timedMocksCompleted < 2) missingParts.push(`${2 - timedMocksCompleted} full timed mock(s)`);
    confidenceCapReason = `Capped at 45/100 until you complete ${missingParts.join(" and ")} (prevents inflated scores from small samples).`;
  }

  // Estimated Net Score out of 100 vs General Cutoff Benchmark
  const estimatedNet100 =
    avgMockNet100 !== null
      ? Math.round((avgMockNet100 * 0.7 + clamp(rawNetRatio * 100, 0, 100) * 0.3) * 10) / 10
      : Math.round(clamp(rawNetRatio * 100 * sampleDamping, 0, 100) * 10) / 10;
  const cutoffGapMarks = Math.round((estimatedNet100 - cutoff) * 10) / 10;

  const { band, label: bandLabel } = getBand(finalScore);

  const factors: ReadinessFactor[] = [
    {
      id: "coverage",
      label: "Syllabus Coverage",
      weight_pct: 25,
      score_0_100: coverageScore,
      detail: `${Math.round(coveredCredits)}/${denomTopics} syllabus topics practiced (≥10 Qs for full credit)`,
    },
    {
      id: "accuracy",
      label: "Net Accuracy (-1/3 rule)",
      weight_pct: 30,
      score_0_100: accuracyScore,
      detail:
        totalAttempts > 0
          ? `${totalCorrect} right, ${totalWrong} wrong (${Math.round(rawNetRatio * 100)}% net over ${totalAttempts} Qs)`
          : "No verified attempts logged yet",
    },
    {
      id: "stamina",
      label: "Timed Mock Stamina",
      weight_pct: 15,
      score_0_100: staminaScore,
      detail:
        timedMocksCompleted > 0
          ? `${timedMocksCompleted} timed mock(s) completed (avg ${Math.round(avgMockNet100 ?? 0)}/100)`
          : "0 full timed mocks completed — take a 100-Q timed mock",
    },
    {
      id: "mistakes",
      label: "Mistake Vault & Recall",
      weight_pct: 15,
      score_0_100: mistakesScore,
      detail: `${unresolvedMistakes} ungraduated mistake(s), ${overdueCards} due flashcard(s)`,
    },
    {
      id: "recency",
      label: "Recency & Retention",
      weight_pct: 15,
      score_0_100: recencyScore,
      detail:
        daysSinceActive < 999
          ? daysSinceActive === 0
            ? "Active today — zero decay"
            : `Last active ${daysSinceActive}d ago`
          : "No recent study sessions recorded",
    },
  ];

  // Determine #1 Bottleneck
  let bottleneck = {
    summary: "Complete a full 100-Q timed mock to unlock an uncapped score.",
    action_label: "Start Timed Mock →",
    action_href: `/mocks/?exam=${encodeURIComponent(target.exam_id)}`,
  };

  if (totalAttempts < 30) {
    bottleneck = {
      summary: `Only ${totalAttempts} verified practice questions logged — build baseline coverage first.`,
      action_label: "Open Exam Study Hub →",
      action_href: `/exams/${target.exam_id}/`,
    };
  } else if (unresolvedMistakes >= 12) {
    bottleneck = {
      summary: `${unresolvedMistakes} ungraduated mistakes in your Mistake Vault are dragging down net accuracy.`,
      action_label: "Clear Mistake Vault →",
      action_href: "/mistakes/",
    };
  } else if (timedMocksCompleted < 2) {
    bottleneck = {
      summary: `Only ${timedMocksCompleted}/2 timed mocks completed — speed & negative-marking stamina unverified.`,
      action_label: "Take Timed Mock →",
      action_href: `/mocks/?exam=${encodeURIComponent(target.exam_id)}`,
    };
  } else if (overdueCards >= 15) {
    bottleneck = {
      summary: `${overdueCards} SM-2 flashcards are overdue — memory decay is eroding retention.`,
      action_label: "Review Due Flashcards →",
      action_href: "/flashcards/",
    };
  } else if (weakestTopic && weakestTopic.acc < 0.65) {
    bottleneck = {
      summary: `Weakest topic: ${weakestTopic.topic_id} (${Math.round(weakestTopic.acc * 100)}% accuracy).`,
      action_label: "Revise Weak Lesson →",
      action_href: weakestTopic.lesson_id ? `/lessons/${weakestTopic.lesson_id}/` : `/topics/${weakestTopic.topic_id}/`,
    };
  } else if (daysSinceActive > 7) {
    bottleneck = {
      summary: `${daysSinceActive} days since your last session — decay penalty is active.`,
      action_label: "Resume Daily Study →",
      action_href: "/planner/",
    };
  }

  return {
    exam_id: target.exam_id,
    exam_title: target.title_en,
    score: finalScore,
    uncapped_score: uncappedScore,
    band,
    band_label: bandLabel,
    confidence_cap_applied: confidenceCapApplied,
    confidence_cap_reason: confidenceCapReason,
    estimated_net_score_100: estimatedNet100,
    general_cutoff_benchmark: cutoff,
    cutoff_gap_marks: cutoffGapMarks,
    total_attempts: totalAttempts,
    timed_mocks_completed: timedMocksCompleted,
    unresolved_mistakes: unresolvedMistakes,
    overdue_cards: overdueCards,
    factors,
    bottleneck,
  };
}
