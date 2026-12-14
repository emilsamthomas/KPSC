import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ValidateFunction } from "ajv";
import addFormatsModule from "ajv-formats";
import { authorizeRoute, canTransitionWorkflow, getEffectivePermissions } from "./access.ts";
import { evaluateCitationAudit } from "./citations.ts";
import { verifyI18nParity } from "./i18n.ts";
import type {
  AccessRulesConfig,
  ExamConfig,
  LessonDocument,
  ModuleDocument,
  PracticeMcq,
  QuestionPaper,
  ReviewItem,
  RoleName,
  SourceDocument,
  SourceHierarchyConfig,
  TextbookDocument,
} from "./types.ts";

/**
 * Anti-ambiguity MCQ audit rule:
 * 1. Reject any MCQ where two distinct options share a citation ID (indicates two defensible answers).
 * 2. Reject any MCQ where two distinct options have identical normalized English or Malayalam text.
 */
export function validateMcqOptionIntegrity(mcq: PracticeMcq, rel: string): string[] {
  const errs: string[] = [];
  const optionKeys: Array<"A" | "B" | "C" | "D"> = ["A", "B", "C", "D"];

  if (mcq.option_citations) {
    const citToOptions = new Map<string, string[]>();
    for (const k of optionKeys) {
      const cits = mcq.option_citations[k] ?? [];
      for (const cid of new Set(cits)) {
        const list = citToOptions.get(cid) ?? [];
        list.push(k);
        citToOptions.set(cid, list);
      }
    }
    for (const [cid, opts] of citToOptions.entries()) {
      if (opts.length > 1) {
        errs.push(
          `${rel}: MCQ "${mcq.mcq_id}" rejected — options ${opts.join(" & ")} share citation "${cid}"`,
        );
      }
    }
  }

  const seenEn = new Map<string, string>();
  const seenMl = new Map<string, string>();
  for (const k of optionKeys) {
    const opt = mcq.options[k];
    if (!opt) continue;
    const normEn = opt.en.trim().toLowerCase().replace(/\s+/g, " ");
    const normMl = opt.ml.trim().normalize("NFC").replace(/\s+/g, " ");
    if (normEn && seenEn.has(normEn)) {
      errs.push(
        `${rel}: MCQ "${mcq.mcq_id}" rejected — duplicate English option text between ${seenEn.get(normEn)} and ${k}`,
      );
    } else if (normEn) {
      seenEn.set(normEn, k);
    }
    if (normMl && seenMl.has(normMl)) {
      errs.push(
        `${rel}: MCQ "${mcq.mcq_id}" rejected — duplicate Malayalam option text between ${seenMl.get(normMl)} and ${k}`,
      );
    } else if (normMl) {
      seenMl.set(normMl, k);
    }
  }
  return errs;
}

const applyFormats =
  (addFormatsModule as unknown as { default?: (ajv: Ajv2020) => unknown }).default ??
  (addFormatsModule as unknown as (ajv: Ajv2020) => unknown);

export interface ValidationReport {
  ok: boolean;
  checkedFiles: number;
  errors: string[];
  warnings: string[];
  quarantinedItems: ReviewItem[];
  stats: {
    sources: number;
    textbooks: number;
    modules: number;
    lessons: number;
    exams: number;
    papers: number;
    reviewItems: number;
  };
}

async function readJson<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw) as T;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, async () => {
    while (idx < items.length) {
      const cur = idx++;
      out[cur] = await fn(items[cur]!);
    }
  });
  await Promise.all(workers);
  return out;
}

type TextbookEntry = { doc: TextbookDocument; chapterSet: Set<number> };

