import {
  AUTO_CARDS_MAX_ENTRIES,
  BOOKMARKS_MAX_ENTRIES,
  ERROR_LOG_MAX_ENTRIES,
  MASTERY_ACCURACY_THRESHOLD,
  MASTERY_MIN_ATTEMPTS,
  MISTAKE_GRADUATION_STREAK,
  mergeStudyEngineStates,
  type AutoReviewCard,
  type BookmarkedQuestion,
  type DailyActivity,
  type ErrorLogEntry,
  type LessonRevisit,
  type QuestionOptionMap,
  type StudyEngineState,
  type StudyLanguage,
  type StudyProfile,
  type TopicStat,
} from "@kpsc/core/study-state";

export {
  MASTERY_ACCURACY_THRESHOLD,
  MASTERY_MIN_ATTEMPTS,
  MISTAKE_GRADUATION_STREAK,
  type AutoReviewCard,
  type BookmarkedQuestion,
  type DailyActivity,
  type ErrorLogEntry,
  type LessonRevisit,
  type QuestionOptionMap,
  type StudyEngineState,
  type StudyLanguage,
  type StudyProfile,
  type TopicStat,
};

export const STUDY_STORAGE_KEY = "kpsc_study_engine_v1";

export function todayDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function defaultExamDateStr(): string {
  const d = new Date(Date.now() + 90 * 86400_000);
  return todayDateStr(d);
}

export function createDefaultStudyState(): StudyEngineState {
  return {
    version: 1,
    profile: {
      exam_id: "sslc-prelims-ldc",
      exam_date: defaultExamDateStr(),
      hours_per_day: 2,
      language: "bilingual",
      onboarded: false,
      updated_at: new Date().toISOString(),
    },
    topic_stats: {},
    error_log: [],
    bookmarks: [],
    auto_cards: [],
    lesson_revisits: {},
    daily_log: {},
  };
}

function getBrowserStorage(): { getItem(k: string): string | null; setItem(k: string, v: string): void } | null {
  const g = globalThis as unknown as {
    localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  };
  return g.localStorage ?? null;
}

export function loadStudyState(): StudyEngineState {
  const storage = getBrowserStorage();
  if (!storage) return createDefaultStudyState();
  try {
    const raw = storage.getItem(STUDY_STORAGE_KEY);
    if (!raw) return createDefaultStudyState();
    const parsed = JSON.parse(raw) as Partial<StudyEngineState>;
    const base = createDefaultStudyState();
    return {
      version: 1,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      topic_stats: parsed.topic_stats ?? {},
      error_log: Array.isArray(parsed.error_log) ? parsed.error_log : [],
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      auto_cards: Array.isArray(parsed.auto_cards) ? parsed.auto_cards : [],
      lesson_revisits: parsed.lesson_revisits ?? {},
      daily_log: parsed.daily_log ?? {},
      ...(parsed.sm2_snapshot ? { sm2_snapshot: parsed.sm2_snapshot } : {}),
      ...(Array.isArray(parsed.selected_exams) ? { selected_exams: parsed.selected_exams } : {}),
      ...(parsed.mains_rubric ? { mains_rubric: parsed.mains_rubric } : {}),
      ...(parsed.candidate_profile ? { candidate_profile: parsed.candidate_profile } : {}),
      ...(parsed.alert_preferences ? { alert_preferences: parsed.alert_preferences } : {}),
      ...(Array.isArray(parsed.dismissed_alert_ids) ? { dismissed_alert_ids: parsed.dismissed_alert_ids } : {}),
      ...(Array.isArray(parsed.mock_attempts) ? { mock_attempts: parsed.mock_attempts } : {}),
      ...(parsed.applied_calendar_entries && typeof parsed.applied_calendar_entries === "object"
        ? { applied_calendar_entries: parsed.applied_calendar_entries }
        : {}),
      ...(Array.isArray(parsed.daily_capsule_completed_dates)
        ? { daily_capsule_completed_dates: parsed.daily_capsule_completed_dates }
        : {}),
    };
  } catch {
    return createDefaultStudyState();
  }
}

