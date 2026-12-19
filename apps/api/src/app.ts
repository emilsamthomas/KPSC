import crypto from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  authenticateWithPassphrase,
  AuthError,
  authorizeRoute,
  buildClearSessionSetCookies,
  buildSessionSetCookies,
  ForbiddenRoleError,
  generateUserAlerts,
  getEffectivePermissions,
  mergeStudyEngineStates,
  mergeSyncedThulasiApplications,
  recoverUserAccount,
  registerPublicMember,
  sanitizeStudyEngineState,
  WorkflowError,
} from "../../../packages/core/src/index.ts";
import type {
  AccessRulesConfig,
  AuthenticatedUser,
  ExamCalendarDocument,
  ReviewItem,
  RoleName,
  StudyEngineState,
  SyncedThulasiApplicationInput,
  ThulasiApplication,
} from "../../../packages/core/src/index.ts";
import {
  ensureCloudSessionSecret,
  FirestoreTransientError,
  getFirestoreDoc,
  hydrateUserByHandleFromCloud,
  invalidateUserHydrationCache,
  isFirestoreEnabled,
  persistUserToCloud,
  setFirestoreDoc,
} from "./firestoreStore.ts";

export interface ApiRequest {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  role: RoleName;
  authUser?: AuthenticatedUser;
  isSecure?: boolean;
  cronSecret?: string;
  clientIp?: string;
  hostHeader?: string;
  localSyncToken?: string;
  body?: unknown;
}

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
  cookies?: string[];
}

const rulesCache = new Map<string, { mtimeMs: number; rules: AccessRulesConfig }>();

async function getRules(repoRoot: string): Promise<AccessRulesConfig> {
  const rulesPath = path.resolve(repoRoot, "config", "access-rules.json");
  try {
    const st = await stat(rulesPath);
    const cached = rulesCache.get(rulesPath);
    if (cached && cached.mtimeMs === st.mtimeMs) {
      return cached.rules;
    }
    const raw = await readFile(rulesPath, "utf8");
    const parsed = JSON.parse(raw) as AccessRulesConfig;
    rulesCache.set(rulesPath, { mtimeMs: st.mtimeMs, rules: parsed });
    return parsed;
  } catch {
    const raw = await readFile(rulesPath, "utf8");
    return JSON.parse(raw) as AccessRulesConfig;
  }
}

function mapDomainError(err: unknown): ApiResponse | null {
  if (err instanceof AuthError) {
    return { status: err.statusCode, body: { error: err.code, reason: err.message } };
  }
  if (err instanceof WorkflowError) {
    return { status: err.statusCode, body: { error: err.code, reason: err.message } };
  }
  if (err instanceof ForbiddenRoleError) {
    return { status: 403, body: { error: "forbidden", reason: err.message } };
  }
  if (err instanceof FirestoreTransientError) {
    return {
      status: 503,
      body: {
        error: "cloud_storage_unavailable",
        reason: "Cloud sync service is temporarily unavailable. Please retry shortly.",
      },
    };
  }
  return null;
}

/**
 * Role-gated Lean Cloud Sync API dispatcher enforcing `config/access-rules.json`
 * fail-closed defaults for account authentication, study-state cloud sync, and error reports.
 */
export async function handleApiRequest(req: ApiRequest, repoRoot: string): Promise<ApiResponse> {
  const rules = await getRules(repoRoot);
  const auth = authorizeRoute(rules, req.role, "api", req.pathname);
  if (!auth.allowed) {
    return {
      status: 403,
      body: {
        error: "forbidden",
        reason: auth.reason,
        required_permission: auth.required_permission ?? null,
      },
    };
  }

  try {
    return await dispatchAuthorizedRequest(req, repoRoot, rules);
  } catch (err) {
    const mapped = mapDomainError(err);
    if (mapped) return mapped;
    throw err;
  }
}


function isLoopbackLocalRequest(req: ApiRequest): boolean {
  // Never expose local personal Thulasi sync on Cloud Run or when Firestore cloud storage is active
  if (process.env.K_SERVICE || isFirestoreEnabled()) return false;
  const ip = (req.clientIp ?? "").trim().toLowerCase();
  const isLoopbackIp =
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    ip === "local";
  if (!isLoopbackIp) return false;
  const host = (req.hostHeader ?? "").trim().toLowerCase();
  if (!host) return true;
  return (
    host === "localhost" ||
    host.startsWith("localhost:") ||
    host === "127.0.0.1" ||
    host.startsWith("127.0.0.1:") ||
    host.startsWith("[::1]")
  );
}