function validateTextbookRefs(
  refs: Array<{
    textbook_id?: string;
    chapter_no?: number;
    page_from?: number;
    page_to?: number;
  }>,
  labelFn: (idx: number) => string,
  textbookMap: Map<string, TextbookEntry>,
  errors: string[],
  warnings: string[],
): void {
  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i]!;
    const tbId = ref.textbook_id;
    if (!tbId) continue;
    const label = labelFn(i);
    const pFrom = ref.page_from ?? 1;
    const pTo = ref.page_to ?? pFrom;
    if (pFrom > pTo) {
      errors.push(`${label} has page_from (${pFrom}) > page_to (${pTo})`);
    }
    const tbEntry = textbookMap.get(tbId);
    if (!tbEntry) {
      warnings.push(`${label} references non-ingested textbook "${tbId}"`);
      continue;
    }
    if (tbEntry.doc.total_pages && pTo > tbEntry.doc.total_pages) {
      errors.push(
        `${label} references page_to=${pTo} > total_pages=${tbEntry.doc.total_pages} of "${tbId}"`,
      );
    }
    if (typeof ref.chapter_no === "number" && !tbEntry.chapterSet.has(ref.chapter_no)) {
      errors.push(`${label} references missing chapter_no=${ref.chapter_no} in "${tbId}"`);
    }
  }
}

async function collectJsonFiles(dirPath: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await collectJsonFiles(fullPath)));
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        files.push(fullPath);
      }
    }
    return files.sort();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

function formatAjvErrors(validateFn: ValidateFunction, label: string): string[] {
  return (validateFn.errors ?? []).map(
    (err) => `${label}: ${err.instancePath || "/"} ${err.message ?? "schema error"}`,
  );
}

/**
 * Loads all JSON schemas in `schemas/` and constructs an Ajv Draft 2020-12 validator instance.
 */
export async function createSchemaRegistry(repoRoot: string): Promise<{
  validateById: (schemaId: string, data: unknown, label: string) => string[];
}> {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  applyFormats(ajv);

  const schemaDir = path.join(repoRoot, "schemas");
  const schemaFiles = await collectJsonFiles(schemaDir);
  for (const file of schemaFiles) {
    const schemaObj = await readJson<Record<string, unknown>>(file);
    ajv.addSchema(schemaObj);
  }

  return {
    validateById(schemaId: string, data: unknown, label: string): string[] {
      const validateFn = ajv.getSchema(schemaId);
      if (!validateFn) {
        return [`Missing schema "${schemaId}" while validating ${label}`];
      }
      const valid = validateFn(data);
      return valid ? [] : formatAjvErrors(validateFn, label);
    },
  };
}

const SCHEMA_IDS = {
  accessRules: "https://kpsc-self-study.local/schemas/access-rules.schema.json",
  source: "https://kpsc-self-study.local/schemas/source.schema.json",
  textbook: "https://kpsc-self-study.local/schemas/textbook.schema.json",
  module: "https://kpsc-self-study.local/schemas/module.schema.json",
  lesson: "https://kpsc-self-study.local/schemas/lesson.schema.json",
  examConfig: "https://kpsc-self-study.local/schemas/exam-config.schema.json",
  questionPaper: "https://kpsc-self-study.local/schemas/question-paper.schema.json",
  reviewItem: "https://kpsc-self-study.local/schemas/review-item.schema.json",
};

/**
 * Validates repository configuration, schemas, i18n parity, citations,
 * exam topic references, and answer-key consistency across `content/`.
 */
