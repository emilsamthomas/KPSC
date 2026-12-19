import { createEmptyProgressSnapshot, type UserProgressSnapshot } from "@kpsc/core/progress-sync";
import {
  createInitialSm2State,
  getDueFlashcards,
  scheduleSm2Review,
  type Flashcard,
  type Sm2CardState,
  type Sm2Quality,
} from "@kpsc/core/sm2";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { loadLocalProgress, saveLocalProgress } from "../lib/idb-progress.ts";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import { loadStudyState, recordFlashcardReview } from "../lib/studyEngine.ts";
import { readPreferredTargetExamId } from "../lib/targetExamBus.ts";
import { pickBestOfflineVoice } from "./AudioBriefingPlayer.tsx";

const DAILY_NEW_CARD_CAP = 20;

interface LastRatingUndo {
  cardId: string;
  prevState: Sm2CardState | undefined;
  prevRelearnIds: string[];
  wasNew: boolean;
}

interface ExamShellSummary {
  exam_id: string;
  title: { en: string; ml: string };
  referenced_module_ids?: string[];
}

function formatInterval(days: number): string {
  if (days < 1) {
    const hrs = Math.max(1, Math.round(days * 24));
    return `${hrs}h`;
  }
  if (days === 1) return "1d";
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  return `${months}mo`;
}

