// Kana quiz: settings and questions.
import { typedAnswer } from './answer-controls.js';
import { el, field, ja, tick } from './dom.js';
import { wordView } from './entries.js';
import { guard } from './errors.js';
import { GROUPS } from './kana-table.js';
import { DEFAULT_SETTINGS, ROUND_LENGTH, buildQuestions, markAnswer, pickQuestion } from './quiz-logic.js';
import { playRound } from './quiz-round.js';
import { STARTER_WORDS } from './starter-words.js';
import { loadEntries, loadMeta, loadStats, saveMeta } from './store.js';

async function loadMyWords() {
  const entries = await loadEntries();
  return entries.filter((entry) => entry.kind === 'word' && !entry.deletedAt).map(wordView);
}

function startRound(screen, settings, questions, stats, leave) {
  const recent = [];
  const isToKana = ({ direction }) => direction === 'toKana';
  playRound(screen, {
    length: ROUND_LENGTH,
    // A single sound has no translation to read.
    isQuick: settings.level === 'sounds',
    stats,
    next() {
      const question = pickQuestion(questions, stats, recent);
      recent.push(question.kana);
      return question;
    },
    control: typedAnswer({
      language: (question) => (isToKana(question) ? 'ja' : 'en'),
      padScript: (question) => (isToKana(question) && settings.kanaInput === 'pad' ? question.script : null),
    }),
    prompt: (question) => [
      el('div', { class: 'prompt', lang: isToKana(question) ? 'en' : 'ja' }, isToKana(question) ? question.romaji : question.kana),
      question.meaning && isToKana(question) ? el('div', {}, question.meaning) : '',
      el('div', { class: 'muted' }, isToKana(question) ? `Type it in ${question.script}` : 'Type it in romaji'),
    ],
    mark: markAnswer,
    solution: (question) => [el('div', {}, ja(question.kana), ` = ${question.romaji}`, question.meaning ? ` (${question.meaning})` : '')],
    again: () => startRound(screen, settings, questions, stats, leave),
    leave,
  });
}

/** Fills `box` with the settings; the round itself takes over the whole `screen`. */
export async function renderKanaQuiz(box, screen, leave) {
  const [savedSettings, myWords] = await Promise.all([loadMeta('quizSettings', {}), loadMyWords()]);
  const settings = { ...DEFAULT_SETTINGS, ...savedSettings };

  const select = (name, options) => {
    const node = el('select', { onchange: (event) => { settings[name] = event.target.value; refresh(); } },
      Object.entries(options).map(([value, label]) => el('option', { value }, label)));
    node.value = settings[name];
    return node;
  };
  const setting = (name, label) => tick(label, el('input', {
    type: 'checkbox', checked: settings[name], onchange: (event) => { settings[name] = event.target.checked; refresh(); },
  }));
  const groupTick = ({ id, label }) => tick(label, el('input', {
    type: 'checkbox', checked: settings.groups.includes(id),
    onchange: (event) => {
      settings.groups = event.target.checked ? [...settings.groups, id] : settings.groups.filter((group) => group !== id);
      refresh();
    },
  }));

  const groups = el('fieldset', {}, el('legend', {}, 'Sounds'), GROUPS.map(groupTick));
  const words = el('fieldset', {}, el('legend', {}, 'Words'),
    setting('useStarterWords', 'Beginner words'), setting('useMyWords', `My words (${myWords.length})`));
  const count = el('p', { class: 'muted' });
  const start = el('button', { class: 'primary wide', type: 'button', onclick: guard('Starting the quiz', async () => {
    await saveMeta('quizSettings', settings);
    const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
    startRound(screen, settings, buildQuestions(settings, STARTER_WORDS, myWords), stats, leave);
  }) }, 'Start');

  function refresh() {
    groups.hidden = settings.level !== 'sounds';
    words.hidden = settings.level !== 'words';
    const total = buildQuestions(settings, STARTER_WORDS, myWords).length;
    count.textContent = total ? `${total} questions in this selection.` : 'Nothing selected. Tick at least one box in each part.';
    start.disabled = !total;
  }
  refresh();

  box.replaceChildren(
    start, count,
    field('Practise', select('level', { sounds: 'Single sounds', words: 'Whole words' })),
    field('Question type', select('direction', {
      mix: 'Mixed', toRomaji: 'See kana, type romaji', toKana: 'See romaji, type kana',
    })),
    el('fieldset', {}, el('legend', {}, 'Script'), setting('hiragana', 'Hiragana'), setting('katakana', 'Katakana')),
    groups, words,
    field('Type kana with', select('kanaInput', { keyboard: 'My phone keyboard', pad: 'Kana buttons in the app' })),
    el('p', { class: 'muted' }, 'A QWERTY Japanese keyboard turns “kya” into きゃ for you. Use the 12-key kana keyboard or the kana buttons to really practise.'),
  );
}
