import type { BilingualText, LessonDocument } from "./types.ts";

export type Sm2Quality = 0 | 1 | 2 | 3 | 4 | 5;

export interface Sm2CardState {
  card_id: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  due_at: string;
  last_reviewed_at?: string;
  last_quality?: Sm2Quality;
}

export interface Flashcard {
  card_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  front: BilingualText;
  back: BilingualText;
  citation_ids: string[];
  is_time_sensitive?: boolean;
}

function addDaysIso(isoTimestamp: string, days: number): string {
  const baseMs = Date.parse(isoTimestamp);
  const safeBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
  return new Date(safeBase + days * 86_400_000).toISOString();
}

export function createInitialSm2State(
  cardId: string,
  nowIso: string = new Date().toISOString(),
): Sm2CardState {
  return {
    card_id: cardId,
    ease_factor: 2.5,
    interval_days: 0,
    repetitions: 0,
    due_at: nowIso,
  };
}

/**
 * Computes the next SuperMemo-2 spaced repetition state for a flashcard review.
 * Quality scale: 0..2 = lapse/relearn (reset reps, interval = 1 day), 3 = hard, 4 = good, 5 = easy.
 */
export function scheduleSm2Review(
  prev: Sm2CardState,
  quality: Sm2Quality,
  nowIso: string = new Date().toISOString(),
): Sm2CardState {
  const q = quality;
  const rawEase = prev.ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const nextEase = Math.round(Math.max(1.3, rawEase) * 10000) / 10000;

  let nextReps: number;
  let nextInterval: number;

  if (q < 3) {
    nextReps = 0;
    nextInterval = 1;
  } else {
    nextReps = prev.repetitions + 1;
    if (nextReps === 1) {
      // Differentiate first-review intervals while keeping classic SM-2 Good(4) = 1 day
      nextInterval = q === 5 ? 4 : q === 3 ? 0.5 : 1;
    } else if (nextReps === 2) {
      nextInterval = q === 3 ? 3 : q === 5 ? 8 : 6;
    } else {
      nextInterval = Math.max(1, Math.round(prev.interval_days * nextEase));
    }
  }

  return {
    card_id: prev.card_id,
    ease_factor: nextEase,
    interval_days: nextInterval,
    repetitions: nextReps,
    due_at: addDaysIso(nowIso, nextInterval),
    last_reviewed_at: nowIso,
    last_quality: q,
  };
}

/**
 * Filters and sorts flashcards whose SM-2 `due_at` is at or before `nowIso` (or unseen).
 */
export function getDueFlashcards(
  cards: Flashcard[],
  states: Record<string, Sm2CardState>,
  nowIso: string = new Date().toISOString(),
): Flashcard[] {
  const nowMs = Date.parse(nowIso);
  return cards
    .filter((card) => {
      const st = states[card.card_id];
      if (!st) return true;
      return Date.parse(st.due_at) <= nowMs;
    })
    .sort((a, b) => {
      const dueA = states[a.card_id]?.due_at ?? "";
      const dueB = states[b.card_id]?.due_at ?? "";
      return dueA.localeCompare(dueB) || a.card_id.localeCompare(b.card_id);
    });
}

/**
 * Generates bilingual cited flashcards from each lesson's verified Key Facts table rows.
 */
export function generateFlashcardsFromLessons(lessons: LessonDocument[]): Flashcard[] {
  const cards: Flashcard[] = [];
  const seen = new Set<string>();
  const sorted = [...lessons].sort(
    (a, b) => a.module_id.localeCompare(b.module_id) || a.lesson_id.localeCompare(b.lesson_id),
  );
  for (const lesson of sorted) {
    for (const row of lesson.key_facts_table) {
      const cardId = `card-${row.fact_id}`;
      if (seen.has(cardId)) continue;
      seen.add(cardId);
      cards.push({
        card_id: cardId,
        lesson_id: lesson.lesson_id,
        module_id: lesson.module_id,
        topic_id: lesson.topic_id,
        front: row.label,
        back: row.detail,
        citation_ids: row.citation_ids,
        ...(row.is_time_sensitive || lesson.expiry?.is_time_sensitive
          ? { is_time_sensitive: true }
          : {}),
      });
    }
  }
  return cards;
}