export function saveStudyState(state: StudyEngineState): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(STUDY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors gracefully
  }
}

export interface RecordAttemptInput {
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
}

function applyAttemptToState(state: StudyEngineState, input: RecordAttemptInput, nowIso: string, day: string): void {
  const isCorrect = input.chosen_option === input.correct_option;

  const prevTopic = state.topic_stats[input.topic_id] ?? {
    topic_id: input.topic_id,
    lesson_id: input.lesson_id,
    module_id: input.module_id,
    correct: 0,
    wrong: 0,
    attempts: 0,
    last_seen: nowIso,
  };
  const nextTopic: TopicStat = {
    ...prevTopic,
    lesson_id: input.lesson_id || prevTopic.lesson_id,
    module_id: input.module_id || prevTopic.module_id,
    correct: prevTopic.correct + (isCorrect ? 1 : 0),
    wrong: prevTopic.wrong + (isCorrect ? 0 : 1),
    attempts: prevTopic.attempts + 1,
    last_seen: nowIso,
  };
  state.topic_stats[input.topic_id] = nextTopic;

  const prevDay = state.daily_log[day] ?? {
    questions_answered: 0,
    correct: 0,
    wrong: 0,
    cards_reviewed: 0,
    lessons_revisited: 0,
  };
  state.daily_log[day] = {
    ...prevDay,
    questions_answered: prevDay.questions_answered + 1,
    correct: prevDay.correct + (isCorrect ? 1 : 0),
    wrong: prevDay.wrong + (isCorrect ? 0 : 1),
  };

  if (!isCorrect) {
    const existingErr = state.error_log.find((e) => e.question_id === input.question_id);
    state.error_log = [
      {
        question_id: input.question_id,
        lesson_id: input.lesson_id,
        topic_id: input.topic_id,
        module_id: input.module_id,
        source_label: input.source_label ?? existingErr?.source_label,
        stem_en: input.stem_en,
        stem_ml: input.stem_ml,
        options: input.options ?? existingErr?.options,
        chosen_option: input.chosen_option,
        correct_option: input.correct_option,
        correct_text_en: input.correct_text_en,
        correct_text_ml: input.correct_text_ml,
        explanation_en: input.explanation_en,
        explanation_ml: input.explanation_ml,
        citation_ids: input.citation_ids ?? existingErr?.citation_ids,
        consecutive_correct: 0,
        graduated: false,
        graduated_at: undefined,
        wrong_count: (existingErr?.wrong_count ?? (existingErr ? 1 : 0)) + 1,
        created_at: existingErr?.created_at ?? nowIso,
        updated_at: nowIso,
      },
      ...state.error_log.filter((e) => e.question_id !== input.question_id),
    ].slice(0, ERROR_LOG_MAX_ENTRIES);

    const cardId = `err:${input.question_id}`;
    if (!state.auto_cards.some((c) => c.card_id === cardId)) {
      state.auto_cards = [
        {
          card_id: cardId,
          lesson_id: input.lesson_id,
          module_id: input.module_id,
          topic_id: input.topic_id,
          front: {
            en: `[Review Mistake] ${input.stem_en}`,
            ml: `[തെറ്റിയ ചോദ്യം] ${input.stem_ml || input.stem_en}`,
          },
          back: {
            en: `Answer: (${input.correct_option}) ${input.correct_text_en}. ${input.explanation_en}`.trim(),
            ml: `ഉത്തരം: (${input.correct_option}) ${input.correct_text_ml || input.correct_text_en}. ${input.explanation_ml || input.explanation_en}`.trim(),
          },
          citation_ids: input.citation_ids ?? [],
          created_at: nowIso,
          source: "error-log" as const,
        },
        ...state.auto_cards,
      ].slice(0, AUTO_CARDS_MAX_ENTRIES);
    }

    if (input.lesson_id) {
      const prevRev = state.lesson_revisits[input.lesson_id];
      state.lesson_revisits[input.lesson_id] = {
        lesson_id: input.lesson_id,
        topic_id: input.topic_id,
        module_id: input.module_id,
        wrong_count: (prevRev?.wrong_count ?? 0) + 1,
        last_wrong_at: nowIso,
        cleared: false,
      };
    }
  } else {
    let graduatedCardId: string | null = null;
    state.error_log = state.error_log.map((e) => {
      if (e.question_id !== input.question_id || e.graduated) return e;
      const nextStreak = (e.consecutive_correct ?? 0) + 1;
      const graduated = nextStreak >= MISTAKE_GRADUATION_STREAK;
      if (graduated) graduatedCardId = `err:${e.question_id}`;
      return {
        ...e,
        options: input.options ?? e.options,
        source_label: input.source_label ?? e.source_label,
        consecutive_correct: nextStreak,
        graduated,
        graduated_at: graduated ? nowIso : undefined,
        updated_at: nowIso,
      };
    });
    if (graduatedCardId) {
      state.auto_cards = state.auto_cards.filter((c) => c.card_id !== graduatedCardId);
    }

    if (
      input.lesson_id &&
      nextTopic.attempts >= MASTERY_MIN_ATTEMPTS &&
      nextTopic.correct / nextTopic.attempts >= MASTERY_ACCURACY_THRESHOLD
    ) {
      const rev = state.lesson_revisits[input.lesson_id];
      if (rev) rev.cleared = true;
    }
  }
}

