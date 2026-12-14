import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type {
  BilingualText,
  ExamConfig,
  LessonDocument,
  ModuleDocument,
  QuestionPaper,
} from "./types.ts";

export interface SyllabusLineCoverage {
  unit_id: string;
  unit_title: BilingualText;
  syllabus_line_id: string;
  text: BilingualText;
  topic_ids: string[];
  has_lesson: boolean;
  lesson_count: number;
  textbook_pages_mapped: number;
  textbook_refs: Array<{
    textbook_id: string;
    chapter_no: number;
    chapter_title?: string;
    page_from: number;
    page_to: number;
  }>;
  past_questions_tagged: number;
}

export interface ExamCoverageEntry {
  exam_id: string;
  title: BilingualText;
  level: string;
  volume_tier: ExamConfig["volume_tier"];
  category_numbers: string[];
  syllabus_source: ExamConfig["syllabus_source"];
  expected_pdf_filename?: string;
  scoring_status: ExamConfig["scoring"]["status"];
  scoring_rule?: {
    marks_per_question: number;
    negative_fraction: number;
    penalty_label: string;
    duration_minutes: number;
  };
  pattern_status: ExamConfig["pattern"]["status"];
  stages: string[];
  summary: {
    total_lines: number;
    lines_with_topics: number;
    lines_with_lessons: number;
    lines_with_textbooks: number;
    lines_with_questions: number;
    exam_topics_total: number;
    topics_with_verified_lessons: number;
    published_lessons: number;
    verified_lessons: number;
    syllabus_mapped_pct: number;
    content_ready_pct: number;
  };
  lines: SyllabusLineCoverage[];
  referenced_module_ids: string[];
}

export interface ModuleCoverageEntry {
  module_id: string;
  layer: ModuleDocument["layer"];
  category: string;
  title: BilingualText;
  topic_count: number;
  published_lessons: number;
  verified_lessons: number;
  tagged_questions: number;
}

export interface CoverageMatrixReport {
  generated_at: string;
  totals: {
    exams_total: number;
    exams_ingested: number;
    exams_pending: number;
    modules_total: number;
    special_topics_count: number;
    topics_total: number;
    published_verified_lessons: number;
    topics_with_verified_lessons: number;
  };
  exams: ExamCoverageEntry[];
  modules: ModuleCoverageEntry[];
}

function isPublishedVerifiedLesson(lesson: LessonDocument): boolean {
  return lesson.workflow_state === "published" && Boolean(lesson.verified_by && lesson.verified_at);
}

async function readJsonDir<T>(dirPath: string): Promise<T[]> {
  const results: T[] = [];
  async function walk(current: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
      throw err;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        results.push(JSON.parse(await readFile(full, "utf8")) as T);
      }
    }
  }
  await walk(dirPath);
  return results;
}

/**
 * Computes the complete cross-exam and per-module Coverage Matrix dynamically from
 * content/modules, content/exams, content/lessons, and content/papers.
 */
