// Questions made of whole sentences, for the grammar quiz and the Japanese test. No screen code.
// They come from the `practice` field Claude adds to words and grammar notes at an update:
//   choice  pick what fills the gap ＿ or the changed sentence
//   order   put the words in order
//   write   type the missing word
import { markReading } from './answer-marking.js';
import { grammarView, wordView } from './entries.js';

// Typed the way they are said, which the kana alone does not show.
const SPOKEN = { は: 'wa', へ: 'e' };

export function practiceQuestions(entries, kinds) {
  return entries.filter((entry) => kinds.includes(entry.kind) && !entry.deletedAt).flatMap((entry) => {
    const isWord = entry.kind === 'word';
    const view = isWord ? wordView(entry) : grammarView(entry);
    const title = isWord ? `${view.kana} (${view.romaji}) = ${view.meaning}` : view.title;
    return (view.done?.practice ?? []).map((item, index) => ({
      ...item,
      noteId: entry.id,
      topic: view.category,
      title,
      romaji: item.answer === view.done.kana ? view.done.romaji : SPOKEN[item.answer] ?? '',
      // By place, not by sentence: something answered wrong comes back sooner in its next, different sentence.
      key: `sentence:${entry.id}:${index}`,
    }));
  });
}

function markWritten({ answer, romaji, alsoRight = [] }, typed) {
  const first = markReading(typed, { kana: answer, romaji });
  if (first.result !== 'wrong') return first;
  const other = alsoRight.find((kana) => markReading(typed, { kana, romaji: '' }).result === 'right');
  return other ? { result: 'right', hint: `${other} is also right. This question is about ${answer}.` } : first;
}

export function markSentence(question, answer) {
  if (question.type === 'write') return markWritten(question, answer);
  if (!answer) return { result: 'retry', hint: 'Tap the words to build the sentence.' };
  const isRight = question.type === 'order'
    ? [question.words.join(' '), ...(question.alsoRight ?? [])].includes(answer)
    : answer === question.answer;
  return { result: isRight ? 'right' : 'wrong', hint: '' };
}

/** The whole correct sentence. */
export function solvedSentence(question) {
  if (question.type === 'order') return question.words.join(' ');
  return question.question.includes('＿') ? question.question.replace('＿', question.answer) : question.answer;
}
