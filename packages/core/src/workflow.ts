import crypto from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { canTransitionWorkflow, hasPermission } from "./access.ts";
import { evaluateCitationAudit } from "./citations.ts";
import { ForbiddenRoleError, loadAccessRules } from "./review-queue.ts";
import { normalizeMalayalamText } from "./text-norm.ts";
import type {
  LessonDocument,
  ModuleDocument,
  ReviewItem,
  RoleName,
  SourceDocument,
  SourceHierarchyConfig,
  TextbookDocument,
} from "./types.ts";
import { createSchemaRegistry, validateMcqOptionIntegrity } from "./validator.ts";

const LESSON_SCHEMA_ID = "https://kpsc-self-study.local/schemas/lesson.schema.json";
const schemaRegistryCache = new Map<string, Awaited<ReturnType<typeof createSchemaRegistry>>>();

async function getCachedSchemaRegistry(repoRoot: string) {
  const key = path.resolve(repoRoot);
  let reg = schemaRegistryCache.get(key);
  if (!reg) {
    reg = await createSchemaRegistry(key);
    schemaRegistryCache.set(key, reg);
  }
  return reg;
}

export class WorkflowError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "WorkflowError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function nowIsoNoMs(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function assertValidLessonId(lessonId: string): string {
  const clean = typeof lessonId === "string" ? lessonId.trim() : "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean) || clean.length < 2 || clean.length > 120) {
    throw new WorkflowError("invalid_lesson_id", `Invalid lesson_id "${lessonId}".`, 400);
  }
  return clean;
}

function assertValidItemId(itemId: string): string {
  const clean = typeof itemId === "string" ? itemId.trim() : "";
  if (!/^(rev|unv|err)-[a-z0-9-]+$/.test(clean)) {
    throw new WorkflowError("invalid_item_id", `Invalid review item_id "${itemId}".`, 400);
  }
  return clean;
}

function draftsDir(repoRoot: string): string {
  return path.join(repoRoot, "storage", "drafts", "lessons");
}

function draftPath(repoRoot: string, lessonId: string): string {
  return path.join(draftsDir(repoRoot), `${lessonId}.json`);
}

function normalizeBilingual<T extends { en?: string; ml?: string }>(b: T): T {
  return {
    ...b,
    ...(typeof b.ml === "string" ? { ml: normalizeMalayalamText(b.ml) } : {}),
  };
}

function normalizeLessonStrings(lesson: LessonDocument): LessonDocument {
  return {
    ...lesson,
    title: {
      en: lesson.title.en,
      ml: normalizeMalayalamText(lesson.title.ml),
    },
    must_know_summary: {
      en: [...lesson.must_know_summary.en],
      ml: lesson.must_know_summary.ml.map((line) => normalizeMalayalamText(line)),
    },
    key_facts_table: lesson.key_facts_table.map((row) => ({
      ...row,
      label: { en: row.label.en, ml: normalizeMalayalamText(row.label.ml) },
      detail: { en: row.detail.en, ml: normalizeMalayalamText(row.detail.ml) },
    })),
    mnemonics: lesson.mnemonics.map((m) => ({
      target_concept: {
        en: m.target_concept.en,
        ml: normalizeMalayalamText(m.target_concept.ml),
      },
      hook: { en: m.hook.en, ml: normalizeMalayalamText(m.hook.ml) },
    })),
    practice_mcqs: lesson.practice_mcqs.map((q) => ({
      ...q,
      stem: normalizeBilingual(q.stem) as { en: string; ml: string },
      options: {
        A: normalizeBilingual(q.options.A) as { en: string; ml: string },
        B: normalizeBilingual(q.options.B) as { en: string; ml: string },
        C: normalizeBilingual(q.options.C) as { en: string; ml: string },
        D: normalizeBilingual(q.options.D) as { en: string; ml: string },
      },
      explanation: normalizeBilingual(q.explanation) as { en: string; ml: string },
    })),
    ...(lesson.flashcards
      ? {
          flashcards: lesson.flashcards.map((fc) => ({
            ...fc,
            front: { en: fc.front.en, ml: normalizeMalayalamText(fc.front.ml) },
            back: { en: fc.back.en, ml: normalizeMalayalamText(fc.back.ml) },
          })),
        }
      : {}),
  };
}

