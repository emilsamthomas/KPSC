import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { recordQuestionAttempt } from "../lib/studyEngine.ts";

interface Props {
  examSlug: string;
  examShort: string;
  lessonId: string;
  moduleId: string;
  topicId: string;
  totalCount: number;
}

type OptKey = "A" | "B" | "C" | "D";

interface SavedSheetState {
  mode: "study" | "quiz";
  answers: Record<string, OptKey>;
  revealedAll?: boolean;
}

const MODE_PREF_KEY = "kpsc_practice_sheet_mode_v1";

function isOptKey(v: unknown): v is OptKey {
  return v === "A" || v === "B" || v === "C" || v === "D";
}

function sheetStorageKey(examSlug: string, topicId: string): string {
  return `kpsc_practice_sheet_v1:${examSlug}:${topicId}`;
}

function readSavedSheet(key: string): SavedSheetState | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSheetState>;
    const answers: Record<string, OptKey> = {};
    if (parsed.answers && typeof parsed.answers === "object") {
      for (const [k, v] of Object.entries(parsed.answers)) {
        if (isOptKey(v)) answers[k] = v;
      }
    }
    return {
      mode: parsed.mode === "quiz" ? "quiz" : "study",
      answers,
      revealedAll: Boolean(parsed.revealedAll),
    };
  } catch {
    return null;
  }
}