export function recordQuestionAttempt(input: RecordAttemptInput): StudyEngineState {
  const state = loadStudyState();
  applyAttemptToState(state, input, new Date().toISOString(), todayDateStr());
  saveStudyState(state);
  return state;
}

export function recordQuestionAttemptsBatch(inputs: RecordAttemptInput[]): StudyEngineState {
  const state = loadStudyState();
  if (inputs.length === 0) return state;
  const nowIso = new Date().toISOString();
  const day = todayDateStr();
  for (const input of inputs) {
    applyAttemptToState(state, input, nowIso, day);
  }
  saveStudyState(state);
  return state;
}

export function recordMistakeDrillAttempt(
  questionId: string,
  chosenOption: string,
): { state: StudyEngineState; isCorrect: boolean; graduatedNow: boolean; streak: number } {
  const state = loadStudyState();
  const entry = state.error_log.find((e) => e.question_id === questionId);
  if (!entry) {
    return { state, isCorrect: false, graduatedNow: false, streak: 0 };
  }

  const nowIso = new Date().toISOString();
  const day = todayDateStr();
  const isCorrect = chosenOption === entry.correct_option;

  const prevTopic = state.topic_stats[entry.topic_id] ?? {
    topic_id: entry.topic_id,
    lesson_id: entry.lesson_id,
    module_id: entry.module_id,
    correct: 0,
    wrong: 0,
    attempts: 0,
    last_seen: nowIso,
  };
  state.topic_stats[entry.topic_id] = {
    ...prevTopic,
    correct: prevTopic.correct + (isCorrect ? 1 : 0),
    wrong: prevTopic.wrong + (isCorrect ? 0 : 1),
    attempts: prevTopic.attempts + 1,
    last_seen: nowIso,
  };

  const prevDay = state.daily_log[day] ?? {
    questions_answered: 0,
    correct: 0,
    wrong: 0,
    cards_reviewed: 0,
    lessons_revisited: 0,
  };
  state.daily_log[day] = {
    ...prevDay,
    questions_answered: prevDay.questions_answered + 1,
    correct: prevDay.correct + (isCorrect ? 1 : 0),
    wrong: prevDay.wrong + (isCorrect ? 0 : 1),
  };

  let nextStreak = 0;
  let graduatedNow = false;

  state.error_log = state.error_log.map((e) => {
    if (e.question_id !== questionId) return e;
    if (isCorrect) {
      nextStreak = (e.consecutive_correct ?? 0) + 1;
      const graduated = nextStreak >= MISTAKE_GRADUATION_STREAK;
      graduatedNow = !e.graduated && graduated;
      return {
        ...e,
        consecutive_correct: nextStreak,
        graduated,
        graduated_at: graduated ? (e.graduated_at ?? nowIso) : undefined,
        updated_at: nowIso,
      };
    }
    nextStreak = 0;
    return {
      ...e,
      chosen_option: chosenOption,
      consecutive_correct: 0,
      graduated: false,
      graduated_at: undefined,
      wrong_count: (e.wrong_count ?? 1) + 1,
      updated_at: nowIso,
    };
  });

  if (graduatedNow) {
    state.auto_cards = state.auto_cards.filter((c) => c.card_id !== `err:${questionId}`);
  }

  saveStudyState(state);
  return { state, isCorrect, graduatedNow, streak: nextStreak };
}

