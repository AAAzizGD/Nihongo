// Search box, category filter and list - shared by the Words and Grammar tabs.
import { categorySelect } from './categories.js';
import { el } from './dom.js';
import { isWaiting, matchesSearch } from './entries.js';

const WAITING = 'Waiting for update';

/** `describe(entry)` returns { title, subtitle, category }; `open(entry)` runs when a row is tapped. */
export function makeEntryList(entries, categoryNames, describe, open, emptyText) {
  const list = el('ul', { class: 'list' });
  const count = el('p', { class: 'muted', role: 'status' });
  const search = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search', oninput: () => refresh() });
  const filter = categorySelect([WAITING, ...categoryNames], entries.map((entry) => describe(entry).category),
    '', 'All categories', () => refresh());
  filter.setAttribute('aria-label', 'Category');

  const isShown = (entry) => matchesSearch(entry, search.value)
    && (!filter.value || (filter.value === WAITING ? isWaiting(entry) : describe(entry).category === filter.value));

  const row = (entry) => {
    const { title, subtitle, category } = describe(entry);
    return el('li', {}, el('button', { type: 'button', onclick: () => open(entry) },
      el('span', {}, el('span', { class: 'main-text', lang: 'ja' }, title), el('span', { class: 'muted' }, subtitle)),
      isWaiting(entry) ? el('span', { class: 'tag waiting' }, 'waiting') : el('span', { class: 'tag' }, category)));
  };

  function refresh() {
    const shown = entries.filter(isShown).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    count.textContent = entries.length ? `${shown.length} of ${entries.length}` : emptyText;
    list.replaceChildren(...shown.map(row));
  }
  refresh();
  return { node: el('div', {}, search, el('div', { class: 'row' }, filter), count, list), shown: () => entries.filter(isShown) };
}

export function exampleBox(example) {
  return el('div', { class: 'example' },
    el('div', { lang: 'ja' }, example.japanese),
    example.kana !== example.japanese ? el('div', { class: 'muted', lang: 'ja' }, example.kana) : '',
    el('div', { class: 'muted' }, example.romaji),
    el('div', {}, example.english));
}
