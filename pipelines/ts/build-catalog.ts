import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeCoverageMatrix } from "../../packages/core/src/coverage.ts";
import { buildExamCalendarIcs, type ExamCalendarDocument } from "../../packages/core/src/calendar-ics.ts";
import { computePaperAnalytics } from "../../packages/core/src/paper-analytics.ts";
import { generateFlashcardsFromLessons } from "../../packages/core/src/sm2.ts";
import { normalizeForSearchIndex } from "../../packages/core/src/text-norm.ts";
import type {
  AccessRulesConfig,
  ExamConfig,
  LessonDocument,
  ModuleDocument,
  QuestionPaper,
  ReviewItem,
  SourceDocument,
  TextbookDocument,
} from "../../packages/core/src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

async function readJsonFiles<T>(dir: string): Promise<T[]> {
  const out: T[] = [];
  async function walk(cur: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && e.name.endsWith(".json")) {
        out.push(JSON.parse(await readFile(full, "utf8")) as T);
      }
    }
  }
  await walk(dir);
  return out;
}

const [modules, exams, accessRules, enDict, mlDict, textbooks, sources, queues, papers, rawLessons, examCalendar, dailyCa, staticCa] =
  await Promise.all([
    readJsonFiles<ModuleDocument>(path.join(repoRoot, "content", "modules")),
    readJsonFiles<ExamConfig>(path.join(repoRoot, "content", "exams")),
    readFile(path.join(repoRoot, "config", "access-rules.json"), "utf8").then(
      (s) => JSON.parse(s) as AccessRulesConfig,
    ),
    readFile(path.join(repoRoot, "config", "i18n", "en.json"), "utf8").then((s) => JSON.parse(s)),
    readFile(path.join(repoRoot, "config", "i18n", "ml.json"), "utf8").then((s) => JSON.parse(s)),
    readJsonFiles<TextbookDocument>(path.join(repoRoot, "content", "textbooks")),
    readJsonFiles<SourceDocument>(path.join(repoRoot, "content", "sources")),
    readJsonFiles<ReviewItem>(path.join(repoRoot, "content", "queues")),
    readJsonFiles<QuestionPaper>(path.join(repoRoot, "content", "papers")),
    readJsonFiles<LessonDocument>(path.join(repoRoot, "content", "lessons")),
    readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8").then(
      (s) => JSON.parse(s) as ExamCalendarDocument,
    ),
    readFile(path.join(repoRoot, "content", "current-affairs", "daily.json"), "utf8").then(
      (s) => JSON.parse(s),
    ),
    readFile(path.join(repoRoot, "content", "current-affairs", "static-ca-2026.json"), "utf8").then(
      (s) => JSON.parse(s),
    ),
  ]);

const [matrix, paperAnalytics] = await Promise.all([
  computeCoverageMatrix(repoRoot, {
    preloaded: { modules, exams, lessons: rawLessons, papers },
  }),
  computePaperAnalytics(repoRoot, {
    preloaded: { papers, modules, sources },
  }),
]);

const sourceById = new Map(sources.map((s) => [s.source_id, s]));
const sourceTierById = new Map(sources.map((s) => [s.source_id, s.source_tier]));
const publishedLessons = rawLessons
  .filter((l) => l.workflow_state === "published")
  .sort((a, b) => a.module_id.localeCompare(b.module_id) || a.lesson_id.localeCompare(b.lesson_id));

const indexedTextbookPages = textbooks.reduce(
  (sum, tb) => sum + (tb.pages ?? []).filter((p) => p.text_nfc.trim().length > 0).length,
  0,
);
const sourcesByTier: Record<string, number> = {};
for (const src of sources) {
  sourcesByTier[src.source_tier] = (sourcesByTier[src.source_tier] ?? 0) + 1;
}

