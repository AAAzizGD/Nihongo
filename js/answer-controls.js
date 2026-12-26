// The ways to answer a quiz question. Each control has:
//   node / below   what to show inside the form, and under the Check button
//   ask(question)  get ready for a new question
//   read()         the answer as text
//   lock()         called once the answer is marked
//   needsCheck(question)  false if tapping an answer is enough
import { el, ja } from './dom.js';
import { makeKanaPad } from './kana-pad.js';
import { shuffle } from './shuffle.js';

/** One text box that stays on screen for the whole round, so the phone keyboard stays open. */
export function typedAnswer({ language, padScript = () => null }) {
  const input = el('input', { type: 'text', class: 'answer', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off',
    spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your answer' });
  const below = el('div');
  return {
    node: input,
    below,
    needsCheck: () => true,
    read: () => input.value,
    lock: () => {},
    ask(question) {
      const script = padScript(question);
      input.value = '';
      input.lang = language(question);
      input.inputMode = script ? 'none' : 'text';
      below.replaceChildren(script ? makeKanaPad(input, script) : '');
      input.focus();
    },
  };
}

function choiceButtons(question, choose) {
  return shuffle(question.choices).map((choice) => el('button', {
    type: 'button', class: 'choice', lang: 'ja', onclick: (event) => choose(choice, event.target.form),
  }, choice));
}

/** Tap the words in order; tap a placed word to take it back. */
function wordTiles(question, setAnswer) {
  const placed = [];
  const line = el('div', { class: 'tile-line', lang: 'ja', 'aria-label': 'Your sentence' });
  const tiles = shuffle(question.words).map((word) => el('button', { type: 'button', class: 'tile', onclick: (event) => {
    placed.push({ word, tile: event.currentTarget });
    refresh();
  } }, ja(word)));

  function refresh() {
    tiles.forEach((tile) => { tile.disabled = placed.some((item) => item.tile === tile); });
    line.replaceChildren(...placed.map((item) => el('button', { type: 'button', class: 'tile', onclick: () => {
      placed.splice(placed.indexOf(item), 1);
      refresh();
    } }, item.word)));
    setAnswer(placed.map(({ word }) => word).join(' '));
  }
  refresh();
  return [line, el('div', { class: 'tiles' }, tiles)];
}

/** Buttons: pick one, or build the sentence. */
function tappedAnswer() {
  const node = el('div');
  let answer = '';
  const choose = (choice, form) => { answer = choice; form.requestSubmit(); };
  return {
    node,
    below: '',
    needsCheck: ({ type }) => type === 'order',
    read: () => answer,
    lock: () => { node.querySelectorAll('button').forEach((button) => { button.disabled = true; }); },
    ask(question) {
      answer = '';
      node.replaceChildren(...(question.type === 'order'
        ? wordTiles(question, (text) => { answer = text; }) : choiceButtons(question, choose)));
    },
  };
}

/** For sentence questions: a text box if the word has to be typed, buttons for the rest. */
export function mixedAnswer() {
  const typed = typedAnswer({ language: () => 'en' });
  const tapped = tappedAnswer();
  const node = el('div');
  let current = tapped;
  return {
    node,
    below: '',
    needsCheck: ({ type }) => type !== 'choice',
    read: () => current.read(),
    lock: () => current.lock(),
    ask(question) {
      current = question.type === 'write' ? typed : tapped;
      node.replaceChildren(current.node);
      current.ask(question);
    },
  };
}
