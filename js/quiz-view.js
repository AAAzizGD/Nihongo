// Quiz tab: choose a quiz, then its settings.
import { el } from './dom.js';
import { guard } from './errors.js';
import { renderSentenceQuiz } from './build-quiz-view.js';
import { renderKanaQuiz } from './kana-quiz-view.js';
import { offlineStatus } from './offline.js';
import { renderGrammarQuiz, renderJapaneseTest } from './sentence-quiz-view.js';
import { loadMeta, saveMeta } from './store.js';
import { renderWordQuiz } from './word-quiz-view.js';

const QUIZZES = {
  kana: { label: 'Kana', render: renderKanaQuiz },
  words: { label: 'Words', render: renderWordQuiz },
  grammar: { label: 'Grammar', render: renderGrammarQuiz },
  test: { label: 'Test', render: renderJapaneseTest },
  sentences: { label: 'Sentences', render: renderSentenceQuiz },
};

export async function renderQuiz(screen) {
  const buttons = Object.entries(QUIZZES).map(([id, { label }]) =>
    el('button', { type: 'button', 'data-quiz': id, onclick: guard(`Opening the ${label} quiz`, () => choose(id)) }, label));
  const place = el('div');

  async function choose(id) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.quiz === id));
    // A fresh box each time, so a slower quiz cannot draw over the one chosen after it.
    const box = el('div');
    place.replaceChildren(box);
    await QUIZZES[id].render(box, screen, () => renderQuiz(screen));
    await saveMeta('lastQuiz', id);
  }

  await choose(await loadMeta('lastQuiz', 'kana'));
  screen.replaceChildren(el('h1', {}, 'Quiz'), el('div', { class: 'row switch quiz-switch' }, buttons), place, offlineStatus);
}