export default function FlashcardsSm2Island() {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [autoCardIds, setAutoCardIds] = useState<Set<string>>(() => new Set());
  const [targetExamTitle, setTargetExamTitle] = useState("");
  const [targetExamModules, setTargetExamModules] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const userPickedFilterRef = useRef(false);
  const [relearnIds, setRelearnIds] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [studyAllMode, setStudyAllMode] = useState(false);
  const [sessionNewDone, setSessionNewDone] = useState(0);
  const [lastUndo, setLastUndo] = useState<LastRatingUndo | null>(null);
  const [snapshot, setSnapshot] = useState<UserProgressSnapshot>(() => createEmptyProgressSnapshot());
  const [nowIso, setNowIso] = useState(() => new Date().toISOString());
  const [speechSupported, setSpeechSupported] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [speechLang, setSpeechLang] = useState<"en" | "ml">("ml");
  const [speechRate, setSpeechRate] = useState(1.0);
  const [autoRead, setAutoRead] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
    if (next === "en" || next === "ml") {
      setSpeechLang(next);
    }
  }

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeechSupported(false);
      return;
    }
    const syncVoices = () => {
      try {
        setVoices(window.speechSynthesis.getVoices?.() ?? []);
      } catch {
        setVoices([]);
      }
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", syncVoices);
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  useEffect(() => {
    const savedLang = loadQuestionLang("ml");
    setQuestionLang(savedLang);
    setSpeechLang(savedLang === "en" ? "en" : "ml");
    void loadLocalProgress().then(setSnapshot);
    const engineState = loadStudyState();
    const autoCards: Flashcard[] = engineState.auto_cards.map((c) => ({
      card_id: c.card_id,
      lesson_id: c.lesson_id,
      module_id: c.module_id,
      topic_id: c.topic_id,
      front: c.front,
      back: c.back,
      citation_ids: c.citation_ids,
      is_time_sensitive: false,
    }));
    setAutoCardIds(new Set(autoCards.map((c) => c.card_id)));

    const activeExamId = readPreferredTargetExamId() ?? "degree-prelims";
    fetch("/data/index-shell.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((shell: { coverage?: { exams?: ExamShellSummary[] } } | null) => {
        const exams = shell?.coverage?.exams ?? [];
        const match = exams.find((ex) => ex.exam_id === activeExamId);
        if (match && Array.isArray(match.referenced_module_ids) && match.referenced_module_ids.length > 0) {
          setTargetExamTitle(match.title.en);
          setTargetExamModules(new Set(match.referenced_module_ids));
          if (!userPickedFilterRef.current) {
            setModuleFilter("__target_exam__");
          }
        }
      })
      .catch(() => {
        // Optional target-exam enrichment; ignore if unavailable offline
      });

    fetch("/data/flashcards.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { cards?: Flashcard[] }) => {
        const baseCards = Array.isArray(data.cards) ? data.cards : [];
        setCards([...autoCards, ...baseCards]);
        setLoading(false);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : "Could not load the main flashcard deck.");
        setCards(autoCards);
        setLoading(false);
      });
  }, []);

  const modules = useMemo(
    () => Array.from(new Set(cards.map((c) => c.module_id))).sort(),
    [cards],
  );

  const filteredCards = useMemo(() => {
    if (moduleFilter === "all") return cards;
    if (moduleFilter === "__mistakes__") return cards.filter((c) => autoCardIds.has(c.card_id));
    if (moduleFilter === "__target_exam__") {
      return targetExamModules.size > 0
        ? cards.filter((c) => targetExamModules.has(c.module_id))
        : cards;
    }
    return cards.filter((c) => c.module_id === moduleFilter);
  }, [cards, moduleFilter, autoCardIds, targetExamModules]);

  const filteredReviewedCount = useMemo(
    () => filteredCards.filter((c) => Boolean(snapshot.sm2_states[c.card_id])).length,
    [filteredCards, snapshot.sm2_states],
  );

  const { dueQueue, totalUnfilteredDue, remainingNewBudget } = useMemo(() => {
    const base = getDueFlashcards(filteredCards, snapshot.sm2_states, nowIso);
    const byId = new Map(filteredCards.map((c) => [c.card_id, c]));
    const relearnSet = new Set(relearnIds);
    const freshBase = base.filter((c) => !relearnSet.has(c.card_id));
    const reviewedDue = freshBase.filter((c) => Boolean(snapshot.sm2_states[c.card_id]));
    const newDue = freshBase.filter((c) => !snapshot.sm2_states[c.card_id]);
    const queuedRelearn = relearnIds.map((id) => byId.get(id)).filter((c): c is Flashcard => Boolean(c));
    const totalAllDue = reviewedDue.length + newDue.length + queuedRelearn.length;
    const budget = Math.max(0, DAILY_NEW_CARD_CAP - sessionNewDone);
    const cappedNew = studyAllMode ? newDue : newDue.slice(0, budget);
    return {
      dueQueue: [...reviewedDue, ...cappedNew, ...queuedRelearn],
      totalUnfilteredDue: totalAllDue,
      remainingNewBudget: budget,
    };
  }, [filteredCards, snapshot.sm2_states, nowIso, relearnIds, studyAllMode, sessionNewDone]);

  const currentCard = dueQueue[0];

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    }
    setSpeaking(false);
  }, []);

  const speakCurrentCard = useCallback(
    (side: "front" | "back" = flipped ? "back" : "front", langOverride?: "en" | "ml") => {
      if (!currentCard || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const targetLang = langOverride ?? speechLang;
      const source = side === "back" ? currentCard.back : currentCard.front;
      const text =
        targetLang === "ml" && source.ml && source.ml.trim()
          ? source.ml
          : source.en;
      if (!text) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = speechRate;
      utter.lang = targetLang === "ml" ? "ml-IN" : "en-IN";
      const avail = voices.length > 0 ? voices : (window.speechSynthesis.getVoices?.() ?? []);
      const voice = pickBestOfflineVoice(avail, targetLang);
      if (voice) utter.voice = voice;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    },
    [currentCard, flipped, speechLang, speechRate, voices],
  );

  useEffect(() => {
    if (!autoRead || !currentCard || !speechSupported) return;
    speakCurrentCard(flipped ? "back" : "front");
  }, [autoRead, currentCard?.card_id, flipped, speechSupported]);

  const intervalPreviews = useMemo(() => {
    if (!currentCard) return { again: "This session", hard: "12h", good: "1d", easy: "4d" };
    const prevState =
      snapshot.sm2_states[currentCard.card_id] ?? createInitialSm2State(currentCard.card_id, nowIso);
    return {
      again: "This session",
      hard: formatInterval(scheduleSm2Review(prevState, 3, nowIso).interval_days),
      good: formatInterval(scheduleSm2Review(prevState, 4, nowIso).interval_days),
      easy: formatInterval(scheduleSm2Review(prevState, 5, nowIso).interval_days),
    };
  }, [currentCard, snapshot.sm2_states, nowIso]);

  const handleRate = useCallback(
    (quality: Sm2Quality) => {
      if (!currentCard) return;
      const reviewNow = new Date().toISOString();
      const existingSm2 = snapshot.sm2_states[currentCard.card_id];
      const wasNew = !existingSm2;
      const prevState = existingSm2 ?? createInitialSm2State(currentCard.card_id, reviewNow);
      const nextState = scheduleSm2Review(prevState, quality, reviewNow);
      setLastUndo({
        cardId: currentCard.card_id,
        prevState: existingSm2,
        prevRelearnIds: relearnIds,
        wasNew,
      });
      if (wasNew) {
        setSessionNewDone((n) => n + 1);
      }
      if (quality < 3) {
        // Re-queue lapsed cards inside the current session so the aspirant retests them right away
        setRelearnIds((prev) => [...prev.filter((id) => id !== currentCard.card_id), currentCard.card_id]);
      } else {
        setRelearnIds((prev) => prev.filter((id) => id !== currentCard.card_id));
      }
      const nextSnapshot: UserProgressSnapshot = {
        ...snapshot,
        updated_at: reviewNow,
        sm2_states: {
          ...snapshot.sm2_states,
          [currentCard.card_id]: nextState,
        },
      };
      setSnapshot(nextSnapshot);
      setNowIso(reviewNow);
      setFlipped(false);
      stopSpeech();
      void saveLocalProgress(nextSnapshot);
      recordFlashcardReview();
    },
    [currentCard, snapshot, relearnIds, stopSpeech],
  );

  const handleUndoLastRating = useCallback(() => {
    if (!lastUndo) return;
    const nextSm2 = { ...snapshot.sm2_states };
    if (lastUndo.prevState) {
      nextSm2[lastUndo.cardId] = lastUndo.prevState;
    } else {
      delete nextSm2[lastUndo.cardId];
    }
    const nextSnapshot: UserProgressSnapshot = {
      ...snapshot,
      updated_at: new Date().toISOString(),
      sm2_states: nextSm2,
    };
    setSnapshot(nextSnapshot);
    setRelearnIds(lastUndo.prevRelearnIds);
    if (lastUndo.wasNew) {
      setSessionNewDone((n) => Math.max(0, n - 1));
    }
    setLastUndo(null);
    setFlipped(true);
    stopSpeech();
    void saveLocalProgress(nextSnapshot);
  }, [lastUndo, snapshot, stopSpeech]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!currentCard || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        speakCurrentCard(flipped ? "back" : "front");
        return;
      }

      if (!flipped && (e.code === "Space" || e.key === "Enter")) {
        e.preventDefault();
        setFlipped(true);
        return;
      }

      if (flipped) {
        if (e.key === "1") {
          e.preventDefault();
          handleRate(1);
        } else if (e.key === "2") {
          e.preventDefault();
          handleRate(3);
        } else if (e.key === "3") {
          e.preventDefault();
          handleRate(4);
        } else if (e.key === "4") {
          e.preventDefault();
          handleRate(5);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentCard, flipped, handleRate]);

  const autoCardCount = autoCardIds.size;

  return (
    <section>
      <div class="card">
        <div class="controls" style="justify-content: space-between; align-items: center;">
          <select
            aria-label="Filter flashcards by module"
            value={moduleFilter}
            onChange={(e) => {
              userPickedFilterRef.current = true;
              setModuleFilter((e.target as HTMLSelectElement).value);
              setFlipped(false);
            }}
          >
            <option value="all">All Modules ({cards.length} cards)</option>
            {targetExamModules.size > 0 && (
              <option value="__target_exam__">
                My Target Exam{targetExamTitle ? `: ${targetExamTitle}` : ""} (
                {cards.filter((c) => targetExamModules.has(c.module_id)).length} cards)
              </option>
            )}
            {autoCardCount > 0 && (
              <option value="__mistakes__">My Mistakes Only ({autoCardCount} cards)</option>
            )}
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <div
            aria-live="polite"
            aria-atomic="true"
            style="display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center;"
          >
            {autoCardCount > 0 && (
              <span class="badge badge-pending">From Error Log: {autoCardCount}</span>
            )}
            <span class="badge badge-accent" data-fc-due="true">
              Session Queue: {dueQueue.length}{!studyAllMode && totalUnfilteredDue > dueQueue.length ? ` of ${totalUnfilteredDue}` : ""}
            </span>
            <span class="badge badge-ok" data-fc-reviewed="true">
              Reviewed: {filteredReviewedCount} / {filteredCards.length}
            </span>
          </div>
          {loadError && (
            <p style="margin:0.45rem 0 0; font-size:0.85rem; color:var(--err-text);">
              Unable to load shared flashcard bank ({loadError}). Showing your saved Mistake Vault auto-cards only.
            </p>
          )}
        </div>

        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem; margin-top:0.55rem; padding-top:0.5rem; border-top:1px solid var(--border-subtle);">
          <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;" role="group" aria-label="Flashcard front script mode">
            <span style="font-size:0.82rem; font-weight:600; color:var(--muted);">Front Script:</span>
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

          <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
            {totalUnfilteredDue > DAILY_NEW_CARD_CAP && (
              <button
                type="button"
                class="btn"
                data-study-all-toggle="true"
                style="font-size:0.78rem; padding:0.22rem 0.55rem;"
                onClick={() => setStudyAllMode((v) => !v)}
              >
                {studyAllMode
                  ? `Cap to ${DAILY_NEW_CARD_CAP} New / Session`
                  : `Study All (${totalUnfilteredDue} Due)`}
              </button>
            )}
            {lastUndo && (
              <button
                type="button"
                class="btn"
                data-undo-rating-btn="true"
                style="font-size:0.78rem; padding:0.22rem 0.55rem;"
                onClick={handleUndoLastRating}
              >
                ↺ Undo Last Rating
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <section class="card">
          <p style="margin: 0; color: var(--muted);">Loading bilingual SM-2 flashcard deck...</p>
        </section>
      ) : !currentCard ? (
        <section class="card">
          <h2 style="margin-top: 0;">
            {!studyAllMode && totalUnfilteredDue > 0
              ? `Daily ${DAILY_NEW_CARD_CAP}-Card Session Complete!`
              : "All Due Cards Completed!"}
          </h2>
          <p style="margin: 0 0 0.65rem;">
            {!studyAllMode && totalUnfilteredDue > 0
              ? `You finished your daily cap of ${DAILY_NEW_CARD_CAP} new cards (${remainingNewBudget} remaining). ${totalUnfilteredDue} more unreviewed cards are waiting whenever you want extra practice.`
              : "Every card in this filter is scheduled for future SM-2 spaced recall. Pick another module above or return tomorrow."}
          </p>
          {!studyAllMode && totalUnfilteredDue > 0 && (
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => setStudyAllMode(true)}
            >
              Continue Studying All ({totalUnfilteredDue} remaining)
            </button>
          )}
        </section>
      ) : (() => {
        const resolvedFront = resolveQuestionText(currentCard.front, questionLang, currentCard.module_id);
        return (
        <article class="card">
          <div style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.6rem;">
            {autoCardIds.has(currentCard.card_id) && (
              <span class="badge badge-pending">Mistake Vault</span>
            )}
            <span class="badge badge-accent">{currentCard.module_id}</span>
            <span class="badge">{currentCard.topic_id}</span>
            {currentCard.is_time_sensitive && <span class="badge badge-pending">Time-Sensitive</span>}
            <a class="badge" href={`/lessons/${currentCard.lesson_id}/`}>
              Source Lesson &rarr;
            </a>
          </div>

          <h2 lang={resolvedFront.primaryLang} style="margin: 0.25rem 0 0.35rem;">{resolvedFront.primary}</h2>
          {resolvedFront.secondary && (
            <p
              lang={resolvedFront.primaryLang === "ml" ? "en" : "ml"}
              style="margin: 0 0 0.85rem; color: var(--muted); font-size: 1.02rem;"
            >
              {resolvedFront.secondary}
            </p>
          )}

          {speechSupported && (
            <div
              class="no-print"
              data-read-aloud="true"
              style="display:flex; flex-wrap:wrap; align-items:center; gap:0.4rem; margin-bottom:0.9rem; padding:0.45rem 0.65rem; border-radius:8px; background:var(--surface-tint-accent); border:1px solid var(--ok-border);"
            >
              <button
                type="button"
                class={`btn ${speaking && speechLang === "en" ? "btn-primary" : ""}`}
                style="padding:0.24rem 0.6rem; font-size:0.8rem;"
                onClick={() => {
                  setSpeechLang("en");
                  speakCurrentCard(flipped ? "back" : "front", "en");
                }}
              >
                🔊 Read EN
              </button>
              <button
                type="button"
                class={`btn ${speaking && speechLang === "ml" ? "btn-primary" : ""}`}
                style="padding:0.24rem 0.6rem; font-size:0.8rem;"
                onClick={() => {
                  setSpeechLang("ml");
                  speakCurrentCard(flipped ? "back" : "front", "ml");
                }}
              >
                🔊 കേൾക്കാം (ML)
              </button>
              {speaking && (
                <button
                  type="button"
                  class="btn"
                  style="padding:0.24rem 0.55rem; font-size:0.8rem;"
                  onClick={stopSpeech}
                >
                  ⏹ Stop
                </button>
              )}
              <select
                aria-label="Flashcard speech speed"
                value={String(speechRate)}
                style="padding:0.2rem 0.4rem; font-size:0.8rem;"
                onChange={(e) => setSpeechRate(Number((e.target as HTMLSelectElement).value) || 1.0)}
              >
                <option value="0.85">0.85x</option>
                <option value="1">1.0x</option>
                <option value="1.25">1.25x</option>
              </select>
              <label style="display:inline-flex; align-items:center; gap:0.3rem; font-size:0.8rem; color:var(--muted); cursor:pointer; margin-left:auto;">
                <input
                  type="checkbox"
                  checked={autoRead}
                  onChange={(e) => setAutoRead((e.target as HTMLInputElement).checked)}
                />
                Auto-read
              </label>
            </div>
          )}

          {!flipped ? (
            <div>
              <button type="button" class="btn btn-primary" onClick={() => setFlipped(true)}>
                Show Answer / ഉത്തരം കാണിക്കുക
              </button>
              <p style="margin: 0.65rem 0 0; font-size: 0.8rem; color: var(--muted);">
                Keyboard: <kbd>Space</kbd> or <kbd>Enter</kbd> to flip · <kbd>R</kbd> to read aloud · <kbd>1</kbd>–<kbd>4</kbd> to rate
              </p>
            </div>
          ) : (
            <div>
              <div style="background: var(--surface-muted); padding: 0.85rem; border-radius: 6px; margin-bottom: 1rem;">
                <p style="margin: 0 0 0.35rem; font-weight: 600;">{currentCard.back.en}</p>
                <p lang="ml" style="margin: 0; color: var(--muted);">
                  {currentCard.back.ml}
                </p>
                <div style="font-size: 0.8rem; color: var(--muted); margin-top: 0.45rem;">
                  Citations: {currentCard.citation_ids.join(", ")}
                </div>
              </div>

              <div class="controls">
                <button type="button" class="btn" onClick={() => handleRate(1)} title="Shortcut: 1">
                  1 · Again ({intervalPreviews.again})
                </button>
                <button type="button" class="btn" onClick={() => handleRate(3)} title="Shortcut: 2">
                  2 · Hard ({intervalPreviews.hard})
                </button>
                <button type="button" class="btn btn-primary" onClick={() => handleRate(4)} title="Shortcut: 3">
                  3 · Good ({intervalPreviews.good})
                </button>
                <button type="button" class="btn" onClick={() => handleRate(5)} title="Shortcut: 4">
                  4 · Easy ({intervalPreviews.easy})
                </button>
              </div>
            </div>
          )}
        </article>
        );
      })()}
    </section>
  );
}
