import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { getSafeTargetForExam } from "../lib/examTargets.ts";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import { loadStudyState, recordQuestionAttempt, toggleBookmark } from "../lib/studyEngine.ts";
import ScorecardShareBar from "./ScorecardShareBar.tsx";

interface OptionalBilingual {
  en?: string;
  ml?: string;
}

interface TextbookRef {
  textbook_id: string;
  chapter_no: number;
  page_from: number;
  page_to: number;
}

interface PublicQuestion {
  question_id: string;
  canonical_group_id?: string;
  number_by_series: Record<string, number>;
  stem: OptionalBilingual;
  options: {
    A: OptionalBilingual;
    B: OptionalBilingual;
    C: OptionalBilingual;
    D: OptionalBilingual;
  };
  provisional_answer: "A" | "B" | "C" | "D" | null;
  final_answer: "A" | "B" | "C" | "D" | "CANCELLED";
  key_status: "unchanged" | "changed" | "cancelled";
  key_change_note?: string;
  topic_ids: string[];
  textbook_refs: TextbookRef[];
  direct_from_textbook: boolean;
  explanation?: OptionalBilingual;
  distractor_notes?: Partial<Record<"A" | "B" | "C" | "D", OptionalBilingual>>;
  repeat_count?: number;
  repeated_in?: Array<{ paper_id: string; question_paper_code: string; year: number }>;
  parse_confidence: number;
  review_status: "pending" | "verified" | "flagged";
}

interface PublicPaperSummary {
  paper_id: string;
  exam_ids: string[];
  category_numbers: string[];
  year: number;
  exam_date: string;
  question_paper_code: string;
  medium: "ml" | "en" | "bilingual";
  source_tier: string;
  summary: {
    total_questions: number;
    changed_count: number;
    cancelled_count: number;
  };
  questions?: PublicQuestion[];
}

interface Props {
  papers?: PublicPaperSummary[];
  labels: {
    key_changed: string;
    key_cancelled: string;
    direct_from_textbook: string;
    secondary_badge: string;
    final_key: string;
  };
}

const PAPER_BATCH_SIZE = 8;
const FETCH_CONCURRENCY = 4;
const PAPER_ANSWERS_KEY = "kpsc_paper_practice_answers_v1";
const PAPER_ANSWERS_CAP = 1500;