export function reopenGraduatedMistake(questionId: string): StudyEngineState {
  const state = loadStudyState();
  const nowIso = new Date().toISOString();
  state.error_log = state.error_log.map((e) =>
    e.question_id === questionId
      ? { ...e, consecutive_correct: 0, graduated: false, graduated_at: undefined, updated_at: nowIso }
      : e,
  );
  saveStudyState(state);
  return state;
}

export function removeMistakeEntry(questionId: string): StudyEngineState {
  const state = loadStudyState();
  state.error_log = state.error_log.filter((e) => e.question_id !== questionId);
  state.auto_cards = state.auto_cards.filter((c) => c.card_id !== `err:${questionId}`);
  saveStudyState(state);
  return state;
}

export function toggleBookmark(
  input: Omit<BookmarkedQuestion, "created_at">,
): { state: StudyEngineState; bookmarked: boolean } {
  const state = loadStudyState();
  const exists = state.bookmarks.some((b) => b.question_id === input.question_id);
  if (exists) {
    state.bookmarks = state.bookmarks.filter((b) => b.question_id !== input.question_id);
    saveStudyState(state);
    return { state, bookmarked: false };
  }
  const nowIso = new Date().toISOString();
  state.bookmarks = [
    {
      ...input,
      created_at: nowIso,
      updated_at: nowIso,
    },
    ...state.bookmarks,
  ].slice(0, BOOKMARKS_MAX_ENTRIES);
  saveStudyState(state);
  return { state, bookmarked: true };
}

export function isQuestionBookmarked(questionId: string, state?: StudyEngineState): boolean {
  const s = state ?? loadStudyState();
  return s.bookmarks.some((b) => b.question_id === questionId);
}

export function updateBookmarkNote(questionId: string, note: string): StudyEngineState {
  const state = loadStudyState();
  const nowIso = new Date().toISOString();
  state.bookmarks = state.bookmarks.map((b) =>
    b.question_id === questionId ? { ...b, note, updated_at: nowIso } : b,
  );
  saveStudyState(state);
  return state;
}

export function recordFlashcardReview(): StudyEngineState {
  const state = loadStudyState();
  const day = todayDateStr();
  const prevDay = state.daily_log[day] ?? {
    questions_answered: 0,
    correct: 0,
    wrong: 0,
    cards_reviewed: 0,
    lessons_revisited: 0,
  };
  state.daily_log[day] = {
    ...prevDay,
    cards_reviewed: prevDay.cards_reviewed + 1,
  };
  saveStudyState(state);
  return state;
}

export function markLessonRevisitCleared(lessonId: string): StudyEngineState {
  const state = loadStudyState();
  const day = todayDateStr();
  if (state.lesson_revisits[lessonId]) {
    state.lesson_revisits[lessonId].cleared = true;
  }
  const prevDay = state.daily_log[day] ?? {
    questions_answered: 0,
    correct: 0,
    wrong: 0,
    cards_reviewed: 0,
    lessons_revisited: 0,
  };
  state.daily_log[day] = {
    ...prevDay,
    lessons_revisited: prevDay.lessons_revisited + 1,
  };
  saveStudyState(state);
  return state;
}

