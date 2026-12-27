// Checks what Claude wrote before it is offered for import. tools/database_rules.py has the same rules for the PC side;
// both are tested against tests/completion-cases.json, so change them together.
import { isValidEntry } from './merge.js';
import { isKana } from './romaji.js';

const VERB_GROUPS = ['u-verb', 'ru-verb', 'irregular'];
const VERB_FORMS = ['dictionary', 'masu', 'te', 'past', 'negative'];

const isText = (value) => typeof value === 'string';
const isFilled = (value) => isText(value) && value !== '';
const isFilledList = (value, least) => Array.isArray(value) && value.length >= least && value.every(isFilled);
const missingTexts = (item, fields) => fields.filter((field) => !isText(item[field])).map((field) => `'${field}' is missing`);
const emptyTexts = (item, fields) => fields.filter((field) => !isFilled(item?.[field])).map((field) => `'${field}' is empty`);
// A small っ at the end cannot be typed in romaji.
const isTypable = (kana) => isKana(kana) && !/[っッ]$/.test(kana);
const isSpacedKana = (text) => text.split(' ').every(isKana);
const hasOneGap = (question) => question.split('＿').length === 2;
const sameWords = (sentence, words) => [...sentence.split(' ')].sort().join(' ') === [...words].sort().join(' ');

function practiceProblems(item) {
  const empty = emptyTexts(item, ['english']);
  if (empty.length) return empty;
  if (item.type === 'order') {
    if (!isFilledList(item.words, 3)) return ['needs at least 3 words'];
    const others = item.alsoRight ?? [];
    return item.alsoRight !== null && isFilledList(others, 0) && others.every((other) => sameWords(other, item.words))
      ? [] : ["'alsoRight' must hold the same words in another order"];
  }
  if (item.type === 'write') {
    const problems = emptyTexts(item, ['question', 'hint', 'answer']);
    if (problems.length) return problems;
    if (!hasOneGap(item.question)) return ['needs exactly one ＿ in the question'];
    const others = item.alsoRight ?? [];
    return item.alsoRight !== null && isFilledList(others, 0) && [item.answer, ...others].every(isTypable) ? [] : ['the answers must be kana and not end in a small っ'];
  }
  if (item.type === 'sentence') {
    if (!Array.isArray(item.parts) || item.parts.length < 2 || item.parts.some((part) => emptyTexts(part, ['kana', 'english']).length)) {
      return ["needs at least 2 parts, each with 'kana' and 'english'"];
    }
    const sentences = [...item.parts.map(({ kana }) => kana), ...(item.alsoRight ?? [])];
    return item.alsoRight !== null && isFilledList(sentences, 2) && sentences.every(isSpacedKana) ? [] : ['the sentence must be kana with single spaces and no punctuation'];
  }
  if (item.type !== 'choice') return ["'type' must be choice, order, write or sentence"];
  const problems = emptyTexts(item, ['instruction', 'question', 'answer']);
  if (problems.length) return problems;
  const { choices, answer, instruction, question } = item;
  if (!isFilledList(choices, 2) || new Set(choices).size !== choices.length || !choices.includes(answer)) {
    return ['needs 2 or more different choices, one of them the answer'];
  }
  return instruction === 'Fill the gap' && !hasOneGap(question) ? ['needs exactly one ＿ in the question'] : [];
}

const LEAST_PRACTICE = { word: 1, grammar: 4 };

/** `kind` is word or grammar. */
export function practiceListProblems(kind, practice) {
  const least = LEAST_PRACTICE[kind];
  if (!Array.isArray(practice) || practice.length < least) return [`needs at least ${least} practice questions`];
  return practice.flatMap((item, index) => practiceProblems(item).map((problem) => `practice ${index + 1}: ${problem}`));
}

const exampleProblems = (example) => emptyTexts(example, ['japanese', 'kana', 'romaji', 'english']).map((problem) => `example: ${problem}`);

const orderProblems = ({ order }) => (order === undefined || Number.isInteger(order) ? [] : ["'order' must be a whole number"]);

function wordProblems(word) {
  const problems = [...missingTexts(word, ['kanji', 'verbGroup', 'note', 'correctionNote']),
    ...emptyTexts(word, ['romaji', 'meaning', 'wordType', 'category'])];
  if (!isText(word.kana) || !isKana(word.kana)) problems.push("'kana' must hold only hiragana or katakana");
  if (word.wordType === 'verb') {
    if (!VERB_GROUPS.includes(word.verbGroup)) problems.push('a verb needs a verbGroup');
    if (emptyTexts(word.forms, VERB_FORMS).length || !Object.values(word.forms).every(isText)) problems.push('a verb needs all its forms');
  } else if (word.forms !== null) problems.push("'forms' must be null for anything that is not a verb");
  return [...problems, ...orderProblems(word), ...exampleProblems(word.example), ...practiceListProblems('word', word.practice)];
}

function grammarProblems(note) {
  const problems = [...missingTexts(note, ['correctionNote']), ...emptyTexts(note, ['title', 'topic', 'explanation'])];
  for (const field of ['formation', 'mistakes', 'links']) {
    if (!Array.isArray(note[field]) || !note[field].every(isText)) problems.push(`'${field}' must be a list of text`);
  }
  if (!Array.isArray(note.examples) || note.examples.length < 2) problems.push('needs at least 2 examples');
  else problems.push(...note.examples.flatMap(exampleProblems));
  return [...problems, ...orderProblems(note), ...practiceListProblems('grammar', note.practice)];
}

function parkedProblems(idea) {
  if (!isText(idea.correctionNote) || !Array.isArray(idea.sortedInto) || !idea.sortedInto.length) {
    return ["needs 'correctionNote' and at least one entry in 'sortedInto'"];
  }
  return idea.sortedInto.flatMap((part, index) => {
    const entry = { id: 'new', kind: part?.kind, createdAt: '', deletedAt: null, user: part?.user, edits: {}, completion: null };
    const problems = ['word', 'grammar'].includes(entry.kind) && isValidEntry(entry)
      ? completionProblems(entry.kind, part.completion) : ["'kind' or 'user' is not valid"];
    return problems.map((problem) => `part ${index + 1}: ${problem}`);
  });
}

/** A list of what is wrong; empty if the completion can be used. */
export function completionProblems(kind, completion) {
  if (typeof completion !== 'object' || completion === null) return ['the completion is missing'];
  return { word: wordProblems, grammar: grammarProblems, parked: parkedProblems }[kind](completion);
}