function loadSavedPaperAnswers(): Record<string, "A" | "B" | "C" | "D"> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PAPER_ANSWERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, "A" | "B" | "C" | "D"> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === "A" || v === "B" || v === "C" || v === "D") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function savePaperAnswers(next: Record<string, "A" | "B" | "C" | "D">): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(next);
    const trimmed = entries.length > PAPER_ANSWERS_CAP ? Object.fromEntries(entries.slice(-PAPER_ANSWERS_CAP)) : next;
    if (entries.length === 0) window.localStorage.removeItem(PAPER_ANSWERS_KEY);
    else window.localStorage.setItem(PAPER_ANSWERS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

function normPaperSearch(raw: string): string {
  return raw.normalize("NFC").toLowerCase().replace(/[\/\-_]+/g, " ");
}

function paperSearchHaystack(p: PublicPaperSummary): string {
  return normPaperSearch(
    `${p.paper_id} ${p.question_paper_code} ${p.year} ${p.exam_ids.join(" ")} ${(p.category_numbers ?? []).join(" ")}`,
  );
}

function renderOptText(val: OptionalBilingual): string {
  return val.ml ?? val.en ?? "";
}

export default function PastPaperPracticeIsland({ papers: initialPapers = [], labels }: Props) {
  const [papers, setPapers] = useState<PublicPaperSummary[]>(initialPapers);
  const [loadingShell, setLoadingShell] = useState<boolean>(initialPapers.length === 0);
  const [paperSearch, setPaperSearch] = useState<string>("");
  const [selectedYear, setSelectedYear] = useState<string>("all");
  const [selectedPaperId, setSelectedPaperId] = useState<string>(initialPapers[0]?.paper_id ?? "all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "changed" | "cancelled" | "direct_from_textbook" | "repeated"
  >("all");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [pageSlice, setPageSlice] = useState<number>(25);
  const [loadedBatchLimit, setLoadedBatchLimit] = useState<number>(PAPER_BATCH_SIZE);
  const [loadedQuestions, setLoadedQuestions] = useState<Record<string, PublicQuestion[]>>(() => {
    const init: Record<string, PublicQuestion[]> = {};
    for (const p of initialPapers) {
      if (p.questions && p.questions.length > 0) init[p.paper_id] = p.questions;
    }
    return init;
  });
  const loadedQuestionsRef = useRef(loadedQuestions);
  loadedQuestionsRef.current = loadedQuestions;
  const [loadingPapers, setLoadingPapers] = useState<boolean>(false);

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
    setAnswers(loadSavedPaperAnswers());
    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const qPaper = params.get("paper")?.trim();
      const qTopic = params.get("topic")?.trim();
      if (qPaper) {
        setSelectedYear("all");
        setSelectedPaperId(qPaper);
      } else if (qTopic) {
        setSelectedYear("all");
        setSelectedPaperId("all");
        setTopicFilter(qTopic);
        setLoadedBatchLimit(32);
      }
    }
  }, []);

  useEffect(() => {
    if (papers.length > 0) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/data/index-shell.json");
        if (!res.ok) return;
        const shell = (await res.json()) as { papers?: PublicPaperSummary[] };
        const list = shell.papers ?? [];
        if (!cancelled && list.length > 0) {
          setPapers(list);
          const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
          const qPaper = params?.get("paper")?.trim();
          const qTopic = params?.get("topic")?.trim();
          if (qPaper) {
            setSelectedPaperId(qPaper);
          } else if (qTopic) {
            setSelectedPaperId("all");
          } else {
            setSelectedPaperId(list[0].paper_id);
          }
        }
      } finally {
        if (!cancelled) setLoadingShell(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [papers.length]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const p of papers) yrs.add(p.year);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [papers]);

  const papersInYear = useMemo(() => {
    const q = normPaperSearch(paperSearch).trim();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const yNum = selectedYear === "all" ? null : Number(selectedYear);
    return papers.filter((p) => {
      if (yNum !== null && p.year !== yNum) return false;
      if (tokens.length === 0) return true;
      const hay = paperSearchHaystack(p);
      return tokens.every((t) => hay.includes(t));
    });
  }, [papers, selectedYear, paperSearch]);

  const targetPaperIds = useMemo(() => {
    if (selectedPaperId !== "all" && papersInYear.some((p) => p.paper_id === selectedPaperId)) {
      return [selectedPaperId];
    }
    return papersInYear.slice(0, loadedBatchLimit).map((p) => p.paper_id);
  }, [papersInYear, selectedPaperId, loadedBatchLimit]);

  useEffect(() => {
    const missing = targetPaperIds.filter((pid) => !loadedQuestionsRef.current[pid]);
    if (missing.length === 0) {
      setLoadingPapers(false);
      return;
    }
    const controller = new AbortController();
    setLoadingPapers(true);

    void (async () => {
      try {
        const fetched: Array<readonly [string, PublicQuestion[]]> = [];
        let cursor = 0;
        const workers = Array.from(
          { length: Math.min(FETCH_CONCURRENCY, missing.length) },
          async () => {
            while (cursor < missing.length && !controller.signal.aborted) {
              const pid = missing[cursor++]!;
              try {
                const res = await fetch(`/data/papers/${encodeURIComponent(pid)}.json`, {
                  signal: controller.signal,
                });
                if (!res.ok) {
                  fetched.push([pid, []]);
                } else {
                  const data = (await res.json()) as { questions?: PublicQuestion[] };
                  fetched.push([pid, data.questions ?? []]);
                }
              } catch {
                if (!controller.signal.aborted) fetched.push([pid, []]);
              }
            }
          },
        );
        await Promise.all(workers);
        if (!controller.signal.aborted && fetched.length > 0) {
          setLoadedQuestions((prev) => {
            const next = { ...prev };
            for (const [pid, qs] of fetched) next[pid] = qs;
            return next;
          });
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingPapers(false);
        }
      }
    })();

    return () => {
      controller.abort();
      setLoadingPapers(false);
    };
  }, [targetPaperIds]);

  const availableTopics = useMemo(() => {
    const s = new Set<string>();
    if (topicFilter !== "all") s.add(topicFilter);
    for (const p of papersInYear) {
      if (selectedPaperId !== "all" && p.paper_id !== selectedPaperId) continue;
      for (const q of loadedQuestions[p.paper_id] ?? []) {
        for (const t of q.topic_ids ?? []) s.add(t);
      }
    }
    return Array.from(s).sort();
  }, [papersInYear, selectedPaperId, loadedQuestions, topicFilter]);

  const filteredQuestions = useMemo(() => {
    const out: Array<{ paper: PublicPaperSummary; q: PublicQuestion }> = [];
    for (const paper of papersInYear) {
      if (selectedPaperId !== "all" && paper.paper_id !== selectedPaperId) continue;
      for (const q of loadedQuestions[paper.paper_id] ?? []) {
        if (statusFilter === "changed" && q.key_status !== "changed") continue;
        if (statusFilter === "cancelled" && q.key_status !== "cancelled") continue;
        if (statusFilter === "direct_from_textbook" && !q.direct_from_textbook) continue;
        if (statusFilter === "repeated" && !(q.repeat_count && q.repeat_count >= 2)) continue;
        if (topicFilter !== "all" && !(q.topic_ids ?? []).includes(topicFilter)) continue;
        out.push({ paper, q });
      }
    }
    return out;
  }, [papersInYear, selectedPaperId, statusFilter, topicFilter, loadedQuestions]);

  const practiceSummary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let cancelled = 0;
    const byTopic = new Map<string, { label: string; correct: number; total: number }>();
    for (const { q } of filteredQuestions) {
      const picked = answers[q.question_id];
      if (!picked) continue;
      if (q.final_answer === "CANCELLED") {
        cancelled++;
        continue;
      }
      const tid = q.topic_ids?.[0] ?? "general-gk-world-history";
      const row = byTopic.get(tid) ?? { label: tid, correct: 0, total: 0 };
      row.total++;
      if (picked === q.final_answer) {
        correct++;
        row.correct++;
      } else {
        wrong++;
      }
      byTopic.set(tid, row);
    }
    const attempted = correct + wrong;
    const totalActive = filteredQuestions.filter((x) => x.q.final_answer !== "CANCELLED").length;
    const skipped = Math.max(0, totalActive - attempted);
    const penaltyLost = Number((wrong / 3).toFixed(2));
    const net = Number((correct - wrong / 3).toFixed(2));
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const scaled100 = totalActive > 0 ? Number(((net / totalActive) * 100).toFixed(1)) : 0;
    const weakTopics = Array.from(byTopic.values())
      .map((r) => ({ label: r.label, pct: Math.round((r.correct / Math.max(1, r.total)) * 100) }))
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 3);
    const activePaper = selectedPaperId !== "all" ? papers.find((p) => p.paper_id === selectedPaperId) : null;
    const primaryExamId = activePaper?.exam_ids?.[0] ?? "sslc-prelims-ldc";
    const safeTarget100 = getSafeTargetForExam(primaryExamId);
    const title = activePaper
      ? `KPSC ${activePaper.question_paper_code} (${activePaper.year})`
      : selectedYear !== "all"
        ? `KPSC ${selectedYear} Past Papers`
        : "KPSC Past Paper Practice";
    return { attempted, correct, wrong, cancelled, skipped, penaltyLost, net, accuracy, scaled100, safeTarget100, totalActive, weakTopics, title };
  }, [filteredQuestions, answers, selectedPaperId, selectedYear, papers]);

  if (loadingShell) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading past papers index...</p>
      </section>
    );
  }

  if (papers.length === 0) {
    return (
      <section class="card">
        <p>No past papers have been ingested yet. Run the M4 ingestion pipeline to populate archives.</p>
      </section>
    );
  }

  const visible = filteredQuestions.slice(0, pageSlice);

  return (
    <section>
      <div class="card">
        <div class="controls" style="margin-bottom:0.55rem;">
          <input
            type="search"
            aria-label="Search past papers by exam, post, or QP code"
            data-paper-practice-search="true"
            value={paperSearch}
            placeholder={`Search ${papers.length} papers by post, exam, or QP code (e.g. LDC, 054/2026, SI)…`}
            style="flex:1 1 260px; min-width:0; padding:0.45rem 0.7rem; border:1px solid var(--border-subtle); border-radius:8px; background:var(--surface); color:var(--text);"
            onInput={(e) => {
              const nextQ = (e.target as HTMLInputElement).value;
              setPaperSearch(nextQ);
              setPageSlice(25);
              const toks = normPaperSearch(nextQ).trim().split(/\s+/).filter(Boolean);
              if (toks.length > 0) {
                const yNum = selectedYear === "all" ? null : Number(selectedYear);
                const matches = papers.filter((p) => {
                  if (yNum !== null && p.year !== yNum) return false;
                  const hay = paperSearchHaystack(p);
                  return toks.every((t) => hay.includes(t));
                });
                if (matches.length === 1) {
                  setSelectedPaperId(matches[0].paper_id);
                } else if (selectedPaperId !== "all" && !matches.some((m) => m.paper_id === selectedPaperId)) {
                  setSelectedPaperId("all");
                }
              }
            }}
          />
          {paperSearch && (
            <button
              type="button"
              class="btn"
              style="font-size:0.82rem; padding:0.35rem 0.65rem;"
              onClick={() => {
                setPaperSearch("");
                setPageSlice(25);
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div class="controls">
          <select
            aria-label="Filter by exam year"
            value={selectedYear}
            onChange={(e) => {
              const yr = (e.target as HTMLSelectElement).value;
              setSelectedYear(yr);
              if (yr === "all") {
                setSelectedPaperId("all");
              } else {
                const matching = papers.filter((p) => p.year === Number(yr));
                setSelectedPaperId(matching.length === 1 ? matching[0].paper_id : "all");
              }
              setLoadedBatchLimit(PAPER_BATCH_SIZE);
              setPageSlice(25);
            }}
          >
            <option value="all">
              All years ({availableYears[availableYears.length - 1]}–{availableYears[0]})
            </option>
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr} ({papers.filter((p) => p.year === yr).length} paper
                {papers.filter((p) => p.year === yr).length === 1 ? "" : "s"})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by question paper"
            value={selectedPaperId}
            onChange={(e) => {
              setSelectedPaperId((e.target as HTMLSelectElement).value);
              setTopicFilter("all");
              setPageSlice(25);
            }}
          >
            <option value="all">All Papers ({papersInYear.length})</option>
            {papersInYear.map((p) => (
              <option key={p.paper_id} value={p.paper_id}>
                {p.year} · {p.question_paper_code} — {p.summary.total_questions} Qs
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by key status or source"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter((e.target as HTMLSelectElement).value as typeof statusFilter);
              setPageSlice(25);
            }}
          >
            <option value="all">All Questions</option>
            <option value="changed">Key Changed (Provisional ≠ Final)</option>
            <option value="cancelled">Cancelled Questions (Excluded / Deleted)</option>
            <option value="direct_from_textbook">Direct from SCERT Textbook</option>
            <option value="repeated">Repeated Across KPSC Papers (2x+)</option>
          </select>

          <select
            aria-label="Filter by syllabus topic"
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter((e.target as HTMLSelectElement).value);
              setPageSlice(25);
            }}
          >
            <option value="all">All Topics ({availableTopics.length})</option>
            {availableTopics.map((tid) => (
              <option key={tid} value={tid}>
                {tid}
              </option>
            ))}
          </select>
        </div>

        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem; margin:0.5rem 0;">
          <p style="margin: 0; color: var(--muted); font-size:0.88rem;">
            {loadingPapers ? (
              <>Loading paper questions…</>
            ) : (
              <>
                Showing <strong>{visible.length}</strong> of <strong>{filteredQuestions.length}</strong> matching question(s)
                {selectedPaperId === "all" && papersInYear.length > loadedBatchLimit
                  ? ` (from newest ${loadedBatchLimit} of ${papersInYear.length} papers)`
                  : ""}.
                {" "}All grading uses <strong>{labels.final_key}</strong> strictly.
              </>
            )}
          </p>
          <div style="display:flex; align-items:center; gap:0.3rem; flex-wrap:wrap;" role="group" aria-label="Question script mode">
            <span style="font-size:0.8rem; font-weight:600; color:var(--muted);">Script:</span>
            {(["ml", "en", "both"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                class={`btn ${questionLang === mode ? "btn-primary" : ""}`}
                data-lang-mode={mode}
                aria-pressed={questionLang === mode}
                style="font-size:0.76rem; padding:0.2rem 0.5rem;"
                onClick={() => changeQuestionLang(mode)}
              >
                {mode === "ml" ? "ML" : mode === "en" ? "EN" : "Both"}
              </button>
            ))}
          </div>
        </div>
        {selectedPaperId === "all" && papersInYear.length > loadedBatchLimit && !loadingPapers && (
          <div style="margin-top:0.55rem;">
            <button
              type="button"
              class="btn btn-secondary"
              style="font-size:0.84rem;"
              onClick={() => setLoadedBatchLimit((n) => n + PAPER_BATCH_SIZE)}
            >
              Load {Math.min(PAPER_BATCH_SIZE, papersInYear.length - loadedBatchLimit)} More Papers ({papersInYear.length - loadedBatchLimit} more in filter)
            </button>
          </div>
        )}

        {practiceSummary.attempted > 0 && (
          <div
            aria-live="polite"
            style="margin-top:0.75rem; padding:0.7rem 0.85rem; border-radius:8px; background:var(--surface-alt); border:1px solid var(--border);"
          >
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.45rem; font-size:0.88rem;">
              <span class="badge badge-ok">Right: {practiceSummary.correct}</span>
              <span class="badge badge-warn">Wrong: {practiceSummary.wrong} (−{practiceSummary.penaltyLost})</span>
              <span class="badge badge-accent">Net: {practiceSummary.net} / {practiceSummary.attempted}</span>
              <span class="badge">Accuracy: {practiceSummary.accuracy}%</span>
              <a href="/mistakes/" class="badge badge-cite" style="text-decoration:none;">Mistake Vault →</a>
              <button
                type="button"
                class="btn"
                data-reset-paper-answers="true"
                style="font-size:0.78rem; padding:0.22rem 0.55rem; margin-left:auto;"
                onClick={() => {
                  const visibleIds = new Set(filteredQuestions.map((x) => x.q.question_id));
                  const remaining: Record<string, "A" | "B" | "C" | "D"> = {};
                  for (const [qid, val] of Object.entries(answers)) {
                    if (!visibleIds.has(qid)) remaining[qid] = val;
                  }
                  setAnswers(remaining);
                  savePaperAnswers(remaining);
                }}
              >
                ↺ Reset Answers
              </button>
            </div>
            <ScorecardShareBar
              compact
              payload={{
                title: practiceSummary.title,
                subtitle: `${practiceSummary.attempted} Attempted · +1 / −1/3 Official Key`,
                netScore: practiceSummary.net,
                maxScore: practiceSummary.totalActive || practiceSummary.attempted,
                scaled100: practiceSummary.scaled100,
                correct: practiceSummary.correct,
                wrong: practiceSummary.wrong,
                skipped: practiceSummary.skipped,
                penaltyLost: practiceSummary.penaltyLost,
                accuracy: practiceSummary.accuracy,
                safeTarget100: practiceSummary.safeTarget100,
                weakTopics: practiceSummary.weakTopics,
              }}
            />
          </div>
        )}
      </div>

      {visible.map(({ paper, q }, qIdx) => {
        const picked = answers[q.question_id];
        const fallbackQno = Object.values(q.number_by_series ?? {})[0];
        const qno = q.number_by_series["A"] ?? (typeof fallbackQno === "number" ? fallbackQno : qIdx + 1);
        const modId = (q as { module_id?: string }).module_id;
        const stemMode: QuestionLangMode = picked ? "both" : questionLang;
        const resolvedStem = resolveQuestionText(q.stem, stemMode, modId);
        return (
          <article class="card" key={q.question_id}>
            <div style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.5rem;">
              <span class="badge">
                {paper.question_paper_code} · Q{qno}
              </span>
              {q.key_status === "changed" && (
                <span class="badge badge-pending">{labels.key_changed}</span>
              )}
              {q.key_status === "cancelled" && (
                <span class="badge badge-pending">{labels.key_cancelled}</span>
              )}
              {q.direct_from_textbook && (
                <span class="badge badge-ok">{labels.direct_from_textbook}</span>
              )}
              {q.repeat_count && q.repeat_count >= 2 && (
                <span class="badge badge-gold">
                  🔁 Asked {q.repeat_count}x
                </span>
              )}
              {paper.source_tier === "F_secondary" && (
                <span class="badge badge-pending">{labels.secondary_badge}</span>
              )}
              {q.review_status === "flagged" && (
                <span class="badge">Needs OCR Verification</span>
              )}
              {q.topic_ids.map((tid) => (
                <span class="badge badge-accent" key={tid}>
                  {tid}
                </span>
              ))}
              <button
                type="button"
                class="badge"
                style="cursor:pointer; margin-left:auto;"
                onClick={() => {
                  const corOpt = q.final_answer === "CANCELLED" ? "A" : q.final_answer;
                  const cor = q.options[corOpt];
                  const res = toggleBookmark({
                    question_id: q.question_id,
                    lesson_id: (q as { lesson_id?: string }).lesson_id ?? "lesson-kerala-renaissance-foundations",
                    topic_id: q.topic_ids?.[0] ?? "general-gk-world-history",
                    module_id: (q as { module_id?: string }).module_id ?? "general-gk-civics",
                    source_label: `${paper.question_paper_code} Q${qno}`,
                    stem_en: q.stem.en ?? q.stem.ml ?? "",
                    stem_ml: q.stem.ml ?? q.stem.en ?? "",
                    options: q.options,
                    correct_option: q.final_answer,
                    correct_text_en: q.final_answer === "CANCELLED" ? "Cancelled" : (cor?.en ?? cor?.ml ?? ""),
                    correct_text_ml: q.final_answer === "CANCELLED" ? "റദ്ദാക്കി" : (cor?.ml ?? cor?.en ?? ""),
                    explanation_en: q.explanation?.en ?? q.key_change_note ?? "",
                    explanation_ml: q.explanation?.ml ?? q.explanation?.en ?? "",
                  });
                  setBookmarked((prev) => ({ ...prev, [q.question_id]: res.bookmarked }));
                }}
              >
                {bookmarked[q.question_id] ? "🔖 Saved" : "🔖 Save"}
              </button>
            </div>

            <p lang={resolvedStem.primaryLang} style="margin-top: 0.25rem; margin-bottom: 0.25rem; font-weight: 600;">
              {qno}. {resolvedStem.primary}
            </p>
            {resolvedStem.secondary && (
              <p
                lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
                style="margin: 0 0 0.5rem; font-size: 0.9rem; color: var(--muted);"
              >
                {resolvedStem.secondary}
              </p>
            )}

            <div class="controls mcq-options" style="flex-direction: column; align-items: stretch;">
              {(["A", "B", "C", "D"] as const).map((opt) => {
                const isSelected = picked === opt;
                const isFinal = q.final_answer === opt;
                let borderStyle = "1px solid var(--border-subtle)";
                let bgStyle = "var(--surface)";
                if (picked) {
                  if (q.final_answer === "CANCELLED") {
                    bgStyle = "var(--warn-bg)";
                    borderStyle = "1px solid var(--warn-border)";
                  } else if (isFinal) {
                    bgStyle = "var(--ok-bg)";
                    borderStyle = "1px solid var(--ok-border)";
                  } else if (isSelected) {
                    bgStyle = "var(--err-bg)";
                    borderStyle = "1px solid var(--err-border)";
                  }
                }
                const resolvedOpt = resolveQuestionText(q.options[opt], stemMode, modId);
                return (
                  <button
                    type="button"
                    class="btn mcq-opt"
                    key={opt}
                    aria-disabled={picked ? "true" : undefined}
                    style={`text-align: left; border: ${borderStyle}; background: ${bgStyle}; opacity: 1; ${picked ? "cursor: default;" : ""}`}
                    onClick={() => {
                      if (answers[q.question_id]) return;
                      const nextAnswers = { ...answers, [q.question_id]: opt };
                      setAnswers(nextAnswers);
                      savePaperAnswers(nextAnswers);
                      if (q.final_answer !== "CANCELLED") {
                        const cor = q.options[q.final_answer];
                        recordQuestionAttempt({
                          question_id: q.question_id,
                          lesson_id: (q as { lesson_id?: string }).lesson_id ?? "lesson-kerala-renaissance-foundations",
                          topic_id: q.topic_ids?.[0] ?? "general-gk-world-history",
                          module_id: (q as { module_id?: string }).module_id ?? "general-gk-civics",
                          source_label: `${paper.question_paper_code} Q${qno}`,
                          stem_en: q.stem.en ?? q.stem.ml ?? "",
                          stem_ml: q.stem.ml ?? q.stem.en ?? "",
                          options: q.options,
                          chosen_option: opt,
                          correct_option: q.final_answer,
                          correct_text_en: cor?.en ?? cor?.ml ?? "",
                          correct_text_ml: cor?.ml ?? cor?.en ?? "",
                          explanation_en: q.explanation?.en ?? "",
                          explanation_ml: q.explanation?.ml ?? q.explanation?.en ?? "",
                        });
                      }
                    }}
                  >
                    <strong style="margin-right: 0.5rem;">({opt})</strong>
                    <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                    {resolvedOpt.secondary ? ` — ${resolvedOpt.secondary}` : ""}
                  </button>
                );
              })}
            </div>

            {(picked || q.key_status !== "unchanged" || q.textbook_refs.length > 0) && (
              <div style="font-size: 0.9rem; color: var(--muted); margin-top: 0.5rem;">
                {q.key_status === "cancelled" ? (
                  <div>
                    <strong>{labels.key_cancelled}:</strong> {q.key_change_note ?? "Deleted in KPSC Final Answer Key."}
                  </div>
                ) : picked ? (
                  <div>
                    <strong>{labels.final_key}:</strong> {q.final_answer}{" "}
                    {q.provisional_answer && q.provisional_answer !== q.final_answer
                      ? `(Provisional was ${q.provisional_answer})`
                      : ""}
                  </div>
                ) : null}
                {q.key_change_note && q.key_status === "changed" && !picked && (
                  <div>{q.key_change_note}</div>
                )}
                {picked && q.explanation && (q.explanation.en || q.explanation.ml) && (
                  <div style="margin-top:0.5rem; padding:0.6rem 0.75rem; background:var(--surface-subtle); border-left:3px solid var(--accent); border-radius:6px; color:var(--text);">
                    <div style="font-weight:700; font-size:0.83rem; color:var(--accent); margin-bottom:0.2rem;">
                      Verified Explanation &amp; Source Proof
                    </div>
                    {q.explanation.en && <div style="font-size:0.88rem; line-height:1.45;">{q.explanation.en}</div>}
                    {q.explanation.ml && q.explanation.ml !== q.explanation.en && (
                      <div lang="ml" style="font-size:0.86rem; line-height:1.5; margin-top:0.25rem; color:var(--muted);">
                        {q.explanation.ml}
                      </div>
                    )}
                  </div>
                )}
                {picked && q.distractor_notes && Object.keys(q.distractor_notes).length > 0 && (
                  <details style="margin-top:0.45rem; background:var(--surface-tint-warn); border:1px solid var(--warn-border); border-radius:6px; padding:0.45rem 0.7rem;">
                    <summary style="cursor:pointer; font-weight:700; font-size:0.84rem; color:var(--warn-text);">
                      Why the other options matter (Distractor Notes · {Object.keys(q.distractor_notes).length})
                    </summary>
                    <ul style="margin:0.4rem 0 0; padding-left:1.1rem; font-size:0.84rem; color:var(--text);">
                      {(["A", "B", "C", "D"] as const).map((optL) => {
                        const dn = q.distractor_notes?.[optL];
                        if (!dn || (!dn.en && !dn.ml)) return null;
                        return (
                          <li key={optL} style="margin-bottom:0.35rem;">
                            <strong>({optL}) {renderOptText(q.options[optL])}:</strong>{" "}
                            <span>{dn.en ?? dn.ml}</span>
                            {dn.ml && dn.ml !== dn.en && (
                              <div lang="ml" style="color:var(--muted); font-size:0.82rem;">{dn.ml}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
                <div style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-top:0.5rem;">
                  {q.textbook_refs.map((ref) => {
                    const readerUrl = `/library/?book=${encodeURIComponent(ref.textbook_id)}&page=${ref.page_from}&q=${encodeURIComponent(renderOptText(q.stem).slice(0, 140))}&from=${encodeURIComponent(`${paper.question_paper_code} Q${qno}`)}`;
                    return (
                      <a
                        key={`${ref.textbook_id}-${ref.page_from}`}
                        href={readerUrl}
                        class="btn"
                        style="background:var(--cite-bg); border-color:var(--cite-border); color:var(--cite-text); font-size:0.84rem; padding:0.32rem 0.65rem;"
                      >
                        📖 Open Exact Page (Highlighted): {ref.textbook_id} · Ch.{ref.chapter_no} p.{ref.page_from} ↗
                      </a>
                    );
                  })}
                  {picked && (
                    <a
                      href={`/key-challenge/?paper=${encodeURIComponent(paper.paper_id)}&qno=${qno}`}
                      class="btn"
                      style="font-size:0.82rem; padding:0.32rem 0.65rem;"
                    >
                      ⚖️ Draft Key Objection
                    </a>
                  )}
                </div>
              </div>
            )}
          </article>
        );
      })}

      {filteredQuestions.length > visible.length && (
        <div class="card" style="text-align: center;">
          <button
            type="button"
            class="btn btn-primary"
            onClick={() => setPageSlice((prev) => prev + 25)}
          >
            Load More Questions ({filteredQuestions.length - visible.length} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
