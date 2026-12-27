// One word, grammar note or parked idea. No screen or database code.
//
// entry.user        the first thing the user typed - never rewritten
// entry.edits       later changes by the user, one per field: { meaning: { value, at } } - these always win
// entry.completion  what Claude added in an update, or null
// entry.replacedBy  ids of the entries that took over, for one that was removed while tidying up
// entry.suggestedFrom  id of the entry Claude was correcting when it suggested this extra word
// completion.basedOn is the text version it was written for. If the user has changed the word itself since then,
// the completion no longer counts and the entry is waiting again.
import { hasKanji, isKana, scriptOf, stripPunctuation, toKana, toRomaji } from './romaji.js';

function newEntry(kind, user, now) {
  return { id: crypto.randomUUID(), kind, createdAt: now, deletedAt: null, user, edits: {}, completion: null };
}

export const newWord = ({ text, isLoanword, meaning, note }, now) =>
  newEntry('word', { text, isLoanword, meaning, note }, now);

export const newGrammar = ({ text }, now) => newEntry('grammar', { text }, now);

export const newParked = ({ text }, now) => newEntry('parked', { text }, now);

/** What the user typed, with their later edits applied. */
export function currentInput(entry) {
  const edited = Object.entries(entry.edits).map(([field, { value }]) => [field, value]);
  return { ...entry.user, ...Object.fromEntries(edited) };
}

/** When the word or note text last changed. */
export function textVersion(entry) {
  return [entry.createdAt, entry.edits.text?.at ?? '', entry.edits.isLoanword?.at ?? ''].sort().at(-1);
}

export function lastChangedAt(entry) {
  return [entry.createdAt, entry.deletedAt ?? '', entry.completion?.completedAt ?? '', ...Object.values(entry.edits).map(({ at }) => at)].sort().at(-1);
}

/** Kana and romaji worked out offline from whatever the user typed (romaji, kana or kanji). */
export function readTypedWord(text, isLoanword) {
  const typed = text.trim().normalize('NFKC');
  const joined = stripPunctuation(typed);
  if (isKana(joined)) return { kana: joined, romaji: toRomaji(joined), kanji: '' };
  if (hasKanji(typed)) return { kana: '', romaji: '', kanji: typed };
  return { kana: toKana(typed, isLoanword ? 'katakana' : 'hiragana'), romaji: typed, kanji: '' };
}

export function currentCompletion(entry) {
  return entry.completion?.basedOn === textVersion(entry) ? entry.completion : null;
}

// Older or repeated practice sentences are replaced at an update, so the user learns the word and not the question.
const PRACTICE_DAYS = 4;
const TIMES_REPEATED = 2;

const practiceId = (id, madeAt) => `${id} ${madeAt}`;

/** When Claude wrote the practice sentences. `practiceAt` is only there if a later update changed something else. */
export const practiceDate = ({ practiceAt, completedAt }) => practiceAt ?? completedAt;

/** Which practice, by entry and date, has a sentence the user already met again, in either direction. */
export function findRepeated(stats) {
  const counts = new Map();
  const repeated = new Set();
  for (const { key, madeAt, times } of stats.filter((stat) => stat.madeAt)) {
    const [, id, index] = key.split(':');
    const sentence = `${practiceId(id, madeAt)} ${index}`;
    counts.set(sentence, (counts.get(sentence) ?? 0) + times);
    if (counts.get(sentence) >= TIMES_REPEATED) repeated.add(practiceId(id, madeAt));
  }
  return repeated;
}

/** True for a completed entry whose practice sentences are missing, old or repeated. `repeated` comes from findRepeated. tools/database_rules.py has the same rule. */
export function needsNewPractice(entry, now, repeated) {
  const done = currentCompletion(entry);
  if (!done || entry.deletedAt || entry.kind === 'parked') return false;
  const oldest = new Date(new Date(now) - PRACTICE_DAYS * 86_400_000).toISOString();
  return !done.practice?.length || practiceDate(done) < oldest || repeated.has(practiceId(entry.id, practiceDate(done)));
}