async function loadJsonMapFromDir<T>(
  dirPath: string,
  keyFn: (doc: T) => string,
): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return out;
    throw err;
  }
  for (const e of entries) {
    const full = path.join(dirPath, e.name);
    if (e.isDirectory()) {
      for (const [k, v] of await loadJsonMapFromDir(full, keyFn)) {
        out.set(k, v);
      }
    } else if (e.isFile() && e.name.endsWith(".json")) {
      const doc = JSON.parse(await readFile(full, "utf8")) as T;
      out.set(keyFn(doc), doc);
    }
  }
  return out;
}

async function readDraftOrThrow(repoRoot: string, lessonId: string): Promise<LessonDocument> {
  const cleanId = assertValidLessonId(lessonId);
  try {
    const raw = await readFile(draftPath(repoRoot, cleanId), "utf8");
    return JSON.parse(raw) as LessonDocument;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new WorkflowError("draft_not_found", `Lesson draft "${cleanId}" not found.`, 404);
    }
    throw err;
  }
}

async function writeDraft(repoRoot: string, lesson: LessonDocument): Promise<void> {
  await mkdir(draftsDir(repoRoot), { recursive: true });
  await writeFile(draftPath(repoRoot, lesson.lesson_id), `${JSON.stringify(lesson, null, 2)}\n`, "utf8");
}

