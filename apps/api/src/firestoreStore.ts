/**
 * Zero-dependency Google Cloud Firestore REST v1 persistence layer for Cloud Run.
 * Uses the built-in GCE metadata server token on Cloud Run and the (default)
 * Native-mode database (strictly within Google Cloud Always-Free quotas).
 *
 * When running locally (outside Cloud Run and without KPSC_FIRESTORE_PROJECT),
 * `isFirestoreEnabled()` returns false so the API uses local disk.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getOrSetSessionHmacSecret,
  getStoredUserById,
  upsertStoredUser,
  type StoredUserRecord,
} from "../../../packages/core/src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
const HYDRATE_TTL_MS = 30_000;

let cachedToken: { value: string; expiresAtMs: number } | null = null;
let secretHydratedForRoot: string | null = null;
let cachedFirebasercProject: string | null | undefined;
const userHydratedAtMs = new Map<string, number>();

export class FirestoreTransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirestoreTransientError";
  }
}

function readFirebasercProject(): string | null {
  if (cachedFirebasercProject !== undefined) return cachedFirebasercProject;
  try {
    const p = path.join(REPO_ROOT, ".firebaserc");
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, "utf8")) as { projects?: { default?: string } };
      cachedFirebasercProject = raw.projects?.default?.trim() || null;
      return cachedFirebasercProject;
    }
  } catch {
    // ignore
  }
  cachedFirebasercProject = null;
  return null;
}

export function getFirestoreProjectId(): string | null {
  const explicit = process.env.KPSC_FIRESTORE_PROJECT?.trim();
  if (explicit) return explicit;
  if (process.env.K_SERVICE) {
    return (
      process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
      process.env.GCLOUD_PROJECT?.trim() ||
      readFirebasercProject()
    );
  }
  return null;
}

export function isFirestoreEnabled(): boolean {
  return Boolean(getFirestoreProjectId());
}

export function encodeFirestoreDocId(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (/^[a-z0-9_-]{1,120}$/.test(clean)) return clean;
  return `b64_${Buffer.from(clean, "utf8").toString("base64url")}`;
}

async function getAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAtMs - 60_000 > now) {
    return cachedToken.value;
  }

  const staticToken = process.env.KPSC_FIRESTORE_ACCESS_TOKEN?.trim();
  if (staticToken) {
    return staticToken;
  }

  try {
    const res = await fetch(METADATA_TOKEN_URL, {
      headers: { "Metadata-Flavor": "Google" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    cachedToken = {
      value: data.access_token,
      expiresAtMs: now + (typeof data.expires_in === "number" ? data.expires_in : 3000) * 1000,
    };
    return cachedToken.value;
  } catch {
    return null;
  }
}

function buildDocUrl(projectId: string, collection: string, docId: string): string {
  const safeCollection = encodeURIComponent(collection);
  const safeDocId = encodeURIComponent(encodeFirestoreDocId(docId));
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${safeCollection}/${safeDocId}`;
}

export async function getFirestoreDoc<T>(collection: string, docId: string): Promise<T | null> {
  const projectId = getFirestoreProjectId();
  if (!projectId) return null;
  const token = await getAccessToken();
  if (!token) {
    throw new FirestoreTransientError(`No Firestore access token available reading ${collection}/${docId}`);
  }

  let res: Response;
  try {
    res = await fetch(buildDocUrl(projectId, collection, docId), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
  } catch (err) {
    throw new FirestoreTransientError(
      `Firestore GET ${collection}/${docId} network error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new FirestoreTransientError(`Firestore GET ${collection}/${docId} failed with HTTP ${res.status}`);
  }
  const doc = (await res.json()) as {
    fields?: { payload_json?: { stringValue?: string } };
  };
  const rawJson = doc.fields?.payload_json?.stringValue;
  if (!rawJson) return null;
  return JSON.parse(rawJson) as T;
}

export async function setFirestoreDoc<T>(
  collection: string,
  docId: string,
  payload: T,
  options: { createOnly?: boolean } = {},
): Promise<"ok" | "conflict" | "error"> {
  const projectId = getFirestoreProjectId();
  if (!projectId) return "error";
  const token = await getAccessToken();
  if (!token) return "error";

  const body = {
    fields: {
      payload_json: { stringValue: JSON.stringify(payload) },
      updated_at: { stringValue: new Date().toISOString() },
    },
  };

  const baseUrl = buildDocUrl(projectId, collection, docId);
  const targetUrl = options.createOnly ? `${baseUrl}?currentDocument.exists=false` : baseUrl;

  try {
    const res = await fetch(targetUrl, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (res.status === 409 || (options.createOnly && res.status === 400)) {
      return "conflict";
    }
    if (!res.ok) {
      console.error(`[firestore] PATCH ${collection}/${docId} failed: ${res.status}`);
      return "error";
    }
    return "ok";
  } catch (err) {
    console.error(`[firestore] PATCH ${collection}/${docId} error:`, err);
    return "error";
  }
}

export async function ensureCloudSessionSecret(repoRoot: string): Promise<void> {
  if (!isFirestoreEnabled()) return;
  if (secretHydratedForRoot === repoRoot) return;
  if (process.env.KPSC_SESSION_SECRET && process.env.KPSC_SESSION_SECRET.trim().length >= 32) {
    secretHydratedForRoot = repoRoot;
    return;
  }
  const existing = await getFirestoreDoc<{ secret: string }>("kpsc_config", "session_hmac_secret");
  if (existing?.secret && existing.secret.length >= 32) {
    getOrSetSessionHmacSecret(repoRoot, existing.secret);
    secretHydratedForRoot = repoRoot;
    return;
  }
  const localSecret = getOrSetSessionHmacSecret(repoRoot);
  const res = await setFirestoreDoc(
    "kpsc_config",
    "session_hmac_secret",
    { secret: localSecret },
    { createOnly: true },
  );
  if (res === "ok") {
    secretHydratedForRoot = repoRoot;
    return;
  }
  if (res === "conflict") {
    const winning = await getFirestoreDoc<{ secret: string }>("kpsc_config", "session_hmac_secret");
    if (winning?.secret && winning.secret.length >= 32) {
      getOrSetSessionHmacSecret(repoRoot, winning.secret);
      secretHydratedForRoot = repoRoot;
    }
  }
}

export function invalidateUserHydrationCache(userId?: string): void {
  if (!userId) {
    userHydratedAtMs.clear();
    return;
  }
  const suffix = `:${userId}`;
  for (const key of userHydratedAtMs.keys()) {
    if (key === userId || key.endsWith(suffix)) {
      userHydratedAtMs.delete(key);
    }
  }
}

export async function hydrateUserByIdFromCloud(repoRoot: string, userId: string): Promise<void> {
  if (!isFirestoreEnabled() || !userId) return;
  const cacheKey = `${repoRoot}:${userId}`;
  const lastMs = userHydratedAtMs.get(cacheKey) ?? 0;
  if (Date.now() - lastMs < HYDRATE_TTL_MS && getStoredUserById(repoRoot, userId)) {
    return;
  }
  const remote = await getFirestoreDoc<StoredUserRecord>("kpsc_users_by_id", userId);
  if (remote && remote.user_id === userId) {
    upsertStoredUser(repoRoot, remote);
  }
  userHydratedAtMs.set(cacheKey, Date.now());
}

export async function hydrateUserByHandleFromCloud(
  repoRoot: string,
  handle: string,
): Promise<void> {
  const cleanHandle = handle.trim().toLowerCase();
  if (!isFirestoreEnabled() || !cleanHandle) return;
  const remote = await getFirestoreDoc<StoredUserRecord>("kpsc_users_by_handle", cleanHandle);
  if (remote && remote.handle === cleanHandle) {
    upsertStoredUser(repoRoot, remote);
    userHydratedAtMs.set(`${repoRoot}:${remote.user_id}`, Date.now());
  }
}

export async function persistUserToCloud(
  repoRoot: string,
  userId: string,
  options: { claimHandle?: boolean } = {},
): Promise<{ ok: boolean; conflict?: boolean }> {
  if (!isFirestoreEnabled() || !userId) return { ok: true };
  const record = getStoredUserById(repoRoot, userId);
  if (!record) return { ok: false };

  if (options.claimHandle) {
    const handleRes = await setFirestoreDoc("kpsc_users_by_handle", record.handle, record, {
      createOnly: true,
    });
    if (handleRes === "conflict") {
      return { ok: false, conflict: true };
    }
    if (handleRes === "error") {
      return { ok: false };
    }
    const idRes = await setFirestoreDoc("kpsc_users_by_id", record.user_id, record);
    if (idRes !== "ok") {
      return { ok: false };
    }
    userHydratedAtMs.set(`${repoRoot}:${record.user_id}`, Date.now());
    return { ok: true };
  }

  const [idRes, handleRes] = await Promise.all([
    setFirestoreDoc("kpsc_users_by_id", record.user_id, record),
    setFirestoreDoc("kpsc_users_by_handle", record.handle, record),
  ]);
  if (idRes !== "ok" || handleRes !== "ok") {
    return { ok: false };
  }
  userHydratedAtMs.set(`${repoRoot}:${record.user_id}`, Date.now());
  return { ok: true };
}
