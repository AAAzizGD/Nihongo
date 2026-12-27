// Merging two copies of the database. tools/database_rules.py has the same rules for the PC side;
// both are tested against tests/merge-cases.json, so change them together.
import { currentCompletion, currentInput, findCorrections, findLive, grammarView, isWaiting, textVersion, wordView } from './entries.js';

export const FORMAT = 'nihongo-database';
export const VERSION = 1;

function mergeByKey(first, second, key, mergeTwo) {
  const merged = new Map(first.map((item) => [item[key], item]));
  for (const item of second) {
    const existing = merged.get(item[key]);
    merged.set(item[key], existing ? mergeTwo(existing, item) : item);
  }
  return [...merged.values()];
}

const withoutRemoval = ({ replacedBy, ...entry }) => ({ ...entry, deletedAt: null });

/** Newest edit wins for each field, and a completion for the current text beats a newer one for old text. */
export function mergeEntry(first, second) {
  const edits = { ...first.edits };
  for (const [field, edit] of Object.entries(second.edits)) {
    if (!edits[field] || edit.at > edits[field].at) edits[field] = edit;
  }
  // Deleted on either device means deleted.
  const deletedAt = [first.deletedAt, second.deletedAt].filter(Boolean).sort().at(-1) ?? null;
  let merged = { ...first, edits, deletedAt };
  const replacedBy = first.replacedBy ?? second.replacedBy;
  if (replacedBy) merged.replacedBy = replacedBy;
  // Tidying up was based on the old text, so an edit made since then wins.
  if (replacedBy && Object.values(edits).some(({ at }) => at > deletedAt)) merged = withoutRemoval(merged);

  const version = textVersion(merged);
  const rank = ({ completion }) => (completion ? `${completion.basedOn === version ? 1 : 0}${completion.completedAt}` : '');
  merged.completion = rank(second) > rank(first) ? second.completion : first.completion;
  return merged;
}

/** One device can remove a duplicate while the other deletes the copy that was kept. Then the removed one comes back. */
function restoreLost(entries, sources) {
  const wasLive = new Set(sources.filter(({ deletedAt }) => !deletedAt).map(({ id }) => id));
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  for (const { id, replacedBy } of entries) {
    if (replacedBy && wasLive.has(id) && !findLive(byId, id).length) byId.set(id, withoutRemoval(byId.get(id)));
  }
  return [...byId.values()];
}

export function mergeDatabases(first, second) {
  const entries = mergeByKey(first.entries, second.entries, 'id', mergeEntry);
  return {
    entries: restoreLost(entries, [...first.entries, ...second.entries]),
    stats: mergeByKey(first.stats, second.stats, 'key', (a, b) => (b.lastSeen > a.lastSeen ? b : a)),
  };
}

const isText = (value) => typeof value === 'string';
const isTextList = (value) => Array.isArray(value) && value.every(isText);
const isExample = (value) => ['japanese', 'kana', 'romaji', 'english'].every((field) => isText(value?.[field]));

function isPracticeItem(item) {
  if (!isText(item?.english)) return false;
  if (item.type === 'order') return isTextList(item.words) && (item.alsoRight === undefined || isTextList(item.alsoRight));
  if (item.type === 'write') {
    return [item.question, item.hint, item.answer].every(isText) && (item.alsoRight === undefined || isTextList(item.alsoRight));
  }
  if (item.type === 'sentence') {
    return Array.isArray(item.parts) && item.parts.every((part) => isText(part?.kana) && isText(part.english))
      && (item.alsoRight === undefined || isTextList(item.alsoRight));
  }
  return item.type === 'choice' && [item.instruction, item.question, item.answer].every(isText)
    && isTextList(item.choices) && item.choices.includes(item.answer);
}

const isPractice = (value) => value === undefined || (Array.isArray(value) && value.every(isPracticeItem));

