import { createEmptyProgressSnapshot, type UserProgressSnapshot } from "@kpsc/core/progress-sync";

interface IdbRequestLike<T = unknown> {
  result: T;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

interface IdbTransactionLike {
  error: Error | null;
  objectStore(name: string): {
    get(key: string): IdbRequestLike;
    put(value: unknown, key: string): IdbRequestLike;
  };
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
}

interface IdbDatabaseLike {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string): void;
  transaction(store: string, mode: "readonly" | "readwrite"): IdbTransactionLike;
  close(): void;
}

interface IdbOpenRequestLike extends IdbRequestLike<IdbDatabaseLike> {
  onupgradeneeded: (() => void) | null;
}

declare const indexedDB:
  | { open(name: string, version: number): IdbOpenRequestLike }
  | undefined;
declare const localStorage:
  | { getItem(key: string): string | null; setItem(key: string, val: string): void }
  | undefined;

const DB_NAME = "kpsc_self_study_db";
const DB_VERSION = 1;
const STORE_NAME = "progress";
const SNAPSHOT_KEY = "active_user_snapshot";
const STUDY_MIRROR_KEY = "study_engine_v1_mirror";
const LS_FALLBACK_KEY = "kpsc_progress_snapshot_v1";
export const COMPLETED_LESSONS_STORAGE_KEY = "kpsc_completed_lessons_v1";

function openProgressDb(): Promise<IdbDatabaseLike> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function loadLocalProgress(): Promise<UserProgressSnapshot> {
  try {
    const db = await openProgressDb();
    const val = await new Promise<UserProgressSnapshot | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const getReq = tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
      getReq.onsuccess = () => resolve(getReq.result as UserProgressSnapshot | undefined);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    if (val && val.version === 1) return val;
  } catch {
    // Fall back to localStorage when IndexedDB is restricted
  }

  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(LS_FALLBACK_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as UserProgressSnapshot;
      if (parsed.version === 1) return parsed;
    }
  } catch {
    // Ignore storage errors
  }

  return createEmptyProgressSnapshot();
}

export async function saveLocalProgress(snapshot: UserProgressSnapshot): Promise<void> {
  const stamped: UserProgressSnapshot = {
    ...snapshot,
    updated_at: new Date().toISOString(),
  };

  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(stamped));
    }
  } catch {
    // Ignore quota errors
  }

  try {
    const db = await openProgressDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(stamped, SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Already persisted to localStorage fallback
  }
}

export async function saveStudyStateMirror(rawJson: string): Promise<void> {
  try {
    const db = await openProgressDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(rawJson, STUDY_MIRROR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB mirror failures when storage is restricted
  }
}

export async function loadStudyStateMirror(): Promise<string | null> {
  try {
    const db = await openProgressDb();
    const val = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const getReq = tx.objectStore(STORE_NAME).get(STUDY_MIRROR_KEY);
      getReq.onsuccess = () => resolve(getReq.result);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    return typeof val === "string" ? val : null;
  } catch {
    return null;
  }
}

export function loadCompletedLessons(): string[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(COMPLETED_LESSONS_STORAGE_KEY) : null;
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isLessonCompleted(lessonId: string): boolean {
  return loadCompletedLessons().includes(lessonId);
}

export function toggleLessonCompleted(lessonId: string): boolean {
  const current = new Set(loadCompletedLessons());
  const nowCompleted = !current.has(lessonId);
  if (nowCompleted) current.add(lessonId);
  else current.delete(lessonId);
  const next = Array.from(current);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(COMPLETED_LESSONS_STORAGE_KEY, JSON.stringify(next));
      const eng = localStorage.getItem("kpsc_study_engine_v1");
      if (eng) void saveStudyStateMirror(eng);
    }
  } catch {
    // Ignore storage errors
  }
  return nowCompleted;
}