export async function computeCoverageMatrix(
  repoRoot: string,
  options: {
    contentDir?: string;
    generatedAt?: string;
    preloaded?: {
      modules?: ModuleDocument[];
      exams?: ExamConfig[];
      lessons?: LessonDocument[];
      papers?: QuestionPaper[];
    };
  } = {},
): Promise<CoverageMatrixReport> {
  const contentRoot = options.contentDir
    ? path.resolve(repoRoot, options.contentDir)
    : path.join(repoRoot, "content");

  const [modules, exams, lessons, papers] = await Promise.all([
    options.preloaded?.modules
      ? Promise.resolve(options.preloaded.modules)
      : readJsonDir<ModuleDocument>(path.join(contentRoot, "modules")),
    options.preloaded?.exams
      ? Promise.resolve(options.preloaded.exams)
      : readJsonDir<ExamConfig>(path.join(contentRoot, "exams")),
    options.preloaded?.lessons
      ? Promise.resolve(options.preloaded.lessons)
      : readJsonDir<LessonDocument>(path.join(contentRoot, "lessons")),
    options.preloaded?.papers
      ? Promise.resolve(options.preloaded.papers)
      : readJsonDir<QuestionPaper>(path.join(contentRoot, "papers")),
  ]);

  const topicToModule = new Map<string, string>();
  const moduleToTopics = new Map<string, string[]>();
  for (const mod of modules) {
    moduleToTopics.set(
      mod.module_id,
      mod.topics.map((t) => t.topic_id),
    );
    for (const topic of mod.topics) {
      topicToModule.set(topic.topic_id, mod.module_id);
    }
  }

  const publishedLessonsByTopic = new Map<string, number>();
  const verifiedLessonsByTopic = new Map<string, number>();
  const publishedLessonsByModule = new Map<string, number>();
  const verifiedLessonsByModule = new Map<string, number>();
  let totalPublishedVerifiedLessons = 0;
  for (const lesson of lessons) {
    if (lesson.workflow_state === "published") {
      publishedLessonsByTopic.set(
        lesson.topic_id,
        (publishedLessonsByTopic.get(lesson.topic_id) ?? 0) + 1,
      );
      publishedLessonsByModule.set(
        lesson.module_id,
        (publishedLessonsByModule.get(lesson.module_id) ?? 0) + 1,
      );
      if (isPublishedVerifiedLesson(lesson)) {
        totalPublishedVerifiedLessons += 1;
        verifiedLessonsByTopic.set(
          lesson.topic_id,
          (verifiedLessonsByTopic.get(lesson.topic_id) ?? 0) + 1,
        );
        verifiedLessonsByModule.set(
          lesson.module_id,
          (verifiedLessonsByModule.get(lesson.module_id) ?? 0) + 1,
        );
      }
    }
  }

  const questionsByTopic = new Map<string, number>();
  const questionsByModule = new Map<string, number>();
  for (const paper of papers) {
    for (const q of paper.questions) {
      const seenMods = new Set<string>();
      for (const tid of q.topic_ids) {
        questionsByTopic.set(tid, (questionsByTopic.get(tid) ?? 0) + 1);
        const mid = topicToModule.get(tid);
        if (mid && !seenMods.has(mid)) {
          seenMods.add(mid);
          questionsByModule.set(mid, (questionsByModule.get(mid) ?? 0) + 1);
        }
      }
    }
  }

  const tierRank: Record<ExamConfig["volume_tier"], number> = {
    tier1_high: 1,
    tier2_medium: 2,
    tier3_specialized: 3,
  };

  const examEntries: ExamCoverageEntry[] = exams
    .sort((a, b) => tierRank[a.volume_tier] - tierRank[b.volume_tier] || a.exam_id.localeCompare(b.exam_id))
    .map((exam) => {
      const lines: SyllabusLineCoverage[] = [];
      const referencedModuleIds = new Set<string>();

      for (const unit of exam.syllabus_units) {
        for (const line of unit.lines) {
          let lessonCount = 0;
          let questionCount = 0;
          for (const tid of line.topic_ids) {
            lessonCount += publishedLessonsByTopic.get(tid) ?? 0;
            questionCount += questionsByTopic.get(tid) ?? 0;
            const modId = topicToModule.get(tid);
            if (modId) referencedModuleIds.add(modId);
          }
          const pagesMapped = (line.textbook_refs ?? []).reduce(
            (sum, ref) => sum + Math.max(0, ref.page_to - ref.page_from + 1),
            0,
          );
          lines.push({
            unit_id: unit.unit_id,
            unit_title: unit.title,
            syllabus_line_id: line.syllabus_line_id,
            text: line.text,
            topic_ids: line.topic_ids,
            has_lesson: lessonCount > 0,
            lesson_count: lessonCount,
            textbook_pages_mapped: pagesMapped,
            textbook_refs: line.textbook_refs ?? [],
            past_questions_tagged: questionCount,
          });
        }
      }

      const totalLines = lines.length;
      let linesWithTopics = 0;
      let linesWithLessons = 0;
      let linesWithTextbooks = 0;
      let linesWithQuestions = 0;
      for (const l of lines) {
        if (l.topic_ids.length > 0) linesWithTopics++;
        if (l.has_lesson) linesWithLessons++;
        if (l.textbook_pages_mapped > 0) linesWithTextbooks++;
        if (l.past_questions_tagged > 0) linesWithQuestions++;
      }

      const examTopicIds = new Set<string>();
      for (const modId of referencedModuleIds) {
        for (const tid of moduleToTopics.get(modId) ?? []) {
          examTopicIds.add(tid);
        }
      }
      for (const line of lines) {
        for (const tid of line.topic_ids) examTopicIds.add(tid);
      }
      const examTopicsTotal = examTopicIds.size;
      const topicsWithVerifiedLessons = [...examTopicIds].filter(
        (tid) => (verifiedLessonsByTopic.get(tid) ?? 0) > 0,
      ).length;
      let examPublishedLessons = 0;
      let examVerifiedLessons = 0;
      for (const tid of examTopicIds) {
        examPublishedLessons += publishedLessonsByTopic.get(tid) ?? 0;
        examVerifiedLessons += verifiedLessonsByTopic.get(tid) ?? 0;
      }

      const syllabusMappedPct =
        totalLines === 0 ? 0 : Math.round((linesWithTopics / totalLines) * 100);
      const contentReadyPct =
        examTopicsTotal === 0
          ? 0
          : Math.round((topicsWithVerifiedLessons / examTopicsTotal) * 100);

      return {
        exam_id: exam.exam_id,
        title: exam.title,
        level: exam.level,
        volume_tier: exam.volume_tier,
        category_numbers: exam.category_numbers,
        syllabus_source: exam.syllabus_source,
        expected_pdf_filename: exam.expected_pdf_filename,
        scoring_status: exam.scoring.status,
        ...(exam.scoring.status === "confirmed"
          ? {
              scoring_rule: {
                marks_per_question: exam.scoring.marks_per_question,
                negative_fraction: exam.scoring.negative_marking.enabled
                  ? exam.scoring.negative_marking.penalty_per_wrong
                  : 0,
                penalty_label: exam.scoring.negative_marking.enabled
                  ? exam.scoring.negative_marking.penalty_fraction_label
                  : "0",
                duration_minutes:
                  exam.scoring.duration_minutes ??
                  (exam.pattern.status === "confirmed" ? exam.pattern.duration_minutes : 75),
              },
            }
          : {}),
        pattern_status: exam.pattern.status,
        stages: exam.stages,
        summary: {
          total_lines: totalLines,
          lines_with_topics: linesWithTopics,
          lines_with_lessons: linesWithLessons,
          lines_with_textbooks: linesWithTextbooks,
          lines_with_questions: linesWithQuestions,
          exam_topics_total: examTopicsTotal,
          topics_with_verified_lessons: topicsWithVerifiedLessons,
          published_lessons: examPublishedLessons,
          verified_lessons: examVerifiedLessons,
          syllabus_mapped_pct: syllabusMappedPct,
          content_ready_pct: contentReadyPct,
        },
        lines,
        referenced_module_ids: [...referencedModuleIds].sort(),
      };
    });

  const moduleEntries: ModuleCoverageEntry[] = modules
    .sort((a, b) => a.layer.localeCompare(b.layer) || a.module_id.localeCompare(b.module_id))
    .map((mod) => ({
      module_id: mod.module_id,
      layer: mod.layer,
      category: mod.category,
      title: mod.title,
      topic_count: mod.topics.length,
      published_lessons: publishedLessonsByModule.get(mod.module_id) ?? 0,
      verified_lessons: verifiedLessonsByModule.get(mod.module_id) ?? 0,
      tagged_questions: questionsByModule.get(mod.module_id) ?? 0,
    }));

  return {
    generated_at: options.generatedAt ?? new Date().toISOString(),
    totals: {
      exams_total: examEntries.length,
      exams_ingested: examEntries.filter((e) => e.syllabus_source === "official_pdf").length,
      exams_pending: examEntries.filter((e) => e.syllabus_source === "pending").length,
      modules_total: moduleEntries.length,
      special_topics_count: moduleEntries.filter((m) => m.layer === "layer1_special_topic").length,
      topics_total: modules.reduce((sum, m) => sum + m.topics.length, 0),
      published_verified_lessons: totalPublishedVerifiedLessons,
      topics_with_verified_lessons: verifiedLessonsByTopic.size,
    },
    exams: examEntries,
    modules: moduleEntries,
  };
}