async function resolveLocalSyncToken(repoRoot: string): Promise<string | null> {
  const fromEnv = (process.env.THULASI_LOCAL_SYNC_TOKEN ?? process.env.KPSC_LOCAL_SYNC_TOKEN ?? "").trim();
  if (fromEnv) return fromEnv;
  try {
    const raw = await readFile(path.join(repoRoot, ".env.local"), "utf8");
    let fallback: string | null = null;
    for (const line of raw.split(/\r?\n/)) {
      const mPrimary = line.match(/^\s*THULASI_LOCAL_SYNC_TOKEN\s*=\s*(.*?)\s*$/);
      if (mPrimary && mPrimary[1]) {
        const val = mPrimary[1].replace(/^['"]|['"]$/g, "").trim();
        if (val) return val;
      }
      const mFallback = line.match(/^\s*KPSC_LOCAL_SYNC_TOKEN\s*=\s*(.*?)\s*$/);
      if (mFallback && mFallback[1] && !fallback) {
        const val = mFallback[1].replace(/^['"]|['"]$/g, "").trim();
        if (val) fallback = val;
      }
    }
    if (fallback) return fallback;
  } catch {
    // .env.local not present
  }
  return null;
}

function timingSafeTokenMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function dispatchAuthorizedRequest(
  req: ApiRequest,
  repoRoot: string,
  rules: AccessRulesConfig,
): Promise<ApiResponse> {
  const cookieName = rules.auth.session_cookie_name;
  const isSecure = Boolean(req.isSecure);

  if (req.method === "GET" && req.pathname === "/api/health") {
    return {
      status: 200,
      body: { ok: true, service: "kpsc-self-study" },
    };
  }

  // ---- Public KPSC Results & Answer Key Feed (server-side polled, no Thulasi credentials) ----
  if (req.method === "GET" && req.pathname === "/api/thulasi/results-feed") {
    try {
      const feedPath = path.join(repoRoot, "content", "calendar", "kpsc-results-feed.json");
      const raw = await readFile(feedPath, "utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return { status: 200, body: parsed };
    } catch {
      return {
        status: 200,
        body: { version: 1, polled_at: new Date().toISOString(), source: "keralapsc.gov.in", items: [] },
      };
    }
  }

  // ---- Private Local-Only Thulasi Sync (/api/local/thulasi-sync) ----
  if (req.pathname === "/api/local/thulasi-sync" && (req.method === "GET" || req.method === "POST")) {
    if (!isLoopbackLocalRequest(req)) {
      return { status: 404, body: { error: "not_found" } };
    }
    const syncDir = path.join(repoRoot, "storage", "sync");
    const syncFile = path.join(syncDir, "thulasi-applications.local.json");

    if (req.method === "GET") {
      try {
        const raw = await readFile(syncFile, "utf8");
        const parsed = JSON.parse(raw) as {
          version?: number;
          synced_at?: string | null;
          source?: string;
          applications?: ThulasiApplication[];
          dashboard_extras?: Record<string, unknown> | null;
        };
        return {
          status: 200,
          body: {
            ok: true,
            available: true,
            synced_at: parsed.synced_at ?? null,
            source: parsed.source ?? "local_playwright_sync",
            applications: Array.isArray(parsed.applications) ? parsed.applications : [],
            dashboard_extras:
              parsed.dashboard_extras && typeof parsed.dashboard_extras === "object"
                ? parsed.dashboard_extras
                : null,
          },
        };
      } catch {
        return {
          status: 200,
          body: {
            ok: true,
            available: true,
            synced_at: null,
            source: "local_playwright_sync",
            applications: [],
            dashboard_extras: null,
          },
        };
      }
    }

    // POST requires matching local sync token if THULASI_LOCAL_SYNC_TOKEN is configured
    const expectedToken = await resolveLocalSyncToken(repoRoot);
    if (expectedToken) {
      const provided = (req.localSyncToken ?? "").trim();
      if (!provided || !timingSafeTokenMatch(expectedToken, provided)) {
        return { status: 401, body: { error: "invalid_local_sync_token" } };
      }
    }

    const payload = (req.body && typeof req.body === "object"
      ? (req.body as {
          applications?: unknown;
          synced_at?: unknown;
          source?: unknown;
          dashboard_extras?: unknown;
        })
      : {}) as {
      applications?: unknown;
      synced_at?: unknown;
      source?: unknown;
      dashboard_extras?: unknown;
    };

    if (!Array.isArray(payload.applications)) {
      return { status: 400, body: { error: "invalid_applications_array" } };
    }

    let existingApps: ThulasiApplication[] = [];
    let existingExtras: Record<string, unknown> | null = null;
    try {
      const rawExisting = await readFile(syncFile, "utf8");
      const parsedExisting = JSON.parse(rawExisting) as {
        applications?: ThulasiApplication[];
        dashboard_extras?: Record<string, unknown> | null;
      };
      if (Array.isArray(parsedExisting.applications)) {
        existingApps = parsedExisting.applications;
      }
      if (parsedExisting.dashboard_extras && typeof parsedExisting.dashboard_extras === "object") {
        existingExtras = parsedExisting.dashboard_extras;
      }
    } catch {
      existingApps = [];
      existingExtras = null;
    }

    let calendarHints: Array<{ category_no: string; exam_id: string }> = [];
    try {
      const calRaw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
      const calDoc = JSON.parse(calRaw) as ExamCalendarDocument;
      calendarHints = (calDoc.entries ?? [])
        .filter((e) => e.category_no && e.exam_id)
        .map((e) => ({ category_no: e.category_no, exam_id: e.exam_id }));
    } catch {
      calendarHints = [];
    }

    const nowIso =
      typeof payload.synced_at === "string" && payload.synced_at.trim()
        ? payload.synced_at.trim()
        : new Date().toISOString();
    const merged = mergeSyncedThulasiApplications(
      existingApps,
      payload.applications as SyncedThulasiApplicationInput[],
      calendarHints,
      nowIso,
    );

    const nextExtras =
      payload.dashboard_extras &&
      typeof payload.dashboard_extras === "object" &&
      !Array.isArray(payload.dashboard_extras)
        ? (payload.dashboard_extras as Record<string, unknown>)
        : existingExtras;

    const snapshot = {
      version: 1,
      synced_at: nowIso,
      source: typeof payload.source === "string" ? payload.source : "local_playwright_sync",
      applications: merged.applications,
      ...(nextExtras ? { dashboard_extras: nextExtras } : {}),
    };

    await mkdir(syncDir, { recursive: true });
    await writeFile(syncFile, `${JSON.stringify(snapshot, null, 2)}
`, "utf8");

    return {
      status: 200,
      body: {
        ok: true,
        synced_at: nowIso,
        added_count: merged.added_count,
        updated_count: merged.updated_count,
        unchanged_count: merged.unchanged_count,
        total: merged.applications.length,
      },
    };
  }

  // ---- Auth Endpoints (/api/auth/*) ----
  if (req.method === "GET" && req.pathname === "/api/auth/me") {
    const permissions = Array.from(getEffectivePermissions(rules, req.role)).sort();
    return {
      status: 200,
      body: {
        authenticated: Boolean(req.authUser),
        role: req.role,
        user: req.authUser ?? null,
        permissions,
      },
    };
  }

  if (req.method === "POST" && req.pathname === "/api/auth/register") {
    const payload = (req.body ?? {}) as { handle?: unknown; passphrase?: unknown };
    const handle = typeof payload.handle === "string" ? payload.handle : "";
    const passphrase = typeof payload.passphrase === "string" ? payload.passphrase : "";
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, handle);
    const result = await registerPublicMember(repoRoot, { handle, passphrase });
    const persisted = await persistUserToCloud(repoRoot, result.user.user_id, { claimHandle: true });
    if (persisted.conflict) {
      return {
        status: 409,
        body: { error: "handle_taken", reason: "Handle is already registered." },
      };
    }
    if (!persisted.ok) {
      return {
        status: 503,
        body: { error: "cloud_storage_unavailable", reason: "Could not save account to cloud." },
      };
    }
    return {
      status: 201,
      body: {
        ok: true,
        user: result.user,
        recovery_code: result.recovery_code,
        session_token: result.session_token,
      },
      cookies: buildSessionSetCookies(result.session_token, result.ttl_seconds, cookieName, isSecure),
    };
  }

  if (req.method === "POST" && req.pathname === "/api/auth/login") {
    const payload = (req.body ?? {}) as { handle?: unknown; passphrase?: unknown };
    const handle = typeof payload.handle === "string" ? payload.handle : "";
    const passphrase = typeof payload.passphrase === "string" ? payload.passphrase : "";
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, handle);
    const result = await authenticateWithPassphrase(repoRoot, { handle, passphrase });
    return {
      status: 200,
      body: { ok: true, user: result.user, session_token: result.session_token },
      cookies: buildSessionSetCookies(result.session_token, result.ttl_seconds, cookieName, isSecure),
    };
  }

  if (req.method === "POST" && req.pathname === "/api/auth/logout") {
    return {
      status: 200,
      body: { ok: true },
      cookies: buildClearSessionSetCookies(cookieName, isSecure),
    };
  }

  if (req.method === "POST" && req.pathname === "/api/auth/recover") {
    const payload = (req.body ?? {}) as {
      handle?: unknown;
      new_passphrase?: unknown;
      recovery_code?: unknown;
      reset_code?: unknown;
    };
    const handle = typeof payload.handle === "string" ? payload.handle : "";
    const newPassphrase = typeof payload.new_passphrase === "string" ? payload.new_passphrase : "";
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, handle);
    const result = await recoverUserAccount(repoRoot, {
      handle,
      newPassphrase,
      recoveryCode: typeof payload.recovery_code === "string" ? payload.recovery_code : undefined,
      resetCode: typeof payload.reset_code === "string" ? payload.reset_code : undefined,
    });
    invalidateUserHydrationCache(result.user.user_id);
    const persisted = await persistUserToCloud(repoRoot, result.user.user_id);
    if (!persisted.ok) {
      return {
        status: 503,
        body: { error: "cloud_storage_unavailable", reason: "Could not persist account recovery to cloud." },
      };
    }
    return {
      status: 200,
      body: {
        ok: true,
        user: result.user,
        recovery_code: result.recovery_code,
        session_token: result.session_token,
      },
      cookies: buildSessionSetCookies(result.session_token, result.ttl_seconds, cookieName, isSecure),
    };
  }

  // ---- Study State Sync (/api/sync/study-state) ----
  if (req.pathname === "/api/sync/study-state" && (req.method === "GET" || req.method === "POST" || req.method === "PUT")) {
    if (!req.authUser) {
      return { status: 403, body: { error: "authentication_required" } };
    }
    const cleanUser = req.authUser.user_id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const syncDir = path.join(repoRoot, "storage", "sync");
    const syncFile = path.join(syncDir, `study-state-${cleanUser}.json`);
    const useCloud = isFirestoreEnabled();

    let existingRaw: unknown = useCloud
      ? await getFirestoreDoc<unknown>("kpsc_study_states", cleanUser)
      : null;
    if (!existingRaw && !useCloud) {
      try {
        existingRaw = JSON.parse(await readFile(syncFile, "utf8")) as unknown;
      } catch {
        existingRaw = null;
      }
    }
    const existing: StudyEngineState | null = existingRaw
      ? sanitizeStudyEngineState(existingRaw)
      : null;

    if (req.method === "GET") {
      return {
        status: 200,
        body: {
          ok: true,
          storage: useCloud ? "firestore" : "local",
          has_cloud_state: Boolean(existing),
          state: existing,
        },
      };
    }

    const incomingRaw = (req.body && typeof req.body === "object"
      ? (req.body as { state?: unknown }).state
      : undefined);
    const incoming = sanitizeStudyEngineState(incomingRaw);
    if (!incoming) {
      return { status: 400, body: { error: "invalid_study_state" } };
    }

    const merged = mergeStudyEngineStates(existing, incoming);

    if (useCloud) {
      const saved = await setFirestoreDoc("kpsc_study_states", cleanUser, merged);
      if (saved !== "ok") {
        return {
          status: 503,
          body: { error: "cloud_storage_unavailable", reason: "Could not persist study state to Firestore." },
        };
      }
    } else {
      await mkdir(syncDir, { recursive: true });
      await writeFile(syncFile, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
    }
    return {
      status: 200,
      body: {
        ok: true,
        storage: useCloud ? "firestore" : "local",
        synced_at: new Date().toISOString(),
        state: merged,
      },
    };
  }

  // ---- Automated Alerts (/api/alerts/feed, /api/alerts/subscribe, /api/alerts/dispatch) ----
  if (req.method === "GET" && req.pathname === "/api/alerts/feed") {
    if (!req.authUser) {
      return { status: 401, body: { error: "authentication_required" } };
    }
    const cleanUser = req.authUser.user_id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const useCloud = isFirestoreEnabled();
    const syncFile = path.join(repoRoot, "storage", "sync", `study-state-${cleanUser}.json`);
    const legacySyncFile = path.join(repoRoot, ".kpsc-local", "study-states", `${cleanUser}.json`);
    let existingRaw: unknown = useCloud
      ? await getFirestoreDoc("kpsc_study_states", cleanUser)
      : null;
    if (!existingRaw && !useCloud) {
      try {
        existingRaw = JSON.parse(await readFile(syncFile, "utf8")) as unknown;
      } catch {
        try {
          existingRaw = JSON.parse(await readFile(legacySyncFile, "utf8")) as unknown;
        } catch {
          existingRaw = null;
        }
      }
    }
    const state = sanitizeStudyEngineState(existingRaw) ?? sanitizeStudyEngineState({ version: 1 })!;
    let calendar: ExamCalendarDocument;
    try {
      const calPath = path.join(repoRoot, "content", "calendar", "exam-calendar.json");
      calendar = JSON.parse(await readFile(calPath, "utf8")) as ExamCalendarDocument;
    } catch {
      return { status: 500, body: { error: "calendar_unavailable" } };
    }
    const alerts = generateUserAlerts(state, calendar);
    return {
      status: 200,
      body: {
        ok: true,
        generated_at: new Date().toISOString(),
        count: alerts.length,
        alerts,
      },
    };
  }

  if (req.method === "POST" && req.pathname === "/api/alerts/subscribe") {
    if (!req.authUser) {
      return { status: 401, body: { error: "authentication_required" } };
    }
    const payload = (req.body && typeof req.body === "object" ? req.body : {}) as {
      browser_notifications?: unknown;
      email_digest?: unknown;
      email?: unknown;
      deadline_days_before?: unknown;
    };
    const cleanUser = req.authUser.user_id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const emailStr =
      typeof payload.email === "string" && payload.email.trim().length <= 160
        ? payload.email.trim()
        : null;
    const subRecord = {
      user_id: req.authUser.user_id,
      handle: req.authUser.handle,
      browser_notifications: Boolean(payload.browser_notifications),
      email_digest: Boolean(payload.email_digest),
      email: emailStr,
      deadline_days_before: Array.isArray(payload.deadline_days_before)
        ? payload.deadline_days_before.filter((d): d is number => typeof d === "number" && d >= 0 && d <= 60).slice(0, 5)
        : [7, 3, 1],
      updated_at: new Date().toISOString(),
    };
    const useCloud = isFirestoreEnabled();
    if (useCloud) {
      const saved = await setFirestoreDoc("kpsc_alert_subscriptions", cleanUser, subRecord);
      if (saved !== "ok") {
        return {
          status: 503,
          body: { error: "cloud_storage_unavailable", reason: "Could not save alert subscription." },
        };
      }
    } else {
      const subDir = path.join(repoRoot, ".kpsc-local", "alert-subscriptions");
      await mkdir(subDir, { recursive: true });
      await writeFile(path.join(subDir, `${cleanUser}.json`), `${JSON.stringify(subRecord, null, 2)}\n`, "utf8");
    }
    return {
      status: 200,
      body: {
        ok: true,
        storage: useCloud ? "firestore" : "local",
        subscription: subRecord,
      },
    };
  }

  if (req.method === "POST" && req.pathname === "/api/alerts/dispatch") {
    const expectedSecret = process.env.ALERTS_CRON_SECRET?.trim() || "";
    const providedSecret = req.cronSecret?.trim() || "";
    if (!expectedSecret) {
      return { status: 503, body: { error: "cron_secret_not_configured" } };
    }
    const expBuf = Buffer.from(expectedSecret, "utf8");
    const provBuf = Buffer.from(providedSecret, "utf8");
    if (expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
      return { status: 403, body: { error: "invalid_cron_secret" } };
    }
    let calendar: ExamCalendarDocument;
    try {
      const calPath = path.join(repoRoot, "content", "calendar", "exam-calendar.json");
      calendar = JSON.parse(await readFile(calPath, "utf8")) as ExamCalendarDocument;
    } catch {
      return { status: 500, body: { error: "calendar_unavailable" } };
    }
    const sampleAlerts = generateUserAlerts(
      sanitizeStudyEngineState({ version: 1 })!,
      calendar,
    );
    const urgentDeadlines = sampleAlerts.filter((a) => a.category === "deadline");
    return {
      status: 200,
      body: {
        ok: true,
        dispatched_at: new Date().toISOString(),
        calendar_curated_at: calendar.curated_at,
        urgent_deadline_alerts: urgentDeadlines.length,
        total_active_entries: calendar.entries.length,
      },
    };
  }

  // ---- Public Error Reports (/api/error-reports) ----
  if (req.method === "POST" && req.pathname === "/api/error-reports") {
    const payload = (req.body ?? {}) as {
      entity_type?: unknown;
      entity_id?: unknown;
      reason?: unknown;
      reported_by?: unknown;
      details?: unknown;
    };
    const validEntities = new Set(["lesson", "question", "textbook_page", "source", "exam_config"]);
    if (
      typeof payload.entity_type !== "string" ||
      !validEntities.has(payload.entity_type) ||
      typeof payload.entity_id !== "string" ||
      payload.entity_id.trim().length < 2 ||
      payload.entity_id.trim().length > 160 ||
      typeof payload.reason !== "string" ||
      payload.reason.trim().length < 3 ||
      payload.reason.trim().length > 1000
    ) {
      return { status: 400, body: { error: "invalid_error_report_payload" } };
    }
    let sanitizedDetails: Record<string, unknown> | undefined;
    if (payload.details !== undefined) {
      if (!payload.details || typeof payload.details !== "object" || Array.isArray(payload.details)) {
        return { status: 400, body: { error: "invalid_error_report_payload" } };
      }
      if (JSON.stringify(payload.details).length > 4000) {
        return { status: 400, body: { error: "error_report_details_too_large" } };
      }
      sanitizedDetails = payload.details as Record<string, unknown>;
    }

    const slug = payload.entity_id
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const stamp = Date.now().toString(36);
    const rand = crypto.randomBytes(3).toString("hex");
    const itemId = `err-${slug || "item"}-${stamp}-${rand}`;
    const reportedBy = req.authUser
      ? req.authUser.handle
      : typeof payload.reported_by === "string" && payload.reported_by.trim()
        ? payload.reported_by.trim().slice(0, 64)
        : "anonymous";

    const item: ReviewItem = {
      item_id: itemId,
      queue_type: "user_error_report",
      entity_type: payload.entity_type as ReviewItem["entity_type"],
      entity_id: payload.entity_id.trim(),
      status: "open",
      reason: payload.reason.trim(),
      reported_by: reportedBy,
      ...(sanitizedDetails ? { details: sanitizedDetails } : {}),
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    };
    if (isFirestoreEnabled()) {
      const saved = await setFirestoreDoc("kpsc_error_reports", itemId, item);
      if (saved !== "ok") {
        return {
          status: 503,
          body: { error: "cloud_storage_unavailable", reason: "Could not save error report to cloud." },
        };
      }
    } else {
      const queueDir = path.join(repoRoot, "content", "queues", "review");
      await mkdir(queueDir, { recursive: true });
      await writeFile(path.join(queueDir, `${itemId}.json`), `${JSON.stringify(item, null, 2)}\n`, "utf8");
    }
    return { status: 201, body: { ok: true, item_id: itemId, status: item.status } };
  }

  return { status: 404, body: { error: "not_found" } };
}
