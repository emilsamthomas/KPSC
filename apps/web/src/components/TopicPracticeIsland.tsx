import { detectWeakTopics } from "@kpsc/core/mock-engine";
import { createEmptyProgressSnapshot, type UserProgressSnapshot } from "@kpsc/core/progress-sync";
import { useEffect, useMemo, useState } from "preact/hooks";
import { loadLocalProgress, saveLocalProgress } from "../lib/idb-progress.ts";
import { loadStudyState, recordQuestionAttempt, toggleBookmark } from "../lib/studyEngine.ts";

interface BilingualText {
  en: string;
  ml: string;
}

interface PracticeQuestion {
  question_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  stem: BilingualText;
  options: {
    A: BilingualText;
    B: BilingualText;
    C: BilingualText;
    D: BilingualText;
  };
  correct_option: "A" | "B" | "C" | "D";
  explanation: BilingualText;
  citation_ids: string[];
  confidence?: "verified" | "unverified" | "quarantined";
}

const MARKS_PER_QUESTION = 1;
const NEGATIVE_FRACTION = 0.3333;

export default function TopicPracticeIsland() {
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState("all");
  const [topicFilter, setTopicFilter] = useState("all");
  const [includeUnverifiedPreview, setIncludeUnverifiedPreview] = useState(false);
  const [draftPicks, setDraftPicks] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [snapshot, setSnapshot] = useState<UserProgressSnapshot>(() => createEmptyProgressSnapshot());
  const [visibleCap, setVisibleCap] = useState(20);
  const [quickDrillIds, setQuickDrillIds] = useState<string[] | null>(null);

  function startQuick10Drill(sourceList: PracticeQuestion[] = eligibleQuestions) {
    const pool = sourceList.length > 0 ? sourceList : questions;
    if (pool.length === 0) return;
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setModuleFilter("all");
    setTopicFilter("all");
    setQuickDrillIds(copy.slice(0, 10).map((q) => q.question_id));
    setVisibleCap(10);
  }

  useEffect(() => {
    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);
    void loadLocalProgress().then(setSnapshot);
    const params = new URLSearchParams(window.location.search);
    const urlTopic = params.get("topic");
    const wantQuick = params.get("quick") === "10";
    if (urlTopic) setTopicFilter(urlTopic);
    fetch("/data/practice-bank.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { questions?: PracticeQuestion[] }) => {
        const list = Array.isArray(data.questions) ? data.questions : [];
        setQuestions(list);
        if (wantQuick && list.length > 0) {
          const verified = list.filter((q) => q.confidence === "verified");
          startQuick10Drill(verified.length >= 10 ? verified : list);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const modules = useMemo(
    () => Array.from(new Set(questions.map((q) => q.module_id))).sort(),
    [questions],
  );

  const topics = useMemo(() => {
    const s = new Set<string>();
    for (const q of questions) {
      if (moduleFilter !== "all" && q.module_id !== moduleFilter) continue;
      s.add(q.topic_id);
    }
    return Array.from(s).sort();
  }, [questions, moduleFilter]);

  const verifiedCount = useMemo(
    () => questions.filter((q) => q.confidence === "verified").length,
    [questions],
  );
  const unverifiedCount = useMemo(
    () => questions.filter((q) => (q.confidence ?? "unverified") === "unverified").length,
    [questions],
  );

  const eligibleQuestions = useMemo(
    () =>
      questions.filter((q) => {
        const conf = q.confidence ?? "unverified";
        if (conf === "quarantined") return false;
        if (conf === "verified") return true;
        return includeUnverifiedPreview;
      }),
    [questions, includeUnverifiedPreview],
  );

  const filtered = useMemo(() => {
    if (quickDrillIds && quickDrillIds.length > 0) {
      const idSet = new Set(quickDrillIds);
      return eligibleQuestions.filter((q) => idSet.has(q.question_id));
    }
    return eligibleQuestions.filter((q) => {
      if (moduleFilter !== "all" && q.module_id !== moduleFilter) return false;
      if (topicFilter !== "all" && q.topic_id !== topicFilter) return false;
      return true;
    });
  }, [eligibleQuestions, moduleFilter, topicFilter, quickDrillIds]);

  const weakInsights = useMemo(
    () => detectWeakTopics(Object.values(snapshot.topic_stats)),
    [snapshot.topic_stats],
  );

  const sessionScore = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    for (const q of questions) {
      const picked = answers[q.question_id];
      if (!picked) continue;
      if (picked === q.correct_option) correct += 1;
      else wrong += 1;
    }
    const penalty = Number((wrong * NEGATIVE_FRACTION).toFixed(2));
    const netScore = Number((correct * MARKS_PER_QUESTION - wrong * NEGATIVE_FRACTION).toFixed(2));
    return { attempted: correct + wrong, correct, wrong, penalty, netScore };
  }, [questions, answers]);

  function submitAnswer(q: PracticeQuestion, opt: "A" | "B" | "C" | "D") {
    const alreadyAnswered = Boolean(answers[q.question_id]);
    setAnswers((prev) => ({ ...prev, [q.question_id]: opt }));
    if (alreadyAnswered) return;

    const existing = snapshot.topic_stats[q.topic_id] ?? {
      topic_id: q.topic_id,
      attempted: 0,
      correct: 0,
      updated_at: new Date().toISOString(),
    };
    const isRight = opt === q.correct_option;
    const nextSnapshot: UserProgressSnapshot = {
      ...snapshot,
      updated_at: new Date().toISOString(),
      topic_stats: {
        ...snapshot.topic_stats,
        [q.topic_id]: {
          topic_id: q.topic_id,
          attempted: existing.attempted + 1,
          correct: existing.correct + (isRight ? 1 : 0),
          updated_at: new Date().toISOString(),
        },
      },
    };
    setSnapshot(nextSnapshot);
    void saveLocalProgress(nextSnapshot);
    recordQuestionAttempt({
      question_id: q.question_id,
      lesson_id: q.lesson_id,
      topic_id: q.topic_id,
      module_id: q.module_id,
      source_label: `Practice (${q.topic_id})`,
      stem_en: q.stem.en,
      stem_ml: q.stem.ml,
      options: q.options,
      chosen_option: opt,
      correct_option: q.correct_option,
      correct_text_en: q.options[q.correct_option].en,
      correct_text_ml: q.options[q.correct_option].ml,
      explanation_en: q.explanation.en,
      explanation_ml: q.explanation.ml,
      citation_ids: q.citation_ids,
    });
  }

  const visible = filtered.slice(0, visibleCap);

  return (
    <section>
      <div class="card" style="border-left: 4px solid var(--accent);">
        <div style="display: flex; flex-wrap: wrap; gap: 0.45rem; align-items: center; margin-bottom: 0.45rem;">
          <span class="badge badge-accent">KPSC Scoring Active: +{MARKS_PER_QUESTION} / −1/3 (−{NEGATIVE_FRACTION})</span>
          <span class="badge badge-ok">Net Score: {sessionScore.netScore}</span>
          <span class="badge">Correct: {sessionScore.correct}</span>
          <span class="badge badge-pending">Wrong: {sessionScore.wrong} (−{sessionScore.penalty})</span>
        </div>
        <p style="margin: 0; font-size: 0.88rem; color: var(--muted);">
          Select an option and confirm before submitting: every wrong answer deducts <strong>−0.3333 (1/3) mark</strong>; unanswered questions carry 0 penalty.
        </p>
        <p lang="ml" style="margin: 0.2rem 0 0; font-size: 0.86rem; color: var(--muted);">
          ഓരോ തെറ്റായ ഉത്തരത്തിനും −1/3 (−0.3333) മാർക്ക് കുറയ്ക്കും. സമർപ്പിക്കുന്നതിന് മുൻപ് ഉത്തരം ഉറപ്പാക്കുക.
        </p>
      </div>

      <div class="card">
        <div class="controls">
          <select
            aria-label="Filter by module"
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter((e.target as HTMLSelectElement).value);
              setTopicFilter("all");
              setVisibleCap(20);
            }}
          >
            <option value="all">All Modules ({modules.length})</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => {
              setQuickDrillIds(null);
              setTopicFilter((e.target as HTMLSelectElement).value);
              setVisibleCap(20);
            }}
          >
            <option value="all">All Topics ({topics.length})</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <button
            type="button"
            class="btn btn-primary"
            onClick={() => startQuick10Drill()}
          >
            ⚡ Start 10-Q Quick Drill
          </button>
          {quickDrillIds && (
            <button
              type="button"
              class="btn"
              onClick={() => {
                setQuickDrillIds(null);
                setVisibleCap(20);
              }}
            >
              Show All Topics
            </button>
          )}
        </div>

        <p style="margin: 0; color: var(--muted);">
          {loading
            ? "Loading citation-backed practice bank..."
            : `Showing ${visible.length} of ${filtered.length} eligible MCQ(s) (${verifiedCount} human-verified · ${unverifiedCount} unverified). Progress saves offline in IndexedDB automatically.`}
        </p>

        {!loading && unverifiedCount > 0 && (
          <div
            style="margin-top: 0.75rem; padding: 0.65rem 0.8rem; border-radius: 6px; background: var(--warn-bg); color: var(--warn-text); font-size: 0.88rem;"
            role="status"
          >
            <div>
              <strong>Practice mode is capped at human-verified MCQs ({verifiedCount} verified).</strong>{" "}
              Unreviewed MCQs ({unverifiedCount}) are held back by default because a wrong answer costs −1/3 mark and teaches the wrong fact.
              Run <code>npm run verify -- &lt;lesson-id&gt;</code> after reviewing a lesson to unlock its 10 MCQs.
            </div>
            <label style="display: inline-flex; align-items: center; gap: 0.45rem; margin-top: 0.45rem; cursor: pointer; font-weight: 600;">
              <input
                type="checkbox"
                checked={includeUnverifiedPreview}
                onChange={(e) => {
                  setIncludeUnverifiedPreview((e.target as HTMLInputElement).checked);
                  setVisibleCap(20);
                }}
              />
              Preview unverified MCQs (review mode only)
            </label>
          </div>
        )}
      </div>

      {weakInsights.length > 0 && (
        <div class="card">
          <h2 style="margin-top: 0;">Local Topic Mastery Tracker</h2>
          <div style="display: flex; flex-wrap: wrap; gap: 0.45rem;">
            {weakInsights.slice(0, 6).map((w) => (
              <span
                key={w.topic_id}
                class={`badge ${w.status === "strong" ? "badge-ok" : w.status === "weak" ? "badge-pending" : ""}`}
              >
                {w.topic_id}: {w.correct}/{w.attempted} ({Math.round(w.accuracy * 100)}% · {w.status})
              </span>
            ))}
          </div>
        </div>
      )}

      {visible.map((q, idx) => {
        const submitted = answers[q.question_id];
        const draft = draftPicks[q.question_id];
        return (
          <article class="card" key={q.question_id}>
            <div style="display: flex; flex-wrap: wrap; gap: 0.35rem; margin-bottom: 0.45rem;">
              <span class="badge badge-accent">{q.module_id}</span>
              <span class="badge">{q.topic_id}</span>
              <span class={`badge ${q.confidence === "verified" ? "badge-ok" : "badge-pending"}`}>
                {q.confidence === "verified" ? "verified MCQ" : "unverified preview"}
              </span>
              <a class="badge" href={`/lessons/${q.lesson_id}`}>
                Lesson &rarr;
              </a>
              <button
                type="button"
                class="badge"
                style="cursor: pointer; margin-left: auto;"
                onClick={() => {
                  const res = toggleBookmark({
                    question_id: q.question_id,
                    lesson_id: q.lesson_id,
                    topic_id: q.topic_id,
                    module_id: q.module_id,
                    source_label: `Practice (${q.topic_id})`,
                    stem_en: q.stem.en,
                    stem_ml: q.stem.ml,
                    options: q.options,
                    correct_option: q.correct_option,
                    correct_text_en: q.options[q.correct_option].en,
                    correct_text_ml: q.options[q.correct_option].ml,
                    explanation_en: q.explanation.en,
                    explanation_ml: q.explanation.ml,
                    citation_ids: q.citation_ids,
                  });
                  setBookmarked((prev) => ({ ...prev, [q.question_id]: res.bookmarked }));
                }}
              >
                {bookmarked[q.question_id] ? "🔖 Saved" : "🔖 Save"}
              </button>
            </div>
            <p style="margin: 0 0 0.25rem; font-weight: 600;">
              {idx + 1}. {q.stem.en}
            </p>
            <p lang="ml" style="margin: 0 0 0.55rem; color: var(--muted);">
              {q.stem.ml}
            </p>
            <div class="controls" style="flex-direction: column; align-items: stretch;">
              {(["A", "B", "C", "D"] as const).map((opt) => {
                const isSubmittedPick = submitted === opt;
                const isDraftPick = !submitted && draft === opt;
                const isRight = q.correct_option === opt;
                let border = "1px solid var(--border-subtle)";
                let bg = "var(--surface)";
                if (submitted) {
                  if (isRight) {
                    bg = "var(--ok-bg)";
                    border = "1px solid var(--ok-border)";
                  } else if (isSubmittedPick) {
                    bg = "var(--err-bg)";
                    border = "1px solid var(--err-border)";
                  }
                } else if (isDraftPick) {
                  bg = "var(--surface-tint-info)";
                  border = "2px solid var(--accent)";
                }
                const val = q.options[opt];
                return (
                  <button
                    type="button"
                    class="btn"
                    key={opt}
                    disabled={Boolean(submitted)}
                    style={`text-align: left; border: ${border}; background: ${bg};`}
                    onClick={() => setDraftPicks((prev) => ({ ...prev, [q.question_id]: opt }))}
                  >
                    <strong style="margin-right: 0.4rem;">({opt})</strong>
                    <span>{val.en}</span>
                    {val.ml !== val.en && (
                      <span lang="ml" style="margin-left: 0.4rem; color: var(--muted);">
                        · {val.ml}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!submitted && draft && (
              <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.55rem; padding: 0.45rem 0.65rem; background: var(--surface-tint-warn); border: 1px solid var(--warn-border); border-radius: 6px; font-size: 0.88rem;">
                <span>
                  Selected <strong>({draft})</strong> — Wrong answer deducts <strong>−{NEGATIVE_FRACTION}</strong> mark.
                </span>
                <button
                  type="button"
                  class="btn btn-primary"
                  onClick={() => submitAnswer(q, draft)}
                >
                  Submit Answer
                </button>
              </div>
            )}
            {submitted && (
              <div style="font-size: 0.9rem; background: var(--surface-muted); padding: 0.5rem 0.7rem; border-radius: 6px; margin-top: 0.5rem;">
                <div>
                  <strong>
                    {submitted === q.correct_option
                      ? `Correct (+${MARKS_PER_QUESTION})`
                      : `Wrong (−${NEGATIVE_FRACTION})`}
                    {" · "}Answer ({q.correct_option}):
                  </strong>{" "}
                  {q.explanation.en}
                </div>
                <div lang="ml" style="color: var(--muted);">
                  {q.explanation.ml}
                </div>
              </div>
            )}
          </article>
        );
      })}

      {filtered.length > visible.length && (
        <div class="card" style="text-align: center;">
          <button type="button" class="btn btn-primary" onClick={() => setVisibleCap((v) => v + 20)}>
            Load More Questions ({filtered.length - visible.length} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
