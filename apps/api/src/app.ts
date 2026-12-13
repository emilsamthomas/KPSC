import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  applyOcrCorrection,
  approveDraftSourceCheck,
  approveWaitlistApplication,
  assembleExamMock,
  authenticateWithPassphrase,
  AuthError,
  authorizeRoute,
  buildClearSessionSetCookies,
  buildSessionSetCookies,
  computeCoverageMatrix,
  computePaperAnalytics,
  createEmptyProgressSnapshot,
  detectWeakTopics,
  ForbiddenRoleError,
  generateStudyPlan,
  getEffectivePermissions,
  issueInviteCode,
  issueSingleUseResetCode,
  listInvites,
  listLessonDrafts,
  listReviewQueue,
  listUsers,
  listWaitlistApplications,
  publishApprovedDraft,
  reconcileProgressSnapshots,
  recoverUserAccount,
  redeemInviteCode,
  registerPublicMember,
  reopenUnverifiedDraft,
  requestChangesOnDraft,
  revokeInvite,
  saveLessonDraft,
  scoreMockAttempt,
  searchTextbooksFts,
  submitLessonDraft,
  submitWaitlistApplication,
  triageReviewItem,
  updateUserAccess,
  WorkflowError,
} from "../../../packages/core/src/index.ts";
import type {
  AccessRulesConfig,
  AuthenticatedUser,
  ExamConfig,
  LessonDocument,
  MockAttemptResponse,
  MockQuestionItem,
  QuestionPaper,
  ReviewItem,
  RoleName,
  TextbookDocument,
  UserProgressSnapshot,
} from "../../../packages/core/src/index.ts";
import {
  ensureCloudSessionSecret,
  getFirestoreDoc,
  hydrateUserByHandleFromCloud,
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
  body?: unknown;
}

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
  cookies?: string[];
}

