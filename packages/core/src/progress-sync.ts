import type { Sm2CardState } from "./sm2.ts";

export interface TopicMasteryRecord {
  topic_id: string;
  attempted: number;
  correct: number;
  updated_at: string;
}

export interface MockAttemptSummary {
  attempt_id: string;
  exam_id: string;
  submitted_at: string;
  scoring_status: "confirmed" | "unconfirmed";
  correct_count: number;
  wrong_count: number;
  net_score: number | null;
}

export interface UserProgressSnapshot {
  version: 1;
  user_id: string;
  updated_at: string;
  completed_lesson_ids: string[];
  sm2_states: Record<string, Sm2CardState>;
  topic_stats: Record<string, TopicMasteryRecord>;
  mock_attempts: MockAttemptSummary[];
  selected_exam_ids: string[];
}

export function createEmptyProgressSnapshot(
  userId: string = "local-anonymous",
  nowIso: string = new Date().toISOString(),
): UserProgressSnapshot {
  return {
    version: 1,
    user_id: userId,
    updated_at: nowIso,
    completed_lesson_ids: [],
    sm2_states: {},
    topic_stats: {},
    mock_attempts: [],
    selected_exam_ids: [],
  };
}

function newerIso(a: string | undefined, b: string | undefined): string {
  const msA = a ? Date.parse(a) : 0;
  const msB = b ? Date.parse(b) : 0;
  if (Number.isNaN(msA)) return b ?? new Date().toISOString();
  if (Number.isNaN(msB)) return a ?? new Date().toISOString();
  return msA >= msB ? (a ?? new Date().toISOString()) : (b ?? new Date().toISOString());
}

/**
 * Reconciles an offline local IndexedDB snapshot with a remote cloud snapshot without losing reviews,
 * completed lessons, topic mastery, or mock history.
 */
export function reconcileProgressSnapshots(
  local: UserProgressSnapshot,
  remote: UserProgressSnapshot,
): UserProgressSnapshot {
  const localLessons = Array.isArray(local.completed_lesson_ids) ? local.completed_lesson_ids : [];
  const remoteLessons = Array.isArray(remote.completed_lesson_ids) ? remote.completed_lesson_ids : [];
  const completedLessons = Array.from(new Set([...localLessons, ...remoteLessons])).sort();

  const remoteSm2 =
    remote.sm2_states && typeof remote.sm2_states === "object" && !Array.isArray(remote.sm2_states)
      ? remote.sm2_states
      : {};
  const localSm2 =
    local.sm2_states && typeof local.sm2_states === "object" && !Array.isArray(local.sm2_states)
      ? local.sm2_states
      : {};
  const sm2States: Record<string, Sm2CardState> = { ...remoteSm2 };
  for (const [cardId, localSt] of Object.entries(localSm2)) {
    const remoteSt = sm2States[cardId];
    if (!remoteSt) {
      sm2States[cardId] = localSt;
      continue;
    }
    const localMs = Date.parse(localSt.last_reviewed_at ?? localSt.due_at);
    const remoteMs = Date.parse(remoteSt.last_reviewed_at ?? remoteSt.due_at);
    if (localMs > remoteMs || (localMs === remoteMs && localSt.repetitions >= remoteSt.repetitions)) {
      sm2States[cardId] = localSt;
    }
  }

  const remoteStats =
    remote.topic_stats && typeof remote.topic_stats === "object" && !Array.isArray(remote.topic_stats)
      ? remote.topic_stats
      : {};
  const localStats =
    local.topic_stats && typeof local.topic_stats === "object" && !Array.isArray(local.topic_stats)
      ? local.topic_stats
      : {};
  const topicStats: Record<string, TopicMasteryRecord> = { ...remoteStats };
  for (const [tid, localStat] of Object.entries(localStats)) {
    const remoteStat = topicStats[tid];
    if (!remoteStat) {
      topicStats[tid] = localStat;
      continue;
    }
    const localMs = Date.parse(localStat.updated_at);
    const remoteMs = Date.parse(remoteStat.updated_at);
    if (localMs > remoteMs || (localMs === remoteMs && localStat.attempted >= remoteStat.attempted)) {
      topicStats[tid] = localStat;
    }
  }

  const localAttempts = Array.isArray(local.mock_attempts) ? local.mock_attempts : [];
  const remoteAttempts = Array.isArray(remote.mock_attempts) ? remote.mock_attempts : [];
  const attemptsMap = new Map<string, MockAttemptSummary>();
  for (const att of [...remoteAttempts, ...localAttempts]) {
    if (att && typeof att.attempt_id === "string") attemptsMap.set(att.attempt_id, att);
  }
  const mergedAttempts = Array.from(attemptsMap.values())
    .sort((a, b) => (b.submitted_at || "").localeCompare(a.submitted_at || ""))
    .slice(0, 100);

  const localSelected = Array.isArray(local.selected_exam_ids) ? local.selected_exam_ids : [];
  const remoteSelected = Array.isArray(remote.selected_exam_ids) ? remote.selected_exam_ids : [];
  const selectedExams =
    Date.parse(local.updated_at) >= Date.parse(remote.updated_at) ? localSelected : remoteSelected;

  return {
    version: 1,
    user_id: remote.user_id !== "local-anonymous" ? remote.user_id : local.user_id,
    updated_at: newerIso(local.updated_at, remote.updated_at),
    completed_lesson_ids: completedLessons,
    sm2_states: sm2States,
    topic_stats: topicStats,
    mock_attempts: mergedAttempts,
    selected_exam_ids: Array.from(new Set(selectedExams)),
  };
}
