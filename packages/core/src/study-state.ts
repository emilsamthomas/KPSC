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

export type CandidateQuotaCategory =
  | "general"
  | "obc"
  | "sc_st"
  | "ex_servicemen"
  | "differently_abled";

export type CandidateEducation = "sslc" | "plus_two" | "diploma_iti" | "degree" | "pg";

export type CandidateGender = "male" | "female" | "prefer_not_to_say";

export type TargetExamsMode = "auto_eligible" | "custom";

export interface CandidateProfile {
  date_of_birth: string | null; // YYYY-MM-DD
  quota_category: CandidateQuotaCategory;
  highest_education: CandidateEducation;
  special_credentials: string[];
  gender: CandidateGender;
  target_exams: string[];
  target_exams_mode?: TargetExamsMode;
  updated_at: string;
}

export interface AlertPreferences {
  deadline_7d: boolean;
  deadline_3d: boolean;
  deadline_1d: boolean;
  new_eligible_posts: boolean;
  expected_cycles: boolean;
  readiness_nudges: boolean;
  browser_notifications: boolean;
  email_digest?: string | null;
  updated_at?: string;
}

export interface ReadinessMockAttempt {
  exam_id: string;
  completed_at: string;
  total_questions: number;
  attempted: number;
  correct: number;
  wrong: number;
  net_score: number;
  max_score: number;
  elapsed_seconds: number;
  duration_seconds: number;
}

export function createDefaultCandidateProfile(): CandidateProfile {
  return {
    date_of_birth: null,
    quota_category: "general",
    highest_education: "degree",
    special_credentials: [],
    gender: "prefer_not_to_say",
    target_exams: ["degree-prelims", "secretariat-assistant-mains", "sslc-prelims-ldc"],
    target_exams_mode: "auto_eligible",
    updated_at: "",
  };
}

export function createDefaultAlertPreferences(): AlertPreferences {
  return {
    deadline_7d: true,
    deadline_3d: true,
    deadline_1d: true,
    new_eligible_posts: true,
    expected_cycles: true,
    readiness_nudges: true,
    browser_notifications: false,
    email_digest: null,
    updated_at: "",
  };
}

export type AppliedCalendarStatus = "applied" | "otr_confirmed" | "none";

export interface AppliedCalendarEntryRecord {
  status: AppliedCalendarStatus;
  updated_at: string;
}

export interface StudyStreakSummary {
  current_streak: number;
  best_streak: number;
  today_done: boolean;
  today_capsule_done: boolean;
  today_questions: number;
  today_cards: number;
}

