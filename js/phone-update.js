// "nihongo update" without the PC: the text to paste into a Claude chat, and reading Claude's answer. No screen code.
import { completionProblems } from './completion-rules.js';
import { isValidEntry } from './merge.js';
import { currentCompletion, currentInput, findLive, findRepeated, grammarView, isWaiting, needsNewPractice, newGrammar, newWord, practiceDate, textVersion, wordView } from './entries.js';

// A pasted answer must stay short enough for a chat. An answer in a file has no such limit. A grammar note takes about three times the text of a word.
const BATCH_SIZE = 20;
const SIZES = { word: 1, grammar: 3, parked: 3 };
const PRACTICE_SIZES = { word: 0.5, grammar: 2 };
const OTHER_CATEGORY = 'Other';
// Claude does not get to see the other fields of a completed entry, so it must not replace them.
const CHANGEABLE = ['category', 'topic', 'order', 'title', 'explanation', 'practice'];

/** Claude has to repeat the id, so it is kept short. The second half changes when the user edits the text. */
const shortId = (entry) => `${entry.id.slice(0, 8)}-${Date.parse(textVersion(entry)).toString(36)}`;

/** Everything an update can do now: waiting entries first, then the oldest practice sentences. */
export function listWork(entries, now, stats) {
  const repeated = findRepeated(stats);
  const waiting = entries.filter(isWaiting).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const old = entries.filter((entry) => needsNewPractice(entry, now, repeated))
    .sort((a, b) => practiceDate(a.completion).localeCompare(practiceDate(b.completion)));
  return [...waiting, ...old];
}

/** The first part of that work that fits in one answer. */
export function nextBatch(work) {
  let size = 0;
  const tooLate = work.findIndex((entry) => (size += (isWaiting(entry) ? SIZES : PRACTICE_SIZES)[entry.kind]) > BATCH_SIZE);
  return tooLate === -1 ? work : work.slice(0, Math.max(1, tooLate));
}

const sentenceOf = ({ type, words, question, parts }) =>
  (type === 'order' ? words : type === 'sentence' ? parts.map(({ kana }) => kana) : [question]).join(' ');

function describeWork(entry) {
  const id = shortId(entry);
  if (isWaiting(entry)) return { id, kind: entry.kind, user: currentInput(entry) };
  const { kana, romaji, meaning } = entry.kind === 'word' ? wordView(entry) : {};
  return {
    id,
    kind: entry.kind,
    newPracticeFor: entry.kind === 'word' ? `${kana} (${romaji}) = ${meaning}` : grammarView(entry).title,
    oldSentences: (entry.completion.practice ?? []).map(sentenceOf),
  };
}

function timesAnswered(stats) {
  const counts = new Map();
  for (const { key, right, wrong } of stats) for (const part of key.split(':')) counts.set(part, (counts.get(part) ?? 0) + right + wrong);
  return counts;
}

/** One line for each completed entry, so Claude can use the words, link to them and tidy up. */
function describeKnown(entry, counts) {
  const view = entry.kind === 'word' ? wordView(entry) : grammarView(entry);
  const content = entry.kind === 'word' ? `${view.kana} ${view.kanji} = ${view.meaning}` : `${view.title}: ${view.done.explanation.replace(/\s+/g, ' ')}`;
  return [shortId(entry), entry.kind, content, view.category, `order ${view.order}`, `answered ${counts.get(entry.id) ?? 0}`].join(' | ');
}

/** `work` is what this request asks for: everything for a file, or a part for copying. */
export function makeRequest(instructions, categories, work, entries, stats) {
  const counts = timesAnswered(stats);
  const known = entries.filter((entry) => !entry.deletedAt && entry.kind !== 'parked' && currentCompletion(entry));
  return [
    instructions.trim(),
    `## Categories for words\n${categories.word.join(' | ')}`,
    `## Topics for grammar\n${categories.grammar.join(' | ')}`,
    `## Already known\n${known.map((entry) => describeKnown(entry, counts)).join('\n') || 'nothing yet'}`,
    `## Entries to complete\n${JSON.stringify(work.map(describeWork), null, 1)}`,
  ].join('\n\n');
}

/** Claude may answer one entry twice, for example with new practice and with a change. Id -> one answer with everything in it. */
function combineAnswers(items) {
  const combined = new Map();
  for (const item of items) {
    const { change, alsoAdd = [], ...before } = combined.get(item?.id) ?? {};
    const { practice, ...rest } = item?.change || item?.practice ? item : { ...item, ...practiceOnly(item) };
    combined.set(item?.id, { ...before, ...rest, change: { ...change, ...rest.change, ...(practice && { practice }) },
      alsoAdd: [...alsoAdd, ...(Array.isArray(rest.alsoAdd) ? rest.alsoAdd : [])] });
  }
  return [...combined.values()];
}

/** Practice for a completed entry is sometimes written as a completion with nothing else in it. */
const practiceOnly = (item) => (Object.keys(item?.completion ?? {}).join() === 'practice' ? { practice: item.completion.practice } : {});

function parseAnswer(text) {
  // Copying the whole message brings text around the code block with it.
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let answer;
  try { answer = JSON.parse(json); } catch {
    throw new Error('The answer is not complete or not readable. Ask Claude to send it again. Nothing was changed.');
  }
  if (!Array.isArray(answer?.answers)) throw new Error('This is not an answer from Claude for this app. Nothing was changed.');
  return answer.answers;
}

/** Puts unknown categories in Other and turns short ids into full ones. `context` is { now, categories, find }. */
function fixFields(kind, fields, { categories, find }) {
  const place = kind === 'word' ? 'category' : 'topic';
  const fixed = { ...fields };
  if (place in fields && !categories[kind].includes(fields[place])) fixed[place] = OTHER_CATEGORY;
  if (kind === 'grammar' && fields.links) fixed.links = fields.links.map((link) => find(link)?.id).filter(Boolean);
  return fixed;
}

