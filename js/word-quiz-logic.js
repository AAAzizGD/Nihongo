// Word meaning quiz rules: Japanese -> meaning and meaning -> Japanese. No screen code.
import { markMeaning, markReading, matchesReading, shareMeaning, splitMeanings } from './answer-marking.js';
import { wordView } from './entries.js';

export const wordKeys = (id) => [`meaning:${id}`, `japanese:${id}`];

/** Words that can be asked: a known reading and a meaning. The same word added twice is asked once. */
export function quizWords(entries) {
  const byWord = new Map();
  for (const entry of entries) {
    if (entry.kind !== 'word' || entry.deletedAt) continue;
    const { kana, kanji, romaji, meaning, category } = wordView(entry);
    const sameWord = `${kana}|${meaning}`;
    if (kana && splitMeanings(meaning).length && !byWord.has(sameWord)) {
      byWord.set(sameWord, { id: entry.id, kana, kanji, romaji, meaning, category });
    }
  }
  return [...byWord.values()];
}

export function makeWordQuestion(word, direction, random = Math.random) {
  const asked = direction === 'mix' ? (random() < 0.5 ? 'toMeaning' : 'toJapanese') : direction;
  return { word, direction: asked, key: wordKeys(word.id)[asked === 'toMeaning' ? 0 : 1] };
}

export function markWord({ word, direction }, typed, allWords) {
  if (direction === 'toMeaning') return markMeaning(typed, word.meaning, allWords);

  if (typed.trim() && typed.trim() === word.kanji) return { result: 'right', hint: '' };
  const marked = markReading(typed, word);
  if (marked.result !== 'wrong') return marked;
  // "a little" is both ちょっと and すこし, so another word from the deck with the same meaning also counts.
  const other = allWords.find((item) => matchesReading(typed, item) && shareMeaning(item.meaning, word.meaning));
  return other ? { result: 'right', hint: `${other.kana} is also right. This card is ${word.kana}.` } : marked;
}

/** Ids of words whose latest answer, in either direction, was wrong. */
export function weakWordIds(words, stats) {
  return new Set(words.filter(({ id }) => wordKeys(id).some((key) => stats.get(key)?.streak === 0)).map(({ id }) => id));
}