/** Where an entry's content is now: itself, or what replaced it. Empty if it is really gone. */
export function findLive(byId, id, seen = new Set()) {
  const entry = byId.get(id);
  if (!entry || seen.has(id)) return [];
  seen.add(id);
  const next = entry.deletedAt ? entry.replacedBy ?? [] : entry.kind === 'parked' && currentCompletion(entry)?.sortedInto;
  return next ? next.flatMap((nextId) => findLive(byId, nextId, seen)) : [entry];
}

export const isWaiting = (entry) => !entry.deletedAt && !currentCompletion(entry);

/** What the screens show for a word: the user's edits first, then Claude's version, then the first input. */
export function wordView(entry) {
  const done = currentCompletion(entry);
  const input = currentInput(entry);
  const typed = readTypedWord(input.text, input.isLoanword);
  return {
    kanji: done?.kanji ?? typed.kanji,
    kana: done?.kana ?? typed.kana,
    romaji: done?.romaji ?? typed.romaji,
    meaning: entry.edits.meaning?.value ?? done?.meaning ?? input.meaning,
    category: input.category ?? done?.category ?? '',
    order: done?.order ?? 0,
    note: input.note,
    done,
  };
}

export function grammarView(entry) {
  const done = currentCompletion(entry);
  const input = currentInput(entry);
  return {
    title: done?.title ?? input.text.split('\n')[0],
    category: input.category ?? done?.topic ?? '',
    order: done?.order ?? 0,
    done,
  };
}

/** Values to pre-fill the edit form with. */
export function editableFields(entry) {
  const input = currentInput(entry);
  if (entry.kind === 'parked') return { text: input.text };
  if (entry.kind === 'grammar') return { text: input.text, category: grammarView(entry).category };
  const view = wordView(entry);
  return {
    text: view.done ? view.kana : input.text,
    isLoanword: view.done ? scriptOf(view.kana) === 'katakana' : input.isLoanword,
    meaning: view.meaning,
    note: view.note,
    category: view.category,
  };
}

/** Records only the fields that changed. Changing the word itself sends the entry back to waiting. */
export function editEntry(entry, form, now) {
  const before = editableFields(entry);
  const changed = Object.keys(before).filter((field) => form[field] !== before[field]);
  // The script is part of the word: "terebi" as a loanword only makes sense with both saved together.
  if (entry.kind === 'word' && (changed.includes('text') || changed.includes('isLoanword'))) changed.push('text', 'isLoanword');
  if (!changed.length) return entry;
  const edits = Object.fromEntries(changed.map((field) => [field, { value: form[field], at: now }]));
  return { ...entry, edits: { ...entry.edits, ...edits } };
}

/** Deleted entries stay in the file as a marker, so another device's copy does not bring them back. */
export const deleteEntry = (entry, now) => ({ ...entry, deletedAt: now });

/** What Claude changed from the user's own version, as lines of text. */
export function findCorrections(entry, completion) {
  const corrections = completion.correctionNote ? [completion.correctionNote] : [];
  if (entry.kind !== 'word') return corrections;
  const input = currentInput(entry);
  const typed = readTypedWord(input.text, input.isLoanword);
  if (typed.kana && typed.kana !== completion.kana) corrections.unshift(`${typed.kana} → ${completion.kana} (${completion.romaji})`);
  return corrections;
}

export function matchesSearch(entry, query) {
  const wanted = query.trim().normalize('NFKC').toLowerCase();
  if (!wanted) return true;
  const { done, order, ...shown } = entry.kind === 'word' ? wordView(entry) : grammarView(entry);
  return [...Object.values(shown), currentInput(entry).text, entry.user.text, done?.explanation ?? '']
    .some((part) => part.toLowerCase().includes(wanted));
}