export async function validateRepository(
  repoRoot: string,
  options: { referenceDateIso?: string; contentDir?: string } = {},
): Promise<ValidationReport> {
  const referenceDateIso = options.referenceDateIso ?? new Date().toISOString().slice(0, 10);
  const contentRoot = options.contentDir
    ? path.resolve(repoRoot, options.contentDir)
    : path.join(repoRoot, "content");

  const registry = await createSchemaRegistry(repoRoot);
  const errors: string[] = [];
  const warnings: string[] = [];
  const quarantinedItems: ReviewItem[] = [];
  let checkedFiles = 0;

  // 0. Ensure every registered domain schema compiles cleanly in strict Draft 2020-12 mode
  for (const schemaId of Object.values(SCHEMA_IDS)) {
    const compileErrors = registry.validateById(schemaId, {}, `schema-compile-check:${schemaId}`);
    if (compileErrors.some((msg) => msg.startsWith("Missing schema"))) {
      errors.push(...compileErrors);
    }
  }

  // 1. Validate single-config access rules and role graph
  const accessRulesPath = path.join(repoRoot, "config", "access-rules.json");
  const accessRules = await readJson<AccessRulesConfig>(accessRulesPath);
  checkedFiles++;
  errors.push(...registry.validateById(SCHEMA_IDS.accessRules, accessRules, "config/access-rules.json"));
  for (const role of Object.keys(accessRules.roles) as RoleName[]) {
    try {
      getEffectivePermissions(accessRules, role);
    } catch (err) {
      errors.push(`config/access-rules.json: ${(err as Error).message}`);
    }
  }
  // Sanity check that fail-closed API default works as configured
  const publicApiCheck = authorizeRoute(accessRules, "public", "api", "/api/admin/invites");
  if (publicApiCheck.allowed) {
    errors.push("config/access-rules.json: public role unexpectedly allowed on /api/admin/invites");
  }
  const pubTransitionCheck = canTransitionWorkflow(
    accessRules,
    "contributor",
    "reviewer_approval",
    "published",
    { hasAllCitations: true, hasReviewerSignoff: true },
  );
  if (pubTransitionCheck.allowed) {
    errors.push("config/access-rules.json: contributor must not be allowed to publish directly");
  }

  // 2. Validate i18n parity (en <-> ml)
  const enI18n = await readJson<Record<string, unknown>>(path.join(repoRoot, "config", "i18n", "en.json"));
  const mlI18n = await readJson<Record<string, unknown>>(path.join(repoRoot, "config", "i18n", "ml.json"));
  checkedFiles += 2;
  const i18nParity = verifyI18nParity(enI18n, mlI18n);
  if (!i18nParity.ok) {
    if (i18nParity.missingInMl.length > 0) {
      errors.push(`i18n missing in ml.json: ${i18nParity.missingInMl.join(", ")}`);
    }
    if (i18nParity.missingInEn.length > 0) {
      errors.push(`i18n missing in en.json: ${i18nParity.missingInEn.join(", ")}`);
    }
    if (i18nParity.nonNfcMlKeys.length > 0) {
      errors.push(`i18n ml.json keys not in Unicode NFC: ${i18nParity.nonNfcMlKeys.join(", ")}`);
    }
    if (i18nParity.emptyKeys.length > 0) {
      errors.push(`i18n empty values: ${i18nParity.emptyKeys.join(", ")}`);
    }
  }

  const hierarchy = await readJson<SourceHierarchyConfig>(
    path.join(repoRoot, "config", "source-hierarchy.json"),
  );
  checkedFiles++;

  // 3. Sources registry
  const sourceRegistry = new Map<string, SourceDocument>();
  const sourceFiles = await collectJsonFiles(path.join(contentRoot, "sources"));
  const sourceDocs = await mapWithConcurrency(sourceFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<SourceDocument>(file),
  }));
  for (const { rel, doc } of sourceDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.source, doc, rel));
    if (sourceRegistry.has(doc.source_id)) {
      errors.push(`${rel}: duplicate source_id "${doc.source_id}"`);
    }
    sourceRegistry.set(doc.source_id, doc);
  }

  // 4. Textbooks
  const textbookMap = new Map<string, TextbookEntry>();
  const textbookFiles = await collectJsonFiles(path.join(contentRoot, "textbooks"));
  const textbookDocs = await mapWithConcurrency(textbookFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<TextbookDocument>(file),
  }));
  for (const { rel, doc: book } of textbookDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.textbook, book, rel));
    if (textbookMap.has(book.textbook_id)) {
      errors.push(`${rel}: duplicate textbook_id "${book.textbook_id}"`);
    }
    if (book.source_id && !sourceRegistry.has(book.source_id)) {
      errors.push(`${rel}: textbook references unknown source_id "${book.source_id}"`);
    }
    textbookMap.set(book.textbook_id, {
      doc: book,
      chapterSet: new Set(book.chapters.map((ch) => ch.chapter_no)),
    });
  }

  // 5. Modules (Layer 1 & Layer 3)
  const moduleFiles = await collectJsonFiles(path.join(contentRoot, "modules"));
  const topicRegistry = new Set<string>();
  const moduleRegistry = new Map<string, ModuleDocument>();
  const moduleDocs = await mapWithConcurrency(moduleFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<ModuleDocument>(file),
  }));
  for (const { rel, doc: mod } of moduleDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.module, mod, rel));
    if (moduleRegistry.has(mod.module_id)) {
      errors.push(`${rel}: duplicate module_id "${mod.module_id}"`);
    }
    moduleRegistry.set(mod.module_id, mod);
    for (const srcId of mod.special_reference_source_ids ?? []) {
      if (!sourceRegistry.has(srcId)) {
        errors.push(`${rel}: special_reference_source_ids contains unknown source_id "${srcId}"`);
      }
    }
    for (const topic of mod.topics) {
      if (topicRegistry.has(topic.topic_id)) {
        errors.push(`${rel}: duplicate topic_id "${topic.topic_id}"`);
      }
      topicRegistry.add(topic.topic_id);
    }
  }

  // 6. Lessons + citation audit
  const lessonFiles = await collectJsonFiles(path.join(contentRoot, "lessons"));
  const lessonIdsSeen = new Set<string>();
  const lessonDocs = await mapWithConcurrency(lessonFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<LessonDocument>(file),
  }));
  for (const { rel, doc: lesson } of lessonDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.lesson, lesson, rel));
    if (lessonIdsSeen.has(lesson.lesson_id)) {
      errors.push(`${rel}: duplicate lesson_id "${lesson.lesson_id}"`);
    }
    lessonIdsSeen.add(lesson.lesson_id);
    if (!moduleRegistry.has(lesson.module_id)) {
      errors.push(`${rel}: unknown module_id "${lesson.module_id}"`);
    }
    if (!topicRegistry.has(lesson.topic_id)) {
      errors.push(`${rel}: unknown topic_id "${lesson.topic_id}"`);
    }
    if (lesson.must_know_summary.en.length !== lesson.must_know_summary.ml.length) {
      errors.push(
        `${rel}: must_know_summary bilingual line count mismatch (en=${lesson.must_know_summary.en.length}, ml=${lesson.must_know_summary.ml.length})`,
      );
    }
    for (const [idx, mlLine] of lesson.must_know_summary.ml.entries()) {
      if (mlLine !== mlLine.normalize("NFC")) {
        errors.push(`${rel}: must_know_summary.ml[${idx}] is not Unicode NFC normalized`);
      }
    }
    validateTextbookRefs(
      lesson.citations.map((c) => c.location ?? {}),
      (i) => `${rel}: citation "${lesson.citations[i]!.citation_id}"`,
      textbookMap,
      errors,
      warnings,
    );
    const lessonCitIds = new Set<string>();
    for (const cit of lesson.citations) {
      if (lessonCitIds.has(cit.citation_id)) {
        errors.push(`${rel}: duplicate citation_id "${cit.citation_id}"`);
      }
      lessonCitIds.add(cit.citation_id);
    }
    const mcqIdsSeen = new Set<string>();
    for (const mcq of lesson.practice_mcqs) {
      if (mcqIdsSeen.has(mcq.mcq_id)) {
        errors.push(`${rel}: duplicate mcq_id "${mcq.mcq_id}"`);
      }
      mcqIdsSeen.add(mcq.mcq_id);
      errors.push(...validateMcqOptionIntegrity(mcq, rel));
      if (mcq.option_citations) {
        for (const [optKey, cits] of Object.entries(mcq.option_citations)) {
          for (const cid of cits ?? []) {
            if (!lessonCitIds.has(cid)) {
              errors.push(`${rel}: MCQ "${mcq.mcq_id}" option ${optKey} references unknown citation "${cid}"`);
            }
          }
        }
      }
    }
    for (const fc of lesson.flashcards ?? []) {
      for (const cid of fc.citation_ids) {
        if (!lessonCitIds.has(cid)) {
          errors.push(`${rel}: flashcard "${fc.card_id}" references unknown citation "${cid}"`);
        }
      }
    }
    const audit = evaluateCitationAudit(lesson, sourceRegistry, hierarchy, referenceDateIso);
    for (const err of audit.errors) {
      errors.push(`${rel}: ${err}`);
    }
    for (const warn of audit.warnings) {
      warnings.push(`${rel}: ${warn}`);
    }
    for (const stale of audit.staleness_flags) {
      warnings.push(`${rel}: [${stale.status}] ${stale.reason}`);
    }
    if (audit.quarantine_item) {
      quarantinedItems.push(audit.quarantine_item);
    }
  }

  // 7. Exams (Layer 2)
  const examRegistry = new Set<string>();
  const examFiles = await collectJsonFiles(path.join(contentRoot, "exams"));
  const examDocs = await mapWithConcurrency(examFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<ExamConfig>(file),
  }));
  for (const { rel, doc: exam } of examDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.examConfig, exam, rel));
    if (examRegistry.has(exam.exam_id)) {
      errors.push(`${rel}: duplicate exam_id "${exam.exam_id}"`);
    }
    examRegistry.add(exam.exam_id);
    for (const srcId of exam.syllabus_source_ids) {
      if (!sourceRegistry.has(srcId)) {
        errors.push(`${rel}: syllabus_source_ids contains unknown source_id "${srcId}"`);
      }
    }
    for (const unit of exam.syllabus_units) {
      for (const line of unit.lines) {
        for (const tid of line.topic_ids) {
          if (!topicRegistry.has(tid)) {
            errors.push(`${rel}: syllabus line "${line.syllabus_line_id}" references unknown topic_id "${tid}"`);
          }
        }
        const trefs = line.textbook_refs ?? [];
        validateTextbookRefs(
          trefs,
          () => `${rel}: syllabus line "${line.syllabus_line_id}"`,
          textbookMap,
          errors,
          warnings,
        );
      }
    }
    if (exam.pattern.status === "confirmed") {
      const sectionTotal = exam.pattern.sections.reduce((acc, s) => acc + s.question_count, 0);
      if (sectionTotal !== exam.pattern.total_questions) {
        errors.push(
          `${rel}: section question_count sum (${sectionTotal}) !== pattern.total_questions (${exam.pattern.total_questions})`,
        );
      }
      for (const sec of exam.pattern.sections) {
        for (const modId of sec.module_ids ?? []) {
          if (!moduleRegistry.has(modId)) {
            errors.push(`${rel}: pattern section "${sec.section_id}" references unknown module_id "${modId}"`);
          }
        }
      }
    }
  }

  // 8. Question Papers + Key Consistency
  const paperFiles = await collectJsonFiles(path.join(contentRoot, "papers"));
  const paperIdsSeen = new Set<string>();
  const paperDocs = await mapWithConcurrency(paperFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<QuestionPaper>(file),
  }));
  for (const { rel, doc: paper } of paperDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.questionPaper, paper, rel));
    if (paperIdsSeen.has(paper.paper_id)) {
      errors.push(`${rel}: duplicate paper_id "${paper.paper_id}"`);
    }
    paperIdsSeen.add(paper.paper_id);

    for (const examId of paper.exam_ids) {
      if (!examRegistry.has(examId)) {
        errors.push(`${rel}: exam_ids contains unknown exam_id "${examId}"`);
      }
    }
    if (paper.sources) {
      if (!sourceRegistry.has(paper.sources.paper_source_id)) {
        errors.push(`${rel}: unknown sources.paper_source_id "${paper.sources.paper_source_id}"`);
      }
      if (!sourceRegistry.has(paper.sources.final_key_source_id)) {
        errors.push(`${rel}: unknown sources.final_key_source_id "${paper.sources.final_key_source_id}"`);
      }
      if (
        paper.sources.provisional_key_source_id &&
        !sourceRegistry.has(paper.sources.provisional_key_source_id)
      ) {
        errors.push(
          `${rel}: unknown sources.provisional_key_source_id "${paper.sources.provisional_key_source_id}"`,
        );
      }
    }

    if (paper.questions.length !== paper.summary.total_questions) {
      errors.push(
        `${rel}: summary.total_questions (${paper.summary.total_questions}) !== actual questions length (${paper.questions.length})`,
      );
    }

    let actualChanged = 0;
    let actualCancelled = 0;
    const paperQuestionIds = new Set<string>();
    for (const q of paper.questions) {
      if (paperQuestionIds.has(q.question_id)) {
        errors.push(`${rel}: duplicate question_id "${q.question_id}"`);
      }
      paperQuestionIds.add(q.question_id);
      if (q.key_status === "changed") actualChanged++;
      if (q.key_status === "cancelled") actualCancelled++;
      if (q.key_status === "cancelled" && q.final_answer !== "CANCELLED") {
        errors.push(`${rel}: question "${q.question_id}" is cancelled but final_answer is "${q.final_answer}"`);
      }
      if (q.key_status === "changed" && q.final_answer === "CANCELLED") {
        errors.push(`${rel}: question "${q.question_id}" is changed but final_answer is CANCELLED`);
      }
      if (q.key_status === "unchanged" && q.final_answer === "CANCELLED") {
        errors.push(`${rel}: question "${q.question_id}" is unchanged but final_answer is CANCELLED`);
      }
      if (q.key_status === "unchanged" && q.provisional_answer && q.provisional_answer !== q.final_answer) {
        errors.push(
          `${rel}: question "${q.question_id}" marked unchanged but provisional (${q.provisional_answer}) !== final (${q.final_answer})`,
        );
      }
      if (q.key_status === "changed" && q.provisional_answer && q.provisional_answer === q.final_answer) {
        errors.push(`${rel}: question "${q.question_id}" marked changed but provisional == final (${q.final_answer})`);
      }
      for (const tid of q.topic_ids) {
        if (!topicRegistry.has(tid)) {
          errors.push(`${rel}: question "${q.question_id}" references unknown topic_id "${tid}"`);
        }
      }
      validateTextbookRefs(
        q.textbook_refs ?? [],
        () => `${rel}: question "${q.question_id}"`,
        textbookMap,
        errors,
        warnings,
      );
    }
    if (actualChanged !== paper.summary.changed_count) {
      errors.push(`${rel}: summary.changed_count (${paper.summary.changed_count}) !== actual (${actualChanged})`);
    }
    if (actualCancelled !== paper.summary.cancelled_count) {
      errors.push(`${rel}: summary.cancelled_count (${paper.summary.cancelled_count}) !== actual (${actualCancelled})`);
    }
  }

  // 9. Review & Unverified Queue Items
  const queueFiles = await collectJsonFiles(path.join(contentRoot, "queues"));
  const queueIdsSeen = new Set<string>();
  const queueDocs = await mapWithConcurrency(queueFiles, 16, async (file) => ({
    rel: path.relative(repoRoot, file),
    doc: await readJson<ReviewItem>(file),
  }));
  for (const { rel, doc: item } of queueDocs) {
    checkedFiles++;
    errors.push(...registry.validateById(SCHEMA_IDS.reviewItem, item, rel));
    if (queueIdsSeen.has(item.item_id)) {
      errors.push(`${rel}: duplicate queue item_id "${item.item_id}"`);
    }
    queueIdsSeen.add(item.item_id);
  }

  return {
    ok: errors.length === 0,
    checkedFiles,
    errors,
    warnings,
    quarantinedItems,
    stats: {
      sources: sourceFiles.length,
      textbooks: textbookFiles.length,
      modules: moduleFiles.length,
      lessons: lessonFiles.length,
      exams: examFiles.length,
      papers: paperFiles.length,
      reviewItems: queueFiles.length,
    },
  };
}