const catalog = {
  disclaimer: accessRules.disclaimer,
  i18n: { en: enDict, ml: mlDict },
  library_summary: {
    textbooks_ingested: textbooks.length,
    textbook_pages_indexed: indexedTextbookPages,
    review_queue_open: queues.filter((q) => q.status === "open" || q.status === "in_review").length,
    sources_total: sources.length,
    sources_by_tier: sourcesByTier,
  },
  paper_analytics: {
    totals: paperAnalytics.totals,
    topic_weightage: paperAnalytics.topic_weightage,
    exam_weightage: paperAnalytics.exam_weightage,
    top_repeated: paperAnalytics.top_repeated,
    direct_textbook_hits: paperAnalytics.direct_textbook_hits,
  },
  papers: papers
    .sort((a, b) => b.year - a.year || a.paper_id.localeCompare(b.paper_id))
    .map((paper) => ({
      paper_id: paper.paper_id,
      exam_ids: paper.exam_ids,
      category_numbers: paper.category_numbers,
      year: paper.year,
      exam_date: paper.exam_date,
      question_paper_code: paper.question_paper_code,
      medium: paper.medium ?? "bilingual",
      source_tier: sourceTierById.get(paper.sources.paper_source_id) ?? "A_official_kpsc",
      summary: paper.summary,
      questions: paper.questions.map((q) => ({
        question_id: q.question_id,
        canonical_group_id: q.canonical_group_id,
        number_by_series: q.number_by_series,
        stem: q.stem,
        options: q.options,
        provisional_answer: q.provisional_answer ?? null,
        final_answer: q.final_answer,
        key_status: q.key_status,
        ...(q.key_change_note ? { key_change_note: q.key_change_note } : {}),
        topic_ids: q.topic_ids,
        textbook_refs: q.textbook_refs ?? [],
        direct_from_textbook: q.direct_from_textbook,
        ...(q.textbook_match_excerpt ? { textbook_match_excerpt: q.textbook_match_excerpt } : {}),
        ...(q.explanation ? { explanation: q.explanation } : {}),
        ...(q.repeat_count && q.repeat_count >= 2 ? { repeat_count: q.repeat_count } : {}),
        ...(q.repeated_in && q.repeated_in.length > 0 ? { repeated_in: q.repeated_in } : {}),
        parse_confidence: q.parse_confidence,
        review_status: q.review_status,
      })),
    })),
  coverage: {
    ...matrix,
    exams: matrix.exams.map((exam) => ({
      ...exam,
      search_index: normalizeForSearchIndex(
        `${exam.exam_id} ${exam.level} ${exam.title.en} ${exam.title.ml}`,
      ),
    })),
    modules: matrix.modules.map((mod) => ({
      ...mod,
      search_index: normalizeForSearchIndex(
        `${mod.module_id} ${mod.category} ${mod.title.en} ${mod.title.ml}`,
      ),
    })),
  },
  exam_calendar: examCalendar,
  current_affairs: {
    daily: dailyCa,
    static_2026: staticCa,
  },
  reference_sources: sources
    .filter((s) => s.source_tier === "A_official_kpsc" || s.source_tier === "B_textbook")
    .map((s) => ({
      source_id: s.source_id,
      title_en: s.title.en ?? s.title.ml ?? s.source_id,
      title_ml: s.title.ml ?? s.title.en ?? s.source_id,
      publisher: s.publisher,
      source_tier: s.source_tier,
      url: s.url,
    })),
  lessons: publishedLessons.map((lesson) => ({
    ...lesson,
    citations: lesson.citations.map((cit) => {
      const src = sourceById.get(cit.source_id);
      return {
        ...cit,
        source_title_en: src?.title.en ?? src?.title.ml ?? cit.source_id,
        publisher: src?.publisher ?? "Verified Authority",
        source_url: src?.url ?? cit.url,
        source_tier: src?.source_tier ?? "B_textbook",
      };
    }),
  })),
};

const generatedDir = path.join(repoRoot, "apps", "web", "src", "generated");
const publicDataDir = path.join(repoRoot, "apps", "web", "public", "data");
const publicLessonsDir = path.join(publicDataDir, "lessons");
const publicTextbooksDir = path.join(publicDataDir, "textbooks");
await mkdir(generatedDir, { recursive: true });
await mkdir(publicDataDir, { recursive: true });
await mkdir(publicLessonsDir, { recursive: true });
await mkdir(publicTextbooksDir, { recursive: true });

const textbookChapterPyqs = new Map<string, Map<string, Array<Record<string, unknown>>>>();
const tbPyqCountByBook = new Map<string, number>();
for (const paper of papers) {
  for (const [idx, q] of paper.questions.entries()) {
    const refs = q.textbook_refs ?? [];
    if (refs.length === 0 || q.final_answer === "CANCELLED") continue;
    const seenBookChap = new Set<string>();
    for (const ref of refs) {
      const bKey = ref.textbook_id;
      const cKey = String(ref.chapter_no);
      const dedup = `${bKey}:${cKey}`;
      if (seenBookChap.has(dedup)) continue;
      seenBookChap.add(dedup);
      let chMap = textbookChapterPyqs.get(bKey);
      if (!chMap) {
        chMap = new Map();
        textbookChapterPyqs.set(bKey, chMap);
      }
      const list = chMap.get(cKey) ?? [];
      list.push({
        question_id: q.question_id,
        paper_id: paper.paper_id,
        question_paper_code: paper.question_paper_code,
        year: paper.year,
        qno: q.number_by_series?.A ?? idx + 1,
        stem: q.stem,
        options: q.options,
        final_answer: q.final_answer,
        page_from: ref.page_from,
        ...(q.repeat_count && q.repeat_count >= 2 ? { repeat_count: q.repeat_count } : {}),
        ...(q.explanation ? { explanation: q.explanation } : {}),
      });
      chMap.set(cKey, list);
      tbPyqCountByBook.set(bKey, (tbPyqCountByBook.get(bKey) ?? 0) + 1);
    }
  }
}

