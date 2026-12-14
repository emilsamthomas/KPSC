import { createEmptyProgressSnapshot, type UserProgressSnapshot } from "@kpsc/core/progress-sync";
import {
  createInitialSm2State,
  getDueFlashcards,
  scheduleSm2Review,
  type Flashcard,
  type Sm2Quality,
} from "@kpsc/core/sm2";
import { useEffect, useMemo, useState } from "preact/hooks";
import { loadLocalProgress, saveLocalProgress } from "../lib/idb-progress.ts";
import { loadStudyState, recordFlashcardReview } from "../lib/studyEngine.ts";

export default function FlashcardsSm2Island() {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [autoCardCount, setAutoCardCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [flipped, setFlipped] = useState(false);
  const [snapshot, setSnapshot] = useState<UserProgressSnapshot>(() => createEmptyProgressSnapshot());
  const [nowIso, setNowIso] = useState(() => new Date().toISOString());

  useEffect(() => {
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
    setAutoCardCount(autoCards.length);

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

  const filteredCards = useMemo(
    () => (moduleFilter === "all" ? cards : cards.filter((c) => c.module_id === moduleFilter)),
    [cards, moduleFilter],
  );

  const dueQueue = useMemo(
    () => getDueFlashcards(filteredCards, snapshot.sm2_states, nowIso),
    [filteredCards, snapshot.sm2_states, nowIso],
  );

  const currentCard = dueQueue[0];

  function handleRate(quality: Sm2Quality) {
    if (!currentCard) return;
    const reviewNow = new Date().toISOString();
    const prevState =
      snapshot.sm2_states[currentCard.card_id] ?? createInitialSm2State(currentCard.card_id, reviewNow);
    const nextState = scheduleSm2Review(prevState, quality, reviewNow);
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
    void saveLocalProgress(nextSnapshot);
    recordFlashcardReview();
  }

  return (
    <section>
      <div class="card">
        <div class="controls" style="justify-content: space-between; align-items: center;">
          <select
            aria-label="Filter flashcards by module"
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter((e.target as HTMLSelectElement).value);
              setFlipped(false);
            }}
          >
            <option value="all">All Modules ({cards.length} cards)</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <div style="display: flex; flex-wrap: wrap; gap: 0.4rem;">
            {autoCardCount > 0 && (
              <span class="badge badge-pending">From Error Log: {autoCardCount}</span>
            )}
            <span class="badge badge-accent">Due Now: {dueQueue.length}</span>
            <span class="badge badge-ok">
              Reviewed: {Object.keys(snapshot.sm2_states).length} / {cards.length}
            </span>
          </div>
          {loadError && (
            <p style="margin:0.45rem 0 0; font-size:0.85rem; color:var(--err-text);">
              Unable to load shared flashcard bank ({loadError}). Showing your saved Mistake Vault auto-cards only.
            </p>
          )}
        </div>
      </div>

      {loading ? (
        <section class="card">
          <p style="margin: 0; color: var(--muted);">Loading bilingual SM-2 flashcard deck...</p>
        </section>
      ) : !currentCard ? (
        <section class="card">
          <h2 style="margin-top: 0;">All Due Cards Completed!</h2>
          <p style="margin: 0;">
            Every card in this filter is scheduled for future SM-2 spaced recall. Pick another module above or return tomorrow.
          </p>
        </section>
      ) : (
        <article class="card">
          <div style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.6rem;">
            <span class="badge badge-accent">{currentCard.module_id}</span>
            <span class="badge">{currentCard.topic_id}</span>
            {currentCard.is_time_sensitive && <span class="badge badge-pending">Time-Sensitive</span>}
            <a class="badge" href={`/lessons/${currentCard.lesson_id}/`}>
              Source Lesson &rarr;
            </a>
          </div>

          <h2 style="margin: 0.25rem 0;">{currentCard.front.en}</h2>
          <p lang="ml" style="margin: 0 0 1rem; color: var(--muted); font-size: 1.05rem;">
            {currentCard.front.ml}
          </p>

          {!flipped ? (
            <button type="button" class="btn btn-primary" onClick={() => setFlipped(true)}>
              Show Answer / ഉത്തരം കാണിക്കുക
            </button>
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
                <button type="button" class="btn" onClick={() => handleRate(1)}>
                  Again (1d)
                </button>
                <button type="button" class="btn" onClick={() => handleRate(3)}>
                  Hard (SM-2)
                </button>
                <button type="button" class="btn btn-primary" onClick={() => handleRate(4)}>
                  Good (SM-2)
                </button>
                <button type="button" class="btn" onClick={() => handleRate(5)}>
                  Easy (SM-2)
                </button>
              </div>
            </div>
          )}
        </article>
      )}
    </section>
  );
}