async function auditLessonCandidate(
  repoRoot: string,
  lesson: LessonDocument,
  options: { referenceDateIso?: string; enforcePublishedSchema?: boolean } = {},
): Promise<{ errors: string[]; warnings: string[] }> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const referenceDateIso = options.referenceDateIso ?? new Date().toISOString().slice(0, 10);

  const [registry, sources, modules, textbooks, hierarchyRaw] = await Promise.all([
    getCachedSchemaRegistry(repoRoot),
    loadJsonMapFromDir<SourceDocument>(path.join(repoRoot, "content", "sources"), (d) => d.source_id),
    loadJsonMapFromDir<ModuleDocument>(path.join(repoRoot, "content", "modules"), (d) => d.module_id),
    loadJsonMapFromDir<TextbookDocument>(path.join(repoRoot, "content", "textbooks"), (d) => d.textbook_id),
    readFile(path.join(repoRoot, "config", "source-hierarchy.json"), "utf8"),
  ]);
  const hierarchy = JSON.parse(hierarchyRaw) as SourceHierarchyConfig;

  errors.push(
    ...registry.validateById(
      LESSON_SCHEMA_ID,
      lesson,
      `storage/drafts/lessons/${lesson.lesson_id}.json`,
    ),
  );

  const mod = modules.get(lesson.module_id);
  if (!mod) {
    errors.push(`unknown module_id "${lesson.module_id}"`);
  } else if (!mod.topics.some((t) => t.topic_id === lesson.topic_id)) {
    errors.push(`unknown topic_id "${lesson.topic_id}" for module "${lesson.module_id}"`);
  }

  if (lesson.must_know_summary.en.length !== lesson.must_know_summary.ml.length) {
    errors.push(
      `must_know_summary bilingual line count mismatch (en=${lesson.must_know_summary.en.length}, ml=${lesson.must_know_summary.ml.length})`,
    );
  }
  for (const [idx, mlLine] of lesson.must_know_summary.ml.entries()) {
    if (mlLine !== mlLine.normalize("NFC")) {
      errors.push(`must_know_summary.ml[${idx}] is not Unicode NFC normalized`);
    }
  }
  if (lesson.practice_mcqs.length < 10) {
    errors.push(`published lessons require at least 10 practice_mcqs (found ${lesson.practice_mcqs.length})`);
  }

  for (const cit of lesson.citations) {
    const tbId = cit.location?.textbook_id;
    if (!tbId) continue;
    const tb = textbooks.get(tbId);
    if (!tb) {
      warnings.push(`citation "${cit.citation_id}" references non-ingested textbook "${tbId}"`);
      continue;
    }
    const pFrom = cit.location?.page_from ?? 1;
    const pTo = cit.location?.page_to ?? pFrom;
    if (pFrom > pTo) {
      errors.push(`citation "${cit.citation_id}" has page_from (${pFrom}) > page_to (${pTo})`);
    }
    if (tb.total_pages && pTo > tb.total_pages) {
      errors.push(
        `citation "${cit.citation_id}" has page_to=${pTo} > total_pages=${tb.total_pages} of "${tbId}"`,
      );
    }
    if (
      typeof cit.location?.chapter_no === "number" &&
      !tb.chapters.some((ch) => ch.chapter_no === cit.location!.chapter_no)
    ) {
      errors.push(
        `citation "${cit.citation_id}" references missing chapter_no=${cit.location.chapter_no} in "${tbId}"`,
      );
    }
  }

  const lessonCitIds = new Set(lesson.citations.map((c) => c.citation_id));
  for (const mcq of lesson.practice_mcqs) {
    errors.push(...validateMcqOptionIntegrity(mcq, lesson.lesson_id));
    if (mcq.option_citations) {
      for (const [optKey, cits] of Object.entries(mcq.option_citations)) {
        for (const cid of cits ?? []) {
          if (!lessonCitIds.has(cid)) {
            errors.push(`MCQ "${mcq.mcq_id}" option ${optKey} references unknown citation "${cid}"`);
          }
        }
      }
    }
  }
  for (const fc of lesson.flashcards ?? []) {
    for (const cid of fc.citation_ids) {
      if (!lessonCitIds.has(cid)) {
        errors.push(`flashcard "${fc.card_id}" references unknown citation "${cid}"`);
      }
    }
  }

  const citationAudit = evaluateCitationAudit(lesson, sources, hierarchy, referenceDateIso);
  errors.push(...citationAudit.errors);
  warnings.push(...citationAudit.warnings);
  for (const stale of citationAudit.staleness_flags) {
    warnings.push(`[${stale.status}] ${stale.reason}`);
  }

  if (options.enforcePublishedSchema) {
    const pubSchemaErrs = registry.validateById(
      LESSON_SCHEMA_ID,
      { ...lesson, workflow_state: "published" },
      `publish-check:${lesson.lesson_id}`,
    );
    errors.push(...pubSchemaErrs);
  }

  return { errors, warnings };
}

async function resolveModuleTopicCheck(repoRoot: string, lesson: LessonDocument): Promise<void> {
  const modules = await loadJsonMapFromDir<ModuleDocument>(
    path.join(repoRoot, "content", "modules"),
    (d) => d.module_id,
  );
  const mod = modules.get(lesson.module_id);
  if (!mod) {
    throw new WorkflowError("unknown_module", `Unknown module_id "${lesson.module_id}".`, 400);
  }
  if (!mod.topics.some((t) => t.topic_id === lesson.topic_id)) {
    throw new WorkflowError(
      "unknown_topic",
      `Unknown topic_id "${lesson.topic_id}" for module "${lesson.module_id}".`,
      400,
    );
  }
}

export async function listLessonDrafts(
  repoRoot: string,
  actorRole: RoleName,
): Promise<LessonDocument[]> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, actorRole, "drafts:create_edit")) {
    throw new ForbiddenRoleError(`Role "${actorRole}" lacks drafts:create_edit permission.`);
  }
  const dir = draftsDir(repoRoot);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const drafts: LessonDocument[] = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isFile() && e.name.endsWith(".json")) {
      drafts.push(JSON.parse(await readFile(path.join(dir, e.name), "utf8")) as LessonDocument);
    }
  }
  return drafts;
}

