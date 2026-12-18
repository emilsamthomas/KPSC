import { useEffect, useMemo, useState } from "preact/hooks";
import { loadStudyState, recordQuestionAttempt, toggleBookmark } from "../lib/studyEngine.ts";

interface OptText {
  en?: string;
  ml?: string;
}

interface DrillQuestion {
  question_id: string;
  source_label: string;
  trap_types: string[];
  lesson_id: string;
  module_id: string;
  topic_id: string;
  stem: OptText;
  options: Record<"A" | "B" | "C" | "D", OptText>;
  correct_option: "A" | "B" | "C" | "D";
  explanation?: OptText;
  textbook_refs?: Array<{ textbook_id: string; chapter_no: number; page_from: number }>;
  repeat_count?: number;
}

const TRAP_LABELS: Record<string, string> = {
  all: "All Trap Formats",
  multi_statement: "Multi-Statement (i)-(iv)",
  assertion_reason: "Assertion [A] / Reason [R]",
  match_list: "Match List I ↔ List II",
  repeated_2x: "Repeated Across Papers (2x+)",
  key_changed: "Provisional → Final Key Changed",
};

function txt(v?: OptText): string {
  return (v?.ml && v.en && v.ml !== v.en) ? `${v.ml}\n${v.en}` : (v?.ml ?? v?.en ?? "");
}

function fnv1a32(str: string, seed: number): number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const DRILL_ANSWERS_KEY = "kpsc_statement_drills_answers_v1";

function loadSavedDrillAnswers(): Record<string, "A" | "B" | "C" | "D"> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DRILL_ANSWERS_KEY);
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

