// Kanji tab: sets to study, kanji details, and the kanji quiz.
import { typedAnswer } from './answer-controls.js';
import { markMeaning, markReading } from './answer-marking.js';
import { openDeck, readSize, sizeSelect } from './deck.js';
import { el, field, ja, openDialog, showMessage } from './dom.js';
import { guard } from './errors.js';
import { KANJI_SETS } from './kanji-list.js';
import { playRound } from './quiz-round.js';
import { loadEntries, loadMeta, loadStats, saveMeta } from './store.js';
import { quizWords } from './word-quiz-logic.js';

const KNOWN_STREAK = 3;

const meaningQuestion = ({ kanji, meaning, readings }) =>
  ({ type: 'meaning', key: `kanji:${kanji}`, shown: kanji, meaning, readings });
const readingQuestion = ({ word, kana, meaning, romaji = '' }) =>
  ({ type: 'reading', key: `reading:${word}:${kana}`, shown: word, kanji: word, kana, meaning, romaji });

const setQuestions = (set) => {
  const all = set.kanji.flatMap((item) => [meaningQuestion(item), ...item.words.map(readingQuestion)]);
  return [...new Map(all.map((question) => [question.key, question])).values()];
};

const isKnown = (stats, { kanji }) => (stats.get(`kanji:${kanji}`)?.streak ?? 0) >= KNOWN_STREAK;

async function startQuiz(screen, questions, myWords, size, leave) {
  const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
  const weak = new Set(questions.filter(({ key }) => stats.get(key)?.streak === 0).map(({ key }) => key));
  const { chosen, markSeen } = await openDeck('kanji', questions.map(({ key }) => key), weak, readSize(size, questions.length));
  const byKey = new Map(questions.map((question) => [question.key, question]));
  playRound(screen, {
    length: chosen.length,
    stats,
    next: () => byKey.get(chosen.shift()),
    control: typedAnswer({ language: () => 'en' }),
    prompt: ({ type, shown }) => [
      el('div', { class: 'prompt', lang: 'ja' }, shown),
      el('div', { class: 'muted' }, type === 'meaning' ? 'Type the meaning in English' : 'Type how this word is read, in romaji or kana'),
    ],
    mark: (question, typed) => (question.type === 'meaning' ? markMeaning(typed, question.meaning, myWords) : markReading(typed, question)),
    solution: (question) => [el('div', {}, ja(question.type === 'meaning' ? question.shown : `${question.shown} ${question.kana}`), ` = ${question.meaning}`),
      question.readings ? el('div', { class: 'muted', lang: 'ja' }, question.readings) : ''],
    canOverrule: true,
    onAnswered: ({ key }) => markSeen(key),
    again: () => startQuiz(screen, questions, myWords, size, leave),
    leave,
  });
}

function openKanji({ kanji, meaning, readings, words }) {
  openDialog((close) => [
    el('div', { class: 'kanji-large', lang: 'ja' }, kanji),
    el('p', {}, el('strong', {}, meaning)),
    el('p', {}, ja(readings)),
    el('p', { class: 'muted' }, 'Katakana: reading used mostly in joined words. Hiragana: reading used mostly alone.'),
    el('table', {}, words.map(({ word, kana, meaning: wordMeaning }) =>
      el('tr', {}, el('td', {}, ja(word)), el('td', {}, ja(kana)), el('td', {}, wordMeaning)))),
    el('div', { class: 'row' }, el('button', { onclick: close }, 'Close')),
  ]);
}

export async function renderKanji(screen) {
  const [entries, statList, saved] = await Promise.all([loadEntries(), loadStats(), loadMeta('kanjiQuizSettings', {})]);
  const stats = new Map(statList.map((stat) => [stat.key, stat]));
  const settings = { size: '10', ...saved };
  const myWords = quizWords(entries);
  const myKanjiWords = myWords.filter(({ kanji }) => kanji)
    .map(({ kanji, kana, meaning, romaji }) => readingQuestion({ word: kanji, kana, meaning, romaji }));
  const leave = () => renderKanji(screen);

  const quizButton = (label, questions) => el('button', { type: 'button', class: 'primary', onclick: guard('Starting the quiz', async () => {
    await saveMeta('kanjiQuizSettings', settings);
    await startQuiz(screen, questions, myWords, settings.size, leave);
  }) }, label);

  const setBox = (set, index) => el('details', { class: 'kanji-set' },
    el('summary', {}, `${index + 1}. ${set.name}`, el('span', { class: 'tag' }, `${set.kanji.filter((item) => isKnown(stats, item)).length} of ${set.kanji.length} known`)),
    el('div', { class: 'kanji-grid' }, set.kanji.map((item) =>
      el('button', { type: 'button', lang: 'ja', class: isKnown(stats, item) ? 'known' : null, 'aria-label': `${item.kanji}, ${item.meaning}`, onclick: () => openKanji(item) }, item.kanji))),
    quizButton('Quiz this set', setQuestions(set)));

  const startedQuestions = KANJI_SETS.filter((set) => set.kanji.some(({ kanji }) => stats.has(`kanji:${kanji}`))).flatMap(setQuestions);
  const uniqueStarted = [...new Map(startedQuestions.map((question) => [question.key, question])).values()];

  screen.replaceChildren(
    el('h1', {}, 'Kanji'),
    field('Questions per quiz', sizeSelect(settings.size, (event) => { settings.size = event.target.value; })),
    el('div', { class: 'row' },
      uniqueStarted.length ? quizButton('Mix of started sets', uniqueStarted) : '',
      myKanjiWords.length ? quizButton(`My words (${myKanjiWords.length})`, myKanjiWords)
        : el('button', { type: 'button', onclick: () => showMessage('Your own words get kanji at the next update.') }, 'My words')),
    el('p', { class: 'muted' }, 'Open a set, tap each kanji to learn it, then quiz the set. A kanji is known after 3 right answers in a row.'),
    ...KANJI_SETS.map(setBox),
  );
}
