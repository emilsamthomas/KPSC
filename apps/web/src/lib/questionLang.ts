export type QuestionLangMode = "ml" | "en" | "both";

const QUESTION_LANG_STORAGE_KEY = "kpsc_question_lang_v1";

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

function getBrowserStorage(): StorageLike | null {
  const g = globalThis as { localStorage?: StorageLike };
  return g.localStorage ?? null;
}

export function loadQuestionLang(defaultMode: QuestionLangMode = "ml"): QuestionLangMode {
  const storage = getBrowserStorage();
  if (!storage) return defaultMode;
  try {
    const raw = storage.getItem(QUESTION_LANG_STORAGE_KEY);
    if (raw === "ml" || raw === "en" || raw === "both") return raw;
  } catch {
    // ignore storage errors
  }
  return defaultMode;
}

export function saveQuestionLang(mode: QuestionLangMode): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(QUESTION_LANG_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export interface ResolvedQuestionText {
  primary: string;
  secondary: string | null;
  primaryLang: "ml" | "en";
}

/**
 * Resolves stem/option display text for single-language exam realism (ML or EN) or bilingual review.
 * Language-specific KPSC sections (English / Malayalam) automatically keep their native script in single-language modes.
 */
export function resolveQuestionText(
  val: { en?: string; ml?: string } | undefined,
  mode: QuestionLangMode,
  moduleId?: string,
): ResolvedQuestionText {
  const ml = (val?.ml ?? "").trim();
  const en = (val?.en ?? "").trim();
  const hasBothDistinct = Boolean(ml && en && ml !== en);

  if (mode === "both") {
    if (ml) {
      return {
        primary: ml,
        secondary: hasBothDistinct ? en : null,
        primaryLang: "ml",
      };
    }
    return { primary: en, secondary: null, primaryLang: "en" };
  }

  // Real KPSC exams always print English questions in English and Malayalam questions in Malayalam
  if (moduleId === "english-language" && en) {
    return { primary: en, secondary: null, primaryLang: "en" };
  }
  if (moduleId === "malayalam-language" && ml) {
    return { primary: ml, secondary: null, primaryLang: "ml" };
  }

  if (mode === "en") {
    if (en) return { primary: en, secondary: null, primaryLang: "en" };
    return { primary: ml, secondary: null, primaryLang: "ml" };
  }

  // Default: "ml"
  if (ml) return { primary: ml, secondary: null, primaryLang: "ml" };
  return { primary: en, secondary: null, primaryLang: "en" };
}
