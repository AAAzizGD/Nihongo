// Marking of typed meanings and typed Japanese, shared by the word and kanji quizzes. No screen code.
import { KANJI_SETS } from './kanji-list.js';
import { hasKanji, isKana, matchesRomaji, normaliseRomaji, scriptOf, stripPunctuation, toHiragana, toKana } from './romaji.js';

const TYPO_MIN_LENGTH = 5;
// Words with more than one everyday reading; any of them counts.
const READINGS = { 四: ['よん', 'し'], 七: ['なな', 'しち'], 九: ['きゅう', 'く'], 日本: ['にほん', 'にっぽん'], 明日: ['あした', 'あす'] };

const tidy = (text) => text.toLowerCase().normalize('NFKC').replace(/[’'".!?]/g, '').replace(/[-\s]+/g, ' ').trim();
const splitText = (text) => text.replace(/\([^)]*\)/g, ' ').split(/[,;/]/).map(tidy).filter(Boolean);

/** "to see, to look (at)" -> ["see", "look"]. Commas, semicolons and slashes separate meanings. */
export const splitMeanings = (text) => splitText(text).map((part) => part.replace(/^(to|a|an|the) /, ''));

/** Compares "a" and "to" as well: "a little" is not "little", and "to watch" is not "watch". */
export function shareMeaning(first, second) {
  const others = splitText(second);
  return splitText(first).some((part) => others.includes(part));
}

const kanjiMeanings = new Set(KANJI_SETS.flatMap(({ kanji }) => kanji)
  .flatMap(({ meaning, words }) => [meaning, ...words.map((word) => word.meaning)]).flatMap(splitMeanings));

/** True if one letter was added, left out or changed. */
function isOneLetterOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  const [restA, restB] = [a.slice(start), b.slice(start)];
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
}

/** `deckWords` (with a `meaning`) helps to tell a typing slip from another word: month is not a misspelt mouth. */
export function markMeaning(typed, meaning, deckWords = []) {
  if (!typed.trim()) return { result: 'retry', hint: 'Type an answer first.' };
  const wanted = splitMeanings(meaning);
  const answers = splitMeanings(typed);
  if (answers.some((answer) => wanted.includes(answer))) return { result: 'right', hint: '' };
  const isOtherWord = (answer) => kanjiMeanings.has(answer) || deckWords.some((word) => splitMeanings(word.meaning).includes(answer));
  const hasTypo = answers.some((answer) => !isOtherWord(answer) && wanted.some((word) =>
    Math.min(answer.length, word.length) >= TYPO_MIN_LENGTH && isOneLetterOff(answer, word)));
  return hasTypo ? { result: 'right', hint: 'Check the spelling.' } : { result: 'wrong', hint: '' };
}

/** `word` is { kana, romaji, kanji }. Romaji, hiragana and katakana all count. */
export function matchesReading(typed, word) {
  const answer = stripPunctuation(typed.normalize('NFKC'));
  const readings = [word.kana, ...(READINGS[word.kanji] ?? [])];
  if (isKana(answer)) return readings.some((kana) => toHiragana(answer) === toHiragana(kana));
  // The romaji can differ from the kana: こんにちは is said "konnichiwa".
  return readings.some((kana) => matchesRomaji(answer, kana)) || (word.romaji !== ''
    && (normaliseRomaji(answer) === normaliseRomaji(word.romaji) || matchesRomaji(answer, toKana(word.romaji, scriptOf(word.kana)))));
}

export function markReading(typed, word) {
  if (!typed.trim()) return { result: 'retry', hint: 'Type an answer first.' };
  if (hasKanji(typed)) return { result: 'retry', hint: 'That is kanji. Type how it is read, in kana or romaji.' };
  return { result: matchesReading(typed, word) ? 'right' : 'wrong', hint: '' };
}
