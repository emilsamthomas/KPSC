import type {
  PrioritizedTargetExamOption,
  PrioritizedTargetExamsResult,
} from "@kpsc/core/alerts";
import type { ThulasiApplication, ThulasiTrackerStore } from "@kpsc/core/thulasi-tracker";
import {
  STUDY_STORAGE_KEY,
  loadStudyState,
  saveStudyState,
  type StudyEngineState,
} from "./studyEngine.ts";

export const MANUAL_TARGET_STORAGE_KEY = "kpsc_pulse_target_exam_v1";
export const THULASI_STORAGE_KEY = "kpsc_thulasi_applications_v1";
export const TARGET_EXAM_EVENT = "kpsc:target-exam-changed";
export const PRIORITIZED_EXAMS_EVENT = "kpsc:prioritized-exams-updated";

interface BrowserGlobals {
  localStorage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
  dispatchEvent?: (ev: Event) => boolean;
  CustomEvent?: new (type: string, init?: { detail?: unknown }) => Event;
  __kpscPrioritizedExams?: PrioritizedTargetExamsResult;
}

function getBrowser(): BrowserGlobals {
  return globalThis as unknown as BrowserGlobals;
}

export function publishPrioritizedTargetExams(result: PrioritizedTargetExamsResult): void {
  const browser = getBrowser();
  browser.__kpscPrioritizedExams = result;
  if (browser.dispatchEvent && browser.CustomEvent) {
    browser.dispatchEvent(new browser.CustomEvent(PRIORITIZED_EXAMS_EVENT));
  }
}

export function getPublishedPrioritizedTargetExams(): PrioritizedTargetExamsResult | null {
  return getBrowser().__kpscPrioritizedExams ?? null;
}

export function readManualTargetExam(): string | null {
  const storage = getBrowser().localStorage;
  if (!storage) return null;
  try {
    const val = storage.getItem(MANUAL_TARGET_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function readThulasiApplications(): ThulasiApplication[] {
  const storage = getBrowser().localStorage;
  if (!storage) return [];
  try {
    const raw = storage.getItem(THULASI_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<ThulasiTrackerStore>;
    return Array.isArray(parsed?.applications) ? parsed.applications : [];
  } catch {
    return [];
  }
}

export function readPreferredTargetExamId(validExamIds?: readonly string[]): string | null {
  const isValid = (id: string | null | undefined): id is string =>
    Boolean(id && id.trim() && (!validExamIds || validExamIds.includes(id)));

  const manual = readManualTargetExam();
  if (isValid(manual)) return manual;

  const storage = getBrowser().localStorage;
  if (storage) {
    try {
      const raw = storage.getItem(STUDY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StudyEngineState>;
        const profExam = parsed?.profile?.exam_id;
        if (isValid(profExam)) return profExam;
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function setGlobalTargetExamId(examId: string): StudyEngineState {
  const browser = getBrowser();
  if (browser.localStorage) {
    try {
      browser.localStorage.setItem(MANUAL_TARGET_STORAGE_KEY, examId);
    } catch {
      // ignore storage errors
    }
  }
  const current = loadStudyState();
  const updated: StudyEngineState = {
    ...current,
    profile: {
      ...current.profile,
      exam_id: examId,
      updated_at: new Date().toISOString(),
    },
  };
  saveStudyState(updated);
  if (browser.dispatchEvent && browser.CustomEvent) {
    browser.dispatchEvent(new browser.CustomEvent(TARGET_EXAM_EVENT, { detail: { examId } }));
  }
  return updated;
}

export function formatAppliedExamOptionLabel(opt: PrioritizedTargetExamOption): string {
  if (opt.days_until !== null) {
    const kindLabel = opt.next_date_kind === "confirmation" ? "Confirm" : "Exam";
    const dayLabel = opt.days_until === 0 ? "today" : `in ${opt.days_until}d`;
    return `${opt.exam.title_en} — ${kindLabel} ${dayLabel}`;
  }
  if (opt.category_numbers.length > 0) {
    return `${opt.exam.title_en} — Applied (Cat. ${opt.category_numbers[0]})`;
  }
  return `${opt.exam.title_en} — Applied`;
}
