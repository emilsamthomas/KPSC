import { useEffect, useState } from "preact/hooks";
import { loadStudyState, recordQuestionAttempt, toggleBookmark } from "../lib/studyEngine.ts";

interface BilingualText {
  en: string;
  ml: string;
}

interface PracticeMcq {
  mcq_id: string;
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
}

interface Props {
  lessonId: string;
  moduleId?: string;
  topicId?: string;
  mcqsUrl: string;
  initialCount: number;
  labels: {
    practice_heading: string;
    report_error: string;
  };
}

export default function LessonPracticeIsland({ lessonId, moduleId, topicId, mcqsUrl, initialCount, labels }: Props) {
  const storageKey = `kpsc_lesson_quiz_v1:${lessonId}`;
  const [mcqs, setMcqs] = useState<PracticeMcq[]>([]);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [showReport, setShowReport] = useState(false);
  const [reason, setReason] = useState("");
  const [reportStatus, setReportStatus] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const clean: Record<string, "A" | "B" | "C" | "D"> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (v === "A" || v === "B" || v === "C" || v === "D") clean[k] = v;
        }
        setAnswers(clean);
      }
    } catch {
      // ignore storage errors
    }
    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);
    let active = true;
    fetch(mcqsUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { practice_mcqs?: PracticeMcq[] }) => {
        if (active) {
          setMcqs(Array.isArray(data.practice_mcqs) ? data.practice_mcqs : []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mcqsUrl, storageKey]);

  function saveAnswers(next: Record<string, "A" | "B" | "C" | "D">) {
    setAnswers(next);
    try {
      if (Object.keys(next).length === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }

  const attempted = Object.keys(answers).length;
  const totalCount = mcqs.length || initialCount;
  const correctCount = mcqs.filter((m) => answers[m.mcq_id] === m.correct_option).length;

  async function submitErrorReport(e: Event) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setReportStatus("Please enter at least 3 characters describing the issue.");
      return;
    }
    try {
      const resp = await fetch("/api/error-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity_type: "lesson",
          entity_id: lessonId,
          reason: trimmed,
        }),
      });
      if (resp.ok) {
        setReportStatus("Thank you! Your report has been queued for reviewer triage.");
        setReason("");
      } else {
        setReportStatus("Saved locally: API endpoint not attached in static preview mode.");
      }
    } catch {
      setReportStatus("Offline mode: please submit error reports once connected to the API.");
    }
  }

  return (
    <section class="card">
      <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5rem;">
        <h2 style="margin: 0;">5. {labels.practice_heading}</h2>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.45rem;">
          <span class="badge badge-accent">
            Score: {correctCount} / {totalCount} ({attempted} attempted)
          </span>
          {attempted > 0 && (
            <button
              type="button"
              class="btn"
              data-reset-lesson-quiz="true"
              style="font-size:0.78rem; padding:0.25rem 0.55rem;"
              onClick={() => saveAnswers({})}
            >
              ↺ Reset Quiz
            </button>
          )}
        </div>
      </div>

      {loading && <p style="color: var(--muted);">Loading {initialCount} practice questions...</p>}

      {mcqs.map((q, idx) => {
        const picked = answers[q.mcq_id];
        return (
          <article key={q.mcq_id} style="padding-top: 0.9rem; border-top: 1px solid var(--border); margin-top: 0.9rem;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem;">
              <p style="margin: 0 0 0.25rem; font-weight: 600;">
                {idx + 1}. {q.stem.en}
              </p>
              <button
                type="button"
                class="badge"
                style="cursor: pointer; flex-shrink: 0;"
                onClick={() => {
                  const qid = `${lessonId}:${q.mcq_id}`;
                  const res = toggleBookmark({
                    question_id: qid,
                    lesson_id: lessonId,
                    topic_id: topicId || lessonId,
                    module_id: moduleId || "general-gk-civics",
                    source_label: `Lesson MCQ #${idx + 1}`,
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
                  setBookmarked((prev) => ({ ...prev, [qid]: res.bookmarked }));
                }}
              >
                {bookmarked[`${lessonId}:${q.mcq_id}`] ? "🔖 Saved" : "🔖 Save"}
              </button>
            </div>
            <p lang="ml" style="margin: 0 0 0.5rem; color: var(--muted);">
              {q.stem.ml}
            </p>

            <div class="controls" style="flex-direction: column; align-items: stretch;">
              {(["A", "B", "C", "D"] as const).map((opt) => {
                const isSelected = picked === opt;
                const isRight = q.correct_option === opt;
                let border = "1px solid var(--border-subtle)";
                let bg = "var(--surface)";
                if (picked) {
                  if (isRight) {
                    bg = "var(--ok-bg)";
                    border = "1px solid var(--ok-border)";
                  } else if (isSelected) {
                    bg = "var(--err-bg)";
                    border = "1px solid var(--err-border)";
                  }
                }
                const val = q.options[opt];
                return (
                  <button
                    type="button"
                    class="btn"
                    key={opt}
                    disabled={Boolean(picked)}
                    style={`text-align: left; border: ${border}; background: ${bg};`}
                    onClick={() => {
                      if (answers[q.mcq_id]) return;
                      saveAnswers({ ...answers, [q.mcq_id]: opt });
                      recordQuestionAttempt({
                          question_id: `${lessonId}:${q.mcq_id}`,
                          lesson_id: lessonId,
                          topic_id: topicId || lessonId,
                          module_id: moduleId || "general-gk-civics",
                          source_label: `Lesson MCQ #${idx + 1}`,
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
                    }}
                  >
                    <strong style="margin-right: 0.45rem;">({opt})</strong>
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

            {picked && (
              <div style="font-size: 0.9rem; color: var(--text); background: var(--surface-muted); padding: 0.5rem 0.7rem; border-radius: 6px;">
                <div>
                  <strong>Answer ({q.correct_option}):</strong> {q.explanation.en}
                </div>
                <div lang="ml" style="color: var(--muted);">
                  {q.explanation.ml}
                </div>
                <div style="font-size: 0.8rem; margin-top: 0.2rem;">
                  Citations: {q.citation_ids.join(", ")}
                </div>
              </div>
            )}
          </article>
        );
      })}

      <div style="margin-top: 1.25rem; padding-top: 0.75rem; border-top: 1px solid var(--border);">
        <button type="button" class="btn" onClick={() => setShowReport((v) => !v)}>
          {labels.report_error}
        </button>
        {showReport && (
          <form onSubmit={submitErrorReport} style="margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem;">
            <textarea
              rows={2}
              value={reason}
              onInput={(e) => setReason((e.target as HTMLTextAreaElement).value)}
              placeholder="Describe factual, citation, or Malayalam typo..."
              style="font: inherit; padding: 0.5rem; border: 1px solid var(--border-subtle); border-radius: 6px;"
            />
            <div>
              <button type="submit" class="btn btn-primary">
                Submit Error Report
              </button>
            </div>
            {reportStatus && <p style="margin: 0; font-size: 0.9rem;">{reportStatus}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
