// Word meaning quiz: settings and questions.
import { typedAnswer } from './answer-controls.js';
import { inStudyOrder, loadCategories } from './categories.js';
import { openDeck, readSize, sizeSelect } from './deck.js';
import { el, field, ja } from './dom.js';
import { guard } from './errors.js';
import { playRound } from './quiz-round.js';
import { loadEntries, loadMeta, loadStats, saveMeta } from './store.js';
import { makeWordQuestion, markWord, quizWords, weakWordIds } from './word-quiz-logic.js';

async function startRound(screen, words, allWords, settings, leave) {
  const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
  const { chosen, markSeen } = await openDeck('words', words.map(({ id }) => id), weakWordIds(words, stats), readSize(settings.size, words.length));
  const wordById = new Map(words.map((word) => [word.id, word]));
  const questions = chosen.map((id) => makeWordQuestion(wordById.get(id), settings.direction));

  playRound(screen, {
    length: questions.length,
    stats,
    next: () => questions.shift(),
    control: typedAnswer({ language: () => 'en' }),
    prompt: ({ word, direction }) => (direction === 'toMeaning'
      ? [el('div', { class: 'prompt', lang: 'ja' }, word.kana), word.kanji ? el('div', { class: 'big-word', lang: 'ja' }, word.kanji) : '',
        el('div', { class: 'muted' }, 'Type the meaning in English')]
      : [el('div', { class: 'prompt long' }, word.meaning), el('div', { class: 'muted' }, 'Type the Japanese, in romaji or kana')]),
    mark: (question, typed) => markWord(question, typed, allWords),
    solution: ({ word }) => [el('div', {}, ja(word.kanji ? `${word.kanji} ${word.kana}` : word.kana), ` (${word.romaji}) = ${word.meaning}`)],
    canOverrule: true,
    onAnswered: ({ word }) => markSeen(word.id),
    again: () => startRound(screen, words, allWords, settings, leave),
    leave,
  });
}

export async function renderWordQuiz(box, screen, leave) {
  const [entries, saved, names] = await Promise.all([loadEntries(), loadMeta('wordQuizSettings', {}), loadCategories()]);
  const settings = { direction: 'mix', size: '20', category: '', ...saved };
  const allWords = quizWords(entries);
  const categories = inStudyOrder(names.word, allWords.map(({ category }) => category));
  if (!categories.includes(settings.category)) settings.category = '';
  const chosenWords = () => allWords.filter(({ category }) => !settings.category || category === settings.category);

  const select = (name, options) => {
    const node = el('select', { onchange: (event) => { settings[name] = event.target.value; refresh(); } },
      options.map(([value, label]) => el('option', { value }, label)));
    node.value = settings[name];
    return node;
  };
  const count = el('p', { class: 'muted' });
  const start = el('button', { class: 'primary wide', type: 'button', onclick: guard('Starting the quiz', async () => {
    await saveMeta('wordQuizSettings', settings);
    await startRound(screen, chosenWords(), allWords, settings, leave);
  }) }, 'Start');

  function refresh() {
    const total = chosenWords().length;
    count.textContent = total ? `${readSize(settings.size, total)} random words out of ${total}.` : 'No words to ask yet. Add some on the Words tab.';
    start.disabled = !total;
  }
  refresh();

  box.replaceChildren(
    start, count,
    field('How many', sizeSelect(settings.size, (event) => { settings.size = event.target.value; refresh(); })),
    field('Question type', select('direction', [['mix', 'Mixed'], ['toMeaning', 'See Japanese, type the meaning'], ['toJapanese', 'See English, type the Japanese']])),
    field('Category', select('category', [['', 'All categories'], ...categories.map((name) => [name, name])])),
    el('p', { class: 'muted' }, 'Every word comes up once before any repeats, except words you got wrong, which return sooner.'),
  );
}
