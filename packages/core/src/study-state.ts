import type { Sm2CardState } from "./sm2.ts";

export type StudyLanguage = "bilingual" | "ml" | "en";

export type QuestionOptionMap = Record<"A" | "B" | "C" | "D", { en?: string; ml?: string }>;

export const MISTAKE_GRADUATION_STREAK = 2;
export const MASTERY_ACCURACY_THRESHOLD = 0.7;
export const MASTERY_MIN_ATTEMPTS = 3;
export const WEAK_ACCURACY_THRESHOLD = 0.6;
export const STRONG_ACCURACY_THRESHOLD = 0.8;

export const ERROR_LOG_MAX_ENTRIES = 500;
export const AUTO_CARDS_MAX_ENTRIES = 250;
export const BOOKMARKS_MAX_ENTRIES = 500;

export interface StudyProfile {
  exam_id: string;
  exam_date: string; // YYYY-MM-DD
  hours_per_day: number;
  language: StudyLanguage;
  onboarded: boolean;
  updated_at: string;
}

export interface TopicStat {
  topic_id: string;
  lesson_id: string;
  module_id: string;
  correct: number;
  wrong: number;
  attempts: number;
  last_seen: string;
}

export interface ErrorLogEntry {
  question_id: string;
  lesson_id: string;
  topic_id: string;
  module_id: string;
  source_label?: string;
  stem_en: string;
  stem_ml: string;
  options?: QuestionOptionMap;
  chosen_option: string;
  correct_option: string;
  correct_text_en: string;
  correct_text_ml: string;
  explanation_en: string;
  explanation_ml: string;
  citation_ids?: string[];
  consecutive_correct?: number;
  graduated?: boolean;
  graduated_at?: string;
  wrong_count?: number;
  created_at: string;
  updated_at?: string;
}

export interface BookmarkedQuestion {
  question_id: string;
  lesson_id: string;
  topic_id: string;
  module_id: string;
  source_label?: string;
  stem_en: string;
  stem_ml: string;
  options?: QuestionOptionMap;
  correct_option: string;
  correct_text_en: string;
  correct_text_ml: string;
  explanation_en: string;
  explanation_ml: string;
  citation_ids?: string[];
  note?: string;
  created_at: string;
  updated_at?: string;
}

export interface AutoReviewCard {
  card_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  front: { en: string; ml: string };
  back: { en: string; ml: string };
  citation_ids: string[];
  created_at: string;
  source: "error-log";
}

export interface LessonRevisit {
  lesson_id: string;
  topic_id: string;
  module_id: string;
  wrong_count: number;
  last_wrong_at: string;
  cleared: boolean;
}

export interface DailyActivity {
  questions_answered: number;
  correct: number;
  wrong: number;
  cards_reviewed: number;
  lessons_revisited: number;
}

export interface StudySm2Snapshot {
  version?: number;
  sm2_states: Record<string, Sm2CardState>;
  updated_at?: string;
}

