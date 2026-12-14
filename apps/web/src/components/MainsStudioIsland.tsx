import { useEffect, useMemo, useState } from "preact/hooks";

interface ModelAnswer {
  id: string;
  exam_focus: string;
  word_limit: number;
  topic_tag: string;
  prompt_en: string;
  prompt_ml: string;
  model_answer_en: string;
  model_answer_ml: string;
  citation: string;
  rubric: string[];
}

interface TranslationDrill {
  id: string;
  mode: string;
  source_lang: "en" | "ml";
  target_words: number;
  title_en: string;
  title_ml: string;
  source_text: string;
  glossary: string[];
  model_output: string;
}

interface EssayBlueprint {
  id: string;
  title_en: string;
  title_ml: string;
  dimensions: string[];
}

interface MainsStudioData {
  model_answers: ModelAnswer[];
  translation_precis_drills: TranslationDrill[];
  essay_blueprints: EssayBlueprint[];
}

const STORAGE_KEY = "kpsc_mains_rubric_v1";

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export default function MainsStudioIsland() {
  const [data, setData] = useState<MainsStudioData | null>(null);
  const [tab, setTab] = useState<"answers" | "translation" | "essays">("answers");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [rubricChecks, setRubricChecks] = useState<Record<string, boolean[]>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setRubricChecks(JSON.parse(raw) as Record<string, boolean[]>);
    } catch {
      // Ignore storage errors
    }
    void (async () => {
      const res = await fetch("/data/mains-studio.json").catch(() => null);
      if (res && res.ok) {
        setData((await res.json()) as MainsStudioData);
      }
    })();
  }, []);

  function toggleRubricItem(answerId: string, idx: number, totalItems: number) {
    setRubricChecks((prev) => {
      const current = prev[answerId] ? [...prev[answerId]] : Array(totalItems).fill(false);
      current[idx] = !current[idx];
      const next = { ...prev, [answerId]: current };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }

  const completedAnswersCount = useMemo(() => {
    if (!data) return 0;
    return data.model_answers.filter((a) => (rubricChecks[a.id] ?? []).some(Boolean)).length;
  }, [data, rubricChecks]);

  if (!data) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading KAS &amp; Degree Mains Descriptive Studio...</p>
      </section>
    );
  }

  return (
    <section>
      <div class="card no-print">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem;">
          <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
            <button
              type="button"
              class={`btn ${tab === "answers" ? "btn-primary" : ""}`}
              onClick={() => setTab("answers")}
            >
              ✍ Model Answers + Rubric ({data.model_answers.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "translation" ? "btn-primary" : ""}`}
              onClick={() => setTab("translation")}
            >
              🔁 Translation &amp; Précis Lab ({data.translation_precis_drills.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "essays" ? "btn-primary" : ""}`}
              onClick={() => setTab("essays")}
            >
              📄 Essay Blueprints ({data.essay_blueprints.length})
            </button>
          </div>
          <span class="badge badge-ok">
            Self-Graded: {completedAnswersCount} / {data.model_answers.length} Prompts
          </span>
        </div>
      </div>

      {tab === "answers" &&
        data.model_answers.map((ans, index) => {
          const draft = drafts[ans.id] ?? "";
          const words = countWords(draft);
          const inBand = words > 0 && words <= Math.round(ans.word_limit * 1.15);
          const checks = rubricChecks[ans.id] ?? Array(ans.rubric.length).fill(false);
          const score = checks.filter(Boolean).length * 2;
          const isOpen = Boolean(revealed[ans.id]);

          return (
            <article class="card" key={ans.id}>
              <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.45rem;">
                <span class="badge badge-gold">Prompt {index + 1}</span>
                <span class="badge badge-accent">{ans.exam_focus}</span>
                <span class="badge badge-cite">Target: {ans.word_limit} Words (10 Marks)</span>
              </div>
              <h2 style="margin:0.15rem 0 0.25rem; font-size:1.08rem;">{ans.prompt_en}</h2>
              <p lang="ml" style="margin:0 0 0.7rem; color:var(--muted); font-size:0.93rem;">{ans.prompt_ml}</p>

              <div class="no-print" style="margin-bottom:0.75rem;">
                <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:700; margin-bottom:0.25rem;">
                  <span>Your Timed Practice Draft</span>
                  <span style={`color:${words === 0 ? "var(--muted)" : inBand ? "var(--ok-text)" : "var(--warn-text)"};`}>
                    {words} / {ans.word_limit} words
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={draft}
                  onInput={(e) =>
                    setDrafts((prev) => ({ ...prev, [ans.id]: (e.target as HTMLTextAreaElement).value }))
                  }
                  placeholder={`Write your ${ans.word_limit}-word structured answer (Intro → Core Facts → Conclusion) in English or Malayalam...`}
                  style="width:100%; padding:0.55rem 0.7rem; border:1px solid var(--border-subtle); border-radius:8px; font:inherit; line-height:1.55;"
                />
                <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; margin-top:0.45rem;">
                  <button
                    type="button"
                    class="btn btn-primary"
                    style="font-size:0.85rem; padding:0.32rem 0.75rem;"
                    onClick={() => setRevealed((prev) => ({ ...prev, [ans.id]: !prev[ans.id] }))}
                  >
                    {isOpen ? "Hide Model Answer & Rubric" : "Reveal Model Answer & Self-Grade Rubric"}
                  </button>
                  <span style="font-size:0.84rem; font-weight:700; color:var(--accent-dark);">
                    Rubric Score: {score} / {ans.rubric.length * 2}
                  </span>
                </div>
              </div>

              {isOpen && (
                <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:0.85rem 1rem;">
                  <div style="font-weight:700; font-size:0.88rem; color:var(--accent-dark); margin-bottom:0.3rem;">
                    Model {ans.word_limit}-Word Answer (EN / മലയാളം)
                  </div>
                  <p style="margin:0 0 0.55rem; font-size:0.93rem; line-height:1.6;">{ans.model_answer_en}</p>
                  <p lang="ml" style="margin:0 0 0.7rem; font-size:0.91rem; color:var(--muted); line-height:1.65;">
                    {ans.model_answer_ml}
                  </p>
                  <div style="font-size:0.8rem; color:var(--cite-text); margin-bottom:0.65rem;">
                    <strong>Verified Reference:</strong> {ans.citation}
                  </div>
                  <div style="border-top:1px solid var(--border); padding-top:0.55rem;">
                    <strong style="font-size:0.85rem;">Self-Grading Rubric (2 Marks Each):</strong>
                    <div style="display:grid; gap:0.3rem; margin-top:0.35rem;">
                      {ans.rubric.map((crit, cIdx) => (
                        <label key={cIdx} style="display:flex; gap:0.45rem; align-items:center; font-size:0.86rem; cursor:pointer;">
                          <input
                            type="checkbox"
                            checked={Boolean(checks[cIdx])}
                            onChange={() => toggleRubricItem(ans.id, cIdx, ans.rubric.length)}
                          />
                          <span>{crit}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}

      {tab === "translation" &&
        data.translation_precis_drills.map((tr) => {
          const draft = drafts[tr.id] ?? "";
          const words = countWords(draft);
          const isOpen = Boolean(revealed[tr.id]);
          return (
            <article class="card" key={tr.id}>
              <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.45rem;">
                <span class="badge badge-gold">{tr.mode}</span>
                <span class="badge badge-cite">Target Length: ~{tr.target_words} words</span>
              </div>
              <h2 style="margin:0.15rem 0 0.25rem; font-size:1.05rem;">{tr.title_en}</h2>
              <p lang="ml" style="margin:0 0 0.55rem; color:var(--accent-dark); font-weight:600;">{tr.title_ml}</p>

              <div lang={tr.source_lang} style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:0.75rem 0.9rem; margin-bottom:0.65rem; font-size:0.95rem;">
                {tr.source_text}
              </div>

              <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.65rem;">
                {tr.glossary.map((g, idx) => (
                  <span key={idx} class="badge" style="font-size:0.78rem;">{g}</span>
                ))}
              </div>

              <div class="no-print">
                <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:700; margin-bottom:0.25rem;">
                  <span>Your Draft</span>
                  <span>{words} words (target ~{tr.target_words})</span>
                </div>
                <textarea
                  rows={3}
                  value={draft}
                  onInput={(e) =>
                    setDrafts((prev) => ({ ...prev, [tr.id]: (e.target as HTMLTextAreaElement).value }))
                  }
                  placeholder="Write your administrative translation or précis here..."
                  style="width:100%; padding:0.5rem 0.7rem; border:1px solid var(--border-subtle); border-radius:8px; font:inherit;"
                />
                <button
                  type="button"
                  class="btn btn-primary"
                  style="margin-top:0.45rem; font-size:0.85rem; padding:0.32rem 0.75rem;"
                  onClick={() => setRevealed((prev) => ({ ...prev, [tr.id]: !prev[tr.id] }))}
                >
                  {isOpen ? "Hide Model Solution" : "Compare with Model Solution"}
                </button>
              </div>

              {isOpen && (
                <div style="margin-top:0.65rem; background:var(--surface-tint-ok); border:1px solid var(--ok-border); border-radius:8px; padding:0.75rem 0.9rem; font-size:0.93rem; white-space:pre-line;">
                  <strong>Model Translation / Précis:</strong>
                  <div style="margin-top:0.25rem;">{tr.model_output}</div>
                </div>
              )}
            </article>
          );
        })}

      {tab === "essays" &&
        data.essay_blueprints.map((es, idx) => (
          <article class="card" key={es.id}>
            <span class="badge badge-accent" style="margin-bottom:0.35rem;">Essay Blueprint {idx + 1}</span>
            <h2 style="margin:0.1rem 0 0.25rem; font-size:1.08rem;">{es.title_en}</h2>
            <p lang="ml" style="margin:0 0 0.65rem; color:var(--accent-dark); font-weight:600;">{es.title_ml}</p>
            <ul style="margin:0; padding-left:1.2rem;">
              {es.dimensions.map((dim, dIdx) => (
                <li key={dIdx} style="margin-bottom:0.35rem; font-size:0.93rem;">{dim}</li>
              ))}
            </ul>
          </article>
        ))}
    </section>
  );
}
