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

interface CaseStudy {
  id: string;
  exam_focus: string;
  marks: number;
  time_minutes: number;
  word_limit: number;
  title_en: string;
  title_ml: string;
  scenario_en: string;
  scenario_ml: string;
  stakeholders: string[];
  legal_anchors: string[];
  model_framework_en: string;
  model_framework_ml: string;
  rubric: string[];
}

interface GlossaryEntry {
  en: string;
  ml: string;
  cat: string;
}

interface TimedChecklist {
  id: string;
  title_en: string;
  title_ml: string;
  minutes: number;
  word_target: string;
  phases: string[];
  checklist: string[];
}

interface MainsStudioData {
  model_answers: ModelAnswer[];
  translation_precis_drills: TranslationDrill[];
  essay_blueprints: EssayBlueprint[];
  case_studies?: CaseStudy[];
  bhasha_nighandu?: GlossaryEntry[];
  timed_checklists?: TimedChecklist[];
}

const STORAGE_KEY = "kpsc_mains_rubric_v1";
const DRAFTS_STORAGE_KEY = "kpsc_mains_drafts_v1";

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function MainsStudioIsland() {
  const [data, setData] = useState<MainsStudioData | null>(null);
  const [tab, setTab] = useState<
    "answers" | "cases" | "translation" | "glossary" | "checklists" | "essays"
  >("answers");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [rubricChecks, setRubricChecks] = useState<Record<string, boolean[]>>({});

  // Bhasha Nighandu state
  const [glossaryQuery, setGlossaryQuery] = useState("");
  const [glossaryCat, setGlossaryCat] = useState("all");
  const [glossaryHide, setGlossaryHide] = useState<"none" | "ml" | "en">("none");

  // Timed Checklist countdown state
  const [activeTimerId, setActiveTimerId] = useState<string>("chk-10m");
  const [secondsLeft, setSecondsLeft] = useState<number>(7 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setRubricChecks(JSON.parse(raw) as Record<string, boolean[]>);
      const rawDrafts = localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (rawDrafts) {
        const parsed = JSON.parse(rawDrafts) as Record<string, unknown>;
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string") clean[k] = v;
        }
        setDrafts(clean);
      }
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

  function updateDraft(itemId: string, value: string) {
    setDrafts((prev) => {
      const next = { ...prev, [itemId]: value };
      if (!value) delete next[itemId];
      try {
        if (Object.keys(next).length === 0) localStorage.removeItem(DRAFTS_STORAGE_KEY);
        else localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }

  useEffect(() => {
    if (!timerRunning) return;
    const handle = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(handle);
  }, [timerRunning]);

  function toggleRubricItem(itemId: string, idx: number, totalItems: number) {
    setRubricChecks((prev) => {
      const current = prev[itemId] ? [...prev[itemId]] : Array(totalItems).fill(false);
      current[idx] = !current[idx];
      const next = { ...prev, [itemId]: current };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }

  const caseStudies = data?.case_studies ?? [];
  const glossary = data?.bhasha_nighandu ?? [];
  const timedChecklists = data?.timed_checklists ?? [];

  const glossaryCategories = useMemo(
    () => Array.from(new Set(glossary.map((g) => g.cat))),
    [glossary],
  );

  const filteredGlossary = useMemo(() => {
    const q = glossaryQuery.trim().toLowerCase();
    return glossary.filter((g) => {
      if (glossaryCat !== "all" && g.cat !== glossaryCat) return false;
      if (!q) return true;
      return g.en.toLowerCase().includes(q) || g.ml.toLowerCase().includes(q) || g.cat.toLowerCase().includes(q);
    });
  }, [glossary, glossaryCat, glossaryQuery]);

  const completedCount = useMemo(() => {
    if (!data) return 0;
    const allIds = [...data.model_answers.map((a) => a.id), ...caseStudies.map((c) => c.id)];
    return allIds.filter((id) => (rubricChecks[id] ?? []).some(Boolean)).length;
  }, [data, caseStudies, rubricChecks]);

  if (!data) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading KAS &amp; Degree Mains Descriptive Studio...</p>
      </section>
    );
  }

  const activeChecklist =
    timedChecklists.find((c) => c.id === activeTimerId) ?? timedChecklists[0];

  return (
    <section>
      <div class="card no-print">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem;">
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
            <button
              type="button"
              class={`btn ${tab === "answers" ? "btn-primary" : ""}`}
              onClick={() => setTab("answers")}
            >
              ✍ Model Answers ({data.model_answers.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "cases" ? "btn-primary" : ""}`}
              onClick={() => setTab("cases")}
            >
              🧭 Case Studies ({caseStudies.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "translation" ? "btn-primary" : ""}`}
              onClick={() => setTab("translation")}
            >
              🔁 Translation &amp; Précis ({data.translation_precis_drills.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "glossary" ? "btn-primary" : ""}`}
              onClick={() => setTab("glossary")}
            >
              📖 Bhasha Nighandu ({glossary.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "checklists" ? "btn-primary" : ""}`}
              onClick={() => setTab("checklists")}
            >
              ⏱ Timed Checklists ({timedChecklists.length})
            </button>
            <button
              type="button"
              class={`btn ${tab === "essays" ? "btn-primary" : ""}`}
              onClick={() => setTab("essays")}
            >
              📄 Essays ({data.essay_blueprints.length})
            </button>
          </div>
          <span class="badge badge-ok">
            Self-Graded: {completedCount} / {data.model_answers.length + caseStudies.length}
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
                  onInput={(e) => updateDraft(ans.id, (e.target as HTMLTextAreaElement).value)}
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

      {tab === "cases" &&
        caseStudies.map((cs, idx) => {
          const draft = drafts[cs.id] ?? "";
          const words = countWords(draft);
          const checks = rubricChecks[cs.id] ?? Array(cs.rubric.length).fill(false);
          const score = checks.filter(Boolean).length * 3;
          const isOpen = Boolean(revealed[cs.id]);
          return (
            <article class="card" key={cs.id}>
              <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.45rem;">
                <span class="badge badge-gold">Case Study {idx + 1}</span>
                <span class="badge badge-accent">{cs.exam_focus}</span>
                <span class="badge badge-cite">{cs.marks} Marks · {cs.time_minutes} min · ~{cs.word_limit} words</span>
              </div>
              <h2 style="margin:0.15rem 0 0.2rem; font-size:1.08rem;">{cs.title_en}</h2>
              <p lang="ml" style="margin:0 0 0.6rem; color:var(--accent-dark); font-weight:600; font-size:0.94rem;">
                {cs.title_ml}
              </p>

              <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:0.8rem 0.95rem; margin-bottom:0.7rem;">
                <p style="margin:0 0 0.45rem; font-size:0.93rem; line-height:1.6;">{cs.scenario_en}</p>
                <p lang="ml" style="margin:0; font-size:0.9rem; color:var(--muted); line-height:1.6;">{cs.scenario_ml}</p>
              </div>

              <div style="display:grid; gap:0.5rem; margin-bottom:0.75rem;">
                <div>
                  <strong style="font-size:0.82rem; color:var(--muted);">Key Stakeholders:</strong>
                  <div style="display:flex; flex-wrap:wrap; gap:0.3rem; margin-top:0.25rem;">
                    {cs.stakeholders.map((st, sIdx) => (
                      <span key={sIdx} class="badge" style="font-size:0.78rem;">{st}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <strong style="font-size:0.82rem; color:var(--muted);">Statutory &amp; Constitutional Anchors:</strong>
                  <div style="display:flex; flex-wrap:wrap; gap:0.3rem; margin-top:0.25rem;">
                    {cs.legal_anchors.map((la, lIdx) => (
                      <span key={lIdx} class="badge badge-cite" style="font-size:0.78rem;">{la}</span>
                    ))}
                  </div>
                </div>
              </div>

              <div class="no-print" style="margin-bottom:0.7rem;">
                <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:700; margin-bottom:0.25rem;">
                  <span>Your Administrative Action Plan ({cs.time_minutes}-Min Sprint)</span>
                  <span>{words} / {cs.word_limit} words</span>
                </div>
                <textarea
                  rows={4}
                  value={draft}
                  onInput={(e) => updateDraft(cs.id, (e.target as HTMLTextAreaElement).value)}
                  placeholder="Structure: 1) Immediate Triage → 2) Legal/Statutory Procedure → 3) Stakeholder Dialogue → 4) Long-Term Systemic Reform..."
                  style="width:100%; padding:0.55rem 0.7rem; border:1px solid var(--border-subtle); border-radius:8px; font:inherit; line-height:1.55;"
                />
                <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; margin-top:0.45rem;">
                  <button
                    type="button"
                    class="btn btn-primary"
                    style="font-size:0.85rem; padding:0.32rem 0.75rem;"
                    onClick={() => setRevealed((prev) => ({ ...prev, [cs.id]: !prev[cs.id] }))}
                  >
                    {isOpen ? "Hide Model Framework" : "Reveal Model Framework & 15-Mark Rubric"}
                  </button>
                  <span style="font-size:0.84rem; font-weight:700; color:var(--accent-dark);">
                    Case Score: {score} / {cs.marks}
                  </span>
                </div>
              </div>

              {isOpen && (
                <div style="background:var(--surface-tint-ok); border:1px solid var(--ok-border); border-radius:8px; padding:0.85rem 1rem;">
                  <div style="font-weight:700; font-size:0.88rem; color:var(--accent-dark); margin-bottom:0.35rem;">
                    Model Administrative Framework (EN / മലയാളം)
                  </div>
                  <p style="margin:0 0 0.5rem; font-size:0.93rem; line-height:1.6;">{cs.model_framework_en}</p>
                  <p lang="ml" style="margin:0 0 0.7rem; font-size:0.91rem; color:var(--muted); line-height:1.65;">
                    {cs.model_framework_ml}
                  </p>
                  <div style="border-top:1px solid var(--border); padding-top:0.55rem;">
                    <strong style="font-size:0.85rem;">15-Mark Self-Grading Rubric (3 Marks Each):</strong>
                    <div style="display:grid; gap:0.3rem; margin-top:0.35rem;">
                      {cs.rubric.map((crit, cIdx) => (
                        <label key={cIdx} style="display:flex; gap:0.45rem; align-items:center; font-size:0.86rem; cursor:pointer;">
                          <input
                            type="checkbox"
                            checked={Boolean(checks[cIdx])}
                            onChange={() => toggleRubricItem(cs.id, cIdx, cs.rubric.length)}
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
                  onInput={(e) => updateDraft(tr.id, (e.target as HTMLTextAreaElement).value)}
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

      {tab === "glossary" && (
        <section class="card">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.75rem;">
            <div>
              <h2 style="margin:0; font-size:1.1rem;">Bhasha Nighandu — Official Kerala Administrative Glossary</h2>
              <p lang="ml" style="margin:0.15rem 0 0; font-size:0.88rem; color:var(--muted);">
                ഭരണഭാഷാ നിഘണ്ടു — കെ.എ.എസ് / സെക്രട്ടേറിയറ്റ് പരിഭാഷയ്ക്കും ഔദ്യോഗിക കുറിപ്പുകൾക്കും
              </p>
            </div>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              <button
                type="button"
                class={`btn ${glossaryHide === "none" ? "btn-primary" : ""}`}
                style="padding:0.25rem 0.6rem; font-size:0.8rem;"
                onClick={() => setGlossaryHide("none")}
              >
                Show Both
              </button>
              <button
                type="button"
                class={`btn ${glossaryHide === "ml" ? "btn-primary" : ""}`}
                style="padding:0.25rem 0.6rem; font-size:0.8rem;"
                onClick={() => setGlossaryHide("ml")}
              >
                Quiz: Hide ML
              </button>
              <button
                type="button"
                class={`btn ${glossaryHide === "en" ? "btn-primary" : ""}`}
                style="padding:0.25rem 0.6rem; font-size:0.8rem;"
                onClick={() => setGlossaryHide("en")}
              >
                Quiz: Hide EN
              </button>
            </div>
          </div>

          <div class="controls" style="margin-bottom:0.7rem;">
            <input
              type="search"
              value={glossaryQuery}
              onInput={(e) => setGlossaryQuery((e.target as HTMLInputElement).value)}
              placeholder="Search official term in English or മലയാളം..."
              style="flex:1; min-width:220px;"
            />
            <select
              aria-label="Filter Bhasha Nighandu category"
              value={glossaryCat}
              onChange={(e) => setGlossaryCat((e.target as HTMLSelectElement).value)}
            >
              <option value="all">All Categories ({glossary.length})</option>
              {glossaryCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>English Official Term</th>
                  <th>മലയാളം ഭരണഭാഷ (Malayalam)</th>
                  <th>Domain</th>
                </tr>
              </thead>
              <tbody>
                {filteredGlossary.map((g, gIdx) => (
                  <tr key={`${g.en}-${gIdx}`}>
                    <td style="font-weight:600;">
                      {glossaryHide === "en" ? (
                        <span style="color:var(--muted); font-style:italic;">Hidden (click Show Both)</span>
                      ) : (
                        g.en
                      )}
                    </td>
                    <td lang="ml">
                      {glossaryHide === "ml" ? (
                        <span style="color:var(--muted); font-style:italic;">മറച്ചിരിക്കുന്നു</span>
                      ) : (
                        g.ml
                      )}
                    </td>
                    <td><span class="badge" style="font-size:0.76rem;">{g.cat}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "checklists" && activeChecklist && (
        <section class="card">
          <h2 style="margin:0 0 0.25rem; font-size:1.1rem;">Exam-Hall Timed Answer-Writing Checklists</h2>
          <p style="margin:0 0 0.75rem; font-size:0.88rem; color:var(--muted);">
            Select a mark tier, start the countdown timer, write on paper or in the tabs above, and verify every structural item before time expires.
          </p>

          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.85rem;">
            {timedChecklists.map((tc) => (
              <button
                key={tc.id}
                type="button"
                class={`btn ${activeChecklist.id === tc.id ? "btn-primary" : ""}`}
                onClick={() => {
                  setActiveTimerId(tc.id);
                  setSecondsLeft(tc.minutes * 60);
                  setTimerRunning(false);
                }}
              >
                ⏱ {tc.minutes} min · {tc.word_target}
              </button>
            ))}
          </div>

          <div style="background:var(--surface-tint-accent); border:1px solid var(--ok-border); border-radius:10px; padding:0.9rem 1rem; margin-bottom:0.85rem; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.75rem;">
            <div>
              <div style="font-weight:700; font-size:0.96rem; color:var(--accent-dark);">{activeChecklist.title_en}</div>
              <div lang="ml" style="font-size:0.86rem; color:var(--muted);">{activeChecklist.title_ml}</div>
            </div>
            <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
              <span
                style={`font-size:1.55rem; font-weight:800; font-variant-numeric:tabular-nums; color:${secondsLeft <= 60 ? "var(--err-text)" : "var(--accent-dark)"};`}
              >
                {formatClock(secondsLeft)}
              </span>
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => setTimerRunning((v) => !v)}
              >
                {timerRunning ? "⏸ Pause" : secondsLeft === 0 ? "▶ Restart" : "▶ Start Timer"}
              </button>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(activeChecklist.minutes * 60);
                }}
              >
                ↺ Reset
              </button>
            </div>
          </div>

          <div style="margin-bottom:0.85rem;">
            <strong style="font-size:0.88rem;">Minute-by-Minute Allocation:</strong>
            <ol style="margin:0.35rem 0 0; padding-left:1.25rem;">
              {activeChecklist.phases.map((ph, pIdx) => (
                <li key={pIdx} style="margin-bottom:0.3rem; font-size:0.9rem;">{ph}</li>
              ))}
            </ol>
          </div>

          <div style="border-top:1px solid var(--border); padding-top:0.65rem;">
            <strong style="font-size:0.88rem;">Pre-Submission Structural Checklist:</strong>
            <div style="display:grid; gap:0.35rem; margin-top:0.4rem;">
              {activeChecklist.checklist.map((item, cIdx) => {
                const checks = rubricChecks[activeChecklist.id] ?? Array(activeChecklist.checklist.length).fill(false);
                return (
                  <label key={cIdx} style="display:flex; gap:0.45rem; align-items:center; font-size:0.88rem; cursor:pointer;">
                    <input
                      type="checkbox"
                      checked={Boolean(checks[cIdx])}
                      onChange={() => toggleRubricItem(activeChecklist.id, cIdx, activeChecklist.checklist.length)}
                    />
                    <span>{item}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </section>
      )}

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
