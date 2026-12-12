import { normalizeForSearchIndex } from "@kpsc/core/text-norm";
import { useEffect, useMemo, useState } from "preact/hooks";

export interface Bilingual {
  en: string;
  ml: string;
}

export interface ExamEntry {
  exam_id: string;
  title: Bilingual;
  level: string;
  volume_tier: "tier1_high" | "tier2_medium" | "tier3_specialized";
  category_numbers: string[];
  syllabus_source: "pending" | "official_pdf";
  expected_pdf_filename?: string;
  scoring_status: "unconfirmed" | "confirmed";
  scoring_rule?: {
    marks_per_question: number;
    negative_fraction: number;
    penalty_label: string;
    duration_minutes: number;
  };
  pattern_status: "unconfirmed" | "confirmed";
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
  search_index?: string;
  referenced_module_ids: string[];
}

export interface ModuleEntry {
  module_id: string;
  layer: string;
  category: string;
  title: Bilingual;
  topic_count: number;
  published_lessons: number;
  tagged_questions: number;
}

interface Props {
  exams: ExamEntry[];
  modules: ModuleEntry[];
}

const STORAGE_KEY = "kpsc_selected_exam_ids";

export default function ExamSelectorIsland({ exams, modules }: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [lang, setLang] = useState<"both" | "en" | "ml">("both");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setSelectedIds(parsed.filter((v) => typeof v === "string"));
      }
    } catch {
      // Ignore unavailable storage
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedIds));
    } catch {
      // Ignore quota errors
    }
  }, [selectedIds]);

  const levels = useMemo(
    () => Array.from(new Set(exams.map((e) => e.level))).sort(),
    [exams],
  );

  const filteredExams = useMemo(() => {
    const q = normalizeForSearchIndex(search);
    return exams.filter((exam) => {
      if (levelFilter !== "all" && exam.level !== levelFilter) return false;
      if (!q) return true;
      const haystack =
        exam.search_index ??
        normalizeForSearchIndex(`${exam.exam_id} ${exam.title.en} ${exam.title.ml} ${exam.level}`);
      return haystack.includes(q);
    });
  }, [exams, levelFilter, search]);

  const selectedExams = useMemo(
    () => exams.filter((e) => selectedIds.includes(e.exam_id)),
    [exams, selectedIds],
  );

  const visibleModules = useMemo(() => {
    if (selectedExams.length === 0) return modules;
    const refs = new Set<string>();
    let hasIngestedWithRefs = false;
    for (const ex of selectedExams) {
      if (ex.referenced_module_ids.length > 0) {
        hasIngestedWithRefs = true;
        for (const mid of ex.referenced_module_ids) refs.add(mid);
      }
    }
    if (!hasIngestedWithRefs) return [];
    return modules.filter((m) => refs.has(m.module_id));
  }, [modules, selectedExams]);

  function toggleExam(examId: string) {
    setSelectedIds((prev) =>
      prev.includes(examId) ? prev.filter((id) => id !== examId) : [...prev, examId],
    );
  }

  return (
    <section aria-labelledby="exam-selector-heading">
      <div class="card">
        <h2 id="exam-selector-heading" style={{ marginTop: 0 }}>
          Exam Selector ({exams.length} Configured Exams)
        </h2>
        <div class="controls">
          <input
            type="search"
            aria-label="Search exams"
            placeholder="Search exams (English / Malayalam)..."
            value={search}
            onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
          />
          <select
            aria-label="Filter by KPSC level"
            value={levelFilter}
            onChange={(e) => setLevelFilter((e.target as HTMLSelectElement).value)}
          >
            <option value="all">All KPSC Levels</option>
            {levels.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
          <select
            aria-label="Language view"
            value={lang}
            onChange={(e) => setLang((e.target as HTMLSelectElement).value as "both" | "en" | "ml")}
          >
            <option value="both">Bilingual (EN + ML)</option>
            <option value="en">English Only</option>
            <option value="ml">Malayalam Only</option>
          </select>
          {selectedIds.length > 0 && (
            <button type="button" class="btn" onClick={() => setSelectedIds([])}>
              Clear Selection ({selectedIds.length})
            </button>
          )}
        </div>

        <div class="grid">
          {filteredExams.map((exam) => {
            const checked = selectedIds.includes(exam.exam_id);
            return (
              <article
                key={exam.exam_id}
                class="card"
                data-exam-id={exam.exam_id}
                style={{
                  marginBottom: 0,
                  borderColor: checked ? "var(--accent)" : undefined,
                  borderWidth: checked ? "2px" : "1px",
                }}
              >
                <label style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleExam(exam.exam_id)}
                    style={{ marginTop: "0.3rem" }}
                  />
                  <div>
                    {lang !== "ml" && <strong>{exam.title.en}</strong>}
                    {lang !== "en" && (
                      <div lang="ml" style={{ fontSize: "0.95rem" }}>
                        {exam.title.ml}
                      </div>
                    )}
                  </div>
                </label>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginTop: "0.6rem" }}>
                  <span class="badge">{exam.level}</span>
                  <span class={`badge ${exam.syllabus_source === "official_pdf" ? "badge-ok" : "badge-pending"}`}>
                    syllabus: {exam.syllabus_source === "official_pdf" ? "ingested" : "pending"}
                  </span>
                  {exam.scoring_rule && (
                    <span class="badge badge-ok">
                      +{exam.scoring_rule.marks_per_question} / −{exam.scoring_rule.penalty_label} · {exam.scoring_rule.duration_minutes}m
                    </span>
                  )}
                </div>

                <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "0.5rem" }}>
                  <div style={{ color: "var(--text)", fontWeight: 600, marginBottom: "0.15rem" }}>
                    {exam.summary.published_lessons} lessons · {exam.summary.verified_lessons} verified
                  </div>
                  <div>
                    Syllabus mapped: <strong>{exam.summary.syllabus_mapped_pct}%</strong> ({exam.summary.lines_with_topics}/{exam.summary.total_lines} lines)
                  </div>
                  <div>
                    Content ready: <strong>{exam.summary.content_ready_pct}%</strong> ({exam.summary.topics_with_verified_lessons}/{exam.summary.exam_topics_total} topics with verified lessons)
                  </div>
                  {exam.expected_pdf_filename && exam.syllabus_source === "pending" && (
                    <div>Awaiting PDF: <code>storage/incoming/syllabi/{exam.expected_pdf_filename}</code></div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <div class="card">
        <h3 style={{ marginTop: 0 }}>
          {selectedExams.length === 0
            ? `All Shared Modules (${modules.length})`
            : `Modules Mapped to Selected Exam(s)`}
        </h3>
        {selectedExams.length > 0 && visibleModules.length === 0 ? (
          <p class="badge badge-pending">
            Selected exam(s) are currently skeleton configs (`syllabus_source: "pending"`). Drop the official PDF(s) in <code>storage/incoming/syllabi/</code> to map syllabus lines to modules.
          </p>
        ) : (
          <div class="grid">
            {visibleModules.map((mod) => (
              <div key={mod.module_id} class="card" style={{ marginBottom: 0 }}>
                <span class="badge badge-accent">{mod.layer}</span>
                {lang !== "ml" && <h4 style={{ margin: "0.4rem 0 0.2rem" }}>{mod.title.en}</h4>}
                {lang !== "en" && (
                  <div lang="ml" style={{ fontWeight: 600 }}>
                    {mod.title.ml}
                  </div>
                )}
                <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "0.35rem" }}>
                  Topics: {mod.topic_count} | Published lessons: {mod.published_lessons}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