const TEXTBOOK_SEARCH_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "which", "what", "who", "was", "were",
  "are", "has", "have", "into", "about", "not", "but", "can", "all", "their", "there", "they",
  "them", "you", "your", "our", "its", "his", "her", "one", "two", "also", "may", "such",
  "these", "those", "other", "some", "more", "most", "than", "when", "where", "how", "why",
  "been", "being", "would", "could", "should", "will", "shall", "each", "between", "through",
  "under", "over", "after", "before", "during", "many", "much", "only", "very", "used", "using",
  "make", "made", "like", "well", "part", "form", "called", "known", "given", "different",
  "important", "following", "figure", "table", "chapter", "activity", "questions", "answer",
  "find", "discuss", "write", "study", "example", "class", "standard", "page", "textbook",
  "unit", "section", "exercise", "note", "notes", "read", "look", "list", "show", "shown",
]);

const OCR_DROPCAP_FRAGMENTS = new Set([
  "nderstanding", "conomic", "evelopment", "ectors", "ndian", "conomy", "oney", "redit",
  "emocracy", "onstitution", "ndia", "erala", "istory", "eography", "cience", "esources",
  "griculture", "inistry", "lobalisation", "onsumer", "ights", "ederalism", "olitical",
  "arties", "utcomes", "hallenges", "ower", "haring",
]);

function extractSearchTerms(text: string): string[] {
  return normalizeForSearchIndex(text)
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => {
      if (!w || /^\d+$/.test(w) || TEXTBOOK_SEARCH_STOPWORDS.has(w) || OCR_DROPCAP_FRAGMENTS.has(w)) return false;
      const isMl = /[\u0D00-\u0D7F]/.test(w);
      return isMl ? w.length >= 3 : w.length >= 4;
    });
}

const rawChapterIndexDocs: Array<{
  tb: string;
  n: number;
  p: number;
  e: number;
  en: string;
  ml: string;
  tf: Map<string, number>;
}> = [];
const chapterDocFreq = new Map<string, number>();

for (const tb of textbooks) {
  const chList =
    Array.isArray(tb.chapters) && tb.chapters.length > 0
      ? tb.chapters
      : [{ chapter_no: 1, title: tb.subject, page_start: 1, page_end: tb.total_pages || 999 }];
  const pyqMap = textbookChapterPyqs.get(tb.textbook_id);
  for (const ch of chList) {
    const tf = new Map<string, number>();
    const chPages = (tb.pages ?? []).filter(
      (pg) => pg.page_no >= ch.page_start && pg.page_no <= ch.page_end && pg.text_nfc.trim().length > 0,
    );
    for (const pg of chPages) {
      for (const tok of extractSearchTerms(pg.text_nfc)) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
    }
    const chPyqs = pyqMap?.get(String(ch.chapter_no)) ?? [];
    for (const pq of chPyqs) {
      const stem = (pq.stem as { en?: string; ml?: string } | undefined);
      const combined = `${stem?.en ?? ""} ${stem?.ml ?? ""}`;
      for (const tok of extractSearchTerms(combined)) {
        tf.set(tok, (tf.get(tok) ?? 0) + 2);
      }
    }
    for (const tok of tf.keys()) {
      chapterDocFreq.set(tok, (chapterDocFreq.get(tok) ?? 0) + 1);
    }
    rawChapterIndexDocs.push({
      tb: tb.textbook_id,
      n: ch.chapter_no,
      p: ch.page_start,
      e: ch.page_end,
      en: ch.title?.en ?? ch.title?.ml ?? `Chapter ${ch.chapter_no}`,
      ml: ch.title?.ml && ch.title.ml !== ch.title.en ? ch.title.ml : "",
      tf,
    });
  }
}