export interface StudyEngineState {
  version: 1;
  profile: StudyProfile;
  topic_stats: Record<string, TopicStat>;
  error_log: ErrorLogEntry[];
  bookmarks: BookmarkedQuestion[];
  auto_cards: AutoReviewCard[];
  lesson_revisits: Record<string, LessonRevisit>;
  daily_log: Record<string, DailyActivity>;
  sm2_snapshot?: StudySm2Snapshot;
  selected_exams?: string[];
  mains_rubric?: Record<string, unknown>;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function safeTimestamp(val: unknown): string {
  return typeof val === "string" ? val : "";
}

function errorEntryTimestamp(entry: ErrorLogEntry): string {
  const candidates = [entry.updated_at, entry.graduated_at, entry.created_at]
    .map(safeTimestamp)
    .filter(Boolean);
  if (candidates.length === 0) return "";
  return candidates.sort().at(-1) ?? "";
}

function mergeErrorEntries(a: ErrorLogEntry, b: ErrorLogEntry): ErrorLogEntry {
  const tsA = errorEntryTimestamp(a);
  const tsB = errorEntryTimestamp(b);
  const bNewer = tsB > tsA;
  const newer = bNewer ? b : a;
  const older = bNewer ? a : b;

  const sameTime = tsA === tsB;
  const graduated = sameTime ? Boolean(a.graduated || b.graduated) : Boolean(newer.graduated);
  const graduatedAt = graduated
    ? newer.graduated_at ?? older.graduated_at ?? (tsB >= tsA ? tsB : tsA)
    : undefined;

  const consecutiveCorrect = sameTime
    ? Math.max(a.consecutive_correct ?? 0, b.consecutive_correct ?? 0)
    : (newer.consecutive_correct ?? 0);

  return {
    ...older,
    ...newer,
    options: newer.options ?? older.options,
    source_label: newer.source_label ?? older.source_label,
    citation_ids: newer.citation_ids ?? older.citation_ids,
    wrong_count: Math.max(a.wrong_count ?? 1, b.wrong_count ?? 1),
    consecutive_correct: consecutiveCorrect,
    graduated,
    ...(graduatedAt ? { graduated_at: graduatedAt } : { graduated_at: undefined }),
    created_at:
      a.created_at && b.created_at
        ? a.created_at <= b.created_at
          ? a.created_at
          : b.created_at
        : newer.created_at || older.created_at,
    updated_at: tsB > tsA ? tsB : tsA,
  };
}

function mergeBookmarkEntries(a: BookmarkedQuestion, b: BookmarkedQuestion): BookmarkedQuestion {
  const tsA = safeTimestamp(a.updated_at ?? a.created_at);
  const tsB = safeTimestamp(b.updated_at ?? b.created_at);
  const newer = tsB >= tsA ? b : a;
  const older = tsB >= tsA ? a : b;
  const mergedNote = newer.note !== undefined ? newer.note : older.note;
  return {
    ...older,
    ...newer,
    options: newer.options ?? older.options,
    source_label: newer.source_label ?? older.source_label,
    citation_ids: newer.citation_ids ?? older.citation_ids,
    ...(mergedNote !== undefined ? { note: mergedNote } : {}),
  };
}

function mergeSm2Snapshots(
  existing?: StudySm2Snapshot,
  incoming?: StudySm2Snapshot,
): StudySm2Snapshot | undefined {
  const aStates = isPlainRecord(existing?.sm2_states) ? existing.sm2_states : {};
  const bStates = isPlainRecord(incoming?.sm2_states) ? incoming.sm2_states : {};
  const keys = new Set([...Object.keys(aStates), ...Object.keys(bStates)]);
  if (keys.size === 0 && !existing && !incoming) return undefined;

  const merged: Record<string, Sm2CardState> = {};
  for (const cardId of keys) {
    const a = aStates[cardId];
    const b = bStates[cardId];
    if (!a) {
      if (b) merged[cardId] = b;
      continue;
    }
    if (!b) {
      merged[cardId] = a;
      continue;
    }
    const aMs = Date.parse(a.last_reviewed_at ?? a.due_at ?? "");
    const bMs = Date.parse(b.last_reviewed_at ?? b.due_at ?? "");
    const validA = Number.isNaN(aMs) ? 0 : aMs;
    const validB = Number.isNaN(bMs) ? 0 : bMs;
    merged[cardId] =
      validB > validA || (validB === validA && (b.repetitions ?? 0) >= (a.repetitions ?? 0))
        ? b
        : a;
  }

  const tsA = safeTimestamp(existing?.updated_at);
  const tsB = safeTimestamp(incoming?.updated_at);
  return {
    version: 1,
    sm2_states: merged,
    updated_at: tsB >= tsA ? (tsB || new Date().toISOString()) : tsA,
  };
}

export function sanitizeStudyEngineState(raw: unknown): StudyEngineState | null {
  if (!isPlainRecord(raw) || raw.version !== 1 || !isPlainRecord(raw.profile)) {
    return null;
  }
  const p = raw.profile;
  const lang: StudyLanguage =
    p.language === "ml" || p.language === "en" || p.language === "bilingual"
      ? p.language
      : "bilingual";

  const topicStats: Record<string, TopicStat> = {};
  if (isPlainRecord(raw.topic_stats)) {
    for (const [tid, v] of Object.entries(raw.topic_stats)) {
      if (!isPlainRecord(v)) continue;
      topicStats[tid] = {
        topic_id: typeof v.topic_id === "string" ? v.topic_id : tid,
        lesson_id: typeof v.lesson_id === "string" ? v.lesson_id : "",
        module_id: typeof v.module_id === "string" ? v.module_id : "",
        correct: typeof v.correct === "number" && Number.isFinite(v.correct) ? v.correct : 0,
        wrong: typeof v.wrong === "number" && Number.isFinite(v.wrong) ? v.wrong : 0,
        attempts: typeof v.attempts === "number" && Number.isFinite(v.attempts) ? v.attempts : 0,
        last_seen: safeTimestamp(v.last_seen),
      };
    }
  }

  const errorLog: ErrorLogEntry[] = Array.isArray(raw.error_log)
    ? raw.error_log
        .filter((e): e is ErrorLogEntry => isPlainRecord(e) && typeof e.question_id === "string")
        .slice(0, ERROR_LOG_MAX_ENTRIES)
    : [];

  const bookmarks: BookmarkedQuestion[] = Array.isArray(raw.bookmarks)
    ? raw.bookmarks
        .filter(
          (b): b is BookmarkedQuestion => isPlainRecord(b) && typeof b.question_id === "string",
        )
        .slice(0, BOOKMARKS_MAX_ENTRIES)
    : [];

  const autoCards: AutoReviewCard[] = Array.isArray(raw.auto_cards)
    ? raw.auto_cards
        .filter((c): c is AutoReviewCard => isPlainRecord(c) && typeof c.card_id === "string")
        .slice(0, AUTO_CARDS_MAX_ENTRIES)
    : [];

  const lessonRevisits: Record<string, LessonRevisit> = {};
  if (isPlainRecord(raw.lesson_revisits)) {
    for (const [lid, v] of Object.entries(raw.lesson_revisits)) {
      if (!isPlainRecord(v)) continue;
      lessonRevisits[lid] = {
        lesson_id: typeof v.lesson_id === "string" ? v.lesson_id : lid,
        topic_id: typeof v.topic_id === "string" ? v.topic_id : "",
        module_id: typeof v.module_id === "string" ? v.module_id : "",
        wrong_count: typeof v.wrong_count === "number" && Number.isFinite(v.wrong_count) ? v.wrong_count : 0,
        last_wrong_at: safeTimestamp(v.last_wrong_at),
        cleared: Boolean(v.cleared),
      };
    }
  }

  const dailyLog: Record<string, DailyActivity> = {};
  if (isPlainRecord(raw.daily_log)) {
    for (const [day, v] of Object.entries(raw.daily_log)) {
      if (!isPlainRecord(v)) continue;
      dailyLog[day] = {
        questions_answered:
          typeof v.questions_answered === "number" && Number.isFinite(v.questions_answered)
            ? v.questions_answered
            : 0,
        correct: typeof v.correct === "number" && Number.isFinite(v.correct) ? v.correct : 0,
        wrong: typeof v.wrong === "number" && Number.isFinite(v.wrong) ? v.wrong : 0,
        cards_reviewed:
          typeof v.cards_reviewed === "number" && Number.isFinite(v.cards_reviewed)
            ? v.cards_reviewed
            : 0,
        lessons_revisited:
          typeof v.lessons_revisited === "number" && Number.isFinite(v.lessons_revisited)
            ? v.lessons_revisited
            : 0,
      };
    }
  }

  const sm2Snapshot = isPlainRecord(raw.sm2_snapshot)
    ? ({
        version: 1,
        sm2_states: isPlainRecord(raw.sm2_snapshot.sm2_states)
          ? (raw.sm2_snapshot.sm2_states as Record<string, Sm2CardState>)
          : {},
        ...(typeof raw.sm2_snapshot.updated_at === "string"
          ? { updated_at: raw.sm2_snapshot.updated_at }
          : {}),
      } satisfies StudySm2Snapshot)
    : undefined;

  const selectedExams = Array.isArray(raw.selected_exams)
    ? raw.selected_exams.filter((x): x is string => typeof x === "string").slice(0, 24)
    : undefined;

  const mainsRubric = isPlainRecord(raw.mains_rubric) ? raw.mains_rubric : undefined;

  return {
    version: 1,
    profile: {
      exam_id: typeof p.exam_id === "string" && p.exam_id ? p.exam_id : "sslc-prelims-ldc",
      exam_date: typeof p.exam_date === "string" ? p.exam_date : "",
      hours_per_day:
        typeof p.hours_per_day === "number" && Number.isFinite(p.hours_per_day) ? p.hours_per_day : 2,
      language: lang,
      onboarded: Boolean(p.onboarded),
      updated_at: safeTimestamp(p.updated_at),
    },
    topic_stats: topicStats,
    error_log: errorLog,
    bookmarks,
    auto_cards: autoCards,
    lesson_revisits: lessonRevisits,
    daily_log: dailyLog,
    ...(sm2Snapshot ? { sm2_snapshot: sm2Snapshot } : {}),
    ...(selectedExams ? { selected_exams: selectedExams } : {}),
    ...(mainsRubric ? { mains_rubric: mainsRubric } : {}),
  };
}

/**
 * Reconciles two `StudyEngineState` snapshots without dropping bookmarks, SM-2 states,
 * Mistake Vault graduation status, or extra error_log items beyond 300.
 */
export function mergeStudyEngineStates(
  existing: StudyEngineState | null,
  incoming: StudyEngineState,
): StudyEngineState {
  if (!existing) {
    const graduatedQids = new Set(
      incoming.error_log.filter((e) => e.graduated).map((e) => `err:${e.question_id}`),
    );
    return {
      ...incoming,
      error_log: incoming.error_log.slice(0, ERROR_LOG_MAX_ENTRIES),
      bookmarks: incoming.bookmarks.slice(0, BOOKMARKS_MAX_ENTRIES),
      auto_cards: incoming.auto_cards
        .filter((c) => !graduatedQids.has(c.card_id))
        .slice(0, AUTO_CARDS_MAX_ENTRIES),
    };
  }

  const newerProfile =
    safeTimestamp(incoming.profile.updated_at) >= safeTimestamp(existing.profile.updated_at)
      ? incoming.profile
      : existing.profile;

  const topic_stats: Record<string, TopicStat> = { ...existing.topic_stats };
  for (const [tid, inc] of Object.entries(incoming.topic_stats ?? {})) {
    const cur = topic_stats[tid];
    if (
      !cur ||
      inc.attempts > cur.attempts ||
      (inc.attempts === cur.attempts && safeTimestamp(inc.last_seen) >= safeTimestamp(cur.last_seen))
    ) {
      topic_stats[tid] = inc;
    }
  }

  const errMap = new Map<string, ErrorLogEntry>();
  for (const e of [...(existing.error_log ?? []), ...(incoming.error_log ?? [])]) {
    const prev = errMap.get(e.question_id);
    errMap.set(e.question_id, prev ? mergeErrorEntries(prev, e) : e);
  }
  const error_log = Array.from(errMap.values())
    .sort((a, b) => errorEntryTimestamp(b).localeCompare(errorEntryTimestamp(a)))
    .slice(0, ERROR_LOG_MAX_ENTRIES);

  const graduatedCardIds = new Set(
    error_log.filter((e) => e.graduated).map((e) => `err:${e.question_id}`),
  );

  const bookmarkMap = new Map<string, BookmarkedQuestion>();
  for (const b of [...(existing.bookmarks ?? []), ...(incoming.bookmarks ?? [])]) {
    const prev = bookmarkMap.get(b.question_id);
    bookmarkMap.set(b.question_id, prev ? mergeBookmarkEntries(prev, b) : b);
  }
  const bookmarks = Array.from(bookmarkMap.values())
    .sort((a, b) =>
      safeTimestamp(b.updated_at ?? b.created_at).localeCompare(
        safeTimestamp(a.updated_at ?? a.created_at),
      ),
    )
    .slice(0, BOOKMARKS_MAX_ENTRIES);

  const cardMap = new Map<string, AutoReviewCard>();
  for (const c of [...(incoming.auto_cards ?? []), ...(existing.auto_cards ?? [])]) {
    if (graduatedCardIds.has(c.card_id)) continue;
    const prev = cardMap.get(c.card_id);
    if (!prev || safeTimestamp(c.created_at) > safeTimestamp(prev.created_at)) {
      cardMap.set(c.card_id, c);
    }
  }
  const auto_cards = Array.from(cardMap.values())
    .sort((a, b) => safeTimestamp(b.created_at).localeCompare(safeTimestamp(a.created_at)))
    .slice(0, AUTO_CARDS_MAX_ENTRIES);

  const lesson_revisits: Record<string, LessonRevisit> = { ...existing.lesson_revisits };
  for (const [lid, inc] of Object.entries(incoming.lesson_revisits ?? {})) {
    const cur = lesson_revisits[lid];
    if (!cur) {
      lesson_revisits[lid] = inc;
      continue;
    }
    const tsCur = safeTimestamp(cur.last_wrong_at);
    const tsInc = safeTimestamp(inc.last_wrong_at);
    if (tsInc > tsCur) {
      lesson_revisits[lid] = inc;
    } else if (tsInc === tsCur) {
      lesson_revisits[lid] = {
        ...cur,
        ...inc,
        wrong_count: Math.max(cur.wrong_count, inc.wrong_count),
        cleared: Boolean(cur.cleared || inc.cleared),
      };
    }
  }

  const daily_log: Record<string, DailyActivity> = { ...existing.daily_log };
  for (const [day, inc] of Object.entries(incoming.daily_log ?? {})) {
    const cur = daily_log[day];
    if (!cur) {
      daily_log[day] = inc;
    } else {
      daily_log[day] = {
        questions_answered: Math.max(cur.questions_answered, inc.questions_answered),
        correct: Math.max(cur.correct, inc.correct),
        wrong: Math.max(cur.wrong, inc.wrong),
        cards_reviewed: Math.max(cur.cards_reviewed, inc.cards_reviewed),
        lessons_revisited: Math.max(cur.lessons_revisited, inc.lessons_revisited),
      };
    }
  }

  const sm2_snapshot = mergeSm2Snapshots(existing.sm2_snapshot, incoming.sm2_snapshot);
  const selected_exams =
    safeTimestamp(incoming.profile.updated_at) >= safeTimestamp(existing.profile.updated_at)
      ? incoming.selected_exams ?? existing.selected_exams
      : existing.selected_exams ?? incoming.selected_exams;
  const mains_rubric =
    existing.mains_rubric || incoming.mains_rubric
      ? { ...(existing.mains_rubric ?? {}), ...(incoming.mains_rubric ?? {}) }
      : undefined;

  return {
    version: 1,
    profile: newerProfile,
    topic_stats,
    error_log,
    bookmarks,
    auto_cards,
    lesson_revisits,
    daily_log,
    ...(sm2_snapshot ? { sm2_snapshot } : {}),
    ...(selected_exams ? { selected_exams } : {}),
    ...(mains_rubric ? { mains_rubric } : {}),
  };
}