function saveDrillAnswers(next: Record<string, "A" | "B" | "C" | "D">): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(next);
    const trimmed = entries.length > 1000 ? Object.fromEntries(entries.slice(-1000)) : next;
    if (entries.length === 0) window.localStorage.removeItem(DRILL_ANSWERS_KEY);
    else window.localStorage.setItem(DRILL_ANSWERS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

export default function StatementDrillIsland() {
  const [drills, setDrills] = useState<DrillQuestion[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [trapFilter, setTrapFilter] = useState<string>("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState<number>(20);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);

  useEffect(() => {
    setAnswers(loadSavedDrillAnswers());
    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);
    void (async () => {
      try {
        const res = await fetch("/data/statement-drills.json");
        if (!res.ok) return;
        const json = (await res.json()) as {
          questions?: DrillQuestion[];
          counts_by_trap?: Record<string, number>;
        };
        setDrills(json.questions ?? []);
        setCounts(json.counts_by_trap ?? {});
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const modules = useMemo(() => {
    const s = new Set<string>();
    for (const d of drills) s.add(d.module_id);
    return Array.from(s).sort();
  }, [drills]);

  const filtered = useMemo(() => {
    let list = drills.filter((d) => {
      if (trapFilter !== "all" && !d.trap_types.includes(trapFilter)) return false;
      if (moduleFilter !== "all" && d.module_id !== moduleFilter) return false;
      return true;
    });
    if (shuffleSeed > 0) {
      list = [...list].sort(
        (a, b) => fnv1a32(a.question_id, shuffleSeed) - fnv1a32(b.question_id, shuffleSeed),
      );
    }
    return list;
  }, [drills, trapFilter, moduleFilter, shuffleSeed]);

  const score = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    for (const d of drills) {
      const a = answers[d.question_id];
      if (!a) continue;
      if (a === d.correct_option) correct++;
      else wrong++;
    }
    return { correct, wrong, net: Number((correct - wrong / 3).toFixed(2)) };
  }, [drills, answers]);

  function onPick(q: DrillQuestion, opt: "A" | "B" | "C" | "D") {
    if (answers[q.question_id]) return;
    const next = { ...answers, [q.question_id]: opt };
    setAnswers(next);
    saveDrillAnswers(next);
    const cOpt = q.options[q.correct_option];
    recordQuestionAttempt({
      question_id: `drill:${q.question_id}`,
      lesson_id: q.lesson_id,
      topic_id: q.topic_id,
      module_id: q.module_id,
      source_label: q.source_label,
      stem_en: q.stem.en ?? q.stem.ml ?? "",
      stem_ml: q.stem.ml ?? q.stem.en ?? "",
      options: q.options,
      chosen_option: opt,
      correct_option: q.correct_option,
      correct_text_en: cOpt?.en ?? cOpt?.ml ?? "",
      correct_text_ml: cOpt?.ml ?? cOpt?.en ?? "",
      explanation_en: q.explanation?.en ?? "",
      explanation_ml: q.explanation?.ml ?? q.explanation?.en ?? "",
    });
  }

  if (loading) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading post-2023 statement &amp; trap drill bank…</p>
      </section>
    );
  }

  const visible = filtered.slice(0, limit);

  return (
    <section>
      <div class="card">
        <div style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-bottom:0.75rem;">
          <span class="badge badge-accent">Total Trap Bank: {drills.length}</span>
          <span class="badge badge-ok">Correct (+1): {score.correct}</span>
          <span class="badge badge-pending">Wrong (−1/3): {score.wrong}</span>
          <span class="badge badge-gold">Net Session Score: {score.net}</span>
        </div>

        <div class="controls">
          <select
            aria-label="Filter by trap format"
            value={trapFilter}
            onChange={(e) => {
              setTrapFilter((e.target as HTMLSelectElement).value);
              setLimit(20);
            }}
          >
            {Object.entries(TRAP_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl} {k !== "all" ? `(${counts[k] ?? 0})` : `(${drills.length})`}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by subject module"
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter((e.target as HTMLSelectElement).value);
              setLimit(20);
            }}
          >
            <option value="all">All Subjects ({modules.length})</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <button type="button" class="btn" onClick={() => setShuffleSeed((s) => s + 1)}>
            🔀 Shuffle Queue
          </button>
          {(score.correct + score.wrong) > 0 && (
            <button
              type="button"
              class="btn"
              data-reset-drills="true"
              onClick={() => {
                setAnswers({});
                saveDrillAnswers({});
              }}
            >
              ↺ Reset Answers
            </button>
          )}
        </div>
        <p style="margin:0; font-size:0.86rem; color:var(--muted);">
          Every wrong answer automatically enters your <a href="/mistakes/">Personal Mistake Vault</a> &amp; <a href="/planner/">Study Planner</a>.
        </p>
      </div>

      {visible.map((q, idx) => {
        const picked = answers[q.question_id];
        return (
          <article class="card" key={q.question_id}>
            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.5rem;">
              <span class="badge">#{idx + 1} · {q.source_label}</span>
              {q.trap_types.map((t) => (
                <span key={t} class="badge badge-gold">{TRAP_LABELS[t] ?? t}</span>
              ))}
              {q.repeat_count && q.repeat_count >= 2 && (
                <span class="badge badge-accent">🔁 {q.repeat_count}x KPSC</span>
              )}
              <button
                type="button"
                class="badge"
                style="cursor:pointer; margin-left:auto;"
                onClick={() => {
                  const qid = `drill:${q.question_id}`;
                  const cOpt = q.options[q.correct_option];
                  const res = toggleBookmark({
                    question_id: qid,
                    lesson_id: q.lesson_id,
                    topic_id: q.topic_id,
                    module_id: q.module_id,
                    source_label: q.source_label,
                    stem_en: q.stem.en ?? q.stem.ml ?? "",
                    stem_ml: q.stem.ml ?? q.stem.en ?? "",
                    options: q.options,
                    correct_option: q.correct_option,
                    correct_text_en: cOpt?.en ?? cOpt?.ml ?? "",
                    correct_text_ml: cOpt?.ml ?? cOpt?.en ?? "",
                    explanation_en: q.explanation?.en ?? "",
                    explanation_ml: q.explanation?.ml ?? q.explanation?.en ?? "",
                  });
                  setBookmarked((prev) => ({ ...prev, [qid]: res.bookmarked }));
                }}
              >
                {bookmarked[`drill:${q.question_id}`] ? "🔖 Saved" : "🔖 Save"}
              </button>
            </div>

            <p style="margin:0.25rem 0 0.7rem; font-weight:600; white-space:pre-line;">
              {txt(q.stem)}
            </p>

            <div class="controls" style="flex-direction:column; align-items:stretch;">
              {(["A", "B", "C", "D"] as const).map((opt) => {
                const isSel = picked === opt;
                const isCor = q.correct_option === opt;
                let bg = "var(--surface)";
                let border = "1px solid var(--border-subtle)";
                if (picked) {
                  if (isCor) {
                    bg = "var(--ok-bg)";
                    border = "1px solid var(--ok-border)";
                  } else if (isSel) {
                    bg = "var(--err-bg)";
                    border = "1px solid var(--err-border)";
                  }
                }
                const val = q.options[opt];
                return (
                  <button
                    key={opt}
                    type="button"
                    class="btn"
                    disabled={Boolean(picked)}
                    style={`text-align:left; background:${bg}; border:${border}; opacity:1;`}
                    onClick={() => onPick(q, opt)}
                  >
                    <strong>({opt})</strong> {val?.ml || val?.en || ""}
                    {val?.en && val?.ml && val.en !== val.ml ? ` — ${val.en}` : ""}
                  </button>
                );
              })}
            </div>

            {picked && (
              <div style="margin-top:0.6rem; padding:0.65rem 0.8rem; border-left:3px solid var(--accent); background:var(--surface-subtle); border-radius:6px;">
                <div style="font-size:0.86rem;">
                  <strong>Verified Answer: Option {q.correct_option}.</strong>{" "}
                  {q.explanation?.en || ""}
                </div>
                {q.explanation?.ml && q.explanation.ml !== q.explanation.en && (
                  <div lang="ml" style="font-size:0.84rem; color:var(--muted); margin-top:0.25rem;">
                    {q.explanation.ml}
                  </div>
                )}
                <div style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-top:0.45rem;">
                  <a href={`/lessons/${q.lesson_id}/`} class="badge badge-accent" style="text-decoration:none;">
                    Open Lesson →
                  </a>
                  {q.textbook_refs?.map((ref) => (
                    <a
                      key={`${ref.textbook_id}-${ref.page_from}`}
                      href={`/library/?book=${encodeURIComponent(ref.textbook_id)}&page=${ref.page_from}&q=${encodeURIComponent((q.stem.en || q.stem.ml || "").slice(0, 100))}&from=${encodeURIComponent(q.source_label)}`}
                      class="badge badge-cite"
                      style="text-decoration:none;"
                    >
                      📖 SCERT {ref.textbook_id} p.{ref.page_from} ↗
                    </a>
                  ))}
                </div>
              </div>
            )}
          </article>
        );
      })}

      {filtered.length > visible.length && (
        <div class="card" style="text-align:center;">
          <button type="button" class="btn btn-primary" onClick={() => setLimit((n) => n + 20)}>
            Load 20 More Trap Questions ({filtered.length - visible.length} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