export async function saveLessonDraft(
  repoRoot: string,
  input: {
    actorId: string;
    actorRole: RoleName;
    lesson: LessonDocument;
  },
): Promise<LessonDocument> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, input.actorRole, "drafts:create_edit")) {
    throw new ForbiddenRoleError(`Role "${input.actorRole}" lacks drafts:create_edit permission.`);
  }
  const cleanId = assertValidLessonId(input.lesson.lesson_id);
  await resolveModuleTopicCheck(repoRoot, input.lesson);

  const normalized = normalizeLessonStrings({
    ...input.lesson,
    lesson_id: cleanId,
    workflow_state: "draft",
  });
  const sanitized = { ...normalized } as LessonDocument & {
    reviewer_signoff?: unknown;
    verified_by?: unknown;
    verified_at?: unknown;
  };
  delete sanitized.reviewer_signoff;
  delete sanitized.verified_by;
  delete sanitized.verified_at;

  const registry = await getCachedSchemaRegistry(repoRoot);
  const schemaErrors = registry.validateById(
    LESSON_SCHEMA_ID,
    sanitized,
    `save-draft:${cleanId}`,
  );
  if (schemaErrors.length > 0) {
    throw new WorkflowError("invalid_draft_schema", schemaErrors.join("; "), 400);
  }

  await writeDraft(repoRoot, sanitized);
  return sanitized;
}

export async function submitLessonDraft(
  repoRoot: string,
  input: {
    actorId: string;
    actorRole: RoleName;
    lessonId: string;
    referenceDateIso?: string;
  },
): Promise<{
  ok: boolean;
  workflow_state: "source_check" | "unverified";
  errors: string[];
  warnings: string[];
  review_item: ReviewItem;
}> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, input.actorRole, "review_queue:submit")) {
    throw new ForbiddenRoleError(`Role "${input.actorRole}" lacks review_queue:submit permission.`);
  }

  const draft = await readDraftOrThrow(repoRoot, input.lessonId);
  if (draft.workflow_state !== "draft") {
    throw new WorkflowError(
      "invalid_state",
      `Draft "${draft.lesson_id}" is in "${draft.workflow_state}", expected "draft".`,
      409,
    );
  }

  const audit = await auditLessonCandidate(repoRoot, draft, {
    referenceDateIso: input.referenceDateIso,
  });
  const allValid = audit.errors.length === 0;
  const check = canTransitionWorkflow(rules, input.actorRole, "draft", "source_check", {
    hasAllCitations: allValid,
    hasReviewerSignoff: false,
  });

  if (!check.allowed || !allValid) {
    const unvCheck = canTransitionWorkflow(rules, input.actorRole, "draft", "unverified", {
      hasAllCitations: false,
      hasReviewerSignoff: false,
    });
    const legacyUnvCheck = unvCheck.allowed
      ? unvCheck
      : canTransitionWorkflow(rules, input.actorRole, "source_check", "unverified", {
          hasAllCitations: false,
          hasReviewerSignoff: false,
        });
    if (!legacyUnvCheck.allowed) {
      throw new ForbiddenRoleError(legacyUnvCheck.reason);
    }
    const quarantinedDraft: LessonDocument = { ...draft, workflow_state: "unverified" };
    await writeDraft(repoRoot, quarantinedDraft);

    const itemId = `unv-${draft.lesson_id}`;
    const item: ReviewItem & { reported_by?: string } = {
      item_id: itemId,
      queue_type: "unverified_citation",
      entity_type: "lesson",
      entity_id: draft.lesson_id,
      status: "open",
      reason: audit.errors.length > 0 ? audit.errors.join("; ") : check.reason,
      details: { errors: audit.errors, warnings: audit.warnings },
      reported_by: input.actorId,
      created_at: nowIsoNoMs(),
    };
    const unvDir = path.join(repoRoot, "content", "queues", "unverified");
    await mkdir(unvDir, { recursive: true });
    await writeFile(path.join(unvDir, `${itemId}.json`), `${JSON.stringify(item, null, 2)}\n`, "utf8");
    return {
      ok: false,
      workflow_state: "unverified",
      errors: audit.errors.length > 0 ? audit.errors : [check.reason],
      warnings: audit.warnings,
      review_item: item,
    };
  }

  const submittedDraft: LessonDocument = { ...draft, workflow_state: "source_check" };
  await writeDraft(repoRoot, submittedDraft);

  const itemId = `rev-draft-${draft.lesson_id}`;
  const item: ReviewItem & { reported_by?: string } = {
    item_id: itemId,
    queue_type: "draft_submission",
    entity_type: "lesson",
    entity_id: draft.lesson_id,
    status: "open",
    reason: "Draft passed automated citation & schema checks; awaiting reviewer sign-off.",
    reported_by: input.actorId,
    created_at: nowIsoNoMs(),
  };
  const revDir = path.join(repoRoot, "content", "queues", "review");
  await mkdir(revDir, { recursive: true });
  await writeFile(path.join(revDir, `${itemId}.json`), `${JSON.stringify(item, null, 2)}\n`, "utf8");
  return {
    ok: true,
    workflow_state: "source_check",
    errors: [],
    warnings: audit.warnings,
    review_item: item,
  };
}

