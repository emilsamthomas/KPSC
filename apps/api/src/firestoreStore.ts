/**
 * Zero-dependency Google Cloud Firestore REST v1 persistence layer for Cloud Run.
 * Uses the built-in GCE metadata server token on Cloud Run and the (default)
 * Native-mode database (strictly within Google Cloud Always-Free quotas:
 * 1 GiB storage, 50k reads/day, 20k writes/day, 20k deletes/day).
 *
 * When running locally (outside Cloud Run and without KPSC_FIRESTORE_PROJECT),
 * `isFirestoreEnabled()` returns false so the API seamlessly uses local disk.
 */

import {
  getOrSetSessionHmacSecret,
  getStoredUserById,
  upsertStoredUser,
  type StoredUserRecord,
} from "../../../packages/core/src/index.ts";

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

let cachedToken: { value: string; expiresAtMs: number } | null = null;
let secretHydratedForRoot: string | null = null;

export function getFirestoreProjectId(): string | null {
  const explicit = process.env.KPSC_FIRESTORE_PROJECT?.trim();
  if (explicit) return explicit;
  if (process.env.K_SERVICE) {
    return (
      process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
      process.env.GCLOUD_PROJECT?.trim() ||
      "gen-lang-client-0077863966"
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
  if (!token) return null;

  try {
    const res = await fetch(buildDocUrl(projectId, collection, docId), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      console.error(`[firestore] GET ${collection}/${docId} failed: ${res.status}`);
      return null;
    }
    const doc = (await res.json()) as {
      fields?: { payload_json?: { stringValue?: string } };
    };
    const rawJson = doc.fields?.payload_json?.stringValue;
    if (!rawJson) return null;
    return JSON.parse(rawJson) as T;
  } catch (err) {
    console.error(`[firestore] GET ${collection}/${docId} error:`, err);
    return null;
  }
}

export async function setFirestoreDoc<T>(
  collection: string,
  docId: string,
  payload: T,
): Promise<boolean> {
  const projectId = getFirestoreProjectId();
  if (!projectId) return false;
  const token = await getAccessToken();
  if (!token) return false;

  const body = {
    fields: {
      payload_json: { stringValue: JSON.stringify(payload) },
      updated_at: { stringValue: new Date().toISOString() },
    },
  };

  try {
    const res = await fetch(buildDocUrl(projectId, collection, docId), {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.error(`[firestore] PATCH ${collection}/${docId} failed: ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[firestore] PATCH ${collection}/${docId} error:`, err);
    return false;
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
  const saved = await setFirestoreDoc("kpsc_config", "session_hmac_secret", { secret: localSecret });
  if (saved) {
    secretHydratedForRoot = repoRoot;
  }
}

export async function hydrateUserByIdFromCloud(repoRoot: string, userId: string): Promise<void> {
  if (!isFirestoreEnabled() || !userId) return;
  if (getStoredUserById(repoRoot, userId)) return;
  const remote = await getFirestoreDoc<StoredUserRecord>("kpsc_users_by_id", userId);
  if (remote && remote.user_id === userId) {
    upsertStoredUser(repoRoot, remote);
  }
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
  }
}

export async function persistUserToCloud(repoRoot: string, userId: string): Promise<void> {
  if (!isFirestoreEnabled() || !userId) return;
  const record = getStoredUserById(repoRoot, userId);
  if (!record) return;
  await Promise.all([
    setFirestoreDoc("kpsc_users_by_id", record.user_id, record),
    setFirestoreDoc("kpsc_users_by_handle", record.handle, record),
  ]);
}
