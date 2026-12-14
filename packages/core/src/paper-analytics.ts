import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type {
  BilingualText,
  ModuleDocument,
  OptionalBilingualText,
  QuestionPaper,
  SourceDocument,
} from "./types.ts";

export interface PaperKeyDiffEntry {
  question_id: string;
  qno_series_a: number | null;
  provisional_answer: "A" | "B" | "C" | "D" | null;
  final_answer: "A" | "B" | "C" | "D" | "CANCELLED";
  key_status: "changed" | "cancelled";
  key_change_note?: string;
}

export interface PaperSummaryAnalytics {
  paper_id: string;
  exam_ids: string[];
  category_numbers: string[];
  year: number;
  exam_date: string;
  question_paper_code: string;
  medium: "ml" | "en" | "bilingual";
  source_tier: SourceDocument["source_tier"] | "unknown";
  total_questions: number;
  changed_count: number;
  cancelled_count: number;
  direct_from_textbook_count: number;
  flagged_count: number;
  changed_questions: PaperKeyDiffEntry[];
  cancelled_questions: PaperKeyDiffEntry[];
}

export interface TopicWeightageEntry {
  topic_id: string;
  module_id: string;
  title: BilingualText;
  question_count: number;
  share_percent: number;
  direct_textbook_hits: number;
  exam_breakdown: Record<string, number>;
}

export interface RepeatedQuestionGroup {
  canonical_group_id: string;
  occurrence_count: number;
  sample_stem: OptionalBilingualText;
  papers: Array<{
    paper_id: string;
    question_id: string;
    year: number;
    exam_ids: string[];
    final_answer: "A" | "B" | "C" | "D" | "CANCELLED";
  }>;
}

export interface TextbookHitSummary {
  textbook_id: string;
  hit_count: number;
  chapters_hit: number[];
}