function complete(entry, completion, context) {
  const { practiceAt, ...before } = entry.completion ?? {};
  const keepsSentences = before.practice && !completion.practice;
  return { ...entry, completion: { ...before, ...fixFields(entry.kind, completion, context), completedAt: context.now, basedOn: textVersion(entry),
    ...(keepsSentences && { practiceAt: practiceDate(entry.completion) }) } };
}

const makeEntries = (parts, createdAt, context) => parts.map(({ kind, user, completion }) =>
  complete(kind === 'word' ? newWord(user, createdAt) : newGrammar(user, createdAt), completion, context));

const idsOf = (entries) => entries.map(({ id }) => id);

/** False if this extra word was added before, so opening the same answer twice adds nothing. */
const isNewExtra = (entry, { user }, earlier, { entries }) => !earlier.some((part) => part.user.text === user.text)
  && !entries.some((known) => known.suggestedFrom === entry.id && known.user.text === user.text);

/** What one answer does: { wrong: [problems] } or { result: [the entry, ...new entries] }, with the extra words it suggests. */
function applyAnswer(entry, item, context) {
  const { alsoAdd } = item;
  if (!alsoAdd.length) return applyToEntry(entry, item, context);
  const wrong = completionProblems('parked', { correctionNote: '', sortedInto: alsoAdd });
  if (wrong.length) return { wrong: wrong.map((problem) => `extra word: ${problem}`) };
  const extras = makeEntries(alsoAdd.filter((part, index) => isNewExtra(entry, part, alsoAdd.slice(0, index), context)), context.now, context)
    .map((extra) => ({ ...extra, suggestedFrom: entry.id }));
  const hasOnlyExtras = extras.length && !isWaiting(entry) && !item.completion && !item.mergeInto && !item.moveTo && !Object.keys(item.change).length;
  const main = hasOnlyExtras ? { result: [entry] } : applyToEntry(entry, item, context);
  return main.wrong ? main : { result: [...main.result, ...extras] };
}

function applyToEntry(entry, item, context) {
  const { now, find } = context;
  if (item.mergeInto) {
    const target = find(item.mergeInto);
    return !target || target === entry ? { wrong: ['the entry it should join is not on this device'] }
      : { result: [{ ...entry, deletedAt: now, replacedBy: [target.id] }] };
  }
  if (item.moveTo) {
    const wrong = completionProblems('parked', { correctionNote: '', sortedInto: item.moveTo });
    if (wrong.length) return { wrong };
    const parts = makeEntries(item.moveTo, entry.createdAt, context);
    return { result: [{ ...entry, deletedAt: now, replacedBy: idsOf(parts) }, ...parts] };
  }
  if (!isWaiting(entry)) {
    const { change } = item;
    if (!Object.keys(change).length || entry.kind === 'parked') return { wrong: ['it is already completed'] };
    const hidden = Object.keys(change).filter((field) => !CHANGEABLE.includes(field));
    const wrong = hidden.length ? [`${hidden.join(', ')} cannot be changed here`] : completionProblems(entry.kind, { ...entry.completion, ...change });
    return wrong.length ? { wrong } : { result: [complete(entry, change, context)] };
  }
  const wrong = completionProblems(entry.kind, item.completion);
  if (wrong.length) return { wrong };
  if (entry.kind !== 'parked') return { result: [complete(entry, item.completion, context)] };
  const { correctionNote, sortedInto } = item.completion;
  const parts = makeEntries(sortedInto, entry.createdAt, context);
  return { result: [{ ...entry, completion: { correctionNote, sortedInto: idsOf(parts), completedAt: now, basedOn: textVersion(entry) } }, ...parts] };
}

/**
 * Reads Claude's answer.
 * Returns `incoming`, which can be imported like a database file, and `problems`: lines about answers that were left out.
 */
export function readAnswer(text, entries, categories, now) {
  const find = (id) => {
    const found = entries.filter((entry) => !entry.deletedAt && entry.id.slice(0, 8) === String(id).slice(0, 8));
    return found.length === 1 ? found[0] : undefined;
  };
  const problems = [];
  const results = new Map();
  const failed = new Set();
  for (const item of combineAnswers(parseAnswer(text))) {
    const entry = find(item?.id);
    if (!entry) { problems.push(`${item?.id}: no such entry on this device`); continue; }
    const label = currentInput(entry).text.split('\n')[0];
    if (shortId(entry) !== item.id) { problems.push(`${label}: you changed it after sending, so it was left as it is`); continue; }
    const { wrong, result } = applyAnswer(entry, item, { now, categories, find, entries });
    // Anything the import would refuse would also spoil every later backup.
    const reasons = wrong ?? (result.every(isValidEntry) ? [] : ['the answer has the wrong form']);
    if (!reasons.length) { results.set(entry.id, result); continue; }
    failed.add(entry.id);
    problems.push(`${label}: not changed, because ${reasons.join('; ')}`);
  }

  // Removing something is only safe if it is really covered: not by an entry whose own answer failed, and not in a circle.
  const byId = new Map([...entries, ...[...results.values()].flat()].map((entry) => [entry.id, entry]));
  for (const [id, [entry]] of results) {
    if (!entry.deletedAt || (findLive(byId, id).length && !entry.replacedBy.some((next) => failed.has(next)))) continue;
    results.delete(id);
    byId.set(id, find(id));
    problems.push(`${currentInput(entry).text.split('\n')[0]}: kept, because nothing else covers it yet`);
  }
  return { incoming: { entries: [...results.values()].flat(), stats: [] }, problems };
}
