// The grammar quiz and the Japanese test: the same screen with different questions.
import { mixedAnswer } from './answer-controls.js';
import { inStudyOrder, loadCategories } from './categories.js';
import { openDeck, readSize, sizeSelect } from './deck.js';
import { el, field, ja } from './dom.js';
import { guard } from './errors.js';
import { playRound } from './quiz-round.js';
import { markSentence, practiceQuestions, solvedSentence } from './sentence-quiz-logic.js';
import { loadEntries, loadMeta, loadStats, saveMeta } from './store.js';

function prompt({ type, instruction, question, hint, english }) {
  if (type === 'order') return [el('div', { class: 'muted' }, 'Put the words in order'), el('div', { class: 'big-word' }, english)];
  const sentence = el('div', { class: 'big-word', lang: 'ja' }, question);
  if (type === 'write') return [el('div', { class: 'muted' }, 'Type the missing word, in romaji or kana'), sentence, el('div', {}, `＿ = ${hint}`)];
  return [el('div', { class: 'muted' }, instruction), sentence, el('div', {}, english)];
}

const solution = (question) => [el('div', {}, ja(solvedSentence(question))), el('div', {}, question.english),
  el('div', { class: 'muted' }, question.title)];

async function startRound(screen, questions, deckName, size, leave) {
  const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
  const byKey = new Map(questions.map((question) => [question.key, question]));
  const weak = new Set([...byKey.keys()].filter((key) => stats.get(key)?.streak === 0));
  const { chosen, markSeen } = await openDeck(deckName, [...byKey.keys()], weak, readSize(size, byKey.size));

  playRound(screen, {
    length: chosen.length,
    stats,
    next: () => byKey.get(chosen.shift()),
    control: mixedAnswer(),
    prompt,
    mark: markSentence,
    solution,
    // Japanese word order is flexible, so a sentence can be right without matching ours.
    canOverrule: true,
    onAnswered: ({ key }) => markSeen(key),
    again: () => startRound(screen, questions, deckName, size, leave),
    leave,
  });
}

function sentenceQuiz({ deckName, kinds, settingsName, intro, canChoosePart }) {
  return async (box, screen, leave) => {
    const [entries, saved, categories] = await Promise.all([loadEntries(), loadMeta(settingsName, {}), loadCategories()]);
    // `part` is a grammar step, the id of one note, or empty for everything.
    const settings = { size: '10', part: '', ...saved };
    const all = practiceQuestions(entries, kinds);
    const steps = inStudyOrder(categories.grammar, all.map(({ topic }) => topic));
    const isInPart = ({ noteId, topic }) => [noteId, topic].includes(settings.part);
    if (!all.some(isInPart)) settings.part = '';
    const selected = () => all.filter((question) => !settings.part || isInPart(question));
    const stepOptions = (step) => {
      const titles = new Map(all.filter(({ topic }) => topic === step).map(({ noteId, title }) => [noteId, title]));
      return el('optgroup', { label: step }, el('option', { value: step }, `Whole step ${step}`),
        [...titles].map(([id, title]) => el('option', { value: id }, title)));
    };

    const count = el('p', { class: 'muted' });
    const start = el('button', { class: 'primary wide', type: 'button', onclick: guard('Starting the quiz', async () => {
      await saveMeta(settingsName, settings);
      await startRound(screen, selected(), deckName, settings.size, leave);
    }) }, 'Start');
    const part = canChoosePart && el('select', { onchange: (event) => { settings.part = event.target.value; refresh(); } },
      el('option', { value: '' }, 'All my grammar'), steps.map(stepOptions));
    if (part) part.value = settings.part;

    function refresh() {
      const total = selected().length;
      count.textContent = total ? `${readSize(settings.size, total)} random questions out of ${total}.`
        : 'No questions yet. Claude writes them at the next “nihongo update”.';
      start.disabled = !total;
    }
    refresh();

    box.replaceChildren(
      start, count,
      field('How many', sizeSelect(settings.size, (event) => { settings.size = event.target.value; refresh(); })),
      part ? field('Step or note', part) : '',
      el('p', { class: 'muted' }, intro),
    );
  };
}

export const renderGrammarQuiz = sentenceQuiz({ deckName: 'grammar', kinds: ['grammar'], settingsName: 'grammarQuizSettings',
  intro: 'Questions about your grammar notes.', canChoosePart: true });
export const renderJapaneseTest = sentenceQuiz({ deckName: 'test', kinds: ['word', 'grammar'], settingsName: 'testSettings',
  intro: 'Whole sentences with your words and grammar mixed: missing words, particles, forms and word order.', canChoosePart: false });
