// Quiz rules: which questions exist, which comes next, and whether an answer is right. No screen code.
import { SOUNDS } from './kana-table.js';
import { hasKanji, isKana, matchesRomaji, normaliseRomaji, scriptOf, toHiragana, toKana, toRomaji } from './romaji.js';

export const ROUND_LENGTH = 20;
const REST_BEFORE_REPEAT = 3;
// Chance of being asked, by number of right answers in a row (0 = last answer was wrong).
const WEIGHT_BY_STREAK = [8, 4, 3, 2, 1, 0.5];
const WEIGHT_NEW = 4;

export const DEFAULT_SETTINGS = {
  level: 'sounds',
  direction: 'mix',
  hiragana: true,
  katakana: true,
  groups: ['basic'],
  useStarterWords: true,
  useMyWords: true,
  kanaInput: 'keyboard',
};

function soundItems(settings) {
  const items = [];
  for (const sound of SOUNDS.filter(({ group }) => settings.groups.includes(group))) {
    for (const script of ['hiragana', 'katakana']) {
      if (settings[script] && sound[script]) {
        items.push({ level: 'sounds', kana: sound[script], script, romaji: sound.romaji, meaning: '' });
      }
    }
  }
  return items;
}

function wordItems(settings, starterWords, myWords) {
  const words = [...(settings.useMyWords ? myWords : []), ...(settings.useStarterWords ? starterWords : [])];
  const byKana = new Map();
  for (const { kana, romaji, meaning } of words) {
    const shownRomaji = romaji || toRomaji(kana);
    if (!isKana(kana) || !shownRomaji || byKana.has(kana) || !settings[scriptOf(kana)]) continue;
    byKana.set(kana, { level: 'words', kana, script: scriptOf(kana), romaji: shownRomaji, meaning });
  }
  return [...byKana.values()];
}

/** Every question the current settings allow. */
export function buildQuestions(settings, starterWords, myWords) {
  const items = settings.level === 'sounds' ? soundItems(settings) : wordItems(settings, starterWords, myWords);
  const directions = settings.direction === 'mix' ? ['toRomaji', 'toKana'] : [settings.direction];
  return items.flatMap((item) => directions.map((direction) =>
    ({ ...item, direction, key: `${direction}:${item.kana}` })));
}

/** Picks the next question; ones answered wrong come up more often. `recentKana` holds the latest kana asked. */
export function pickQuestion(questions, statsByKey, recentKana, random = Math.random) {
  const resting = new Set(recentKana.slice(-REST_BEFORE_REPEAT));
  const rested = questions.filter(({ kana }) => !resting.has(kana));
  const candidates = rested.length ? rested : questions;
  const weights = candidates.map(({ key }) => {
    const stat = statsByKey.get(key);
    return stat ? WEIGHT_BY_STREAK[Math.min(stat.streak, WEIGHT_BY_STREAK.length - 1)] : WEIGHT_NEW;
  });
  let point = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const index = weights.findIndex((weight) => (point -= weight) < 0);
  return candidates[index === -1 ? candidates.length - 1 : index];
}

/** The new statistics record after one answer. `madeAt` is only for practice sentences: when Claude wrote this one, to count its repeats. */
export function updateStat(stat, key, isRight, now, madeAt) {
  const old = stat ?? { right: 0, wrong: 0, streak: 0 };
  return {
    key,
    right: old.right + (isRight ? 1 : 0),
    wrong: old.wrong + (isRight ? 0 : 1),
    streak: isRight ? old.streak + 1 : 0,
    lastSeen: now,
    ...(madeAt && { madeAt, times: stat?.madeAt === madeAt ? stat.times + 1 : 1 }),
  };
}

function markRomaji(question, typed) {
  if (/[^\u0000-\u024f’‘ー]/.test(typed.normalize('NFKC'))) return { result: 'retry', hint: 'Answer this one in romaji (a, b, c).' };
  // こんにちは is said "konnichiwa", so a word may also be answered the way it sounds.
  const isRight = matchesRomaji(typed, question.kana)
    || normaliseRomaji(typed) === normaliseRomaji(question.romaji)
    || (question.level === 'words' && matchesRomaji(typed, toKana(question.romaji, question.script)));
  return { result: isRight ? 'right' : 'wrong', hint: '' };
}

function markKana(question, typed) {
  const answer = typed.normalize('NFKC').replace(/\s/g, '');
  if (hasKanji(answer)) return { result: 'retry', hint: 'That is kanji. Keep the answer in kana.' };
  if (!isKana(answer)) return { result: 'retry', hint: `Answer this one in ${question.script}.` };

  // Some sounds share a spelling (じ/ぢ = ji, ヲ/ウォ = wo), so any kana shown as that romaji counts.
  const isRight = answer === question.kana || (question.level === 'sounds'
    && SOUNDS.some((sound) => sound.romaji === question.romaji && sound[question.script] === answer));
  if (isRight) return { result: 'right', hint: '' };
  const rightSoundWrongScript = toHiragana(answer) === toHiragana(question.kana);
  return { result: 'wrong', hint: rightSoundWrongScript ? `Right sound, but it should be ${question.script}.` : '' };
}

/** result: 'right', 'wrong', or 'retry' when the answer is in the wrong form and should not be counted. */
export function markAnswer(question, typed) {
  if (!typed.trim()) return { result: 'retry', hint: 'Type an answer first.' };
  return question.direction === 'toRomaji' ? markRomaji(question, typed) : markKana(question, typed);
}
