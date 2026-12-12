import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  applyOcrCorrection,
  assembleExamMock,
  authorizeRoute,
  computeCoverageMatrix,
  computePaperAnalytics,
  createEmptyProgressSnapshot,
  detectWeakTopics,
  ForbiddenRoleError,
  generateStudyPlan,
  listReviewQueue,
  reconcileProgressSnapshots,
  scoreMockAttempt,
  searchTextbooksFts,
} from "../../../packages/core/src/index.ts";
import type {
  AccessRulesConfig,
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

export interface ApiRequest {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  role: RoleName;
  body?: unknown;
}

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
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

/**
 * Role-gated API dispatcher enforcing `config/access-rules.json` fail-closed defaults
 * across public routes, member-gated FTS5 textbook search, and reviewer OCR verification.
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
    const cleanUser = rawUser.trim();
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(cleanUser)) {
      return { status: 400, body: { error: "invalid_user_id" } };
    }
    const syncDir = path.join(repoRoot, "storage", "sync");
    const syncFile = path.join(syncDir, `${cleanUser}.json`);
    let existing: UserProgressSnapshot;
    try {
      existing = JSON.parse(await readFile(syncFile, "utf8")) as UserProgressSnapshot;
    } catch {
      existing = createEmptyProgressSnapshot(cleanUser, "1970-01-01T00:00:00.000Z");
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
    await mkdir(syncDir, { recursive: true });
    await writeFile(syncFile, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
    return { status: 200, body: { ok: true, snapshot: merged } };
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
        : {}),
      ...(payload.details && typeof payload.details === "object" ? { details: payload.details } : {}),
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    };
    const queueDir = path.join(repoRoot, "content", "queues", "review");
    await mkdir(queueDir, { recursive: true });
    await writeFile(path.join(queueDir, `${itemId}.json`), `${JSON.stringify(item, null, 2)}\n`, "utf8");
    return { status: 201, body: { ok: true, item_id: itemId, status: item.status } };
  }

  if (req.method === "GET" && req.pathname === "/api/reviewer/queue") {
    const queueType = req.searchParams.get("type") ?? undefined;
    const status = req.searchParams.get("status") ?? undefined;
    const items = await listReviewQueue(repoRoot, { queueType, status });
    return { status: 200, body: { total: items.length, items } };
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
      !payload.reviewer_id
    ) {
      return { status: 400, body: { error: "missing_required_fields" } };
    }
    try {
      const result = await applyOcrCorrection(repoRoot, {
        role: req.role,
        textbookId: payload.textbook_id,
        pageNo: payload.page_no,
        correctedText: payload.corrected_text,
        reviewerId: payload.reviewer_id,
      });
      return { status: 200, body: { ok: true, ...result } };
    } catch (err) {
      if (err instanceof ForbiddenRoleError) {
        return { status: 403, body: { error: "forbidden", reason: err.message } };
      }
      return { status: 400, body: { error: (err as Error).message } };
    }
  }

  return { status: 404, body: { error: "not_found" } };
}
