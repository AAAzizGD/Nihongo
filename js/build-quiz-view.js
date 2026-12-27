// The Sentences quiz: English -> a whole Japanese sentence, and Japanese -> what it means.
import { typedAnswer } from './answer-controls.js';
import { BUILD, findParts, makeSentenceQuestion, markWholeSentence, sentenceQuestions, weakSentenceIds, wholeSentence } from './build-quiz-logic.js';
import { loadCategories } from './categories.js';
import { openDeck, readSize, sizeSelect } from './deck.js';
import { el, field, ja } from './dom.js';
import { guard } from './errors.js';
import { isInPart, partSelect } from './grammar-part.js';
import { playRound } from './quiz-round.js';
import { loadEntries, loadMeta, loadStats, saveMeta } from './store.js';

/** The English of each part in Japanese order: how to build the sentence without giving away the words. */
function orderHint({ parts }) {
  const place = el('div');
  const button = el('button', { type: 'button', onpointerdown: (event) => event.preventDefault(), onclick: () => {
    place.replaceChildren(el('div', { class: 'notice' }, parts.map(({ english }) => english).join('  →  ')));
  } }, 'Show the order');
  place.append(button);
  return place;
}

const prompt = (question) => (question.direction === BUILD
  ? [el('div', { class: 'muted' }, 'Say this in Japanese. Type it in romaji or kana'), el('div', { class: 'big-word' }, question.english), orderHint(question)]
  : [el('div', { class: 'muted' }, 'What does this mean? Type it, or say it to yourself'), el('div', { class: 'big-word', lang: 'ja' }, `${wholeSentence(question)}。`)]);

/** The sentence taken apart. With an answer to build, it also shows which parts were in it. */
function solution(question, typed) {
  const found = question.direction === BUILD && typed ? findParts(question, typed) : null;
  return [
    el('div', {}, ja(`${wholeSentence(question)}。`)),
    el('div', {}, question.english),
    el('table', { class: 'parts' }, question.parts.map(({ kana, english }, index) => el('tr', {},
      el('td', {}, ja(kana)), el('td', {}, english),
      found && el('td', { class: found[index] ? 'good' : 'bad' }, found[index] ? '✓' : '✗ check this part')))),
    el('div', { class: 'muted' }, question.title),
  ];
}

async function startRound(screen, sentences, settings, leave) {
  const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
  const byId = new Map(sentences.map((sentence) => [sentence.id, sentence]));
  const { chosen, markSeen } = await openDeck('sentences', [...byId.keys()], weakSentenceIds(sentences, stats), readSize(settings.size, byId.size));
  const control = typedAnswer({ language: () => 'en' });
  control.node.classList.add('sentence');

  playRound(screen, {
    length: chosen.length,
    stats,
    next: () => makeSentenceQuestion(byId.get(chosen.shift()), settings.direction),
    control,
    prompt,
    mark: markWholeSentence,
    solution,
    canOverrule: true,
    onAnswered: ({ id }) => markSeen(id),
    again: () => startRound(screen, sentences, settings, leave),
    leave,
  });
}

const step = (what, japanese) => el('li', {}, what, ' ', ja(japanese));
const howToBuild = () => el('details', {}, el('summary', {}, 'How to build a Japanese sentence'),
  el('ol', {},
    step('Who or what it is about, with', 'は'),
    step('When. Clock times and days get', 'に'),
    step('Where. Doing something there: で. Being there or going there:', 'に'),
    step('What the action is done to, with', 'を'),
    step('The verb or です. This always comes last. A question adds', 'か')),
  el('p', {}, 'Leave out the steps you do not need. “I” is usually left out too.'),
  el('p', {}, ja('わたし は まいにち がっこう で ほん を よみます。')),
  el('p', { class: 'muted' }, 'I → every day → at school → a book → read'));

export async function renderSentenceQuiz(box, screen, leave) {
  const [entries, saved, categories] = await Promise.all([loadEntries(), loadMeta('sentenceQuizSettings', {}), loadCategories()]);
  const settings = { direction: BUILD, size: '10', part: '', ...saved };
  const all = sentenceQuestions(entries);
  if (!all.some((sentence) => isInPart(sentence, settings.part))) settings.part = '';
  const selected = () => all.filter((sentence) => isInPart(sentence, settings.part));
  const change = (name) => (event) => { settings[name] = event.target.value; refresh(); };

  const count = el('p', { class: 'muted' });
  const start = el('button', { class: 'primary wide', type: 'button', onclick: guard('Starting the quiz', async () => {
    await saveMeta('sentenceQuizSettings', settings);
    await startRound(screen, selected(), settings, leave);
  }) }, 'Start');
  const direction = el('select', { onchange: change('direction') }, [[BUILD, 'English → build the Japanese sentence'],
    ['translate', 'Japanese → say what it means'], ['mix', 'Mixed']].map(([value, label]) => el('option', { value }, label)));
  direction.value = settings.direction;

  function refresh() {
    const total = selected().length;
    count.textContent = total ? `${readSize(settings.size, total)} random sentences out of ${total}.`
      : 'No sentences yet. Claude writes them at the next “nihongo update”.';
    start.disabled = !total;
  }
  refresh();

  box.replaceChildren(
    start, count, howToBuild(),
    field('Question type', direction),
    field('How many', sizeSelect(settings.size, change('size'))),
    field('Step or note', partSelect(all, categories, settings.part, change('part'))),
  );
}