const totalIndexedChapters = Math.max(1, rawChapterIndexDocs.length);
const textbookSearchIndex = {
  version: 1,
  total_chapters: rawChapterIndexDocs.length,
  chapters: rawChapterIndexDocs.map((doc) => {
    const entries = Array.from(doc.tf.entries());
    const byTfIdf = entries
      .map(([w, count]) => {
        const idf = Math.log((totalIndexedChapters + 1) / ((chapterDocFreq.get(w) ?? 1) + 1));
        return [w, (1 + Math.log(count)) * idf] as const;
      })
      .sort((a, b) => b[1] - a[1])
      .slice(0, 45)
      .map(([w]) => w);
    const byFreq = entries
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([w]) => w);
    const keywords = Array.from(new Set([...byTfIdf, ...byFreq])).join(" ");
    return {
      tb: doc.tb,
      n: doc.n,
      p: doc.p,
      e: doc.e,
      en: doc.en,
      ...(doc.ml ? { ml: doc.ml } : {}),
      k: keywords,
    };
  }),
};

const textbookIndex = textbooks
  .map((tb) => {
    const nonEmptyPages = (tb.pages ?? []).filter((p) => p.text_nfc.trim().length > 0);
    return {
      textbook_id: tb.textbook_id,
      board: tb.board,
      class_level: tb.class_level,
      subject: tb.subject,
      part: tb.part ?? null,
      medium: tb.medium,
      edition_year: tb.edition_year,
      total_pages: tb.total_pages,
      indexed_pages: nonEmptyPages.length,
      linked_pyq_count: tbPyqCountByBook.get(tb.textbook_id) ?? 0,
      gdrive_url: (tb as unknown as { gdrive_url?: string }).gdrive_url ?? null,
    };
  })
  .sort((a, b) => a.board.localeCompare(b.board) || Number(a.class_level) - Number(b.class_level) || a.textbook_id.localeCompare(b.textbook_id));

const explicitFlashcards = publishedLessons.flatMap((lesson) =>
  (lesson.flashcards ?? []).map((fc) => ({
    card_id: fc.card_id,
    lesson_id: lesson.lesson_id,
    module_id: lesson.module_id,
    topic_id: lesson.topic_id,
    front: fc.front,
    back: fc.back,
    citation_ids: fc.citation_ids,
    ease_factor: fc.sm2_defaults?.ease_factor ?? 2.5,
    interval_days: fc.sm2_defaults?.interval_days ?? 0,
    repetitions: fc.sm2_defaults?.repetitions ?? 0,
  })),
);
const derivedFlashcards = generateFlashcardsFromLessons(
  publishedLessons.filter((l) => !l.flashcards || l.flashcards.length === 0),
);
const flashcards = [...explicitFlashcards, ...derivedFlashcards];
const practiceBank = publishedLessons.flatMap((lesson) =>
  lesson.practice_mcqs.map((m) => ({
    question_id: `${lesson.lesson_id}:${m.mcq_id}`,
    lesson_id: lesson.lesson_id,
    module_id: lesson.module_id,
    topic_id: lesson.topic_id,
    difficulty: m.difficulty ?? "medium",
    last_appeared_year: m.last_appeared_year ?? null,
    stem: m.stem,
    options: m.options,
    correct_option: m.correct_option,
    explanation: m.explanation,
    citation_ids: m.citation_ids,
    confidence: m.confidence ?? "unverified",
  })),
);

const verifiedPracticeTotal = practiceBank.filter((q) => q.confidence === "verified").length;

const siteBaseUrl = "https://kpsc-self-study.web.app";
const programmaticExamSlugs = ["ldc", "lgs", "veo-vfa"];
const staticRoutes = [
  "/",
  "/calendar/",
  "/coverage/",
  "/current-affairs/",
  "/cutoffs/",
  "/dossiers/",
  "/drills/",
  "/key-challenge/",
  "/lessons/",
  "/library/",
  "/mains/",
  "/mistakes/",
  "/app/",
  "/practice/",
  "/flashcards/",
  "/papers/",
  "/mocks/",
  "/planner/",
  "/trainers/",
  ...matrix.exams.map((e) => `/exams/${e.exam_id}/`),
  ...publishedLessons.map((l) => `/topics/${l.topic_id}/`),
  ...publishedLessons.map((l) => `/lessons/${l.lesson_id}/`),
  ...papers.map((p) => `/papers/${p.paper_id}/`),
  ...programmaticExamSlugs.flatMap((slug) =>
    publishedLessons.map((l) => `/practice/${slug}/${l.topic_id}/`),
  ),
];
const lastmod = matrix.generated_at.slice(0, 10);
const sitemapXml =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  staticRoutes
    .map(
      (route) =>
        `  <url>\n    <loc>${siteBaseUrl}${route}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`,
    )
    .join("\n") +
  `\n</urlset>\n`;
