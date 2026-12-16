import type { UserProgressSnapshot } from "@kpsc/core/progress-sync";
import { loadLocalProgress, saveLocalProgress } from "./idb-progress.ts";
import {
  exportFullBackupJson,
  loadStudyState,
  parseFullBackupJson,
  type StudyEngineState,
} from "./studyEngine.ts";

export interface UnifiedProgressBundle {
  studyState: StudyEngineState;
  sm2Snapshot: UserProgressSnapshot | null;
  selectedExams: string[] | undefined;
  mainsRubric: Record<string, unknown> | undefined;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getLocalStorage(): StorageLike | null {
  const g = globalThis as unknown as { localStorage?: StorageLike };
  return g.localStorage ?? null;
}

function readLsJson<T>(key: string): T | undefined {
  const ls = getLocalStorage();
  if (!ls) return undefined;
  try {
    const raw = ls.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export async function loadUnifiedProgress(): Promise<UnifiedProgressBundle> {
  const studyState = loadStudyState();
  const sm2Snapshot = await loadLocalProgress().catch(() => null);
  return {
    studyState,
    sm2Snapshot,
    selectedExams: readLsJson<string[]>("kpsc_selected_exam_ids"),
    mainsRubric: readLsJson<Record<string, unknown>>("kpsc_mains_rubric_v1"),
  };
}

export async function exportUnifiedBackupJson(): Promise<{
  json: string;
  bundle: UnifiedProgressBundle;
}> {
  const bundle = await loadUnifiedProgress();
  const json = exportFullBackupJson(bundle.studyState, {
    sm2_snapshot: bundle.sm2Snapshot ?? undefined,
    selected_exams: bundle.selectedExams,
    mains_rubric: bundle.mainsRubric,
  });
  return { json, bundle };
}

export async function restoreUnifiedBackupJson(
  raw: string,
): Promise<
  | { ok: true; state: StudyEngineState; sm2Snapshot: UserProgressSnapshot | null }
  | { ok: false; error: string }
> {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: false, error: "Backup JSON is empty. Paste a valid KPSC backup JSON or choose a .json file." };
  }
  const parsed = parseFullBackupJson(trimmed);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  let restoredSnap: UserProgressSnapshot | null = null;
  if (parsed.extras.sm2_snapshot) {
    const snap = parsed.extras.sm2_snapshot as UserProgressSnapshot;
    await saveLocalProgress(snap);
    restoredSnap = snap;
  }
  const ls = getLocalStorage();
  if (parsed.extras.selected_exams && ls) {
    try {
      ls.setItem("kpsc_selected_exam_ids", JSON.stringify(parsed.extras.selected_exams));
    } catch {
      // ignore quota error
    }
  }
  if (parsed.extras.mains_rubric && ls) {
    try {
      ls.setItem("kpsc_mains_rubric_v1", JSON.stringify(parsed.extras.mains_rubric));
    } catch {
      // ignore quota error
    }
  }
  return { ok: true, state: parsed.state, sm2Snapshot: restoredSnap };
}
