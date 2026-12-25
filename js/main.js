// Start-up and tabs.
import { renderData } from './data-view.js';
import { el } from './dom.js';
import { catchEverything, guard } from './errors.js';
import { renderGrammar } from './grammar-view.js';
import { renderKanji } from './kanji-view.js';
import { startOffline } from './offline.js';
import { renderQuiz } from './quiz-view.js';
import { renderWords } from './words-view.js';

const TABS = [
  { name: 'Quiz', render: renderQuiz },
  { name: 'Kanji', render: renderKanji },
  { name: 'Words', render: renderWords },
  { name: 'Grammar', render: renderGrammar },
  { name: 'Update', render: renderData },
];

const tabBar = document.getElementById('tabs');

function openTab(tab) {
  // Each tab gets its own fresh element, so a slow screen or running quiz cannot draw over the next tab.
  const screen = el('main', { id: 'screen' });
  document.getElementById('screen').replaceWith(screen);
  for (const button of tabBar.children) {
    if (button.textContent === tab.name) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  return tab.render(screen);
}

catchEverything();
tabBar.append(...TABS.map((tab) =>
  el('button', { type: 'button', onclick: guard(`Opening ${tab.name}`, () => openTab(tab)) }, tab.name)));
guard('Starting the app', () => openTab(TABS[0]))();
startOffline();
