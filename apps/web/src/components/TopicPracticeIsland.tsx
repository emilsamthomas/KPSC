import { detectWeakTopics } from "@kpsc/core/mock-engine";
import { createEmptyProgressSnapshot, type UserProgressSnapshot } from "@kpsc/core/progress-sync";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { loadLocalProgress, saveLocalProgress } from "../lib/idb-progress.ts";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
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

interface BankModuleMeta {
  module_id: string;
  total: number;
  verified: number;
  topics: string[];
  shard: string;
}

interface BankIndexPayload {
  total: number;
  verified_total: number;
  modules: BankModuleMeta[];
}

interface UndoEntry {
  questionId: string;
  topicId: string;
  wasCorrect: boolean;
}

const MARKS_PER_QUESTION = 1;
const NEGATIVE_FRACTION = 0.3333;
const CONFIRM_MODE_KEY = "kpsc_practice_confirm_mode_v1";

export default function TopicPracticeIsland() {
  const [bankIndex, setBankIndex] = useState<BankModuleMeta[] | null>(null);
  const [questionsByModule, setQuestionsByModule] = useState<Record<string, PracticeQuestion[]>>({});
  const [loadingShard, setLoadingShard] = useState(false);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState("all");
  const [topicFilter, setTopicFilter] = useState("all");
  const [includeUnverifiedPreview, setIncludeUnverifiedPreview] = useState(false);
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [confirmBeforeSubmit, setConfirmBeforeSubmit] = useState(false);
  const [draftPicks, setDraftPicks] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [snapshot, setSnapshot] = useState<UserProgressSnapshot>(() => createEmptyProgressSnapshot());
  const [visibleCap, setVisibleCap] = useState(20);
  const [quickDrillIds, setQuickDrillIds] = useState<string[] | null>(null);
  const [lastUndo, setLastUndo] = useState<UndoEntry | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const loadedModulesRef = useRef<Set<string>>(new Set());

  const questions = useMemo(
    () => Object.values(questionsByModule).flat(),
    [questionsByModule],
  );

  async function loadModuleShards(moduleIds: string[]): Promise<PracticeQuestion[]> {
    const toFetch = Array.from(new Set(moduleIds)).filter((m) => m && !loadedModulesRef.current.has(m));
    if (toFetch.length === 0) return [];
    setLoadingShard(true);
    try {
      const results = await Promise.all(
        toFetch.map(async (modId) => {
          const r = await fetch(`/data/bank/${encodeURIComponent(modId)}.json`);
          if (!r.ok) return { modId, qs: [] as PracticeQuestion[] };
          const d = (await r.json()) as { questions?: PracticeQuestion[] };
          return { modId, qs: Array.isArray(d.questions) ? d.questions : [] };
        }),
      );
      const added: PracticeQuestion[] = [];
      setQuestionsByModule((prev) => {
        const next = { ...prev };
        for (const { modId, qs } of results) {
          loadedModulesRef.current.add(modId);
          next[modId] = qs;
          added.push(...qs);
        }
        return next;
      });
      return added;
    } finally {
      setLoadingShard(false);
    }
  }

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  function toggleConfirmMode(next: boolean) {
    setConfirmBeforeSubmit(next);
    setDraftPicks({});
    try {
      window.localStorage.setItem(CONFIRM_MODE_KEY, next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
    try {
      if (window.localStorage.getItem(CONFIRM_MODE_KEY) === "1") {
        setConfirmBeforeSubmit(true);
      }
    } catch {
      // ignore storage errors
    }

    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);
    void loadLocalProgress().then(setSnapshot);

    const params = new URLSearchParams(window.location.search);
    const urlModule = params.get("module");
    const urlTopic = params.get("topic");
    const wantQuick = params.get("quick") === "10";
    if (urlModule) setModuleFilter(urlModule);
    if (urlTopic) setTopicFilter(urlTopic);

    void (async () => {
      try {
        const idxRes = await fetch("/data/bank/index.json");
        if (idxRes.ok) {
          const idxData = (await idxRes.json()) as BankIndexPayload;
          const mods = Array.isArray(idxData.modules) ? idxData.modules : [];
          setBankIndex(mods);

          const targetMods: string[] = [];
          if (urlModule && mods.some((m) => m.module_id === urlModule)) {
            targetMods.push(urlModule);
          } else if (urlTopic) {
            const owner = mods.find((m) => m.topics.includes(urlTopic));
            if (owner) {
              setModuleFilter(owner.module_id);
              targetMods.push(owner.module_id);
            }
          }
          if (targetMods.length === 0) {
            if (wantQuick && mods.length > 0) {
              const shuffledMods = [...mods].sort(() => Math.random() - 0.5);
              targetMods.push(...shuffledMods.slice(0, 3).map((m) => m.module_id));
            } else if (mods.length > 0) {
              // Load the first 2 module shards (~350 KB total vs 4.7 MB monolithic bank)
              targetMods.push(...mods.slice(0, 2).map((m) => m.module_id));
            }
          }
          const loaded = await loadModuleShards(targetMods);
          if (wantQuick && loaded.length > 0) {
            const verified = loaded.filter((q) => q.confidence === "verified");
            const scoped = verified.filter((q) => {
              if (urlModule && q.module_id !== urlModule) return false;
              if (urlTopic && q.topic_id !== urlTopic) return false;
              return true;
            });
            const pool = scoped.length > 0 ? scoped : verified.length >= 10 ? verified : loaded;
            const copy = [...pool];
            for (let i = copy.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            setQuickDrillIds(copy.slice(0, 10).map((q) => q.question_id));
            setVisibleCap(10);
          }
          setLoading(false);
          return;
        }
      } catch {
        // Fallback below to monolithic practice-bank.json
      }

      try {
        const r = await fetch("/data/practice-bank.json");
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = (await r.json()) as { questions?: PracticeQuestion[] };
        const list = Array.isArray(data.questions) ? data.questions : [];
        const grouped: Record<string, PracticeQuestion[]> = {};
        for (const q of list) {
          if (!grouped[q.module_id]) grouped[q.module_id] = [];
          grouped[q.module_id].push(q);
          loadedModulesRef.current.add(q.module_id);
        }
        setQuestionsByModule(grouped);
        if (wantQuick && list.length > 0) {
          const verified = list.filter((q) => q.confidence === "verified");
          const scoped = verified.filter((q) => {
            if (urlModule && q.module_id !== urlModule) return false;
            if (urlTopic && q.topic_id !== urlTopic) return false;
            return true;
          });
          const pool = scoped.length > 0 ? scoped : verified.length >= 10 ? verified : list;
          const copy = [...pool];
          for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
          }
          setQuickDrillIds(copy.slice(0, 10).map((q) => q.question_id));
          setVisibleCap(10);
        }
      } catch {
        // ignore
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

  const modules = useMemo(() => {
    if (bankIndex && bankIndex.length > 0) {
      return bankIndex.map((m) => m.module_id);
    }
    return Array.from(new Set(questions.map((q) => q.module_id))).sort();
  }, [bankIndex, questions]);

  const topics = useMemo(() => {
    if (bankIndex && bankIndex.length > 0) {
      const s = new Set<string>();
      for (const m of bankIndex) {
        if (moduleFilter !== "all" && m.module_id !== moduleFilter) continue;
        for (const t of m.topics) s.add(t);
      }
      return Array.from(s).sort();
    }
    const s = new Set<string>();
    for (const q of questions) {
      if (moduleFilter !== "all" && q.module_id !== moduleFilter) continue;
      s.add(q.topic_id);
    }
    return Array.from(s).sort();
  }, [bankIndex, questions, moduleFilter]);

  const verifiedCount = useMemo(() => {
    if (bankIndex && bankIndex.length > 0) {
      return bankIndex.reduce((sum, m) => sum + m.verified, 0);
    }
    return questions.filter((q) => q.confidence === "verified").length;
  }, [bankIndex, questions]);
  const unverifiedCount = useMemo(() => {
    if (bankIndex && bankIndex.length > 0) {
      return bankIndex.reduce((sum, m) => sum + Math.max(0, m.total - m.verified), 0);
    }
    return questions.filter((q) => (q.confidence ?? "unverified") === "unverified").length;
  }, [bankIndex, questions]);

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

  const baseFiltered = useMemo(
    () =>
      eligibleQuestions.filter((q) => {
        if (moduleFilter !== "all" && q.module_id !== moduleFilter) return false;
        if (topicFilter !== "all" && q.topic_id !== topicFilter) return false;
        return true;
      }),
    [eligibleQuestions, moduleFilter, topicFilter],
  );

  const filtered = useMemo(() => {
    if (quickDrillIds && quickDrillIds.length > 0) {
      const idSet = new Set(quickDrillIds);
      return baseFiltered.filter((q) => idSet.has(q.question_id));
    }
    return baseFiltered;
  }, [baseFiltered, quickDrillIds]);

  function startQuick10Drill() {
    const pool = baseFiltered.length > 0 ? baseFiltered : eligibleQuestions;
    if (pool.length === 0) return;
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setQuickDrillIds(copy.slice(0, 10).map((q) => q.question_id));
    setVisibleCap(10);
  }

  function resetScopedSession() {
    const scopedIds = new Set(filtered.map((q) => q.question_id));
    setAnswers((prev) => {
      const next: Record<string, "A" | "B" | "C" | "D"> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!scopedIds.has(k)) next[k] = v;
      }
      return next;
    });
    setDraftPicks((prev) => {
      const next: Record<string, "A" | "B" | "C" | "D"> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!scopedIds.has(k)) next[k] = v;
      }
      return next;
    });
    setLastUndo(null);
  }

  const weakInsights = useMemo(
    () => detectWeakTopics(Object.values(snapshot.topic_stats)),
    [snapshot.topic_stats],
  );

  // Scoped to the active filtered view so changing module/topic never mixes old answers
  const sessionScore = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    for (const q of filtered) {
      const picked = answers[q.question_id];
      if (!picked) continue;
      if (picked === q.correct_option) correct += 1;
      else wrong += 1;
    }
    const penalty = Number((wrong * NEGATIVE_FRACTION).toFixed(2));
    const netScore = Number((correct * MARKS_PER_QUESTION - wrong * NEGATIVE_FRACTION).toFixed(2));
    return { attempted: correct + wrong, correct, wrong, penalty, netScore };
  }, [filtered, answers]);

  function submitAnswer(q: PracticeQuestion, opt: "A" | "B" | "C" | "D") {
    const alreadyAnswered = Boolean(answers[q.question_id]);
    setAnswers((prev) => ({ ...prev, [q.question_id]: opt }));
    setDraftPicks((prev) => {
      if (!(q.question_id in prev)) return prev;
      const copy = { ...prev };
      delete copy[q.question_id];
      return copy;
    });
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

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setLastUndo({ questionId: q.question_id, topicId: q.topic_id, wasCorrect: isRight });
    undoTimerRef.current = window.setTimeout(() => {
      setLastUndo((cur) => (cur?.questionId === q.question_id ? null : cur));
    }, 6000);
  }

  function undoAnswer(entry: UndoEntry) {
    setAnswers((prev) => {
      const copy = { ...prev };
      delete copy[entry.questionId];
      return copy;
    });
    const curStat = snapshot.topic_stats[entry.topicId];
    if (curStat && curStat.attempted > 0) {
      const nextSnapshot: UserProgressSnapshot = {
        ...snapshot,
        updated_at: new Date().toISOString(),
        topic_stats: {
          ...snapshot.topic_stats,
          [entry.topicId]: {
            ...curStat,
            attempted: Math.max(0, curStat.attempted - 1),
            correct: Math.max(0, curStat.correct - (entry.wasCorrect ? 1 : 0)),
            updated_at: new Date().toISOString(),
          },
        },
      };
      setSnapshot(nextSnapshot);
      void saveLocalProgress(nextSnapshot);
    }
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setLastUndo(null);
  }

  const visible = filtered.slice(0, visibleCap);
  const scopeActive = moduleFilter !== "all" || topicFilter !== "all";
  const scopeLabel =
    topicFilter !== "all"
      ? topicFilter
      : moduleFilter !== "all"
        ? moduleFilter
        : "all topics";

  return (
    <section>
      <div class="card" style="border-left: 4px solid var(--accent);">
        <div
          aria-live="polite"
          aria-atomic="true"
          style="display: flex; flex-wrap: wrap; gap: 0.45rem; align-items: center; margin-bottom: 0.45rem;"
        >
          <span class="badge badge-accent">KPSC Scoring: +{MARKS_PER_QUESTION} / −1/3 (−{NEGATIVE_FRACTION})</span>
          <span class="badge badge-ok" data-session-net="true">
            Net ({scopeLabel}): {sessionScore.netScore}
          </span>
          <span class="badge">Correct: {sessionScore.correct}</span>
          <span class="badge badge-pending">Wrong: {sessionScore.wrong} (−{sessionScore.penalty})</span>
          {sessionScore.attempted > 0 && (
            <button
              type="button"
              class="btn"
              data-reset-session-btn="true"
              style="font-size: 0.78rem; padding: 0.2rem 0.55rem; margin-left: auto;"
              onClick={resetScopedSession}
            >
              Reset Session
            </button>
          )}
        </div>
        <p style="margin: 0; font-size: 0.88rem; color: var(--muted);">
          {confirmBeforeSubmit
            ? "Strict 2-tap confirm is on: select an option and confirm before submitting (−0.3333 penalty per wrong answer)."
            : "1-tap instant submit is active (with 6s Undo) for fast drilling. Every wrong answer deducts −0.3333 (1/3) mark."}
          {" "}
          <a href="/mistakes/">Backup / Export Progress →</a>
        </p>
      </div>

      <div class="card">
        <div class="controls">
          <select
            aria-label="Filter by module"
            value={moduleFilter}
            onChange={(e) => {
              const nextMod = (e.target as HTMLSelectElement).value;
              setQuickDrillIds(null);
              setModuleFilter(nextMod);
              setTopicFilter("all");
              setVisibleCap(20);
              if (nextMod !== "all") {
                void loadModuleShards([nextMod]);
              }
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
              const nextTopic = (e.target as HTMLSelectElement).value;
              setQuickDrillIds(null);
              setTopicFilter(nextTopic);
              setVisibleCap(20);
              if (nextTopic !== "all" && bankIndex) {
                const owner = bankIndex.find((m) => m.topics.includes(nextTopic));
                if (owner) void loadModuleShards([owner.module_id]);
              }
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
            data-quick-drill-btn="true"
            onClick={startQuick10Drill}
          >
            {scopeActive ? "⚡ 10-Q Drill (This Filter)" : "⚡ Start 10-Q Quick Drill"}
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
              Exit 10-Q Drill
            </button>
          )}
        </div>

        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; justify-content: space-between; margin: 0.55rem 0;">
          <div style="display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap;" role="group" aria-label="Question language mode">
            <span style="font-size: 0.84rem; font-weight: 600; color: var(--muted);">Question Script:</span>
            {(["ml", "en", "both"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                class={`btn ${questionLang === mode ? "btn-primary" : ""}`}
                data-lang-mode={mode}
                aria-pressed={questionLang === mode}
                style="font-size: 0.78rem; padding: 0.22rem 0.55rem;"
                onClick={() => changeQuestionLang(mode)}
              >
                {mode === "ml" ? "ML (Exam)" : mode === "en" ? "EN" : "Both"}
              </button>
            ))}
          </div>

          <label style="display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer; font-size: 0.84rem; color: var(--muted);">
            <input
              type="checkbox"
              checked={confirmBeforeSubmit}
              onChange={(e) => toggleConfirmMode((e.target as HTMLInputElement).checked)}
            />
            Confirm before submit (−⅓)
          </label>
        </div>

        <p style="margin: 0; color: var(--muted); font-size: 0.88rem;">
          {loading || loadingShard
            ? "Loading citation-backed module shard..."
            : `Showing ${visible.length} of ${filtered.length} loaded MCQ(s) in ${scopeLabel} (${verifiedCount} verified across ${modules.length} modules · ${Object.keys(questionsByModule).length} module shard(s) loaded).`}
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
        const stemMode: QuestionLangMode = submitted ? "both" : questionLang;
        const resolvedStem = resolveQuestionText(q.stem, stemMode, q.module_id);
        const canUndo = lastUndo?.questionId === q.question_id;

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
            <p
              lang={resolvedStem.primaryLang}
              style="margin: 0 0 0.3rem; font-weight: 600;"
            >
              {idx + 1}. {resolvedStem.primary}
            </p>
            {resolvedStem.secondary && (
              <p
                lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
                style="margin: 0 0 0.55rem; color: var(--muted); font-size: 0.92rem;"
              >
                {resolvedStem.secondary}
              </p>
            )}
            <div class="controls mcq-options" style="flex-direction: column; align-items: stretch;">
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
                const resolvedOpt = resolveQuestionText(q.options[opt], stemMode, q.module_id);
                return (
                  <button
                    type="button"
                    class="btn mcq-opt"
                    key={opt}
                    aria-disabled={submitted ? "true" : undefined}
                    style={`text-align: left; border: ${border}; background: ${bg}; ${submitted ? "cursor: default;" : ""}`}
                    onClick={() => {
                      if (submitted) return;
                      if (confirmBeforeSubmit) {
                        setDraftPicks((prev) => ({ ...prev, [q.question_id]: opt }));
                      } else {
                        submitAnswer(q, opt);
                      }
                    }}
                  >
                    <strong style="margin-right: 0.4rem;">({opt})</strong>
                    <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                    {resolvedOpt.secondary && (
                      <span
                        lang={resolvedOpt.primaryLang === "ml" ? "en" : "ml"}
                        style="margin-left: 0.4rem; color: var(--muted);"
                      >
                        · {resolvedOpt.secondary}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!submitted && confirmBeforeSubmit && draft && (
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
              <div
                aria-live="polite"
                style="font-size: 0.9rem; background: var(--surface-muted); padding: 0.5rem 0.7rem; border-radius: 6px; margin-top: 0.5rem;"
              >
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem;">
                  <div>
                    <strong>
                      {submitted === q.correct_option
                        ? `Correct (+${MARKS_PER_QUESTION})`
                        : `Wrong (−${NEGATIVE_FRACTION})`}
                      {" · "}Answer ({q.correct_option}):
                    </strong>{" "}
                    {q.explanation.en}
                  </div>
                  {canUndo && lastUndo && (
                    <button
                      type="button"
                      class="btn"
                      data-undo-btn="true"
                      style="font-size: 0.76rem; padding: 0.18rem 0.5rem; flex-shrink: 0;"
                      onClick={() => undoAnswer(lastUndo)}
                    >
                      Undo
                    </button>
                  )}
                </div>
                {q.explanation.ml && q.explanation.ml !== q.explanation.en && (
                  <div lang="ml" style="color: var(--muted); margin-top: 0.2rem;">
                    {q.explanation.ml}
                  </div>
                )}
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