async function loadJsonList<T>(dir: string): Promise<T[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const out: T[] = [];
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...(await loadJsonList<T>(full)));
      else if (e.isFile() && e.name.endsWith(".json")) {
        out.push(JSON.parse(await readFile(full, "utf8")) as T);
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function buildMockPool(repoRoot: string): Promise<{
  pool: MockQuestionItem[];
  lessons: LessonDocument[];
  exams: ExamConfig[];
}> {
  const [exams, lessons, papers] = await Promise.all([
    loadJsonList<ExamConfig>(path.join(repoRoot, "content", "exams")),
    loadJsonList<LessonDocument>(path.join(repoRoot, "content", "lessons")),
    loadJsonList<QuestionPaper>(path.join(repoRoot, "content", "papers")),
  ]);
  const pool: MockQuestionItem[] = [];
  for (const lesson of lessons) {
    if (lesson.workflow_state !== "published") continue;
    for (const m of lesson.practice_mcqs) {
      pool.push({
        question_id: `${lesson.lesson_id}:${m.mcq_id}`,
        module_id: lesson.module_id,
        topic_ids: [lesson.topic_id],
        stem: m.stem,
        options: m.options,
        correct_option: m.correct_option,
        key_status: "unchanged",
        explanation: m.explanation,
        citation_ids: m.citation_ids,
      });
    }
  }
  for (const paper of papers) {
    for (const q of paper.questions) {
      if (q.review_status === "flagged") continue;
      pool.push({
        question_id: q.question_id,
        topic_ids: q.topic_ids,
        stem: q.stem,
        options: q.options,
        correct_option: q.final_answer,
        key_status: q.key_status,
      });
    }
  }
  return { pool, lessons, exams };
}

async function getRules(repoRoot: string): Promise<AccessRulesConfig> {
  const raw = await readFile(path.join(repoRoot, "config", "access-rules.json"), "utf8");
  return JSON.parse(raw) as AccessRulesConfig;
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
  return null;
}

/**
 * Role-gated API dispatcher enforcing `config/access-rules.json` fail-closed defaults
 * across public routes, invite auth, member mocks/planner/sync/search, contributor drafts,
 * reviewer queues, and admin user/invite management.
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

async function dispatchAuthorizedRequest(
  req: ApiRequest,
  repoRoot: string,
  rules: AccessRulesConfig,
): Promise<ApiResponse> {
  const actorId = req.authUser?.user_id ?? req.role;
  const cookieName = rules.auth.session_cookie_name;
  const isSecure = Boolean(req.isSecure);

  if (req.method === "GET" && req.pathname === "/api/public/status") {
    const matrix = await computeCoverageMatrix(repoRoot);
    return {
      status: 200,
      body: {
        ok: true,
        disclaimer: rules.disclaimer.text_en,
        totals: matrix.totals,
      },
    };
  }

  if (req.method === "POST" && req.pathname === "/api/waitlist") {
    if (!rules.auth.waitlist_enabled) {
      return { status: 404, body: { error: "waitlist_disabled" } };
    }
    const payload = (req.body ?? {}) as {
      handle_or_name?: string;
      handleOrName?: string;
      contact?: string;
      target_exam_ids?: string[];
      targetExamIds?: string[];
      note?: string;
    };
    const entry = submitWaitlistApplication(repoRoot, {
      handleOrName: payload.handle_or_name ?? payload.handleOrName ?? "",
      contact: payload.contact,
      targetExamIds: payload.target_exam_ids ?? payload.targetExamIds,
      note: payload.note,
    });
    return { status: 201, body: { ok: true, entry } };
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
    const payload = (req.body ?? {}) as { handle?: string; passphrase?: string };
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, payload.handle ?? "");
    const result = registerPublicMember(repoRoot, {
      handle: payload.handle ?? "",
      passphrase: payload.passphrase ?? "",
    });
    await persistUserToCloud(repoRoot, result.user.user_id);
    return {
      status: 201,
      body: {
        ok: true,
        user: result.user,
        recovery_code: result.recovery_code,
      },
      cookies: buildSessionSetCookies(result.session_token, result.ttl_seconds, cookieName, isSecure),
    };
  }

  if (req.method === "POST" && req.pathname === "/api/auth/redeem") {
    const payload = (req.body ?? {}) as {
      invite_code?: string;
      handle?: string;
      passphrase?: string;
    };
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, payload.handle ?? "");
    const result = redeemInviteCode(repoRoot, {
      inviteCode: payload.invite_code ?? "",
      handle: payload.handle ?? "",
      passphrase: payload.passphrase ?? "",
    });
    await persistUserToCloud(repoRoot, result.user.user_id);
    return {
      status: 201,
      body: {
        ok: true,
        user: result.user,
        recovery_code: result.recovery_code,
      },
      cookies: buildSessionSetCookies(result.session_token, result.ttl_seconds, cookieName, isSecure),
    };
  }

  if (req.method === "POST" && req.pathname === "/api/auth/login") {
    const payload = (req.body ?? {}) as { handle?: string; passphrase?: string };
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, payload.handle ?? "");
    const result = authenticateWithPassphrase(repoRoot, {
      handle: payload.handle ?? "",
      passphrase: payload.passphrase ?? "",
    });
    return {
      status: 200,
      body: { ok: true, user: result.user },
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
      handle?: string;
      new_passphrase?: string;
      recovery_code?: string;
      reset_code?: string;
    };
    await ensureCloudSessionSecret(repoRoot);
    await hydrateUserByHandleFromCloud(repoRoot, payload.handle ?? "");
    const result = recoverUserAccount(repoRoot, {
      handle: payload.handle ?? "",
      newPassphrase: payload.new_passphrase ?? "",
      recoveryCode: payload.recovery_code,
      resetCode: payload.reset_code,
    });
    await persistUserToCloud(repoRoot, result.user.user_id);
    return {
      status: 200,
      body: {
        ok: true,
        user: result.user,
        recovery_code: result.recovery_code,
      },
      cookies: buildSessionSetCookies(result.session_token, result.ttl_seconds, cookieName, isSecure),
    };
  }

  // ---- Textbooks & Mocks / Planner / Sync ----
  if (req.method === "GET" && req.pathname === "/api/textbooks/search") {
    const q = (req.searchParams.get("q") ?? "").trim();
    const medium = (req.searchParams.get("medium") as "ml" | "en" | null) ?? undefined;
    const classRaw = req.searchParams.get("class");
    const classLevel = classRaw ? Number(classRaw) : undefined;
    const dbPath = path.join(repoRoot, "storage", "fts", "kpsc_library.sqlite");
    const hits = searchTextbooksFts(dbPath, q, { medium, classLevel, limit: 30 });
    return {
      status: 200,
      body: { query: q, total: hits.length, hits },
    };
  }

  if (req.method === "GET" && req.pathname.startsWith("/api/textbooks/")) {
    const tbId = req.pathname.replace("/api/textbooks/", "").trim();
    if (!tbId || tbId.includes("..") || tbId.includes("/")) {
      return { status: 400, body: { error: "invalid_textbook_id" } };
    }
    try {
      const tbPath = path.join(repoRoot, "content", "textbooks", `${tbId}.json`);
      const doc = JSON.parse(await readFile(tbPath, "utf8")) as TextbookDocument;
      return { status: 200, body: doc as unknown as Record<string, unknown> };
    } catch {
      return { status: 404, body: { error: "textbook_not_found", textbook_id: tbId } };
    }
  }

  if (req.method === "GET" && req.pathname === "/api/mocks/list") {
    const { pool, exams } = await buildMockPool(repoRoot);
    return {
      status: 200,
      body: {
        available_pool_size: pool.length,
        exams: exams.map((ex) => ({
          exam_id: ex.exam_id,
          title: ex.title,
          pattern_status: ex.pattern.status,
          scoring_status: ex.scoring.status,
          total_questions: ex.pattern.status === "confirmed" ? ex.pattern.total_questions : 25,
          duration_minutes: ex.pattern.status === "confirmed" ? ex.pattern.duration_minutes : 30,
        })),
      },
    };
  }

  if (req.method === "POST" && req.pathname === "/api/mocks/score") {
    const payload = (req.body ?? {}) as {
      exam_id?: string;
      questions?: MockQuestionItem[];
      responses?: MockAttemptResponse[];
      max_questions?: number;
    };
    if (!payload.exam_id || payload.exam_id.includes("..") || payload.exam_id.includes("/")) {
      return { status: 400, body: { error: "invalid_exam_id" } };
    }
    const { pool, lessons, exams } = await buildMockPool(repoRoot);
    const exam = exams.find((e) => e.exam_id === payload.exam_id);
    if (!exam) {
      return { status: 404, body: { error: "exam_not_found", exam_id: payload.exam_id } };
    }
    const assembled = payload.questions
      ? { questions: payload.questions }
      : assembleExamMock(exam, pool, { maxQuestions: payload.max_questions });
    const score = scoreMockAttempt(exam, assembled.questions, payload.responses ?? []);
    const weakTopics = detectWeakTopics(
      score.topic_breakdown.map((t) => ({
        topic_id: t.topic_id,
        attempted: t.correct + t.wrong,
        correct: t.correct,
      })),
      lessons,
    );
    return {
      status: 200,
      body: {
        score,
        weak_topics: weakTopics,
      },
    };
  }

  if (req.method === "POST" && req.pathname === "/api/planner/generate") {
    const payload = (req.body ?? {}) as {
      target_exam_ids?: string[];
      exam_date_iso?: string;
      hours_per_day?: number;
      start_date_iso?: string;
      days_count?: number;
      completed_lesson_ids?: string[];
      due_flashcards_count?: number;
      topic_stats?: Array<{ topic_id: string; attempted: number; correct: number }>;
    };
    const { lessons, exams } = await buildMockPool(repoRoot);
    const targetIds = new Set(payload.target_exam_ids ?? []);
    const targetExams = targetIds.size > 0 ? exams.filter((e) => targetIds.has(e.exam_id)) : exams.slice(0, 1);
    const weakTopics = detectWeakTopics(payload.topic_stats ?? [], lessons);
    const plan = generateStudyPlan({
      targetExams,
      lessons,
      completedLessonIds: payload.completed_lesson_ids ?? [],
      weakTopics,
      dueFlashcardsCount: payload.due_flashcards_count ?? 0,
      hoursPerDay: typeof payload.hours_per_day === "number" ? payload.hours_per_day : 2,
      startDateIso: payload.start_date_iso ?? new Date().toISOString().slice(0, 10),
      ...(payload.exam_date_iso ? { examDateIso: payload.exam_date_iso } : {}),
      ...(typeof payload.days_count === "number" ? { daysCount: payload.days_count } : {}),
    });
    return { status: 200, body: plan as unknown as Record<string, unknown> };
  }

  if (req.pathname === "/api/sync/progress" && (req.method === "GET" || req.method === "POST")) {
    const rawUser =
      req.method === "GET"
        ? (req.searchParams.get("user_id") ?? "")
        : String(((req.body ?? {}) as { user_id?: string }).user_id ?? "");
    const requestedUser = rawUser.trim();

    let cleanUser: string;
    if (req.authUser) {
      if (requestedUser && requestedUser !== req.authUser.user_id) {
        return {
          status: 403,
          body: {
            error: "forbidden_user_mismatch",
            reason: "Authenticated users can only sync their own progress snapshot.",
          },
        };
      }
      cleanUser = req.authUser.user_id;
    } else {
      cleanUser = requestedUser;
      if (!/^[a-zA-Z0-9_-]{2,64}$/.test(cleanUser)) {
        return { status: 400, body: { error: "invalid_user_id" } };
      }
    }

    const syncDir = path.join(repoRoot, "storage", "sync");
    const syncFile = path.join(syncDir, `${cleanUser}.json`);
    const useCloud = isFirestoreEnabled();
    let existing: UserProgressSnapshot | null = useCloud
      ? await getFirestoreDoc<UserProgressSnapshot>("kpsc_progress", cleanUser)
      : null;
    if (!existing) {
      try {
        existing = JSON.parse(await readFile(syncFile, "utf8")) as UserProgressSnapshot;
      } catch {
        existing = createEmptyProgressSnapshot(cleanUser, "1970-01-01T00:00:00.000Z");
      }
    }
    if (req.method === "GET") {
      return { status: 200, body: existing as unknown as Record<string, unknown> };
    }
    const incoming = ((req.body ?? {}) as { snapshot?: UserProgressSnapshot }).snapshot;
    if (!incoming || incoming.version !== 1) {
      return { status: 400, body: { error: "invalid_progress_snapshot" } };
    }
    const merged = reconcileProgressSnapshots(
      { ...incoming, user_id: cleanUser },
      { ...existing, user_id: cleanUser },
    );
    if (useCloud) {
      await setFirestoreDoc("kpsc_progress", cleanUser, merged);
    } else {
      await mkdir(syncDir, { recursive: true });
      await writeFile(syncFile, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
    }
    return { status: 200, body: { ok: true, storage: useCloud ? "firestore" : "local", snapshot: merged } };
  }

  if (req.pathname === "/api/sync/study-state" && (req.method === "GET" || req.method === "POST")) {
    if (!req.authUser) {
      return {
        status: 401,
        body: { error: "unauthorized", reason: "Sign in to sync your study state across devices." },
      };
    }
    const cleanUser = req.authUser.user_id;
    const syncDir = path.join(repoRoot, "storage", "sync");
    const syncFile = path.join(syncDir, `study-state-${cleanUser}.json`);
    const useCloud = isFirestoreEnabled();

    type StudyStatePayload = {
      version: 1;
      profile: {
        exam_id: string;
        exam_date: string;
        hours_per_day: number;
        language: string;
        onboarded: boolean;
        updated_at: string;
      };
      topic_stats: Record<
        string,
        { topic_id: string; lesson_id: string; module_id: string; correct: number; wrong: number; attempts: number; last_seen: string }
      >;
      error_log: Array<{ question_id: string; created_at: string; [k: string]: unknown }>;
      auto_cards: Array<{ card_id: string; created_at: string; [k: string]: unknown }>;
      lesson_revisits: Record<
        string,
        { lesson_id: string; topic_id: string; module_id: string; wrong_count: number; last_wrong_at: string; cleared: boolean }
      >;
      daily_log: Record<
        string,
        { questions_answered: number; correct: number; wrong: number; cards_reviewed: number; lessons_revisited: number }
      >;
    };

    let existing: StudyStatePayload | null = useCloud
      ? await getFirestoreDoc<StudyStatePayload>("kpsc_study_states", cleanUser)
      : null;
    if (!existing && !useCloud) {
      try {
        existing = JSON.parse(await readFile(syncFile, "utf8")) as StudyStatePayload;
      } catch {
        existing = null;
      }
    }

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

    const incoming = ((req.body ?? {}) as { state?: StudyStatePayload }).state;
    if (!incoming || incoming.version !== 1 || !incoming.profile) {
      return { status: 400, body: { error: "invalid_study_state" } };
    }

    let merged: StudyStatePayload;
    if (!existing) {
      merged = incoming;
    } else {
      const newerProfile =
        (incoming.profile.updated_at || "") >= (existing.profile.updated_at || "")
          ? incoming.profile
          : existing.profile;

      const topic_stats: StudyStatePayload["topic_stats"] = { ...existing.topic_stats };
      for (const [tid, inc] of Object.entries(incoming.topic_stats ?? {})) {
        const cur = topic_stats[tid];
        if (!cur || inc.attempts > cur.attempts || (inc.attempts === cur.attempts && inc.last_seen >= cur.last_seen)) {
          topic_stats[tid] = inc;
        }
      }

      const errMap = new Map<string, StudyStatePayload["error_log"][number]>();
      for (const e of [...(incoming.error_log ?? []), ...(existing.error_log ?? [])]) {
        const prev = errMap.get(e.question_id);
        if (!prev || (e.created_at || "") > (prev.created_at || "")) errMap.set(e.question_id, e);
      }
      const error_log = Array.from(errMap.values())
        .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
        .slice(0, 300);

      const cardMap = new Map<string, StudyStatePayload["auto_cards"][number]>();
      for (const c of [...(incoming.auto_cards ?? []), ...(existing.auto_cards ?? [])]) {
        if (!cardMap.has(c.card_id)) cardMap.set(c.card_id, c);
      }
      const auto_cards = Array.from(cardMap.values()).slice(0, 250);

      const lesson_revisits: StudyStatePayload["lesson_revisits"] = { ...existing.lesson_revisits };
      for (const [lid, inc] of Object.entries(incoming.lesson_revisits ?? {})) {
        const cur = lesson_revisits[lid];
        if (!cur || (inc.last_wrong_at || "") >= (cur.last_wrong_at || "")) {
          lesson_revisits[lid] = inc;
        }
      }

      const daily_log: StudyStatePayload["daily_log"] = { ...existing.daily_log };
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

      merged = {
        version: 1,
        profile: newerProfile,
        topic_stats,
        error_log,
        auto_cards,
        lesson_revisits,
        daily_log,
      };
    }

    if (useCloud) {
      const saved = await setFirestoreDoc("kpsc_study_states", cleanUser, merged);
      if (!saved) {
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

  if (req.method === "GET" && req.pathname === "/api/analytics/advanced/papers") {
    const analytics = await computePaperAnalytics(repoRoot);
    return {
      status: 200,
      body: analytics as unknown as Record<string, unknown>,
    };
  }

  if (req.method === "POST" && req.pathname === "/api/error-reports") {
    const payload = (req.body ?? {}) as {
      entity_type?: unknown;
      entity_id?: unknown;
      reason?: unknown;
      reported_by?: unknown;
      details?: Record<string, unknown>;
    };
    const validEntities = new Set(["lesson", "question", "textbook_page", "source", "exam_config"]);
    if (
      typeof payload.entity_type !== "string" ||
      !validEntities.has(payload.entity_type) ||
      typeof payload.entity_id !== "string" ||
      payload.entity_id.trim().length < 2 ||
      typeof payload.reason !== "string" ||
      payload.reason.trim().length < 3
    ) {
      return { status: 400, body: { error: "invalid_error_report_payload" } };
    }
    const slug = payload.entity_id
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const stamp = Date.now().toString(36);
    const itemId = `err-${slug || "item"}-${stamp}`;
    const item: ReviewItem & { reported_by?: string } = {
      item_id: itemId,
      queue_type: "user_error_report",
      entity_type: payload.entity_type as ReviewItem["entity_type"],
      entity_id: payload.entity_id.trim(),
      status: "open",
      reason: payload.reason.trim(),
      ...(typeof payload.reported_by === "string" && payload.reported_by.trim()
        ? { reported_by: payload.reported_by.trim() }
        : req.authUser
          ? { reported_by: req.authUser.handle }
          : {}),
      ...(payload.details && typeof payload.details === "object" ? { details: payload.details } : {}),
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    };
    const queueDir = path.join(repoRoot, "content", "queues", "review");
    await mkdir(queueDir, { recursive: true });
    await writeFile(path.join(queueDir, `${itemId}.json`), `${JSON.stringify(item, null, 2)}\n`, "utf8");
    return { status: 201, body: { ok: true, item_id: itemId, status: item.status } };
  }

  // ---- Contributor Workflow Endpoints (/api/contributor/*) ----
  if (req.method === "GET" && req.pathname === "/api/contributor/drafts") {
    const drafts = await listLessonDrafts(repoRoot, req.role);
    return { status: 200, body: { total: drafts.length, drafts } };
  }

  if (req.method === "POST" && req.pathname === "/api/contributor/drafts") {
    const bodyObj = (req.body ?? {}) as { lesson?: LessonDocument } & Partial<LessonDocument>;
    const lesson = (bodyObj.lesson ?? bodyObj) as LessonDocument;
    if (!lesson || typeof lesson.lesson_id !== "string") {
      return { status: 400, body: { error: "invalid_draft_payload" } };
    }
    const saved = await saveLessonDraft(repoRoot, {
      actorId,
      actorRole: req.role,
      lesson,
    });
    return { status: 200, body: { ok: true, draft: saved } };
  }

  if (req.method === "POST" && req.pathname === "/api/contributor/drafts/submit") {
    const payload = (req.body ?? {}) as { lesson_id?: string; reference_date_iso?: string };
    const result = await submitLessonDraft(repoRoot, {
      actorId,
      actorRole: req.role,
      lessonId: payload.lesson_id ?? "",
      referenceDateIso: payload.reference_date_iso,
    });
    return { status: 200, body: result as unknown as Record<string, unknown> };
  }

  if (req.method === "POST" && req.pathname === "/api/contributor/drafts/reopen") {
    const payload = (req.body ?? {}) as { lesson_id?: string };
    const draft = await reopenUnverifiedDraft(repoRoot, {
      actorId,
      actorRole: req.role,
      lessonId: payload.lesson_id ?? "",
    });
    return { status: 200, body: { ok: true, draft } };
  }

  // ---- Reviewer Endpoints (/api/reviewer/*) ----
  if (req.method === "GET" && req.pathname === "/api/reviewer/queue") {
    const queueType = req.searchParams.get("type") ?? undefined;
    const status = req.searchParams.get("status") ?? undefined;
    const items = await listReviewQueue(repoRoot, { queueType, status });
    return { status: 200, body: { total: items.length, items } };
  }

  if (req.method === "POST" && req.pathname === "/api/reviewer/queue/triage") {
    const payload = (req.body ?? {}) as {
      item_id?: string;
      status?: "in_review" | "resolved" | "rejected";
      resolution_note?: string;
      reviewer_id?: string;
    };
    if (!payload.status || !["in_review", "resolved", "rejected"].includes(payload.status)) {
      return { status: 400, body: { error: "invalid_triage_status" } };
    }
    const updated = await triageReviewItem(repoRoot, {
      reviewerId: req.authUser?.user_id ?? payload.reviewer_id ?? actorId,
      reviewerRole: req.role,
      itemId: payload.item_id ?? "",
      status: payload.status,
      resolutionNote: payload.resolution_note,
    });
    return { status: 200, body: { ok: true, item: updated } };
  }

  if (req.method === "POST" && req.pathname === "/api/reviewer/drafts/approve") {
    const payload = (req.body ?? {}) as {
      lesson_id?: string;
      notes?: string;
      reviewer_id?: string;
      reference_date_iso?: string;
    };
    const draft = await approveDraftSourceCheck(repoRoot, {
      reviewerId: req.authUser?.user_id ?? payload.reviewer_id ?? actorId,
      reviewerRole: req.role,
      lessonId: payload.lesson_id ?? "",
      notes: payload.notes,
      referenceDateIso: payload.reference_date_iso,
    });
    return { status: 200, body: { ok: true, draft } };
  }

  if (req.method === "POST" && req.pathname === "/api/reviewer/drafts/request-changes") {
    const payload = (req.body ?? {}) as {
      lesson_id?: string;
      reason?: string;
      reviewer_id?: string;
    };
    const draft = await requestChangesOnDraft(repoRoot, {
      reviewerId: req.authUser?.user_id ?? payload.reviewer_id ?? actorId,
      reviewerRole: req.role,
      lessonId: payload.lesson_id ?? "",
      reason: payload.reason ?? "",
    });
    return { status: 200, body: { ok: true, draft } };
  }

  if (req.method === "POST" && req.pathname === "/api/reviewer/drafts/publish") {
    const payload = (req.body ?? {}) as {
      lesson_id?: string;
      reviewer_id?: string;
      reference_date_iso?: string;
    };
    const published = await publishApprovedDraft(repoRoot, {
      reviewerId: req.authUser?.user_id ?? payload.reviewer_id ?? actorId,
      reviewerRole: req.role,
      lessonId: payload.lesson_id ?? "",
      referenceDateIso: payload.reference_date_iso,
    });
    return { status: 200, body: { ok: true, ...published } };
  }

  if (req.method === "POST" && req.pathname === "/api/reviewer/ocr-verify") {
    const payload = (req.body ?? {}) as {
      textbook_id?: string;
      page_no?: number;
      corrected_text?: string;
      reviewer_id?: string;
    };
    if (
      !payload.textbook_id ||
      typeof payload.page_no !== "number" ||
      !payload.corrected_text ||
      !(payload.reviewer_id || req.authUser)
    ) {
      return { status: 400, body: { error: "missing_required_fields" } };
    }
    const result = await applyOcrCorrection(repoRoot, {
      role: req.role,
      textbookId: payload.textbook_id,
      pageNo: payload.page_no,
      correctedText: payload.corrected_text,
      reviewerId: payload.reviewer_id ?? actorId,
    });
    return { status: 200, body: { ok: true, ...result } };
  }

  // ---- Admin Endpoints (/api/admin/*) ----
  if (req.method === "GET" && req.pathname === "/api/admin/invites") {
    const invites = listInvites(repoRoot);
    return { status: 200, body: { total: invites.length, invites } };
  }

  if (req.method === "POST" && req.pathname === "/api/admin/invites/issue") {
    const payload = (req.body ?? {}) as {
      target_role?: RoleName;
      max_uses?: number;
      expires_in_days?: number;
      note?: string;
    };
    const invite = issueInviteCode(repoRoot, {
      issuedBy: actorId,
      targetRole: payload.target_role ?? "member",
      maxUses: payload.max_uses,
      expiresInDays: payload.expires_in_days,
      note: payload.note,
    });
    return { status: 201, body: { ok: true, invite } };
  }

  if (req.method === "POST" && req.pathname === "/api/admin/invites/revoke") {
    const payload = (req.body ?? {}) as { invite_id?: string };
    const result = revokeInvite(repoRoot, payload.invite_id ?? "");
    return { status: 200, body: { ok: true, ...result } };
  }

  if (req.method === "GET" && req.pathname === "/api/admin/waitlist") {
    const status = req.searchParams.get("status") ?? undefined;
    const entries = listWaitlistApplications(repoRoot, status);
    return { status: 200, body: { total: entries.length, entries } };
  }

  if (req.method === "POST" && req.pathname === "/api/admin/waitlist/approve") {
    const payload = (req.body ?? {}) as {
      entry_id?: string;
      target_role?: RoleName;
      expires_in_days?: number;
    };
    const result = approveWaitlistApplication(repoRoot, {
      entryId: payload.entry_id ?? "",
      approvedBy: actorId,
      targetRole: payload.target_role,
      expiresInDays: payload.expires_in_days,
    });
    return { status: 200, body: { ok: true, ...result } };
  }

  if (req.method === "GET" && req.pathname === "/api/admin/users") {
    const users = listUsers(repoRoot);
    return { status: 200, body: { total: users.length, users } };
  }

  if (req.method === "POST" && req.pathname === "/api/admin/users/role") {
    const payload = (req.body ?? {}) as {
      user_id?: string;
      role?: RoleName;
      status?: "active" | "revoked";
    };
    const user = updateUserAccess(repoRoot, {
      userId: payload.user_id ?? "",
      role: payload.role,
      status: payload.status,
    });
    return { status: 200, body: { ok: true, user } };
  }

  if (req.method === "POST" && req.pathname === "/api/admin/users/reset-code") {
    const payload = (req.body ?? {}) as { user_id?: string; ttl_minutes?: number };
    const result = issueSingleUseResetCode(repoRoot, {
      userId: payload.user_id ?? "",
      ttlMinutes: payload.ttl_minutes,
    });
    return { status: 200, body: { ok: true, ...result } };
  }

  return { status: 404, body: { error: "not_found" } };
}
