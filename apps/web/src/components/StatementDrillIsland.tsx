import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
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

interface DrillTrapMeta {
  trap_type: string;
  total: number;
  modules: string[];
  shard: string;
}

interface DrillsIndexPayload {
  total: number;
  counts_by_trap: Record<string, number>;
  modules: string[];
  traps: DrillTrapMeta[];
}

const TRAP_LABELS: Record<string, string> = {
  all: "All Trap Formats",
  multi_statement: "Multi-Statement (i)-(iv)",
  assertion_reason: "Assertion [A] / Reason [R]",
  match_list: "Match List I ↔ List II",
  repeated_2x: "Repeated Across Papers (2x+)",
  key_changed: "Provisional → Final Key Changed",
};

const INITIAL_TRAPS_FOR_ALL = ["assertion_reason", "key_changed"];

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
  const [drillsIndex, setDrillsIndex] = useState<DrillsIndexPayload | null>(null);
  const [drillsById, setDrillsById] = useState<Record<string, DrillQuestion>>({});
  const [loadedTraps, setLoadedTraps] = useState<string[]>([]);
  const [loadingShard, setLoadingShard] = useState(false);
  const [loading, setLoading] = useState(true);
  const [trapFilter, setTrapFilter] = useState<string>("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState<number>(20);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [lastUndoId, setLastUndoId] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const loadedTrapsRef = useRef<Set<string>>(new Set());

  const drills = useMemo(() => Object.values(drillsById), [drillsById]);

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  async function loadTrapShards(trapTypes: string[]): Promise<void> {
    const toFetch = Array.from(new Set(trapTypes)).filter((t) => t && !loadedTrapsRef.current.has(t));
    if (toFetch.length === 0) return;
    setLoadingShard(true);
    try {
      const results = await Promise.all(
        toFetch.map(async (trap) => {
          const r = await fetch(`/data/drills/${encodeURIComponent(trap)}.json`);
          if (!r.ok) return { trap, qs: [] as DrillQuestion[] };
          const d = (await r.json()) as { questions?: DrillQuestion[] };
          return { trap, qs: Array.isArray(d.questions) ? d.questions : [] };
        }),
      );
      setDrillsById((prev) => {
        const next = { ...prev };
        for (const { trap, qs } of results) {
          loadedTrapsRef.current.add(trap);
          for (const q of qs) {
            if (!next[q.question_id]) next[q.question_id] = q;
          }
        }
        return next;
      });
      setLoadedTraps(Array.from(loadedTrapsRef.current).sort());
    } finally {
      setLoadingShard(false);
    }
  }

  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
    setAnswers(loadSavedDrillAnswers());
    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);

    void (async () => {
      try {
        const idxRes = await fetch("/data/drills/index.json");
        if (idxRes.ok) {
          const idx = (await idxRes.json()) as DrillsIndexPayload;
          setDrillsIndex(idx);
          const available = (idx.traps ?? []).map((t) => t.trap_type);
          const initial = INITIAL_TRAPS_FOR_ALL.filter((t) => available.includes(t));
          await loadTrapShards(initial.length > 0 ? initial : available.slice(0, 2));
          setLoading(false);
          return;
        }
      } catch {
        // fallback to monolithic statement-drills.json below
      }

      try {
        const res = await fetch("/data/statement-drills.json");
        if (!res.ok) return;
        const json = (await res.json()) as {
          total?: number;
          questions?: DrillQuestion[];
          counts_by_trap?: Record<string, number>;
        };
        const list = json.questions ?? [];
        const byId: Record<string, DrillQuestion> = {};
        const modSet = new Set<string>();
        for (const q of list) {
          byId[q.question_id] = q;
          modSet.add(q.module_id);
        }
        setDrillsById(byId);
        const allTraps = Object.keys(json.counts_by_trap ?? {});
        for (const t of allTraps) loadedTrapsRef.current.add(t);
        setLoadedTraps(allTraps.sort());
        setDrillsIndex({
          total: json.total ?? list.length,
          counts_by_trap: json.counts_by_trap ?? {},
          modules: Array.from(modSet).sort(),
          traps: allTraps.map((t) => ({
            trap_type: t,
            total: json.counts_by_trap?.[t] ?? 0,
            modules: Array.from(modSet).sort(),
            shard: `/data/drills/${t}.json`,
          })),
        });
      } finally {
        setLoading(false);
      }
    })();

    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const counts = drillsIndex?.counts_by_trap ?? {};
  const totalBankCount = drillsIndex?.total ?? drills.length;
  const allTrapTypes = useMemo(
    () => (drillsIndex?.traps ?? []).map((t) => t.trap_type),
    [drillsIndex],
  );

  const modules = useMemo(() => {
    if (drillsIndex) {
      if (trapFilter !== "all") {
        const meta = drillsIndex.traps.find((t) => t.trap_type === trapFilter);
        if (meta) return meta.modules;
      }
      return drillsIndex.modules;
    }
    const s = new Set<string>();
    for (const d of drills) s.add(d.module_id);
    return Array.from(s).sort();
  }, [drillsIndex, drills, trapFilter]);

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

  // Scoped to the active filtered view so changing trap/subject never leaks old scores
  const score = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    for (const d of filtered) {
      const a = answers[d.question_id];
      if (!a) continue;
      if (a === d.correct_option) correct++;
      else wrong++;
    }
    return { correct, wrong, net: Number((correct - wrong / 3).toFixed(2)) };
  }, [filtered, answers]);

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

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setLastUndoId(q.question_id);
    undoTimerRef.current = window.setTimeout(() => {
      setLastUndoId((cur) => (cur === q.question_id ? null : cur));
    }, 6000);
  }

  function undoPick(qid: string) {
    const next = { ...answers };
    delete next[qid];
    setAnswers(next);
    saveDrillAnswers(next);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setLastUndoId(null);
  }

  function resetScopedAnswers() {
    const scopedIds = new Set(filtered.map((d) => d.question_id));
    const remaining: Record<string, "A" | "B" | "C" | "D"> = {};
    for (const [qid, val] of Object.entries(answers)) {
      if (!scopedIds.has(qid)) remaining[qid] = val;
    }
    setAnswers(remaining);
    saveDrillAnswers(remaining);
    setLastUndoId(null);
  }

  if (loading) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading post-2023 statement &amp; trap drill shards…</p>
      </section>
    );
  }

  const visible = filtered.slice(0, limit);
  const unloadedTraps = allTrapTypes.filter((t) => !loadedTraps.includes(t));
  const scopeLabel = trapFilter === "all" ? "Active View" : (TRAP_LABELS[trapFilter] ?? trapFilter);

  return (
    <section>
      <div class="card">
        <div
          aria-live="polite"
          aria-atomic="true"
          style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-bottom:0.75rem;"
        >
          <span class="badge badge-accent">Total Trap Bank: {totalBankCount}</span>
          <span class="badge badge-ok">Correct (+1): {score.correct}</span>
          <span class="badge badge-pending">Wrong (−1/3): {score.wrong}</span>
          <span class="badge badge-gold" data-drill-net="true">Net ({scopeLabel}): {score.net}</span>
        </div>

        <div class="controls">
          <select
            aria-label="Filter by trap format"
            value={trapFilter}
            onChange={(e) => {
              const nextTrap = (e.target as HTMLSelectElement).value;
              setTrapFilter(nextTrap);
              setLimit(20);
              if (nextTrap !== "all") {
                void loadTrapShards([nextTrap]);
              }
            }}
          >
            {Object.entries(TRAP_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl} {k !== "all" ? `(${counts[k] ?? 0})` : `(${totalBankCount})`}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by subject module"
            value={moduleFilter}
            onChange={(e) => {
              const nextMod = (e.target as HTMLSelectElement).value;
              setModuleFilter(nextMod);
              setLimit(20);
              if (nextMod !== "all" && trapFilter === "all" && unloadedTraps.length > 0) {
                void loadTrapShards(unloadedTraps);
              }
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
              onClick={resetScopedAnswers}
            >
              ↺ Reset This Filter
            </button>
          )}
        </div>

        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem; margin:0.55rem 0;">
          <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;" role="group" aria-label="Question script mode">
            <span style="font-size:0.84rem; font-weight:600; color:var(--muted);">Question Script:</span>
            {(["ml", "en", "both"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                class={`btn ${questionLang === mode ? "btn-primary" : ""}`}
                data-lang-mode={mode}
                aria-pressed={questionLang === mode}
                style="font-size:0.78rem; padding:0.22rem 0.55rem;"
                onClick={() => changeQuestionLang(mode)}
              >
                {mode === "ml" ? "ML (Exam)" : mode === "en" ? "EN" : "Both"}
              </button>
            ))}
          </div>
          {trapFilter === "all" && unloadedTraps.length > 0 && (
            <button
              type="button"
              class="btn btn-secondary"
              data-load-all-drills="true"
              style="font-size:0.8rem; padding:0.25rem 0.6rem;"
              disabled={loadingShard}
              onClick={() => void loadTrapShards(unloadedTraps)}
            >
              {loadingShard
                ? "Loading trap shards…"
                : `Load remaining ${unloadedTraps.length} format shard(s) (${totalBankCount - drills.length}+ Qs)`}
            </button>
          )}
        </div>

        <p style="margin:0; font-size:0.86rem; color:var(--muted);">
          {loadingShard
            ? "Loading selected trap format shard…"
            : `Showing ${visible.length} of ${filtered.length} loaded trap Qs (${loadedTraps.length}/${Math.max(1, allTrapTypes.length)} trap shards loaded · ${totalBankCount} total). Every wrong answer enters your `}
          {!loadingShard && (
            <>
              <a href="/mistakes/">Personal Mistake Vault</a> &amp; <a href="/planner/">Study Planner</a>.
            </>
          )}
        </p>
      </div>

      {visible.map((q, idx) => {
        const picked = answers[q.question_id];
        const stemMode: QuestionLangMode = picked ? "both" : questionLang;
        const resolvedStem = resolveQuestionText(q.stem, stemMode, q.module_id);
        const canUndo = lastUndoId === q.question_id;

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

            <p lang={resolvedStem.primaryLang} style="margin:0.25rem 0 0.35rem; font-weight:600; white-space:pre-line;">
              {resolvedStem.primary}
            </p>
            {resolvedStem.secondary && (
              <p
                lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
                style="margin:0 0 0.65rem; font-size:0.9rem; color:var(--muted); white-space:pre-line;"
              >
                {resolvedStem.secondary}
              </p>
            )}

            <div class="controls mcq-options" style="flex-direction:column; align-items:stretch;">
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
                const resolvedOpt = resolveQuestionText(q.options[opt], stemMode, q.module_id);
                return (
                  <button
                    key={opt}
                    type="button"
                    class="btn mcq-opt"
                    aria-disabled={picked ? "true" : undefined}
                    style={`text-align:left; background:${bg}; border:${border}; opacity:1; ${picked ? "cursor:default;" : ""}`}
                    onClick={() => onPick(q, opt)}
                  >
                    <strong>({opt})</strong>{" "}
                    <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                    {resolvedOpt.secondary ? ` — ${resolvedOpt.secondary}` : ""}
                  </button>
                );
              })}
            </div>

            {picked && (
              <div
                aria-live="polite"
                style="margin-top:0.6rem; padding:0.65rem 0.8rem; border-left:3px solid var(--accent); background:var(--surface-subtle); border-radius:6px;"
              >
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; font-size:0.86rem;">
                  <div>
                    <strong>Verified Answer: Option {q.correct_option}.</strong>{" "}
                    {q.explanation?.en || ""}
                  </div>
                  {canUndo && (
                    <button
                      type="button"
                      class="btn"
                      data-undo-btn="true"
                      style="font-size:0.76rem; padding:0.18rem 0.5rem; flex-shrink:0;"
                      onClick={() => undoPick(q.question_id)}
                    >
                      Undo
                    </button>
                  )}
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