function isValidCompletion(kind, completion) {
  if (completion === null) return true;
  const hasTexts = (fields) => fields.every((field) => isText(completion?.[field]));
  if (!hasTexts(['basedOn', 'completedAt', 'correctionNote'])) return false;
  if (completion.order !== undefined && !Number.isInteger(completion.order)) return false;
  if (kind === 'parked') return isTextList(completion.sortedInto);
  if (kind === 'grammar') {
    return hasTexts(['title', 'topic', 'explanation'])
      && ['formation', 'mistakes', 'links'].every((field) => isTextList(completion[field]))
      && Array.isArray(completion.examples) && completion.examples.every(isExample)
      && isPractice(completion.practice);
  }
  return hasTexts(['kanji', 'kana', 'romaji', 'meaning', 'wordType', 'verbGroup', 'category', 'note'])
    && isExample(completion.example) && isPractice(completion.practice)
    && (completion.forms === null || (typeof completion.forms === 'object' && Object.values(completion.forms).every(isText)));
}

export function isValidEntry(entry) {
  if (!entry || !isText(entry.id) || !['word', 'grammar', 'parked'].includes(entry.kind) || !isText(entry.createdAt)) return false;
  if (entry.deletedAt !== null && !isText(entry.deletedAt)) return false;
  if (entry.replacedBy !== undefined && !isTextList(entry.replacedBy)) return false;
  if (entry.suggestedFrom !== undefined && !isText(entry.suggestedFrom)) return false;
  const typesByField = entry.kind === 'word'
    ? { text: 'string', isLoanword: 'boolean', meaning: 'string', note: 'string' } : { text: 'string' };
  const userIsValid = Object.entries(typesByField).every(([field, type]) => typeof entry.user?.[field] === type);
  const editTypes = { ...typesByField, category: 'string' };
  const editsAreValid = entry.edits && typeof entry.edits === 'object' && Object.entries(entry.edits)
    .every(([field, edit]) => isText(edit?.at) && typeof edit.value === editTypes[field]);
  return userIsValid && editsAreValid && isValidCompletion(entry.kind, entry.completion);
}

const isValidStat = (stat) => isText(stat?.key) && isText(stat.lastSeen)
  && ['right', 'wrong', 'streak'].every((field) => Number.isInteger(stat[field]) && stat[field] >= 0);

/** Checks a file before anything is imported. Throws an Error with a message for the user. */
export function readDatabaseFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('This file is damaged or is not a database file.'); }
  if (file?.format !== FORMAT) throw new Error('This is not a database file from this app.');
  if (file.version !== VERSION) throw new Error(`This file is version ${file.version}; the app reads version ${VERSION}. Update the app first.`);
  if (!Array.isArray(file.entries) || !Array.isArray(file.stats)) throw new Error('This file is incomplete.');
  const badEntry = file.entries.findIndex((entry) => !isValidEntry(entry));
  if (badEntry !== -1) throw new Error(`Entry ${badEntry + 1} in this file is not valid. Nothing was imported.`);
  if (!file.stats.every(isValidStat)) throw new Error('The quiz history in this file is not valid. Nothing was imported.');
  return { entries: file.entries, stats: file.stats };
}

export function makeDatabaseFile(database, now) {
  return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: now, ...database }, null, 1);
}

/** True if an update only changed the practice questions or the place in the lists, so there is nothing to review. */
function isOnlyRefreshed(before, after) {
  if (!before) return false;
  const rest = ({ practice, practiceAt, completedAt, category, topic, order, ...fields }) => fields;
  const [first, second] = [rest(before), rest(after)];
  return Object.keys({ ...first, ...second }).every((field) => JSON.stringify(first[field]) === JSON.stringify(second[field]));
}

