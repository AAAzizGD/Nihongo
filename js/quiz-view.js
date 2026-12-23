// Quiz tab: settings, the quiz itself, and the round summary.
import { el, field, ja, tick } from './dom.js';
import { wordView } from './entries.js';
import { guard, guardSubmit } from './errors.js';
import { makeKanaPad } from './kana-pad.js';
import { GROUPS } from './kana-table.js';
import { offlineStatus } from './offline.js';
import { DEFAULT_SETTINGS, ROUND_LENGTH, buildQuestions, markAnswer, pickQuestion, updateStat } from './quiz-logic.js';
import { STARTER_WORDS } from './starter-words.js';
import { loadEntries, loadMeta, loadStats, saveMeta, saveStat } from './store.js';

const NEXT_AFTER_RIGHT_MS = 900;
// A double tap on Check must not skip past the correct answer.
const IGNORE_NEXT_MS = 400;

async function loadMyWords() {
  const entries = await loadEntries();
  return entries.filter((entry) => entry.kind === 'word' && !entry.deletedAt).map(wordView);
}

export async function renderQuiz(screen) {
  const [savedSettings, myWords] = await Promise.all([loadMeta('quizSettings', {}), loadMyWords()]);
  const settings = { ...DEFAULT_SETTINGS, ...savedSettings };

  const select = (name, options) => el('select', {
    onchange: (event) => { settings[name] = event.target.value; refresh(); },
  }, Object.entries(options).map(([value, label]) => {
    const option = el('option', { value }, label);
    option.selected = settings[name] === value;
    return option;
  }));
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
  const start = el('button', { class: 'primary', type: 'button' }, 'Start');
  start.style.width = '100%';

  function refresh() {
    groups.hidden = settings.level !== 'sounds';
    words.hidden = settings.level !== 'words';
    const total = buildQuestions(settings, STARTER_WORDS, myWords).length;
    count.textContent = total ? `${total} questions in this selection.` : 'Nothing selected. Tick at least one box in each part.';
    start.disabled = !total;
  }
  refresh();

  start.addEventListener('click', guard('Starting the quiz', async () => {
    await saveMeta('quizSettings', settings);
    const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
    playRound(screen, settings, buildQuestions(settings, STARTER_WORDS, myWords), stats);
  }));

  screen.replaceChildren(
    el('h1', {}, 'Kana quiz'),
    start, count, offlineStatus,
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

function playRound(screen, settings, questions, stats) {
  const recent = [];
  const missed = new Map();
  let asked = 0;
  let right = 0;
  let question = null;
  let answered = false;
  let answeredAt = 0;
  let nextTimer = 0;

  const progress = el('span', { class: 'muted' });
  const questionBox = el('div', { class: 'question' });
  const input = el('input', { type: 'text', class: 'answer', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off',
    spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your answer' });
  const feedback = el('div', { class: 'feedback', role: 'status' });
  // Without preventDefault the tap takes the focus and the phone keyboard closes after every answer.
  const submit = el('button', { class: 'primary', type: 'submit', onpointerdown: (event) => event.preventDefault() }, 'Check');
  submit.style.width = '100%';
  const padBox = el('div');

  function ask() {
    clearTimeout(nextTimer);
    if (asked === ROUND_LENGTH) { finish(); return; }
    asked += 1;
    answered = false;
    question = pickQuestion(questions, stats, recent);
    recent.push(question.kana);

    const toKana = question.direction === 'toKana';
    const usePad = toKana && settings.kanaInput === 'pad';
    progress.textContent = `${asked} of ${ROUND_LENGTH} · ${right} right`;
    questionBox.replaceChildren(
      el('div', { class: 'prompt', lang: toKana ? 'en' : 'ja' }, toKana ? question.romaji : question.kana),
      question.meaning && toKana ? el('div', {}, question.meaning) : '',
      el('div', { class: 'muted' }, toKana ? `Type it in ${question.script}` : 'Type it in romaji'),
    );
    input.value = '';
    input.lang = toKana ? 'ja' : 'en';
    input.inputMode = usePad ? 'none' : 'text';
    padBox.replaceChildren(usePad ? makeKanaPad(input, question.script) : '');
    feedback.replaceChildren();
    submit.textContent = 'Check';
    input.focus();
  }

  async function check() {
    const { result, hint } = markAnswer(question, input.value);
    if (result === 'retry') { feedback.replaceChildren(hint); return; }

    answered = true;
    answeredAt = Date.now();
    submit.textContent = 'Next';
    const isRight = result === 'right';
    if (isRight) right += 1; else missed.set(question.kana, question);
    progress.textContent = `${asked} of ${ROUND_LENGTH} · ${right} right`;
    feedback.replaceChildren(
      el('div', { class: isRight ? 'good' : 'bad' }, isRight ? '✓ Right' : '✗ Not right'),
      el('div', {}, ja(question.kana), ` = ${question.romaji}`, question.meaning ? ` (${question.meaning})` : ''),
      hint ? el('div', { class: 'muted' }, hint) : '',
    );
    if (isRight) nextTimer = setTimeout(() => { if (screen.contains(input)) ask(); }, NEXT_AFTER_RIGHT_MS);

    const stat = updateStat(stats.get(question.key), question.key, isRight, new Date().toISOString());
    stats.set(question.key, stat);
    await saveStat(stat);
  }

  const goBack = guard('Opening the quiz settings', () => { clearTimeout(nextTimer); return renderQuiz(screen); });

  function finish() {
    screen.replaceChildren(
      el('h1', {}, `${right} of ${ROUND_LENGTH} right`),
      missed.size ? el('h2', {}, 'Practise these') : el('p', {}, 'No mistakes this round.'),
      el('table', {}, [...missed.values()].map((item) =>
        el('tr', {}, el('td', {}, ja(item.kana)), el('td', {}, item.romaji), el('td', {}, item.meaning)))),
      missed.size ? el('p', { class: 'muted' }, 'They will come up more often from now on.') : '',
      el('div', { class: 'row' },
        el('button', { onclick: goBack }, 'Settings'),
        el('button', { class: 'primary', onclick: () => playRound(screen, settings, questions, stats) }, 'Another round')),
    );
  }

  screen.replaceChildren(
    el('div', { class: 'quiz-top' }, progress, el('button', { type: 'button', onclick: goBack }, 'Stop')),
    questionBox,
    el('form', { onsubmit: guardSubmit('Checking the answer', async () => {
      if (!answered) await check();
      else if (Date.now() - answeredAt > IGNORE_NEXT_MS) ask();
    }) }, input, feedback, submit),
    padBox,
  );
  ask();
}
