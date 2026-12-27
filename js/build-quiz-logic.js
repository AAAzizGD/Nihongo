// Rules for the Sentences quiz: build a whole Japanese sentence, or say what one means. No screen code.
// A sentence is a `practice` item of type "sentence": `parts` in Japanese order, each { kana, english }.
import { allPractice } from './sentence-quiz-logic.js';
import { hasKanji, isKana, matchesRomaji, stripPunctuation, toHiragana } from './romaji.js';

export const BUILD = 'build';
export const TRANSLATE = 'translate';

// Written one way, said another. Only as a separate word, so not inside はな.
const SPOKEN = { は: 'わ', へ: 'え' };
const SUBJECT = 'わたし は';
// Endings that mean exactly the same.
const SAME_ENDINGS = [
  ['じゃない です', 'じゃありません', 'で は ありません', 'で は ない です'],
  ['じゃなかった です', 'じゃありませんでした', 'で は ありませんでした', 'で は なかった です'],
  ['くない です', 'くありません'],
  ['くなかった です', 'くありませんでした'],
];
// Nouns that make a verb with or without を: さんぽします, さんぽ を します.
const DOING = /(さんぽ|りょこう|べんきょう|しごと|りょうり|そうじ|せんたく|かいもの|でんわ|れんしゅう)し(?=ま)/;
const GOING = /^(いき|き|かえり)ま/;
// These join to what comes next, so the parts of such a sentence cannot change places.
const JOINS_NEXT = /[てし]$/;

export const wholeSentence = ({ parts }) => parts.map(({ kana }) => kana).join(' ');

export function sentenceQuestions(entries) {
  return allPractice(entries, ['word', 'grammar']).filter(({ type }) => type === 'sentence')
    .map(({ key, ...item }) => ({ ...item, id: key }));
}

/** `direction` is BUILD, TRANSLATE or 'mix'. Each direction has its own statistics. */
export function makeSentenceQuestion(sentence, direction, random = Math.random) {
  const asked = direction === 'mix' ? (random() < 0.5 ? BUILD : TRANSLATE) : direction;
  return { ...sentence, direction: asked, key: sentenceKey(sentence.id, asked) };
}

const sentenceKey = (id, direction) => id.replace('sentence', direction);

export function weakSentenceIds(sentences, stats) {
  return new Set(sentences.map(({ id }) => id).filter((id) => [BUILD, TRANSLATE].some((direction) => stats.get(sentenceKey(id, direction))?.streak === 0)));
}

function withSameEndings(sentence) {
  const same = SAME_ENDINGS.find((endings) => endings.some((ending) => sentence.includes(ending)));
  const used = same?.find((ending) => sentence.includes(ending));
  return used ? same.map((ending) => sentence.replace(used, ending)) : [sentence];
}

/** A sentence has only one を. */
const withDoing = (sentence) => (sentence.includes(' を') ? [sentence] : [sentence, sentence.replace(DOING, '$1 を し')]);

/** Japanese leaves out "I" when it is clear, so both ways are right. */
function withOrWithoutSubject(sentence, english) {
  if (sentence.startsWith(`${SUBJECT} `)) return [sentence, sentence.slice(SUBJECT.length + 1)];
  const canAddSubject = /^I\b/.test(english) && !sentence.split(' ').includes('は');
  return canAddSubject ? [sentence, `${SUBJECT} ${sentence}`] : [sentence];
}

const variantsOf = (sentence, english) => withOrWithoutSubject(sentence, english).flatMap(withSameEndings).flatMap(withDoing);

/** Every way the romaji can sound: は as "wa", or typed as it is written, "ha". */
function spokenVersions(sentence) {
  return sentence.split(' ').reduce((versions, word) => {
    const ways = SPOKEN[word] ? [word, SPOKEN[word]] : [word];
    return versions.flatMap((version) => ways.map((way) => version + way));
  }, ['']);
}

function isTyped(typed, sentence) {
  const answer = stripPunctuation(typed.normalize('NFKC'));
  if (isKana(answer)) return toHiragana(answer) === toHiragana(stripPunctuation(sentence));
  const ways = answer.includes('-') ? [answer, answer.replaceAll('-', '')] : [answer];
  return spokenVersions(sentence).some((version) => ways.some((way) => matchesRomaji(way, version)));
}

function permutations(items) {
  if (items.length < 2) return [items];
  return items.flatMap((item, index) => permutations(items.filter((_, other) => other !== index)).map((rest) => [item, ...rest]));
}

/** Going to a place takes に or へ. The English ("to the bank") tells it from に for a time. */
function withEitherDirection({ parts }) {
  const isGoing = GOING.test(parts.at(-1).kana);
  const swap = ({ kana, english }) => (isGoing && /^to\b/.test(english) ? kana.replace(/[にへ]$/, (particle) => (particle === 'に' ? 'へ' : 'に')) : kana);
  return [parts.map(({ kana }) => kana), parts.map(swap)];
}

/** The same parts in another order, with the verb still last. */
function ordersOf(kana) {
  const movable = kana.slice(0, -1);
  if (movable.some((part) => JOINS_NEXT.test(part))) return [kana.join(' ')];
  return permutations(movable).map((order) => [...order, kana.at(-1)].join(' '));
}

function markBuilt(question, typed) {
  if (!typed.trim()) return { result: 'retry', hint: 'Type the sentence first. Stuck? Tap “Show the order”.' };
  if (hasKanji(typed)) return { result: 'retry', hint: 'That has kanji in it. Type the sentence in kana or romaji.' };
  if (/\d/.test(typed.normalize('NFKC'))) return { result: 'retry', hint: 'Write the number as a word, for example rokuji for 6 o’clock.' };
  const matches = (sentences) => sentences.some((sentence) => variantsOf(sentence, question.english).some((variant) => isTyped(typed, variant)));
  if (matches([wholeSentence(question)])) return { result: 'right', hint: '' };
  if (matches(question.alsoRight ?? [])) return { result: 'right', hint: 'Yours is also right. This is another way to say it.' };
  const directions = withEitherDirection(question);
  if (matches(directions.map((kana) => kana.join(' ')))) return { result: 'right', hint: 'Yours is also right. に and へ are both fine for going somewhere.' };
  if (matches(directions.flatMap(ordersOf))) return { result: 'right', hint: 'Yours is fine too, because the verb is last. This is the usual order.' };
  const hasAllParts = findParts(question, typed).every(Boolean);
  return { result: 'wrong', hint: hasAllParts ? 'All the parts are there. Check the order, and look for extra words.' : '' };
}

const tidyEnglish = (text) => text.toLowerCase().normalize('NFKC').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** A translation can be right in many ways, so unless it is the same the user compares it. */
const markTranslated = (question, typed) => ({ result: tidyEnglish(typed) === tidyEnglish(question.english) ? 'right' : 'compare', hint: '' });

export const markWholeSentence = (question, typed) =>
  (question.direction === BUILD ? markBuilt : markTranslated)(question, typed);

/** For each part, whether it is somewhere in the typed answer. A part that may be left out counts as found. */
export function findParts({ parts }, typed) {
  const answer = stripPunctuation(typed.normalize('NFKC'));
  const pieces = [];
  for (let start = 0; start < answer.length; start += 1) for (let end = start + 1; end <= answer.length; end += 1) pieces.push(answer.slice(start, end));
  return parts.map(({ kana }) => kana === SUBJECT || pieces.some((piece) => withSameEndings(kana).flatMap(withDoing).some((version) => isTyped(piece, version))));
}