export function computeDailyTargets(hoursPerDay: number): {
  questionsTarget: number;
  cardsTarget: number;
  lessonsTarget: number;
} {
  const hrs = Math.max(0.5, Math.min(12, hoursPerDay || 2));
  return {
    questionsTarget: Math.max(10, Math.round(hrs * 15)),
    cardsTarget: Math.max(10, Math.round(hrs * 12)),
    lessonsTarget: Math.max(1, Math.min(4, Math.round(hrs))),
  };
}

export function computeStreak(dailyLog: Record<string, DailyActivity>): number {
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 365; i++) {
    const key = todayDateStr(cursor);
    const act = dailyLog[key];
    const hasWork =
      Boolean(act) &&
      ((act?.questions_answered ?? 0) > 0 ||
        (act?.cards_reviewed ?? 0) > 0 ||
        (act?.lessons_revisited ?? 0) > 0);
    if (hasWork) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export interface PlannerLessonRef {
  lesson_id: string;
  topic_id: string;
  module_id: string;
  title_en: string;
  title_ml: string;
  minutes: number;
}

export interface HonestReadiness {
  readinessPct: number;
  masteredCount: number;
  weakCount: number;
  untestedCount: number;
  totalTopics: number;
  weakTopics: Array<{
    lesson: PlannerLessonRef;
    accuracyPct: number;
    attempts: number;
    wrongCount: number;
  }>;
}

export function computeHonestReadiness(
  examLessons: PlannerLessonRef[],
  state: StudyEngineState,
): HonestReadiness {
  let masteredCount = 0;
  let weakCount = 0;
  let untestedCount = 0;
  const weakTopics: HonestReadiness["weakTopics"] = [];

  for (const lesson of examLessons) {
    const stat = state.topic_stats[lesson.topic_id];
    if (!stat || stat.attempts === 0) {
      untestedCount++;
      continue;
    }
    const acc = stat.correct / stat.attempts;
    if (stat.attempts >= MASTERY_MIN_ATTEMPTS && acc >= MASTERY_ACCURACY_THRESHOLD) {
      masteredCount++;
    } else {
      weakCount++;
      weakTopics.push({
        lesson,
        accuracyPct: Math.round(acc * 100),
        attempts: stat.attempts,
        wrongCount: stat.wrong,
      });
    }
  }

  weakTopics.sort((a, b) => a.accuracyPct - b.accuracyPct || b.wrongCount - a.wrongCount);

  const totalTopics = examLessons.length;
  const readinessPct = totalTopics > 0 ? Math.round((masteredCount / totalTopics) * 100) : 0;

  return {
    readinessPct,
    masteredCount,
    weakCount,
    untestedCount,
    totalTopics,
    weakTopics,
  };
}

export interface FullBackupExtras {
  sm2_snapshot?: unknown;
  selected_exams?: string[];
  mains_rubric?: Record<string, unknown>;
}

export function exportFullBackupJson(state: StudyEngineState, extras?: FullBackupExtras): string {
  return JSON.stringify(
    {
      version: 2,
      exported_at: new Date().toISOString(),
      app: "kpsc-self-study",
      state,
      ...(extras?.sm2_snapshot ? { sm2_snapshot: extras.sm2_snapshot } : {}),
      ...(extras?.selected_exams ? { selected_exams: extras.selected_exams } : {}),
      ...(extras?.mains_rubric ? { mains_rubric: extras.mains_rubric } : {}),
    },
    null,
    2,
  );
}

export function parseFullBackupJson(
  raw: string,
): { ok: true; state: StudyEngineState; extras: FullBackupExtras } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as {
      state?: Partial<StudyEngineState>;
      version?: number;
      sm2_snapshot?: unknown;
      selected_exams?: unknown;
      mains_rubric?: unknown;
    };
    const candidate = parsed.state ?? (parsed as Partial<StudyEngineState>);
    if (!candidate || typeof candidate !== "object" || !candidate.profile) {
      return { ok: false, error: "Invalid backup JSON: missing study profile." };
    }
    const base = createDefaultStudyState();
    const merged: StudyEngineState = {
      version: 1,
      profile: { ...base.profile, ...candidate.profile },
      topic_stats: candidate.topic_stats ?? {},
      error_log: Array.isArray(candidate.error_log) ? candidate.error_log : [],
      bookmarks: Array.isArray(candidate.bookmarks) ? candidate.bookmarks : [],
      auto_cards: Array.isArray(candidate.auto_cards) ? candidate.auto_cards : [],
      lesson_revisits: candidate.lesson_revisits ?? {},
      daily_log: candidate.daily_log ?? {},
      ...(candidate.candidate_profile ? { candidate_profile: candidate.candidate_profile } : {}),
      ...(candidate.alert_preferences ? { alert_preferences: candidate.alert_preferences } : {}),
      ...(Array.isArray(candidate.dismissed_alert_ids)
        ? { dismissed_alert_ids: candidate.dismissed_alert_ids }
        : {}),
      ...(Array.isArray(candidate.mock_attempts) ? { mock_attempts: candidate.mock_attempts } : {}),
      ...(candidate.applied_calendar_entries && typeof candidate.applied_calendar_entries === "object"
        ? { applied_calendar_entries: candidate.applied_calendar_entries }
        : {}),
      ...(Array.isArray(candidate.daily_capsule_completed_dates)
        ? { daily_capsule_completed_dates: candidate.daily_capsule_completed_dates }
        : {}),
    };
    saveStudyState(merged);
    const extras: FullBackupExtras = {};
    if (parsed.sm2_snapshot && typeof parsed.sm2_snapshot === "object") {
      extras.sm2_snapshot = parsed.sm2_snapshot;
    }
    if (Array.isArray(parsed.selected_exams)) {
      extras.selected_exams = parsed.selected_exams.filter((x): x is string => typeof x === "string");
    }
    if (parsed.mains_rubric && typeof parsed.mains_rubric === "object") {
      extras.mains_rubric = parsed.mains_rubric as Record<string, unknown>;
    }
    return { ok: true, state: merged, extras };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not parse JSON file." };
  }
}

