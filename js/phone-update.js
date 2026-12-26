// "nihongo update" without the PC: the text to paste into a Claude chat, and reading Claude's answer. No screen code.
import { completionProblems, practiceListProblems } from './completion-rules.js';
import { isValidEntry } from './merge.js';
import { currentCompletion, currentInput, grammarView, isWaiting, needsNewPractice, newGrammar, newWord, textVersion, wordView } from './entries.js';

// One answer must stay short enough for a chat. A grammar note takes about three times the text of a word.
const BATCH_SIZE = 20;
const SIZES = { word: 1, grammar: 3, parked: 3 };
const PRACTICE_SIZES = { word: 0.5, grammar: 2 };
const OTHER_CATEGORY = 'Other';

/** Claude has to repeat the id, so it is kept short. The second half changes when the user edits the text. */
const shortId = (entry) => `${entry.id.slice(0, 8)}-${Date.parse(textVersion(entry)).toString(36)}`;

/** Everything an update can do now: waiting entries first, then the oldest practice sentences. */
export function listWork(entries, now) {
  const waiting = entries.filter(isWaiting).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const old = entries.filter((entry) => needsNewPractice(entry, now))
    .sort((a, b) => a.completion.completedAt.localeCompare(b.completion.completedAt));
  return [...waiting, ...old];
}

/** The first part of that work that fits in one answer. */
export function nextBatch(work) {
  let size = 0;
  const tooLate = work.findIndex((entry) => (size += (isWaiting(entry) ? SIZES : PRACTICE_SIZES)[entry.kind]) > BATCH_SIZE);
  return tooLate === -1 ? work : work.slice(0, Math.max(1, tooLate));
}

const sentenceOf = ({ type, words, question }) => (type === 'order' ? words.join(' ') : question);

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

/** Name -> id of everything already completed, a word as "いま = living room". Claude builds sentences with them and links to them. */
function knownNames(entries) {
  return new Map(entries.filter((entry) => !entry.deletedAt && entry.kind !== 'parked' && currentCompletion(entry))
    .map((entry) => [entry.kind === 'word' ? `${wordView(entry).kana} = ${wordView(entry).meaning.split(',')[0]}` : grammarView(entry).title, entry.id]));
}

export function makeRequest(instructions, categories, batch, entries) {
  const names = [...knownNames(entries).keys()];
  return [
    instructions.trim(),
    `## Categories for words\n${categories.word.join(', ')}`,
    `## Topics for grammar\n${categories.grammar.join(', ')}`,
    `## Already known\n${names.join(' | ') || 'nothing yet'}`,
    `## Entries to complete\n${JSON.stringify(batch.map(describeWork), null, 1)}`,
  ].join('\n\n');
}

const findLink = (names, link) => names.get(link) ?? [...names].find(([name]) => name.split(' = ')[0] === link)?.[1];

function parseAnswer(text) {
  // Copying the whole message brings text around the code block with it.
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let answer;
  try { answer = JSON.parse(json); } catch {
    throw new Error('The answer is not complete or not readable. Copy the whole code block, or ask Claude to send it again. Nothing was changed.');
  }
  if (!Array.isArray(answer?.answers)) throw new Error('This is not an answer to “Copy for Claude”. Nothing was changed.');
  return answer.answers;
}

function complete(entry, completion, basedOn, now, names, categories) {
  const field = entry.kind === 'word' ? 'category' : 'topic';
  const fixed = { ...completion, completedAt: now, basedOn };
  fixed[field] = categories[entry.kind].includes(completion[field]) ? completion[field] : OTHER_CATEGORY;
  if (entry.kind === 'grammar') fixed.links = completion.links.map((link) => findLink(names, link)).filter(Boolean);
  return { ...entry, completion: fixed };
}

/** The parked idea, marked as sorted, followed by the new entries made from it. */
function sortParked(idea, completion, basedOn, now, names, categories) {
  const parts = completion.sortedInto.map(({ kind, user, completion: part }) => {
    const entry = kind === 'word' ? newWord(user, idea.createdAt) : newGrammar(user, idea.createdAt);
    return complete(entry, part, textVersion(entry), now, names, categories);
  });
  const { correctionNote } = completion;
  return [{ ...idea, completion: { correctionNote, sortedInto: parts.map(({ id }) => id), completedAt: now, basedOn } }, ...parts];
}

/**
 * Reads Claude's answer.
 * Returns `incoming`, which can be imported like a database file, and `problems`: lines about answers that were left out.
 */
export function readAnswer(text, entries, categories, now) {
  const names = knownNames(entries);
  const problems = [];
  const completed = new Map();

  for (const item of parseAnswer(text)) {
    const found = entries.filter((entry) => !entry.deletedAt && entry.id.slice(0, 8) === String(item?.id).slice(0, 8));
    if (found.length !== 1) { problems.push(`${item?.id}: no such entry on this device`); continue; }
    const [entry] = found;
    const label = currentInput(entry).text.split('\n')[0];
    if (shortId(entry) !== item.id) { problems.push(`${label}: you changed it after copying, so it was left as it is`); continue; }
    if (!isWaiting(entry)) {
      const hasOnlyPractice = Object.keys(item.completion ?? {}).join() === 'practice';
      const practice = item.practice ?? (hasOnlyPractice ? item.completion.practice : null);
      const wrong = practice ? practiceListProblems(entry.kind, practice) : ['it is already completed'];
      if (wrong.length) problems.push(`${label}: not changed, because ${wrong.join('; ')}`);
      else completed.set(entry.id, [{ ...entry, completion: { ...entry.completion, practice, completedAt: now } }]);
      continue;
    }

    const wrong = completionProblems(entry.kind, item.completion);
    if (wrong.length) { problems.push(`${label}: stays waiting, because ${wrong.join('; ')}`); continue; }
    const version = textVersion(entry);
    const result = entry.kind === 'parked'
      ? sortParked(entry, item.completion, version, now, names, categories)
      : [complete(entry, item.completion, version, now, names, categories)];
    // Anything the import would refuse would also spoil every later backup.
    if (result.every(isValidEntry)) completed.set(entry.id, result);
    else problems.push(`${label}: stays waiting, because the answer has the wrong form`);
  }
  return { incoming: { entries: [...completed.values()].flat(), stats: [] }, problems };
}