export default function PracticeQuizModeBarIsland({
  examSlug,
  examShort,
  lessonId,
  moduleId,
  topicId,
  totalCount,
}: Props) {
  const storageKey = useMemo(() => sheetStorageKey(examSlug, topicId), [examSlug, topicId]);
  const [mode, setMode] = useState<"study" | "quiz">("study");
  const [answers, setAnswers] = useState<Record<string, OptKey>>({});
  const [correctMap, setCorrectMap] = useState<Record<string, OptKey>>({});
  const [revealedAll, setRevealedAll] = useState(false);
  const hydratedRef = useRef(false);

  // Sync DOM visual state for all SSR question cards inside #practice-sheet-root
  const applyDomState = useCallback(
    (nextMode: "study" | "quiz", nextAnswers: Record<string, OptKey>, nextRevealed: boolean) => {
      const root = document.getElementById("practice-sheet-root");
      if (!root) return;
      root.setAttribute("data-sheet-mode", nextMode);
      root.setAttribute("data-revealed-all", nextRevealed ? "true" : "false");

      const cards = root.querySelectorAll<HTMLElement>("article.practice-mcq-card");
      cards.forEach((card) => {
        const mcqId = card.dataset.mcqId || card.id;
        const correctOpt = card.dataset.correct as OptKey | undefined;
        const picked = nextAnswers[mcqId];

        if (picked) {
          card.setAttribute("data-picked", picked);
        } else {
          card.removeAttribute("data-picked");
        }

        const optButtons = card.querySelectorAll<HTMLButtonElement>("button.practice-opt");
        optButtons.forEach((btn) => {
          const optKey = btn.dataset.optKey as OptKey | undefined;
          const isLocked = nextMode === "study" || Boolean(picked) || nextRevealed;
          btn.disabled = isLocked;
          btn.setAttribute("aria-pressed", picked === optKey ? "true" : "false");

          if (nextMode === "quiz" && picked && optKey === picked && correctOpt && picked !== correctOpt) {
            btn.setAttribute("data-wrong-pick", "true");
          } else {
            btn.removeAttribute("data-wrong-pick");
          }
          if (nextMode === "quiz" && picked && optKey === picked && correctOpt && picked === correctOpt) {
            btn.setAttribute("data-right-pick", "true");
          } else {
            btn.removeAttribute("data-right-pick");
          }
        });
      });
    },
    [],
  );

  // Hydrate correct answers map from SSR DOM + restore saved progress
  useEffect(() => {
    const root = document.getElementById("practice-sheet-root");
    if (!root) return;

    const cMap: Record<string, OptKey> = {};
    root.querySelectorAll<HTMLElement>("article.practice-mcq-card").forEach((card) => {
      const mcqId = card.dataset.mcqId || card.id;
      const cor = card.dataset.correct;
      if (isOptKey(cor)) cMap[mcqId] = cor;
    });
    setCorrectMap(cMap);

    const saved = readSavedSheet(storageKey);
    if (saved) {
      setMode(saved.mode);
      setAnswers(saved.answers);
      setRevealedAll(Boolean(saved.revealedAll));
      applyDomState(saved.mode, saved.answers, Boolean(saved.revealedAll));
    } else {
      let pref: "study" | "quiz" = "study";
      try {
        if (window.localStorage.getItem(MODE_PREF_KEY) === "quiz") pref = "quiz";
      } catch {
        // ignore storage errors
      }
      setMode(pref);
      applyDomState(pref, {}, false);
    }
    hydratedRef.current = true;
  }, [storageKey, applyDomState]);

  // Persist & apply DOM updates whenever mode/answers/revealedAll change
  useEffect(() => {
    if (!hydratedRef.current) return;
    applyDomState(mode, answers, revealedAll);
    try {
      const payload: SavedSheetState = { mode, answers, revealedAll };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
      window.localStorage.setItem(MODE_PREF_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, [mode, answers, revealedAll, storageKey, applyDomState]);

  // Delegated click handler on #practice-sheet-root for option buttons in Quiz Mode
  useEffect(() => {
    const root = document.getElementById("practice-sheet-root");
    if (!root) return;

    function onRootClick(ev: MouseEvent) {
      if (mode !== "quiz" || revealedAll) return;
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>("button.practice-opt");
      if (!btn || btn.disabled) return;
      const card = btn.closest<HTMLElement>("article.practice-mcq-card");
      if (!card) return;

      const mcqId = card.dataset.mcqId || card.id;
      const optKey = btn.dataset.optKey;
      const correctOpt = card.dataset.correct;
      if (!isOptKey(optKey) || !isOptKey(correctOpt)) return;

      // Guard against duplicate clicks on already answered card
      if (card.hasAttribute("data-picked")) return;

      setAnswers((prev) => {
        if (prev[mcqId]) return prev;
        return { ...prev, [mcqId]: optKey };
      });

      // Extract bilingual text from SSR DOM for Mistake Vault & study telemetry
      const stemEn = card.querySelector("[data-stem-en]")?.textContent?.trim() ?? "";
      const stemMl = card.querySelector("[data-stem-ml]")?.textContent?.trim() ?? stemEn;
      const expEn = card.querySelector("[data-exp-en]")?.textContent?.trim() ?? "";
      const expMl = card.querySelector("[data-exp-ml]")?.textContent?.trim() ?? expEn;
      const qIdx = card.dataset.qnum || "1";

      const opts = {
        A: { en: "", ml: "" },
        B: { en: "", ml: "" },
        C: { en: "", ml: "" },
        D: { en: "", ml: "" },
      };
      card.querySelectorAll<HTMLElement>("button.practice-opt").forEach((ob) => {
        const k = ob.dataset.optKey;
        if (!isOptKey(k)) return;
        const en = ob.querySelector("[data-opt-en]")?.textContent?.trim() ?? "";
        const ml = ob.querySelector("[data-opt-ml]")?.textContent?.trim() ?? en;
        opts[k] = { en, ml };
      });

      recordQuestionAttempt({
        question_id: `sheet:${examSlug}:${topicId}:${mcqId}`,
        lesson_id: lessonId,
        topic_id: topicId,
        module_id: moduleId,
        source_label: `${examShort} Practice Q.${qIdx}`,
        stem_en: stemEn,
        stem_ml: stemMl,
        options: opts,
        chosen_option: optKey,
        correct_option: correctOpt,
        correct_text_en: opts[correctOpt].en,
        correct_text_ml: opts[correctOpt].ml,
        explanation_en: expEn,
        explanation_ml: expMl,
      });
    }

    root.addEventListener("click", onRootClick);
    return () => root.removeEventListener("click", onRootClick);
  }, [mode, revealedAll, examSlug, examShort, lessonId, moduleId, topicId]);

  const stats = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    for (const [mcqId, picked] of Object.entries(answers)) {
      const cor = correctMap[mcqId];
      if (!cor) continue;
      if (picked === cor) correct += 1;
      else wrong += 1;
    }
    const attempted = correct + wrong;
    const penalty = Number((wrong / 3).toFixed(2));
    const net = Number((correct - wrong / 3).toFixed(2));
    return { attempted, correct, wrong, penalty, net };
  }, [answers, correctMap]);

  function handleResetQuiz() {
    setAnswers({});
    setRevealedAll(false);
    setMode("quiz");
  }

  return (
    <div
      data-practice-quiz-toolbar="true"
      style="position:sticky; top:60px; z-index:25; margin-bottom:1rem; padding:0.75rem 0.9rem; border:1px solid var(--border); border-left:4px solid var(--accent); border-radius:10px; background:var(--surface); box-shadow:var(--shadow-sm);"
    >
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.55rem;">
        <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;" role="group" aria-label="Practice view mode">
          <button
            type="button"
            data-mode-btn="study"
            class={mode === "study" ? "btn btn-primary" : "btn"}
            style="font-size:0.84rem; padding:0.38rem 0.7rem;"
            onClick={() => setMode("study")}
          >
            📖 Study Sheet (Answers Shown)
          </button>
          <button
            type="button"
            data-mode-btn="quiz"
            class={mode === "quiz" ? "btn btn-primary" : "btn"}
            style="font-size:0.84rem; padding:0.38rem 0.7rem;"
            onClick={() => setMode("quiz")}
          >
            🎯 Test Yourself (Hide Answers)
          </button>
        </div>

        {mode === "quiz" && (
          <div style="display:flex; flex-wrap:wrap; gap:0.38rem; align-items:center;">
            <span class="badge badge-accent" data-quiz-attempted="true">
              Answered: {stats.attempted} / {totalCount}
            </span>
            <span class="badge badge-ok" data-quiz-correct="true">
              Correct (+1): {stats.correct}
            </span>
            <span class="badge badge-pending" data-quiz-wrong="true">
              Wrong (−⅓): {stats.wrong}
            </span>
            <span class="badge badge-gold" data-quiz-net="true">
              Net: {stats.net}
            </span>
            {!revealedAll && (
              <button
                type="button"
                class="btn"
                style="font-size:0.78rem; padding:0.28rem 0.55rem;"
                onClick={() => setRevealedAll(true)}
              >
                👁 Reveal All
              </button>
            )}
            {(stats.attempted > 0 || revealedAll) && (
              <button
                type="button"
                class="btn"
                style="font-size:0.78rem; padding:0.28rem 0.55rem;"
                onClick={handleResetQuiz}
              >
                ↺ Reset Quiz
              </button>
            )}
          </div>
        )}
      </div>

      {mode === "quiz" && (
        <p style="margin:0.45rem 0 0; font-size:0.8rem; color:var(--muted);">
          Tap an option on any question below to grade instantly (+1 / −⅓). Wrong picks are automatically saved to your{" "}
          <a href="/mistakes/">Mistake Vault</a>, and progress stays saved on refresh.
        </p>
      )}
    </div>
  );
}