export async function reopenUnverifiedDraft(
  repoRoot: string,
  input: { actorId: string; actorRole: RoleName; lessonId: string },
): Promise<LessonDocument> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, input.actorRole, "drafts:create_edit")) {
    throw new ForbiddenRoleError(`Role "${input.actorRole}" lacks drafts:create_edit permission.`);
  }
  const draft = await readDraftOrThrow(repoRoot, input.lessonId);
  const transition = canTransitionWorkflow(rules, input.actorRole, draft.workflow_state, "draft", {
    hasAllCitations: false,
    hasReviewerSignoff: false,
  });
  if (!transition.allowed) {
    throw new WorkflowError("transition_denied", transition.reason, 409);
  }
  const updated: LessonDocument = { ...draft, workflow_state: "draft" };
  await writeDraft(repoRoot, updated);

  const unvFile = path.join(repoRoot, "content", "queues", "unverified", `unv-${draft.lesson_id}.json`);
  try {
    const item = JSON.parse(await readFile(unvFile, "utf8")) as ReviewItem & {
      resolved_at?: string;
      resolution_note?: string;
    };
    item.status = "resolved";
    item.resolved_at = nowIsoNoMs();
    item.resolution_note = `Reopened for revision by ${input.actorId}.`;
    await writeFile(unvFile, `${JSON.stringify(item, null, 2)}\n`, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  return updated;
}

export async function approveDraftSourceCheck(
  repoRoot: string,
  input: {
    reviewerId: string;
    reviewerRole: RoleName;
    lessonId: string;
    notes?: string;
    referenceDateIso?: string;
  },
): Promise<LessonDocument> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, input.reviewerRole, "lessons:approve_publish")) {
    throw new ForbiddenRoleError(
      `Role "${input.reviewerRole}" lacks lessons:approve_publish permission.`,
    );
  }
  const draft = await readDraftOrThrow(repoRoot, input.lessonId);
  const audit = await auditLessonCandidate(repoRoot, draft, {
    referenceDateIso: input.referenceDateIso,
  });
  if (audit.errors.length > 0) {
    throw new WorkflowError("audit_failed", audit.errors.join("; "), 400);
  }

  const transition = canTransitionWorkflow(
    rules,
    input.reviewerRole,
    draft.workflow_state,
    "reviewer_approval",
    { hasAllCitations: true, hasReviewerSignoff: true },
  );
  if (!transition.allowed) {
    throw new WorkflowError("transition_denied", transition.reason, 409);
  }

  const signedAt = nowIsoNoMs();
  const commitHash = crypto.createHash("sha256").update(JSON.stringify(draft)).digest("hex").slice(0, 16);
  const noteParts = [input.notes?.trim(), `sha256:${commitHash}`].filter(Boolean);
  const approved: LessonDocument = {
    ...draft,
    workflow_state: "reviewer_approval",
    last_verified: signedAt.slice(0, 10),
    verified_by: input.reviewerId,
    verified_at: signedAt,
    reviewer_signoff: {
      reviewer_id: input.reviewerId,
      signed_at: signedAt,
      notes: noteParts.join(" | "),
    },
  };
  await writeDraft(repoRoot, approved);

  const revFile = path.join(repoRoot, "content", "queues", "review", `rev-draft-${draft.lesson_id}.json`);
  try {
    const rev = JSON.parse(await readFile(revFile, "utf8")) as ReviewItem & {
      assigned_reviewer_id?: string;
      resolution_note?: string;
    };
    rev.status = "in_review";
    rev.assigned_reviewer_id = input.reviewerId;
    rev.resolution_note = `Approved for publication by ${input.reviewerId}.`;
    await writeFile(revFile, `${JSON.stringify(rev, null, 2)}\n`, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  return approved;
}

export async function requestChangesOnDraft(
  repoRoot: string,
  input: {
    reviewerId: string;
    reviewerRole: RoleName;
    lessonId: string;
    reason: string;
  },
): Promise<LessonDocument> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, input.reviewerRole, "review_queue:resolve")) {
    throw new ForbiddenRoleError(
      `Role "${input.reviewerRole}" lacks review_queue:resolve permission.`,
    );
  }
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    throw new WorkflowError("invalid_reason", "Provide a reason (>=3 chars) when requesting edits.", 400);
  }
  const draft = await readDraftOrThrow(repoRoot, input.lessonId);
  if (draft.workflow_state !== "reviewer_approval" && draft.workflow_state !== "source_check") {
    throw new WorkflowError(
      "transition_denied",
      `Cannot request changes from state "${draft.workflow_state}".`,
      409,
    );
  }
  const check = canTransitionWorkflow(rules, input.reviewerRole, draft.workflow_state, "draft", {
    hasAllCitations: false,
    hasReviewerSignoff: false,
  });
  if (!check.allowed) {
    throw new ForbiddenRoleError(check.reason);
  }

  const next: LessonDocument & {
    reviewer_signoff?: unknown;
    verified_by?: unknown;
    verified_at?: unknown;
  } = {
    ...draft,
    workflow_state: "draft",
  };
  delete next.reviewer_signoff;
  delete next.verified_by;
  delete next.verified_at;
  await writeDraft(repoRoot, next);

  const revFile = path.join(repoRoot, "content", "queues", "review", `rev-draft-${draft.lesson_id}.json`);
  try {
    const rev = JSON.parse(await readFile(revFile, "utf8")) as ReviewItem & {
      assigned_reviewer_id?: string;
      resolved_at?: string;
      resolution_note?: string;
    };
    rev.status = "rejected";
    rev.assigned_reviewer_id = input.reviewerId;
    rev.resolved_at = nowIsoNoMs();
    rev.resolution_note = `Changes requested by ${input.reviewerId}: ${cleanReason}`;
    await writeFile(revFile, `${JSON.stringify(rev, null, 2)}\n`, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  return next;
}

export async function publishApprovedDraft(
  repoRoot: string,
  input: {
    reviewerId: string;
    reviewerRole: RoleName;
    lessonId: string;
    referenceDateIso?: string;
  },
): Promise<{ lesson_id: string; published_path: string; lesson: LessonDocument }> {
  const rules = await loadAccessRules(repoRoot);
  if (!hasPermission(rules, input.reviewerRole, "lessons:approve_publish")) {
    throw new ForbiddenRoleError(
      `Role "${input.reviewerRole}" lacks lessons:approve_publish permission.`,
    );
  }
  const draft = await readDraftOrThrow(repoRoot, input.lessonId);
  const hasReviewerSignoff = Boolean(draft.reviewer_signoff?.reviewer_id);
  const audit = await auditLessonCandidate(repoRoot, draft, {
    referenceDateIso: input.referenceDateIso,
    enforcePublishedSchema: true,
  });
  const hasAllCitations = audit.errors.length === 0;

  const transition = canTransitionWorkflow(
    rules,
    input.reviewerRole,
    draft.workflow_state,
    "published",
    { hasAllCitations, hasReviewerSignoff },
  );
  if (!transition.allowed) {
    throw new WorkflowError("transition_denied", transition.reason, 409);
  }
  if (!hasAllCitations) {
    throw new WorkflowError("audit_failed", audit.errors.join("; "), 400);
  }

  const published: LessonDocument = {
    ...draft,
    workflow_state: "published",
  };
  const lessonsDir = path.join(repoRoot, "content", "lessons");
  await mkdir(lessonsDir, { recursive: true });
  const publishedRel = path.join("content", "lessons", `${published.lesson_id}.json`);
  await writeFile(path.join(repoRoot, publishedRel), `${JSON.stringify(published, null, 2)}\n`, "utf8");
  await writeDraft(repoRoot, published);

  const revFile = path.join(repoRoot, "content", "queues", "review", `rev-draft-${published.lesson_id}.json`);
  try {
    const rev = JSON.parse(await readFile(revFile, "utf8")) as ReviewItem & {
      assigned_reviewer_id?: string;
      resolved_at?: string;
      resolution_note?: string;
    };
    rev.status = "resolved";
    rev.assigned_reviewer_id = input.reviewerId;
    rev.resolved_at = nowIsoNoMs();
    rev.resolution_note = `Published to ${publishedRel} by ${input.reviewerId}.`;
    await writeFile(revFile, `${JSON.stringify(rev, null, 2)}\n`, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  return {
    lesson_id: published.lesson_id,
    published_path: publishedRel,
    lesson: published,
  };
}

export async function triageReviewItem(
  repoRoot: string,
  input: {
    reviewerId: string;
    reviewerRole: RoleName;
    itemId: string;
    status: "in_review" | "resolved" | "rejected";
    resolutionNote?: string;
  },
): Promise<ReviewItem> {
  const rules = await loadAccessRules(repoRoot);
  if (
    !hasPermission(rules, input.reviewerRole, "review_queue:resolve") &&
    !hasPermission(rules, input.reviewerRole, "error_reports:triage")
  ) {
    throw new ForbiddenRoleError(`Role "${input.reviewerRole}" lacks review triage permission.`);
  }
  const cleanId = assertValidItemId(input.itemId);
  const candidateDirs = [
    path.join(repoRoot, "content", "queues", "review"),
    path.join(repoRoot, "content", "queues", "unverified"),
  ];

  let targetPath: string | null = null;
  let item: ReviewItem | null = null;
  for (const dir of candidateDirs) {
    const directPath = path.join(dir, `${cleanId}.json`);
    try {
      const raw = await readFile(directPath, "utf8");
      const parsed = JSON.parse(raw) as ReviewItem;
      if (parsed.item_id === cleanId) {
        targetPath = directPath;
        item = parsed;
        break;
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw err;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
      const p = path.join(dir, entry.name);
      const parsed = JSON.parse(await readFile(p, "utf8")) as ReviewItem;
      if (parsed.item_id === cleanId) {
        targetPath = p;
        item = parsed;
        break;
      }
    }
    if (targetPath && item) break;
  }
  if (!targetPath || !item) {
    throw new WorkflowError("review_item_not_found", `Review item "${cleanId}" not found.`, 404);
  }

  item.status = input.status;
  item.assigned_reviewer_id = input.reviewerId;
  if (input.status === "resolved" || input.status === "rejected") {
    item.resolved_at = nowIsoNoMs();
  }
  if (input.resolutionNote?.trim()) {
    item.resolution_note = input.resolutionNote.trim();
  }
  await writeFile(targetPath, `${JSON.stringify(item, null, 2)}\n`, "utf8");
  return item;
}