/** Compares before and after an import, for the review screen. */
export function describeImport(local, incoming) {
  const localById = new Map(local.entries.map((entry) => [entry.id, entry]));
  const merged = mergeDatabases(local, incoming);
  const live = merged.entries.filter((entry) => !entry.deletedAt);
  const known = live.filter((entry) => localById.has(entry.id));

  const updated = live.filter((entry) => {
    const done = currentCompletion(entry);
    return done && done.completedAt !== localById.get(entry.id)?.completion?.completedAt;
  });
  const reviewable = updated.filter(({ kind }) => kind !== 'parked');
  const completed = reviewable.filter(({ id, completion }) => !isOnlyRefreshed(localById.get(id)?.completion, completion));
  const mergedById = new Map(merged.entries.map((entry) => [entry.id, entry]));
  const nameOf = (entry) => ({ word: () => wordView(entry).kana, grammar: () => grammarView(entry).title, parked: () => currentInput(entry).text })[entry.kind]();
  const wentTo = (entry) => ({ id: entry.id, text: currentInput(entry).text, into: findLive(mergedById, entry.id).map(nameOf) });
  const removed = merged.entries.filter((entry) => entry.deletedAt && localById.has(entry.id) && !localById.get(entry.id).deletedAt);
  const sorted = updated.filter(({ kind }) => kind === 'parked').map(wentTo);
  // The same sound can be another word (今 and 居間), so this is only pointed out.
  const duplicates = completed.filter(({ kind }) => kind === 'word').flatMap((entry) => live
    .filter((other) => other.kind === 'word' && other.id !== entry.id && wordView(other).kana === wordView(entry).kana)
    .map((other) => `${wordView(entry).kana} (${wordView(entry).meaning}): you also have it as “${wordView(other).meaning}”`));
  const isSuggested = ({ id, suggestedFrom }) => suggestedFrom && !localById.has(id);
  const isEdited = (entry) => Object.entries(entry.edits)
    .some(([field, { at }]) => at !== localById.get(entry.id).edits[field]?.at);
  return {
    sorted,
    tidied: removed.filter(({ replacedBy }) => replacedBy).map(wentTo),
    duplicates,
    refreshed: reviewable.length - completed.length,
    suggested: completed.filter(isSuggested).map((entry) => ({ entry, from: findLive(mergedById, entry.suggestedFrom).map(nameOf).join(', ') })),
    completed: completed.filter((entry) => !isSuggested(entry)).map((entry) => ({ entry, corrections: findCorrections(entry, entry.completion) })),
    added: live.length - known.length,
    edited: known.filter(isEdited).length,
    deleted: removed.filter(({ replacedBy }) => !replacedBy).length,
  };
}

/**
 * The merged database without what the user rejected: those entries stay as they are on this device.
 * What was moved, sorted or merged together is kept or rejected together, so nothing is lost or doubled.
 */
export function applyImport(local, incoming, rejectedIds) {
  const localById = new Map(local.entries.map((entry) => [entry.id, entry]));
  const merged = mergeDatabases(local, incoming);
  const moves = merged.entries.filter((entry) => {
    const before = localById.get(entry.id);
    return before && !before.deletedAt && (entry.deletedAt ? entry.replacedBy : entry.kind === 'parked' && isWaiting(before) && !isWaiting(entry));
  }).map((entry) => ({ id: entry.id, targets: entry.replacedBy ?? entry.completion.sortedInto }));

  const rejected = new Set(rejectedIds);
  // A refused suggestion was never the user's own word, so nothing of it is kept.
  const dropped = new Set(merged.entries.filter(({ id, suggestedFrom }) => suggestedFrom && rejected.has(id) && !localById.has(id)).map(({ id }) => id));
  for (let before = -1; before !== rejected.size;) {
    before = rejected.size;
    for (const { id, targets } of moves) {
      if (targets.some((target) => rejected.has(target))) rejected.add(id);
      if (!rejected.has(id)) continue;
      for (const target of targets.filter((next) => !localById.has(next))) { rejected.add(target); dropped.add(target); }
    }
  }

  const undo = ({ replacedBy, ...entry }) => {
    const before = localById.get(entry.id);
    return { ...entry, deletedAt: before ? before.deletedAt : entry.deletedAt, completion: before?.completion ?? null };
  };
  const entries = merged.entries.filter(({ id }) => !dropped.has(id)).map((entry) => (rejected.has(entry.id) ? undo(entry) : entry));
  return { ...merged, entries };
}
