// On-screen kana buttons: tap a row (か), then the sound (き). The ゛゜小 button changes the last kana.
import { el } from './dom.js';
import { toHiragana } from './romaji.js';

const ROWS = {
  あ: 'あいうえお', か: 'かきくけこ', さ: 'さしすせそ', た: 'たちつてと', な: 'なにぬねの',
  は: 'はひふへほ', ま: 'まみむめも', や: 'やゆよ', ら: 'らりるれろ', わ: 'わをんー',
};
const CHANGES = [
  'かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つっづ', 'てで', 'とど',
  'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ', 'やゃ', 'ゆゅ', 'よょ', 'あぁ', 'いぃ', 'うぅゔ', 'えぇ', 'おぉ',
];

const toKatakana = (text) => text.replace(/[\u3041-\u3096]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0x60));

function changeLast(text) {
  const last = text.slice(-1);
  const plain = toHiragana(last);
  const cycle = CHANGES.find((kana) => kana.includes(plain));
  if (!last || !cycle) return text;
  const changed = cycle[(cycle.indexOf(plain) + 1) % cycle.length];
  return text.slice(0, -1) + (plain === last ? changed : toKatakana(changed));
}

export function makeKanaPad(input, script) {
  const show = (text) => (script === 'katakana' ? toKatakana(text) : text);
  const button = (label, name, action) => el('button', {
    type: 'button', lang: 'ja', 'aria-label': name, onclick: action,
  }, label);
  const vowels = el('div', { class: 'vowels' });

  const openRow = (row) => vowels.replaceChildren(...[...ROWS[row]].map((kana) =>
    button(show(kana), show(kana), () => { input.value += show(kana); })));
  openRow('あ');

  return el('div', { class: 'pad' },
    vowels,
    Object.keys(ROWS).map((row) => button(`${show(row)}…`, `${show(row)} row`, () => openRow(row))),
    button('゛゜小', 'Change last kana', () => { input.value = changeLast(input.value); }),
    button('⌫', 'Delete last kana', () => { input.value = input.value.slice(0, -1); }));
}