export interface PaperAnalyticsReport {
  generated_at: string;
  totals: {
    papers_total: number;
    questions_total: number;
    changed_total: number;
    cancelled_total: number;
    direct_from_textbook_total: number;
    direct_from_textbook_rate: number;
    repeated_groups_total: number;
    flagged_parse_total: number;
  };
  papers: PaperSummaryAnalytics[];
  topic_weightage: TopicWeightageEntry[];
  exam_weightage: Array<{
    exam_id: string;
    papers_count: number;
    questions_count: number;
    top_topic_ids: string[];
  }>;
  top_repeated: RepeatedQuestionGroup[];
  direct_textbook_hits: TextbookHitSummary[];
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
 * Computes M4 past-paper analytics: topic weightage, dual-key reconciliation counts,
 * canonical repeated-question groups, and direct-from-textbook hit statistics.
 */
export async function computePaperAnalytics(
  repoRoot: string,
  options: {
    contentDir?: string;
    generatedAt?: string;
    preloaded?: {
      papers?: QuestionPaper[];
      modules?: ModuleDocument[];
      sources?: SourceDocument[];
    };
  } = {},
): Promise<PaperAnalyticsReport> {
  const contentRoot = options.contentDir
    ? path.resolve(repoRoot, options.contentDir)
    : path.join(repoRoot, "content");

  const [papers, modules, sources] = await Promise.all([
    options.preloaded?.papers
      ? Promise.resolve(options.preloaded.papers)
      : readJsonDir<QuestionPaper>(path.join(contentRoot, "papers")),
    options.preloaded?.modules
      ? Promise.resolve(options.preloaded.modules)
      : readJsonDir<ModuleDocument>(path.join(contentRoot, "modules")),
    options.preloaded?.sources
      ? Promise.resolve(options.preloaded.sources)
      : readJsonDir<SourceDocument>(path.join(contentRoot, "sources")),
  ]);

  const sourceTierById = new Map<string, SourceDocument["source_tier"]>();
  for (const s of sources) {
    sourceTierById.set(s.source_id, s.source_tier);
  }

  const topicMeta = new Map<string, { module_id: string; title: BilingualText }>();
  for (const mod of modules) {
    for (const t of mod.topics) {
      topicMeta.set(t.topic_id, { module_id: mod.module_id, title: t.title });
    }
  }

  let questionsTotal = 0;
  let changedTotal = 0;
  let cancelledTotal = 0;
  let directTextbookTotal = 0;
  let flaggedParseTotal = 0;

  const topicStats = new Map<
    string,
    { count: number; directHits: number; examBreakdown: Record<string, number> }
  >();
  const examStats = new Map<
    string,
    { paperIds: Set<string>; questionsCount: number; topicCounts: Map<string, number> }
  >();
  const repeatedGroups = new Map<string, RepeatedQuestionGroup>();
  const textbookHits = new Map<string, { count: number; chapters: Set<number> }>();

  const paperSummaries: PaperSummaryAnalytics[] = [];

  for (const paper of papers.sort((a, b) => b.year - a.year || a.paper_id.localeCompare(b.paper_id))) {
    const changedQs: PaperKeyDiffEntry[] = [];
    const cancelledQs: PaperKeyDiffEntry[] = [];
    let paperDirect = 0;
    let paperFlagged = 0;

    for (const q of paper.questions) {
      questionsTotal++;
      if (q.direct_from_textbook) {
        directTextbookTotal++;
        paperDirect++;
      }
      if (q.review_status === "flagged") {
        flaggedParseTotal++;
        paperFlagged++;
      }
      if (q.key_status === "changed") {
        changedTotal++;
        changedQs.push({
          question_id: q.question_id,
          qno_series_a: q.number_by_series["A"] ?? null,
          provisional_answer: q.provisional_answer ?? null,
          final_answer: q.final_answer,
          key_status: "changed",
          ...(q.key_change_note ? { key_change_note: q.key_change_note } : {}),
        });
      } else if (q.key_status === "cancelled") {
        cancelledTotal++;
        cancelledQs.push({
          question_id: q.question_id,
          qno_series_a: q.number_by_series["A"] ?? null,
          provisional_answer: q.provisional_answer ?? null,
          final_answer: "CANCELLED",
          key_status: "cancelled",
          ...(q.key_change_note ? { key_change_note: q.key_change_note } : {}),
        });
      }

      for (const tid of q.topic_ids) {
        const entry = topicStats.get(tid) ?? { count: 0, directHits: 0, examBreakdown: {} };
        entry.count++;
        if (q.direct_from_textbook) entry.directHits++;
        for (const eid of paper.exam_ids) {
          entry.examBreakdown[eid] = (entry.examBreakdown[eid] ?? 0) + 1;
        }
        topicStats.set(tid, entry);
      }

      for (const eid of paper.exam_ids) {
        const exEntry = examStats.get(eid) ?? {
          paperIds: new Set<string>(),
          questionsCount: 0,
          topicCounts: new Map<string, number>(),
        };
        exEntry.paperIds.add(paper.paper_id);
        exEntry.questionsCount++;
        for (const tid of q.topic_ids) {
          exEntry.topicCounts.set(tid, (exEntry.topicCounts.get(tid) ?? 0) + 1);
        }
        examStats.set(eid, exEntry);
      }

      if (q.canonical_group_id) {
        const grp = repeatedGroups.get(q.canonical_group_id) ?? {
          canonical_group_id: q.canonical_group_id,
          occurrence_count: 0,
          sample_stem: q.stem,
          papers: [],
        };
        grp.occurrence_count++;
        grp.papers.push({
          paper_id: paper.paper_id,
          question_id: q.question_id,
          year: paper.year,
          exam_ids: paper.exam_ids,
          final_answer: q.final_answer,
        });
        repeatedGroups.set(q.canonical_group_id, grp);
      }

      for (const tref of q.textbook_refs ?? []) {
        const tbEntry = textbookHits.get(tref.textbook_id) ?? { count: 0, chapters: new Set<number>() };
        tbEntry.count++;
        tbEntry.chapters.add(tref.chapter_no);
        textbookHits.set(tref.textbook_id, tbEntry);
      }
    }

    const srcTier = sourceTierById.get(paper.sources.paper_source_id) ?? "unknown";
    paperSummaries.push({
      paper_id: paper.paper_id,
      exam_ids: paper.exam_ids,
      category_numbers: paper.category_numbers,
      year: paper.year,
      exam_date: paper.exam_date,
      question_paper_code: paper.question_paper_code,
      medium: paper.medium ?? "bilingual",
      source_tier: srcTier,
      total_questions: paper.questions.length,
      changed_count: changedQs.length,
      cancelled_count: cancelledQs.length,
      direct_from_textbook_count: paperDirect,
      flagged_count: paperFlagged,
      changed_questions: changedQs,
      cancelled_questions: cancelledQs,
    });
  }

  const topicWeightage: TopicWeightageEntry[] = [];
  for (const [tid, st] of topicStats.entries()) {
    const meta = topicMeta.get(tid);
    topicWeightage.push({
      topic_id: tid,
      module_id: meta?.module_id ?? "unknown",
      title: meta?.title ?? { en: tid, ml: tid },
      question_count: st.count,
      share_percent:
        questionsTotal > 0 ? Math.round((st.count / questionsTotal) * 1000) / 10 : 0,
      direct_textbook_hits: st.directHits,
      exam_breakdown: st.examBreakdown,
    });
  }
  topicWeightage.sort((a, b) => b.question_count - a.question_count || a.topic_id.localeCompare(b.topic_id));

  const examWeightage = Array.from(examStats.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([examId, st]) => ({
      exam_id: examId,
      papers_count: st.paperIds.size,
      questions_count: st.questionsCount,
      top_topic_ids: Array.from(st.topicCounts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 5)
        .map(([tid]) => tid),
    }));

  const topRepeated = Array.from(repeatedGroups.values())
    .filter((g) => g.occurrence_count >= 2)
    .sort((a, b) => b.occurrence_count - a.occurrence_count || a.canonical_group_id.localeCompare(b.canonical_group_id));

  const directTextbookHitsList: TextbookHitSummary[] = Array.from(textbookHits.entries())
    .map(([textbookId, st]) => ({
      textbook_id: textbookId,
      hit_count: st.count,
      chapters_hit: Array.from(st.chapters).sort((a, b) => a - b),
    }))
    .sort((a, b) => b.hit_count - a.hit_count || a.textbook_id.localeCompare(b.textbook_id));

  return {
    generated_at: options.generatedAt ?? new Date().toISOString(),
    totals: {
      papers_total: papers.length,
      questions_total: questionsTotal,
      changed_total: changedTotal,
      cancelled_total: cancelledTotal,
      direct_from_textbook_total: directTextbookTotal,
      direct_from_textbook_rate:
        questionsTotal > 0 ? Math.round((directTextbookTotal / questionsTotal) * 1000) / 1000 : 0,
      repeated_groups_total: topRepeated.length,
      flagged_parse_total: flaggedParseTotal,
    },
    papers: paperSummaries,
    topic_weightage: topicWeightage,
    exam_weightage: examWeightage,
    top_repeated: topRepeated,
    direct_textbook_hits: directTextbookHitsList,
  };
}
