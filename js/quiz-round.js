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
 *   next()            the next question; each has a `key` for its statistics; a practice sentence also has `madeAt`
 *   control           how to answer, from answer-controls.js
 *   prompt(question)  what to show as the question
 *   mark(question, answer)  { result: 'right' | 'wrong' | 'retry' | 'compare', hint }; 'compare' lets the user decide
 *   solution(question, answer)  the right answer, as a list of nodes; `answer` is left out in the summary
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
  // Kana rounds repeat questions: a mistake made earlier in the round stays in the summary.
  let wasMissed = false;
  let isAnswered = false;
  // true or false once the answer is counted, null while the user still has to decide.
  let outcome = null;
  let nextTimer = 0;

  const progress = el('span', { class: 'muted' });
  const questionBox = el('div', { class: 'question' });
  const feedback = el('div', { class: 'feedback', role: 'status' });
  // Without preventDefault the tap takes the focus and the phone keyboard closes after every answer.
  const submit = el('button', { class: 'primary wide', type: 'submit', onpointerdown: (event) => event.preventDefault() });

  // Below Next, away from the thumb, so it is not tapped by accident.
  const changeBox = el('div', { class: 'change-result' });

  const showProgress = () => { progress.textContent = `${asked} of ${round.length} · ${right} right`; };

  function ask() {
    clearTimeout(nextTimer);
    if (asked === round.length) { finish(); return; }
    asked += 1;
    isAnswered = false;
    outcome = null;
    question = round.next();
    showProgress();
    questionBox.replaceChildren(...round.prompt(question));
    feedback.replaceChildren();
    changeBox.replaceChildren();
    submit.textContent = 'Check';
    submit.hidden = !control.needsCheck(question);
    control.ask(question);
  }

  async function record(isRight) {
    const stat = updateStat(statBefore, question.key, isRight, new Date().toISOString(), question.madeAt);
    stats.set(question.key, stat);
    await saveStat(stat);
  }

  /** Counts the answer. Can be called again to change it, because the statistics start from before this question. */
  async function settle(isRight) {
    right += Number(isRight) - Number(outcome === true);
    outcome = isRight;
    if (!isRight) missed.set(question.key, question);
    else if (!wasMissed) missed.delete(question.key);
    showProgress();
    submit.hidden = false;
    await record(isRight);
  }

  const resultLine = (isRight, text) => el('div', { class: isRight ? 'good' : 'bad' }, text);
  const changeButton = (label, isRight) => el('button', { type: 'button', onclick: guard('Changing the result', async () => {
    await settle(isRight);
    feedback.firstChild.replaceWith(resultLine(isRight, isRight ? '✓ Counted as right' : '✗ Counted as not right'));
    changeBox.replaceChildren(changeButton(isRight ? 'Undo, I was wrong' : 'I was right', !isRight));
  }) }, label);

  async function check() {
    const answer = control.read();
    const { result, hint } = round.mark(question, answer);
    if (result === 'retry') { feedback.replaceChildren(hint); return; }

    const isRight = result === 'right';
    isAnswered = true;
    answeredAt = Date.now();
    control.lock();
    statBefore = stats.get(question.key);
    wasMissed = missed.has(question.key);
    submit.textContent = 'Next';
    const details = [...round.solution(question, answer), hint ? el('div', { class: 'muted' }, hint) : ''];
    if (result === 'compare') {
      submit.hidden = true;
      feedback.replaceChildren(el('div', {}, 'Compare. Did you have the same meaning?'), ...details);
      changeBox.replaceChildren(el('div', { class: 'row' }, changeButton('No', false), changeButton('Yes', true)));
    } else {
      feedback.replaceChildren(resultLine(isRight, isRight ? '✓ Right' : '✗ Not right'), ...details);
      if (!isRight && round.canOverrule) changeBox.replaceChildren(changeButton('I was right', true));
      if (round.isQuick && isRight && !hint) nextTimer = setTimeout(() => { if (screen.contains(questionBox)) ask(); }, NEXT_AFTER_RIGHT_MS);
      await settle(isRight);
    }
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
      else if (outcome !== null && Date.now() - answeredAt > IGNORE_NEXT_MS) ask();
    }) }, control.node, feedback, submit, changeBox),
    control.below,
  );
  ask();
}
