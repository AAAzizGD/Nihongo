// Runs one round of any quiz: question, answer, feedback, summary.
import { el } from './dom.js';
import { guard, guardSubmit } from './errors.js';
import { updateStat } from './quiz-logic.js';
import { saveStat } from './store.js';

const NEXT_AFTER_RIGHT_MS = 900;
// A double tap on Check must not skip past the correct answer.
const IGNORE_NEXT_MS = 400;

/**
 * round = {
 *   length            number of questions
 *   next()            the next question; each has a `key` for its statistics
 *   control           how to answer, from answer-controls.js
 *   prompt(question)  what to show as the question
 *   mark(question, answer)  { result: 'right' | 'wrong' | 'retry', hint }
 *   solution(question)      the right answer, as a list of nodes
 *   stats             Map of statistics by key
 *   isQuick           true to go on by itself after a right answer
 *   canOverrule       true to offer "I was right" after a wrong answer
 *   onAnswered(question)    optional
 *   again(), leave()
 * }
 */
export function playRound(screen, round) {
  const { control, stats } = round;
  const missed = new Map();
  let asked = 0;
  let right = 0;
  let question = null;
  let statBefore = null;
  let answeredAt = 0;
  let isAnswered = false;
  let nextTimer = 0;

  const progress = el('span', { class: 'muted' });
  const questionBox = el('div', { class: 'question' });
  const feedback = el('div', { class: 'feedback', role: 'status' });
  // Without preventDefault the tap takes the focus and the phone keyboard closes after every answer.
  const submit = el('button', { class: 'primary wide', type: 'submit', onpointerdown: (event) => event.preventDefault() });

  const showProgress = () => { progress.textContent = `${asked} of ${round.length} · ${right} right`; };

  function ask() {
    clearTimeout(nextTimer);
    if (asked === round.length) { finish(); return; }
    asked += 1;
    isAnswered = false;
    question = round.next();
    showProgress();
    questionBox.replaceChildren(...round.prompt(question));
    feedback.replaceChildren();
    submit.textContent = 'Check';
    submit.hidden = !control.needsCheck(question);
    control.ask(question);
  }

  async function record(isRight) {
    const stat = updateStat(statBefore, question.key, isRight, new Date().toISOString());
    stats.set(question.key, stat);
    await saveStat(stat);
  }

  const overrule = guard('Changing the result', async () => {
    right += 1;
    missed.delete(question.key);
    showProgress();
    feedback.replaceChildren(el('div', { class: 'good' }, '✓ Counted as right'), ...round.solution(question));
    await record(true);
  });

  async function check() {
    const { result, hint } = round.mark(question, control.read());
    if (result === 'retry') { feedback.replaceChildren(hint); return; }

    const isRight = result === 'right';
    isAnswered = true;
    answeredAt = Date.now();
    control.lock();
    submit.textContent = 'Next';
    submit.hidden = false;
    if (isRight) right += 1; else missed.set(question.key, question);
    showProgress();
    feedback.replaceChildren(
      el('div', { class: isRight ? 'good' : 'bad' }, isRight ? '✓ Right' : '✗ Not right'),
      ...round.solution(question),
      hint ? el('div', { class: 'muted' }, hint) : '',
      !isRight && round.canOverrule ? el('button', { type: 'button', onclick: overrule }, 'I was right') : '',
    );
    if (round.isQuick && isRight && !hint) nextTimer = setTimeout(() => { if (screen.contains(questionBox)) ask(); }, NEXT_AFTER_RIGHT_MS);

    statBefore = stats.get(question.key);
    await record(isRight);
    await round.onAnswered?.(question);
  }

  const leave = guard('Leaving the quiz', () => { clearTimeout(nextTimer); return round.leave(); });

  function finish() {
    screen.replaceChildren(
      el('h1', {}, `${right} of ${round.length} right`),
      missed.size ? el('h2', {}, 'Practise these') : el('p', {}, 'No mistakes this round.'),
      ...[...missed.values()].map((item) => el('div', { class: 'example' }, round.solution(item))),
      missed.size ? el('p', { class: 'muted' }, 'They will come up more often from now on.') : '',
      el('div', { class: 'row' },
        el('button', { onclick: leave }, 'Back'),
        el('button', { class: 'primary', onclick: guard('Starting another round', round.again) }, 'Another round')),
    );
  }

  screen.replaceChildren(
    el('div', { class: 'quiz-top' }, progress, el('button', { type: 'button', onclick: leave }, 'Stop')),
    questionBox,
    el('form', { onsubmit: guardSubmit('Checking the answer', async () => {
      if (!isAnswered) await check();
      else if (Date.now() - answeredAt > IGNORE_NEXT_MS) ask();
    }) }, control.node, feedback, submit),
    control.below,
  );
  ask();
}
