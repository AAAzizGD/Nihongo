// Grammar quiz: uses the practice questions Claude adds to each note at an update.
import { tappedAnswer } from './answer-controls.js';
import { openDeck, readSize, sizeSelect } from './deck.js';
import { el, field, ja } from './dom.js';
import { grammarView } from './entries.js';
import { guard } from './errors.js';
import { playRound } from './quiz-round.js';
import { loadEntries, loadMeta, loadStats, saveMeta } from './store.js';

const sentenceOf = ({ type, words, question }) => (type === 'order' ? words.join(' ') : question);

export function grammarQuestions(entries) {
  return entries.filter((entry) => entry.kind === 'grammar' && !entry.deletedAt).flatMap((entry) => {
    const { title, done } = grammarView(entry);
    return (done?.practice ?? []).map((item) =>
      ({ ...item, noteId: entry.id, title, key: `grammar:${entry.id}:${item.instruction ?? ''}:${sentenceOf(item)}:${item.english}` }));
  });
}

export function markGrammar(question, answer) {
  if (!answer) return { result: 'retry', hint: 'Tap the words to build the sentence.' };
  const isRight = question.type === 'order'
    ? [question.words.join(' '), ...(question.alsoRight ?? [])].includes(answer)
    : answer === question.answer;
  return { result: isRight ? 'right' : 'wrong', hint: '' };
}

function solution(question) {
  const isGap = question.type === 'choice' && question.question.includes('＿');
  const answer = question.type === 'order' ? question.words.join(' ')
    : isGap ? question.question.replace('＿', question.answer) : question.answer;
  return [el('div', {}, ja(answer)), el('div', {}, question.english), el('div', { class: 'muted' }, question.title)];
}

async function startRound(screen, questions, settings, leave) {
  const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
  const weak = new Set(questions.filter(({ key }) => stats.get(key)?.streak === 0).map(({ key }) => key));
  const { chosen, markSeen } = await openDeck('grammar', questions.map(({ key }) => key), weak, readSize(settings.size, questions.length));
  const byKey = new Map(questions.map((question) => [question.key, question]));

  playRound(screen, {
    length: chosen.length,
    stats,
    next: () => byKey.get(chosen.shift()),
    control: tappedAnswer(),
    prompt: (question) => (question.type === 'order'
      ? [el('div', { class: 'muted' }, 'Put the words in order'), el('div', { class: 'big-word' }, question.english)]
      : [el('div', { class: 'muted' }, question.instruction), el('div', { class: 'big-word', lang: 'ja' }, question.question), el('div', {}, question.english)]),
    mark: markGrammar,
    solution,
    // Japanese word order is flexible, so a sentence can be right without matching ours.
    canOverrule: true,
    onAnswered: ({ key }) => markSeen(key),
    again: () => startRound(screen, questions, settings, leave),
    leave,
  });
}

export async function renderGrammarQuiz(box, screen, leave) {
  const [entries, saved] = await Promise.all([loadEntries(), loadMeta('grammarQuizSettings', {})]);
  const settings = { size: '10', noteId: '', ...saved };
  const all = grammarQuestions(entries);
  const titles = new Map(all.map(({ noteId, title }) => [noteId, title]));
  if (!titles.has(settings.noteId)) settings.noteId = '';
  const selected = () => all.filter(({ noteId }) => !settings.noteId || noteId === settings.noteId);

  const count = el('p', { class: 'muted' });
  const start = el('button', { class: 'primary wide', type: 'button', onclick: guard('Starting the quiz', async () => {
    await saveMeta('grammarQuizSettings', settings);
    await startRound(screen, selected(), settings, leave);
  }) }, 'Start');
  const note = el('select', { onchange: (event) => { settings.noteId = event.target.value; refresh(); } },
    el('option', { value: '' }, 'All my grammar'), [...titles].map(([id, title]) => el('option', { value: id }, title)));
  note.value = settings.noteId;

  function refresh() {
    const total = selected().length;
    count.textContent = total ? `${readSize(settings.size, total)} random questions out of ${total}.`
      : 'No questions yet. They are added to your grammar notes at the next “nihongo update”.';
    start.disabled = !total;
  }
  refresh();

  box.replaceChildren(
    start, count,
    field('How many', sizeSelect(settings.size, (event) => { settings.size = event.target.value; refresh(); })),
    field('Grammar', note),
  );
}