function isoDateShift(isoDay: string, deltaDays: number): string {
  const [y = 2026, m = 1, d = 1] = isoDay.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function computeStudyStreak(
  dailyLog: Record<string, DailyActivity> | undefined,
  capsuleDates: string[] | undefined,
  todayIso: string = new Date().toISOString().slice(0, 10),
): StudyStreakSummary {
  const log = dailyLog ?? {};
  const capsuleSet = new Set(capsuleDates ?? []);
  const activeDays = new Set<string>();
  for (const [day, act] of Object.entries(log)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !act) continue;
    if (act.questions_answered > 0 || act.cards_reviewed > 0 || act.lessons_revisited > 0) {
      activeDays.add(day);
    }
  }
  for (const day of capsuleSet) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) activeDays.add(day);
  }

  const todayAct = log[todayIso];
  const todayQuestions = todayAct?.questions_answered ?? 0;
  const todayCards = todayAct?.cards_reviewed ?? 0;
  const todayDone = activeDays.has(todayIso);
  const todayCapsuleDone = capsuleSet.has(todayIso);

  let currentStreak = 0;
  let cursor = todayDone ? todayIso : isoDateShift(todayIso, -1);
  while (activeDays.has(cursor)) {
    currentStreak += 1;
    cursor = isoDateShift(cursor, -1);
  }

  const sortedDays = Array.from(activeDays).sort();
  let bestStreak = currentStreak;
  let run = 0;
  let prevDay: string | null = null;
  for (const day of sortedDays) {
    if (prevDay && isoDateShift(prevDay, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevDay = day;
  }

  return {
    current_streak: currentStreak,
    best_streak: bestStreak,
    today_done: todayDone,
    today_capsule_done: todayCapsuleDone,
    today_questions: todayQuestions,
    today_cards: todayCards,
  };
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
  candidate_profile?: CandidateProfile;
  alert_preferences?: AlertPreferences;
  dismissed_alert_ids?: string[];
  mock_attempts?: ReadinessMockAttempt[];
  applied_calendar_entries?: Record<string, AppliedCalendarEntryRecord>;
  daily_capsule_completed_dates?: string[];
  thulasi_sync_bundle?: ThulasiSyncBundle;
}

export interface ThulasiSyncBundle {
  synced_at: string;
  years_synced?: string[];
  applications: Array<Record<string, unknown>>;
  marks?: Array<Record<string, unknown>>;
  education?: Array<Record<string, unknown>>;
  experience?: Array<Record<string, unknown>>;
  physique?: Record<string, string>;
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
    ? Array.from(new Set(raw.selected_exams.filter((x): x is string => typeof x === "string"))).slice(0, 30)
    : undefined;

  const mainsRubric = isPlainRecord(raw.mains_rubric) ? raw.mains_rubric : undefined;

  const candidateProfile: CandidateProfile | undefined = isPlainRecord(raw.candidate_profile)
    ? (() => {
        const cp = raw.candidate_profile;
        const validQuotas: CandidateQuotaCategory[] = [
          "general",
          "obc",
          "sc_st",
          "ex_servicemen",
          "differently_abled",
        ];
        const validEd: CandidateEducation[] = ["sslc", "plus_two", "diploma_iti", "degree", "pg"];
        const validGen: CandidateGender[] = ["male", "female", "prefer_not_to_say"];
        const dob =
          typeof cp.date_of_birth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(cp.date_of_birth)
            ? cp.date_of_birth
            : null;
        return {
          date_of_birth: dob,
          quota_category: validQuotas.includes(cp.quota_category as CandidateQuotaCategory)
            ? (cp.quota_category as CandidateQuotaCategory)
            : "general",
          highest_education: validEd.includes(cp.highest_education as CandidateEducation)
            ? (cp.highest_education as CandidateEducation)
            : "degree",
          special_credentials: Array.isArray(cp.special_credentials)
            ? cp.special_credentials.filter((x): x is string => typeof x === "string").slice(0, 30)
            : [],
          gender: validGen.includes(cp.gender as CandidateGender)
            ? (cp.gender as CandidateGender)
            : "prefer_not_to_say",
          target_exams: Array.isArray(cp.target_exams)
            ? Array.from(new Set(cp.target_exams.filter((x): x is string => typeof x === "string"))).slice(0, 30)
            : ["degree-prelims", "secretariat-assistant-mains", "sslc-prelims-ldc"],
          target_exams_mode:
            cp.target_exams_mode === "custom" ? "custom" : "auto_eligible",
          updated_at: safeTimestamp(cp.updated_at),
        };
      })()
    : undefined;

  const alertPreferences: AlertPreferences | undefined = isPlainRecord(raw.alert_preferences)
    ? {
        deadline_7d: raw.alert_preferences.deadline_7d !== false,
        deadline_3d: raw.alert_preferences.deadline_3d !== false,
        deadline_1d: raw.alert_preferences.deadline_1d !== false,
        new_eligible_posts: raw.alert_preferences.new_eligible_posts !== false,
        expected_cycles: raw.alert_preferences.expected_cycles !== false,
        readiness_nudges: raw.alert_preferences.readiness_nudges !== false,
        browser_notifications: Boolean(raw.alert_preferences.browser_notifications),
        email_digest:
          typeof raw.alert_preferences.email_digest === "string" &&
          raw.alert_preferences.email_digest.includes("@")
            ? raw.alert_preferences.email_digest.trim().slice(0, 120)
            : null,
        updated_at: safeTimestamp(raw.alert_preferences.updated_at),
      }
    : undefined;

  const dismissedAlertIds = Array.isArray(raw.dismissed_alert_ids)
    ? raw.dismissed_alert_ids.filter((x): x is string => typeof x === "string").slice(0, 200)
    : undefined;

  const mockAttempts: ReadinessMockAttempt[] | undefined = Array.isArray(raw.mock_attempts)
    ? raw.mock_attempts
        .filter((x): x is ReadinessMockAttempt => isPlainRecord(x) && typeof x.exam_id === "string" && typeof x.completed_at === "string")
        .slice(0, 100)
    : undefined;

  let appliedCalendarEntries: Record<string, AppliedCalendarEntryRecord> | undefined;
  if (isPlainRecord(raw.applied_calendar_entries)) {
    const cleaned: Record<string, AppliedCalendarEntryRecord> = {};
    for (const [entryId, val] of Object.entries(raw.applied_calendar_entries).slice(0, 200)) {
      if (!entryId || !isPlainRecord(val)) continue;
      if (val.status === "applied" || val.status === "otr_confirmed" || val.status === "none") {
        cleaned[entryId] = {
          status: val.status,
          updated_at: safeTimestamp(val.updated_at),
        };
      }
    }
    if (Object.keys(cleaned).length > 0) {
      appliedCalendarEntries = cleaned;
    }
  }

  const dailyCapsuleCompletedDates = Array.isArray(raw.daily_capsule_completed_dates)
    ? Array.from(
        new Set(
          raw.daily_capsule_completed_dates.filter(
            (x): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x),
          ),
        ),
      )
        .sort()
        .slice(-365)
    : undefined;

  let thulasiSyncBundle: ThulasiSyncBundle | undefined;
  if (isPlainRecord(raw.thulasi_sync_bundle) && Array.isArray(raw.thulasi_sync_bundle.applications)) {
    const b = raw.thulasi_sync_bundle;
    const safePhys: Record<string, string> = {};
    if (isPlainRecord(b.physique)) {
      const allowedKeys = new Set([
        "Native District",
        "Residing District",
        "Height (in cms)",
        "Chest cms (Before Expansion)",
        "Chest cms (After Expansion)",
        "Vision",
      ]);
      for (const [pk, pv] of Object.entries(b.physique)) {
        if (allowedKeys.has(pk) && typeof pv === "string" && pv.trim().length > 0 && pv.length <= 80) {
          safePhys[pk] = pv.trim();
        }
      }
    }
    thulasiSyncBundle = {
      synced_at: safeTimestamp(b.synced_at) || new Date().toISOString(),
      years_synced: Array.isArray(b.years_synced)
        ? b.years_synced.filter((y): y is string => typeof y === "string" && /^20\d{2}$/.test(y)).slice(0, 15)
        : undefined,
      applications: Array.isArray(b.applications)
        ? b.applications.filter((x): x is Record<string, unknown> => isPlainRecord(x)).slice(0, 150)
        : [],
      marks: Array.isArray(b.marks)
        ? b.marks.filter((x): x is Record<string, unknown> => isPlainRecord(x)).slice(0, 50)
        : undefined,
      education: Array.isArray(b.education)
        ? b.education.filter((x): x is Record<string, unknown> => isPlainRecord(x)).slice(0, 20)
        : undefined,
      experience: Array.isArray(b.experience)
        ? b.experience.filter((x): x is Record<string, unknown> => isPlainRecord(x)).slice(0, 20)
        : undefined,
      ...(Object.keys(safePhys).length > 0 ? { physique: safePhys } : {}),
    };
  }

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
    ...(candidateProfile ? { candidate_profile: candidateProfile } : {}),
    ...(alertPreferences ? { alert_preferences: alertPreferences } : {}),
    ...(dismissedAlertIds ? { dismissed_alert_ids: dismissedAlertIds } : {}),
    ...(mockAttempts ? { mock_attempts: mockAttempts } : {}),
    ...(appliedCalendarEntries ? { applied_calendar_entries: appliedCalendarEntries } : {}),
    ...(dailyCapsuleCompletedDates && dailyCapsuleCompletedDates.length > 0
      ? { daily_capsule_completed_dates: dailyCapsuleCompletedDates }
      : {}),
    ...(thulasiSyncBundle ? { thulasi_sync_bundle: thulasiSyncBundle } : {}),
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

  const candidate_profile =
    incoming.candidate_profile && existing.candidate_profile
      ? safeTimestamp(incoming.candidate_profile.updated_at) >=
        safeTimestamp(existing.candidate_profile.updated_at)
        ? incoming.candidate_profile
        : existing.candidate_profile
      : incoming.candidate_profile ?? existing.candidate_profile;

  const alert_preferences =
    incoming.alert_preferences && existing.alert_preferences
      ? safeTimestamp(incoming.alert_preferences.updated_at) >=
        safeTimestamp(existing.alert_preferences.updated_at)
        ? incoming.alert_preferences
        : existing.alert_preferences
      : incoming.alert_preferences ?? existing.alert_preferences;

  const dismissedSet = new Set([
    ...(existing.dismissed_alert_ids ?? []),
    ...(incoming.dismissed_alert_ids ?? []),
  ]);
  const dismissed_alert_ids =
    dismissedSet.size > 0 ? Array.from(dismissedSet).slice(-200) : undefined;

  const mockMap = new Map<string, ReadinessMockAttempt>();
  for (const m of [...(existing.mock_attempts ?? []), ...(incoming.mock_attempts ?? [])]) {
    mockMap.set(`${m.exam_id}::${m.completed_at}`, m);
  }
  const mock_attempts =
    mockMap.size > 0
      ? Array.from(mockMap.values())
          .sort((a, b) => safeTimestamp(b.completed_at).localeCompare(safeTimestamp(a.completed_at)))
          .slice(0, 100)
      : undefined;

  const mergedApplied: Record<string, AppliedCalendarEntryRecord> = {
    ...(existing.applied_calendar_entries ?? {}),
  };
  for (const [entryId, inc] of Object.entries(incoming.applied_calendar_entries ?? {})) {
    const cur = mergedApplied[entryId];
    if (!cur || safeTimestamp(inc.updated_at) >= safeTimestamp(cur.updated_at)) {
      mergedApplied[entryId] = inc;
    }
  }
  const applied_calendar_entries =
    Object.keys(mergedApplied).length > 0 ? mergedApplied : undefined;

  const capsuleDatesSet = new Set([
    ...(existing.daily_capsule_completed_dates ?? []),
    ...(incoming.daily_capsule_completed_dates ?? []),
  ]);
  const daily_capsule_completed_dates =
    capsuleDatesSet.size > 0 ? Array.from(capsuleDatesSet).sort().slice(-365) : undefined;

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
    ...(candidate_profile ? { candidate_profile } : {}),
    ...(alert_preferences ? { alert_preferences } : {}),
    ...(dismissed_alert_ids ? { dismissed_alert_ids } : {}),
    ...(mock_attempts ? { mock_attempts } : {}),
    ...(applied_calendar_entries ? { applied_calendar_entries } : {}),
    ...(daily_capsule_completed_dates ? { daily_capsule_completed_dates } : {}),
    ...(() => {
      const a = existing.thulasi_sync_bundle;
      const b = incoming.thulasi_sync_bundle;
      if (!a && !b) return {};
      if (a && !b) return { thulasi_sync_bundle: a };
      if (!a && b) return { thulasi_sync_bundle: b };
      return {
        thulasi_sync_bundle: safeTimestamp(b!.synced_at) >= safeTimestamp(a!.synced_at) ? b! : a!,
      };
    })(),
  };
}