export function exportStudyStateJson(state: StudyEngineState): string {
  return JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      app: "kpsc-self-study",
      state,
    },
    null,
    2,
  );
}

const DEFAULT_CLOUD_API_BASE = "https://kpsc-5aroq6nuza-el.a.run.app";

/**
 * Resolves the API origin so Firebase Hosting (`kpsc-self-study.web.app`),
 * Cloud Run (`*.run.app`), and localhost use same-origin `/api/**` (first-party cookies),
 * while native Capacitor shells fall back to the Cloud Run URL.
 */
export function resolveApiBase(fallbackBase = DEFAULT_CLOUD_API_BASE): string {
  const g = globalThis as unknown as {
    location?: { protocol?: string; hostname?: string };
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  // Native Capacitor Android/iOS APK must always talk to the Cloud Run API origin
  if (typeof g.Capacitor?.isNativePlatform === "function" && g.Capacitor.isNativePlatform()) {
    return fallbackBase;
  }
  const loc = g.location;
  if (!loc?.hostname) return "";
  const { protocol, hostname } = loc;
  // Capacitor Android WebView serves static assets at https://localhost (no local API)
  if (hostname === "localhost" && protocol === "https:") {
    return fallbackBase;
  }
  if (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname.endsWith(".web.app") ||
    hostname.endsWith(".firebaseapp.com") ||
    hostname.endsWith(".run.app")
  ) {
    return protocol === "http:" || protocol === "https:" ? "" : fallbackBase;
  }
  return fallbackBase;
}

const SESSION_TOKEN_STORAGE_KEY = "kpsc.auth.session_token";

export function getStoredSessionToken(): string | null {
  try {
    const val = getBrowserStorage()?.getItem(SESSION_TOKEN_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null | undefined): void {
  cachedAuthSession = null;
  try {
    const store = getBrowserStorage();
    if (!store) return;
    if (token && token.trim()) {
      store.setItem(SESSION_TOKEN_STORAGE_KEY, token.trim());
    } else {
      store.setItem(SESSION_TOKEN_STORAGE_KEY, "");
    }
  } catch {
    // ignore storage failures
  }
}

export function clearStoredSessionToken(): void {
  setStoredSessionToken(null);
}

export function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = getStoredSessionToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

let cachedAuthSession: {
  base: string;
  authenticated: boolean;
  checkedAt: number;
} | null = null;

async function hasCloudAuthSession(base: string): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  const now = Date.now();
  if (
    cachedAuthSession &&
    cachedAuthSession.base === base &&
    now - cachedAuthSession.checkedAt < 30_000
  ) {
    return cachedAuthSession.authenticated;
  }
  try {
    const res = await fetch(`${base}/api/auth/me`, {
      method: "GET",
      credentials: "include",
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      cachedAuthSession = { base, authenticated: false, checkedAt: now };
      return false;
    }
    const data = (await res.json()) as { authenticated?: boolean };
    const authenticated = Boolean(data?.authenticated);
    cachedAuthSession = { base, authenticated, checkedAt: now };
    return authenticated;
  } catch {
    cachedAuthSession = { base, authenticated: false, checkedAt: now };
    return false;
  }
}

export async function pullAndMergeCloudStudyState(
  fallbackBase = DEFAULT_CLOUD_API_BASE,
): Promise<{ synced: boolean; state: StudyEngineState }> {
  const local = loadStudyState();
  if (typeof fetch === "undefined") return { synced: false, state: local };
  try {
    const base = resolveApiBase(fallbackBase);
    if (!(await hasCloudAuthSession(base))) {
      return { synced: false, state: local };
    }
    const res = await fetch(`${base}/api/sync/study-state`, {
      method: "GET",
      credentials: "include",
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        cachedAuthSession = { base, authenticated: false, checkedAt: Date.now() };
      }
      return { synced: false, state: local };
    }
    const data = (await res.json()) as { state?: StudyEngineState | null };
    if (data?.state) {
      const merged = mergeStudyEngineStates(local, data.state);
      saveStudyState(merged);
      return { synced: true, state: merged };
    }
    return { synced: true, state: local };
  } catch {
    return { synced: false, state: local };
  }
}

export async function pushAndMergeCloudStudyState(
  stateToSync: StudyEngineState,
  fallbackBase = DEFAULT_CLOUD_API_BASE,
): Promise<{ synced: boolean; state: StudyEngineState }> {
  saveStudyState(stateToSync);
  if (typeof fetch === "undefined") return { synced: false, state: stateToSync };
  try {
    const base = resolveApiBase(fallbackBase);
    if (!(await hasCloudAuthSession(base))) {
      return { synced: false, state: stateToSync };
    }
    const res = await fetch(`${base}/api/sync/study-state`, {
      method: "POST",
      credentials: "include",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ state: stateToSync }),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        cachedAuthSession = { base, authenticated: false, checkedAt: Date.now() };
      }
      return { synced: false, state: stateToSync };
    }
    const data = (await res.json()) as { state?: StudyEngineState | null };
    if (data?.state) {
      const merged = mergeStudyEngineStates(stateToSync, data.state);
      saveStudyState(merged);
      return { synced: true, state: merged };
    }
    return { synced: true, state: stateToSync };
  } catch {
    return { synced: false, state: stateToSync };
  }
}
