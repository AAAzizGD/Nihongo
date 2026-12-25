// Romaji <-> kana conversion and answer matching. No screen or database code in here.
import { SOUNDS } from './kana-table.js';

const VOWELS = 'aiueo';
const LONG_MARKS = { ā: 'a', ī: 'i', ū: 'u', ē: 'e', ō: 'o', â: 'a', î: 'i', û: 'u', ê: 'e', ô: 'o' };
// Which kana can lengthen the vowel before it, e.g. the う in そう.
const LENGTHENERS = { a: 'あア', i: 'いイ', u: 'うウ', e: 'えエいイ', o: 'おオうウ' };
const PUNCTUATION = /[\s.,!?~。、！？〜・]/g;
const HIRAGANA_LONG = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'う' };

const soundByKana = new Map();
for (const sound of SOUNDS) {
  if (sound.hiragana) soundByKana.set(sound.hiragana, sound);
  soundByKana.set(sound.katakana, sound);
}

// Shown spellings take priority over alternatives; foreign sounds take priority in katakana ("ti" = ティ, not チ).
function buildSpellingMap(script) {
  const map = new Map();
  const add = (spelling, kana) => { if (kana && !map.has(spelling)) map.set(spelling, kana); };
  const foreignFirst = [...SOUNDS].sort((a, b) => (b.group === 'foreign') - (a.group === 'foreign'));
  for (const sound of foreignFirst) add(sound.romaji, sound[script]);
  for (const sound of foreignFirst) for (const spelling of sound.accepted) add(spelling, sound[script]);
  return map;
}
const spellings = { hiragana: buildSpellingMap('hiragana'), katakana: buildSpellingMap('katakana') };

/** Lower case, no spaces or punctuation; a long mark (ō) becomes "o-". */
export function normaliseRomaji(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[āīūēōâîûêô]/g, (letter) => LONG_MARKS[letter] + '-')
    .replace(/[‘’`]/g, "'").replace(/ー/g, '-')
    .replace(PUNCTUATION, '');
}

export const stripPunctuation = (text) => text.replace(PUNCTUATION, '');

export function isKana(text) {
  return /^[\u3041-\u3096\u30a1-\u30fa\u30fc]+$/.test(text);
}

export function hasKanji(text) {
  return /[\u3400-\u9fff々]/.test(text);
}

export function toHiragana(text) {
  return text.replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

export function scriptOf(kana) {
  return /[\u30a1-\u30fa]/.test(kana) ? 'katakana' : 'hiragana';
}

/** Splits kana into sounds (きゃ is one sound). Returns null if it holds something not in the table. */
function splitSounds(kana) {
  const units = [];
  for (let i = 0; i < kana.length;) {
    const pair = kana.slice(i, i + 2);
    const single = kana[i];
    if (pair.length === 2 && soundByKana.has(pair)) { units.push(pair); i += 2; }
    else if ('っッー'.includes(single) || soundByKana.has(single)) { units.push(single); i += 1; }
    else return null;
  }
  return units;
}

function acceptedSpellings(units, index, vowelBefore) {
  const unit = units[index];
  const next = soundByKana.get(units[index + 1]);
  if (unit === 'ー') return vowelBefore ? [vowelBefore, '-'] : ['-'];
  if ('っッ'.includes(unit)) {
    if (!next) return [];
    const firstLetters = next.accepted.map((spelling) => spelling[0]);
    return next.romaji.startsWith('ch') ? [...firstLetters, 't'] : firstLetters;
  }
  const accepted = [...soundByKana.get(unit).accepted];
  if ('んン'.includes(unit) && next && 'bpm'.includes(next.romaji[0])) accepted.push('m');
  if (vowelBefore && LENGTHENERS[vowelBefore].includes(unit)) accepted.push('-');
  // Genki writes せんこう as senkoo.
  if (vowelBefore === 'o' && 'うウ'.includes(unit)) accepted.push('o');
  return accepted;
}

function vowelAfter(unit, vowelBefore) {
  if (unit === 'ー') return vowelBefore;
  const lastLetter = soundByKana.get(unit)?.romaji.at(-1) ?? '';
  return VOWELS.includes(lastLetter) ? lastLetter : '';
}

/** True if the typed romaji is any normal spelling of the kana. */
export function matchesRomaji(typed, kana) {
  const units = splitSounds(kana);
  const text = normaliseRomaji(typed);
  if (!units || !units.length || !text) return false;

  const matchFrom = (index, position, vowelBefore) => {
    if (index === units.length) return position === text.length;
    return acceptedSpellings(units, index, vowelBefore).some((spelling) =>
      text.startsWith(spelling, position)
      && matchFrom(index + 1, position + spelling.length, vowelAfter(units[index], vowelBefore)));
  };
  return matchFrom(0, 0, '');
}

/** Kana to romaji, long vowels written out (koohii, toukyou). '' if it cannot be converted. */
export function toRomaji(kana) {
  const units = splitSounds(kana);
  if (!units) return '';
  let romaji = '';
  let vowel = '';
  units.forEach((unit, index) => {
    const next = soundByKana.get(units[index + 1])?.romaji ?? '';
    if (unit === 'ー') romaji += vowel;
    else if ('っッ'.includes(unit)) romaji += next.startsWith('ch') ? 't' : (next[0] ?? '');
    else if ('んン'.includes(unit)) romaji += next && (VOWELS + 'y').includes(next[0]) ? "n'" : 'n';
    else romaji += soundByKana.get(unit).romaji;
    vowel = vowelAfter(unit, vowel);
  });
  return romaji;
}

/** Romaji to kana in the given script. '' if any part is not valid romaji. */
export function toKana(typed, script) {
  // In a hiragana word a typed hyphen only separates parts (tanaka-san); in a loanword it is a long vowel.
  const text = normaliseRomaji(script === 'hiragana' ? typed.replace(/-/g, '') : typed);
  const map = spellings[script];
  const [n, smallTsu] = script === 'katakana' ? ['ン', 'ッ'] : ['ん', 'っ'];
  let kana = '';
  let vowel = '';
  for (let i = 0; i < text.length;) {
    const letter = text[i];
    const next = text[i + 1] ?? '';

    if (letter === '-' || (script === 'katakana' && letter === vowel)) {
      if (!vowel) return '';
      kana += script === 'katakana' ? 'ー' : HIRAGANA_LONG[vowel];
      i += 1;
      continue;
    }
    if (letter === 'n' && (next === "'" || text.slice(i) === 'nn')) { kana += n; vowel = ''; i += 2; continue; }
    if ((letter === 'n' && !(VOWELS + 'y').includes(next || '.'))
      || (letter === 'm' && next && 'bpm'.includes(next))) { kana += n; vowel = ''; i += 1; continue; }
    if ((letter === next && !VOWELS.includes(letter)) || text.startsWith('tch', i)) {
      kana += smallTsu; vowel = ''; i += 1; continue;
    }

    const length = [3, 2, 1].find((size) => i + size <= text.length && map.has(text.slice(i, i + size)));
    if (!length) return '';
    kana += map.get(text.slice(i, i + length));
    vowel = text[i + length - 1];
    i += length;
  }
  return kana;
}