const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${siteBaseUrl}/sitemap.xml\n`;
const publicDir = path.join(repoRoot, "apps", "web", "public");
const publicPapersDir = path.join(publicDataDir, "papers");
const publicBankDir = path.join(publicDataDir, "bank");
const publicDrillsDir = path.join(publicDataDir, "drills");
await Promise.all([
  mkdir(publicPapersDir, { recursive: true }),
  mkdir(publicBankDir, { recursive: true }),
  mkdir(publicDrillsDir, { recursive: true }),
]);

const practiceBankByModule = new Map<string, typeof practiceBank>();
for (const q of practiceBank) {
  const list = practiceBankByModule.get(q.module_id) ?? [];
  list.push(q);
  practiceBankByModule.set(q.module_id, list);
}
const practiceBankIndex = {
  total: practiceBank.length,
  verified_total: verifiedPracticeTotal,
  modules: Array.from(practiceBankByModule.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([moduleId, qs]) => ({
      module_id: moduleId,
      total: qs.length,
      verified: qs.filter((q) => q.confidence === "verified").length,
      topics: Array.from(new Set(qs.map((q) => q.topic_id))).sort(),
      shard: `/data/bank/${moduleId}.json`,
    })),
};

const lessonByTopicId = new Map(publishedLessons.map((l) => [l.topic_id, l]));

function classifyTrapTypes(
  stemText: string,
  optsText: string,
  repeatCount?: number,
  keyStatus?: string,
): string[] {
  const traps: string[] = [];
  const combined = `${stemText}\n${optsText}`;
  if (/Assertion\s*[\[(]A[\])]|Reason\s*[\[(]R[\])]|വാദം\s*\(A\)|കാരണം\s*\(/i.test(combined)) {
    traps.push("assertion_reason");
  }
  if (/Match\s+(?:the\s+)?following|List\s*[-–]?\s*I\b|ചേരുംപടി\s*ചേർക്കുക|ലിസ്റ്റ്\s*[-–]?\s*I|\(i\)-\(\d\)/i.test(combined)) {
    traps.push("match_list");
  }
  const hasRomanPair = /\(i\)[\s\S]*\(ii\)/i.test(stemText) || /\(1\)[\s\S]*\(2\)/.test(stemText);
  const hasStmtCue = /\b(?:statements?|incorrect|not correct|correct option|consider the following)\b|പ്രസ്താവന|ശരിയായ|തെറ്റായ/i.test(stemText);
  if (hasRomanPair && (hasStmtCue || /\(iii\)/i.test(stemText))) {
    traps.push("multi_statement");
  }
  if (repeatCount && repeatCount >= 2) traps.push("repeated_2x");
  if (keyStatus === "changed") traps.push("key_changed");
  return traps;
}

const statementDrills: Array<Record<string, unknown>> = [];
const drillSeenIds = new Set<string>();
for (const paper of papers) {
  for (const [idx, q] of paper.questions.entries()) {
    if (q.final_answer === "CANCELLED") continue;
    const stemStr = `${q.stem.en ?? ""} ${q.stem.ml ?? ""}`;
    const optsStr = ["A", "B", "C", "D"]
      .map((k) => `${q.options[k as "A"].en ?? ""} ${q.options[k as "A"].ml ?? ""}`)
      .join(" ");
    const traps = classifyTrapTypes(stemStr, optsStr, q.repeat_count, q.key_status);
    if (traps.length === 0) continue;
    const matched = (q.topic_ids ?? []).map((tid) => lessonByTopicId.get(tid)).find(Boolean);
    drillSeenIds.add(q.question_id);
    statementDrills.push({
      question_id: q.question_id,
      source_label: `${paper.question_paper_code} Q${q.number_by_series?.A ?? idx + 1}`,
      trap_types: traps,
      lesson_id: matched?.lesson_id ?? "",
      module_id: matched?.module_id ?? "general-gk-civics",
      topic_id: q.topic_ids?.[0] ?? matched?.topic_id ?? "general-gk",
      stem: q.stem,
      options: q.options,
      correct_option: q.final_answer,
      explanation: q.explanation ?? null,
      textbook_refs: q.textbook_refs ?? [],
      repeat_count: q.repeat_count ?? 1,
    });
  }
}
for (const pq of practiceBank) {
  const stemStr = `${pq.stem.en ?? ""} ${pq.stem.ml ?? ""}`;
  const optsStr = ["A", "B", "C", "D"]
    .map((k) => `${pq.options[k as "A"].en ?? ""} ${pq.options[k as "A"].ml ?? ""}`)
    .join(" ");
  const traps = classifyTrapTypes(stemStr, optsStr);
  if (traps.length === 0 || drillSeenIds.has(pq.question_id)) continue;
  statementDrills.push({
    question_id: pq.question_id,
    source_label: `Verified Lesson MCQ (${pq.topic_id})`,
    trap_types: traps,
    lesson_id: pq.lesson_id,
    module_id: pq.module_id,
    topic_id: pq.topic_id,
    stem: pq.stem,
    options: pq.options,
    correct_option: pq.correct_option,
    explanation: pq.explanation,
    textbook_refs: [],
    repeat_count: 1,
  });
}
const countsByTrap: Record<string, number> = {};
const drillsByTrap = new Map<string, Array<Record<string, unknown>>>();
const drillModulesSet = new Set<string>();
for (const d of statementDrills) {
  if (typeof d.module_id === "string" && d.module_id) drillModulesSet.add(d.module_id);
  for (const t of d.trap_types as string[]) {
    countsByTrap[t] = (countsByTrap[t] ?? 0) + 1;
    const list = drillsByTrap.get(t) ?? [];
    list.push(d);
    drillsByTrap.set(t, list);
  }
}
const statementDrillsIndex = {
  total: statementDrills.length,
  counts_by_trap: countsByTrap,
  modules: Array.from(drillModulesSet).sort(),
  traps: Array.from(drillsByTrap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([trapType, qs]) => ({
      trap_type: trapType,
      total: qs.length,
      modules: Array.from(new Set(qs.map((q) => String(q.module_id ?? "")).filter(Boolean))).sort(),
      shard: `/data/drills/${trapType}.json`,
    })),
};
const cutoffsRaw = await readFile(path.join(repoRoot, "content", "cutoffs", "kpsc-cutoffs.json"), "utf8").catch(() => null);
const dossiersRaw = await readFile(path.join(repoRoot, "content", "dossiers", "govt-dossiers.json"), "utf8").catch(() => null);
const mainsRaw = await readFile(path.join(repoRoot, "content", "mains", "mains-studio.json"), "utf8").catch(() => null);

const payload = `${JSON.stringify(catalog, null, 2)}\n`;
const publicShell = {
  disclaimer: catalog.disclaimer,
  i18n: catalog.i18n,
  library_summary: catalog.library_summary,
  paper_analytics: {
    ...catalog.paper_analytics,
    top_repeated: catalog.paper_analytics.top_repeated.slice(0, 15),
    direct_textbook_hits: catalog.paper_analytics.direct_textbook_hits.slice(0, 30),
  },
  papers: catalog.papers.map(({ questions: _qs, ...meta }) => meta),
  coverage: {
    ...catalog.coverage,
    exams: catalog.coverage.exams.map(({ lines: _lines, ...examMeta }) => examMeta),
  },
  exam_calendar: catalog.exam_calendar,
  current_affairs: {
    daily: catalog.current_affairs.daily,
    static_2026: {
      version: catalog.current_affairs.static_2026.version,
      last_updated: catalog.current_affairs.static_2026.last_updated,
      title: catalog.current_affairs.static_2026.title,
      topic_count: catalog.current_affairs.static_2026.topics.length,
    },
  },
  lessons: catalog.lessons.map((l) => ({
    lesson_id: l.lesson_id,
    module_id: l.module_id,
    topic_id: l.topic_id,
    title: l.title,
    estimated_read_minutes: l.estimated_read_minutes,
    workflow_state: l.workflow_state,
    last_verified: l.last_verified,
    mcq_count: l.practice_mcqs.length,
  })),
};
const publicShellPayload = `${JSON.stringify(publicShell)}\n`;
const fullIcs = buildExamCalendarIcs(examCalendar.entries, `${examCalendar.curated_at}T00:00:00Z`);
const versionManifest = `${JSON.stringify({
  build_id: String(Date.now()),
  built_at: new Date().toISOString(),
  exams: matrix.totals.exams_total,
  papers: papers.length,
  lessons: publishedLessons.length,
  textbooks: textbooks.length,
})}\n`;
async function pruneStaleShards(dir: string, validFiles: Set<string>): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const stale = entries
    .filter((e) => e.isFile() && e.name.endsWith(".json") && !validFiles.has(e.name))
    .map((e) => rm(path.join(dir, e.name), { force: true }));
  await Promise.all(stale);
}

async function runWriteBatch(tasks: Array<() => Promise<void>>, concurrency = 24): Promise<void> {
  for (let i = 0; i < tasks.length; i += concurrency) {
    await Promise.all(tasks.slice(i, i + concurrency).map((fn) => fn()));
  }
}

await Promise.all([
  pruneStaleShards(publicPapersDir, new Set(papers.map((p) => `${p.paper_id}.json`))),
  pruneStaleShards(
    publicTextbooksDir,
    new Set(["index.json", "search-index.json", ...textbooks.map((tb) => `${tb.textbook_id}.json`)]),
  ),
  pruneStaleShards(publicLessonsDir, new Set(publishedLessons.map((l) => `${l.lesson_id}.json`))),
  pruneStaleShards(
    publicBankDir,
    new Set(["index.json", ...Array.from(practiceBankByModule.keys()).map((m) => `${m}.json`)]),
  ),
  pruneStaleShards(
    publicDrillsDir,
    new Set(["index.json", ...Array.from(drillsByTrap.keys()).map((t) => `${t}.json`)]),
  ),
  rm(path.join(publicDataDir, "catalog.json"), { force: true }),
]);

const writeTasks: Array<() => Promise<void>> = [
  () => writeFile(path.join(generatedDir, "catalog.json"), payload, "utf8"),
  () => writeFile(path.join(publicDataDir, "index-shell.json"), publicShellPayload, "utf8"),
  () => writeFile(path.join(publicDataDir, "kpsc-exam-calendar.ics"), fullIcs, "utf8"),
  () => writeFile(path.join(publicDir, "version.json"), versionManifest, "utf8"),
  () => writeFile(path.join(publicDir, "sitemap.xml"), sitemapXml, "utf8"),
  () => writeFile(path.join(publicDir, "robots.txt"), robotsTxt, "utf8"),
  ...papers.map((paper) => () =>
    writeFile(
      path.join(publicPapersDir, `${paper.paper_id}.json`),
      `${JSON.stringify({
        paper_id: paper.paper_id,
        year: paper.year,
        exam_date: paper.exam_date,
        question_paper_code: paper.question_paper_code,
        exam_ids: paper.exam_ids,
        category_numbers: paper.category_numbers,
        medium: paper.medium ?? "bilingual",
        source_tier: sourceTierById.get(paper.sources.paper_source_id) ?? "A_official_kpsc",
        summary: paper.summary,
        questions: paper.questions.map((q, idx) => {
          const matched = (q.topic_ids ?? []).map((tid) => lessonByTopicId.get(tid)).find(Boolean);
          return {
            question_id: q.question_id,
            canonical_group_id: q.canonical_group_id,
            number_by_series: q.number_by_series,
            exam_qno: q.number_by_series?.A ?? idx + 1,
            lesson_id: matched?.lesson_id ?? "",
            module_id: matched?.module_id ?? "general-gk-civics",
            topic_id: q.topic_ids?.[0] ?? matched?.topic_id ?? "general-gk",
            topic_ids: q.topic_ids,
            stem: q.stem,
            options: q.options,
            correct_option: q.final_answer,
            final_answer: q.final_answer,
            provisional_answer: q.provisional_answer ?? null,
            key_status: q.key_status,
            key_change_note: (q as unknown as { key_change_note?: string }).key_change_note ?? null,
            textbook_refs: q.textbook_refs ?? [],
            direct_from_textbook: q.direct_from_textbook,
            ...(q.textbook_match_excerpt ? { textbook_match_excerpt: q.textbook_match_excerpt } : {}),
            ...(q.explanation ? { explanation: q.explanation } : {}),
            ...((q as unknown as { distractor_notes?: Record<string, unknown> }).distractor_notes
              ? { distractor_notes: (q as unknown as { distractor_notes?: Record<string, unknown> }).distractor_notes }
              : {}),
            ...(q.repeat_count && q.repeat_count >= 2 ? { repeat_count: q.repeat_count } : {}),
            ...(q.repeated_in && q.repeated_in.length > 0 ? { repeated_in: q.repeated_in } : {}),
            parse_confidence: q.parse_confidence,
            review_status: q.review_status,
          };
        }),
      })}\n`,
      "utf8",
    ),
  ),
  () => writeFile(
    path.join(publicTextbooksDir, "index.json"),
    `${JSON.stringify({ total: textbookIndex.length, indexed_pages: indexedTextbookPages, textbooks: textbookIndex })}\n`,
    "utf8",
  ),
  () => writeFile(
    path.join(publicTextbooksDir, "search-index.json"),
    `${JSON.stringify(textbookSearchIndex)}\n`,
    "utf8",
  ),
  ...textbooks.map((tb) => () =>
    writeFile(
      path.join(publicTextbooksDir, `${tb.textbook_id}.json`),
      `${JSON.stringify({
        textbook_id: tb.textbook_id,
        board: tb.board,
        class_level: tb.class_level,
        subject: tb.subject,
        part: tb.part ?? null,
        medium: tb.medium,
        edition_year: tb.edition_year,
        total_pages: tb.total_pages,
        gdrive_url: (tb as unknown as { gdrive_url?: string }).gdrive_url ?? null,
        chapters: tb.chapters ?? [],
        chapter_pyqs: Object.fromEntries(textbookChapterPyqs.get(tb.textbook_id) ?? []),
        pages: (tb.pages ?? [])
          .filter((p) => p.text_nfc.trim().length > 0)
          .map((p) => ({ page_no: p.page_no, text_nfc: p.text_nfc })),
      })}\n`,
      "utf8",
    ),
  ),
  () => writeFile(
    path.join(publicDataDir, "flashcards.json"),
    `${JSON.stringify({ total: flashcards.length, cards: flashcards })}\n`,
    "utf8",
  ),
  () => writeFile(
    path.join(publicDataDir, "practice-bank.json"),
    `${JSON.stringify({ total: practiceBank.length, verified_total: verifiedPracticeTotal, questions: practiceBank })}\n`,
    "utf8",
  ),
  () => writeFile(
    path.join(publicBankDir, "index.json"),
    `${JSON.stringify(practiceBankIndex)}\n`,
    "utf8",
  ),
  ...Array.from(practiceBankByModule.entries()).map(([moduleId, qs]) => () =>
    writeFile(
      path.join(publicBankDir, `${moduleId}.json`),
      `${JSON.stringify({
        module_id: moduleId,
        total: qs.length,
        verified_total: qs.filter((q) => q.confidence === "verified").length,
        questions: qs,
      })}\n`,
      "utf8",
    ),
  ),
  () => writeFile(
    path.join(publicDataDir, "statement-drills.json"),
    `${JSON.stringify({ total: statementDrills.length, counts_by_trap: countsByTrap, questions: statementDrills })}\n`,
    "utf8",
  ),
  () => writeFile(
    path.join(publicDrillsDir, "index.json"),
    `${JSON.stringify(statementDrillsIndex)}\n`,
    "utf8",
  ),
  ...Array.from(drillsByTrap.entries()).map(([trapType, qs]) => () =>
    writeFile(
      path.join(publicDrillsDir, `${trapType}.json`),
      `${JSON.stringify({ trap_type: trapType, total: qs.length, questions: qs })}\n`,
      "utf8",
    ),
  ),
  ...(cutoffsRaw
    ? [() => writeFile(path.join(publicDataDir, "cutoffs.json"), `${cutoffsRaw.trim()}\n`, "utf8")]
    : []),
  ...(dossiersRaw
    ? [() => writeFile(path.join(publicDataDir, "dossiers.json"), `${dossiersRaw.trim()}\n`, "utf8")]
    : []),
  ...(mainsRaw
    ? [() => writeFile(path.join(publicDataDir, "mains-studio.json"), `${mainsRaw.trim()}\n`, "utf8")]
    : []),
  () =>
    readFile(path.join(repoRoot, "content", "calendar", "kpsc-results-feed.json"), "utf8")
      .then((raw) => writeFile(path.join(publicDataDir, "kpsc-results-feed.json"), `${raw.trim()}\n`, "utf8"))
      .catch(() => Promise.resolve()),
  () => {
    const normalizedCalendar = {
      ...examCalendar,
      entries: examCalendar.entries.map((entry) =>
        entry.category_no === "227/2026"
          ? { ...entry, exam_id: "police-cpo-fire-excise" }
          : entry,
      ),
    };
    return writeFile(
      path.join(publicDataDir, "exam-calendar.json"),
      `${JSON.stringify(normalizedCalendar)}\n`,
      "utf8",
    );
  },
  () =>
    readFile(path.join(repoRoot, "content", "calendar", "equivalency-orders.json"), "utf8")
      .then((raw) => writeFile(path.join(publicDataDir, "equivalency-orders.json"), `${raw.trim()}\n`, "utf8"))
      .catch(() => Promise.resolve()),
  ...publishedLessons.map((lesson) => () =>
    writeFile(
      path.join(publicLessonsDir, `${lesson.lesson_id}.json`),
      `${JSON.stringify({ lesson_id: lesson.lesson_id, practice_mcqs: lesson.practice_mcqs })}\n`,
      "utf8",
    ),
  ),
];
await runWriteBatch(writeTasks, 24);

console.log(
  `Built catalog: ${matrix.totals.exams_total} exams, ${matrix.totals.modules_total} modules, ${textbooks.length} textbooks (${indexedTextbookPages} indexed pages), ${papers.length} papers, ${publishedLessons.length} published lessons -> apps/web/src/generated/catalog.json`,
);
