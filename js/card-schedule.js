// When a flip card comes back, decided by the Hard / Medium / Easy buttons. No screen code.
// A card's record is a normal statistics record plus: rating, days (not rounded) and dueOn (local date, YYYY-MM-DD).
import { updateStat } from './quiz-logic.js';
import { shuffle } from './shuffle.js';
import { wordKeys } from './word-quiz-logic.js';

export const DEFAULT_SCHEDULE = { hardDays: 1, mediumDays: 1, mediumGrowth: 1.3, easyDays: 4, easyGrowth: 2.5 };
const LONGEST_DAYS = 365;

/** Each direction is learned separately. `front` is 'japanese' or 'meaning'. */
export const cardKey = (id, front) => `card:${front}:${id}`;

const localDate = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part) => String(part).padStart(2, '0')).join('-');

/** Days until the card returns. The wait only grows while the user keeps choosing Medium or Easy. */
export function nextDays(card, rating, schedule, now) {
  const start = schedule[`${rating}Days`];
  const startsAgain = !card?.days || rating === 'hard' || card.rating === 'hard' || (rating === 'medium' && card.rating === 'easy');
  if (startsAgain) return start;
  // Looking at a card before its day proves little, so the wait does not grow then.
  const growth = card.dueOn > localDate(now) ? 1 : schedule[`${rating}Growth`];
  return Math.min(LONGEST_DAYS, Math.max(start, card.days * growth));
}

export function rateCard(card, key, rating, schedule, now) {
  const days = nextDays(card, rating, schedule, now);
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Math.round(days));
  return { ...updateStat(card, key, rating !== 'hard', now.toISOString()), rating, days, dueOn: localDate(due) };
}

/** Splits words into cards due today, never rated, and not due yet (soonest first). */
export function sortCards(entries, front, stats, now, random = Math.random) {
  const today = localDate(now);
  const groups = { due: [], fresh: [], later: [] };
  for (const entry of shuffle(entries, random)) {
    const card = stats.get(cardKey(entry.id, front));
    const quiz = stats.get(wordKeys(entry.id)[front === 'japanese' ? 0 : 1]);
    const wasWrongInQuiz = quiz?.streak === 0 && (!card || quiz.lastSeen > card.lastSeen);
    if (wasWrongInQuiz || card?.dueOn <= today) groups.due.push(entry);
    else if (!card) groups.fresh.push(entry);
    else groups.later.push(entry);
  }
  const dueOn = (entry) => stats.get(cardKey(entry.id, front)).dueOn;
  groups.later.sort((a, b) => dueOn(a).localeCompare(dueOn(b)));
  return groups;
}
