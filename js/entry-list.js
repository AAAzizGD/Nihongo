// Search box, category filter and list - shared by the Words and Grammar tabs.
import { categorySelect, inStudyOrder } from './categories.js';
import { el } from './dom.js';
import { isWaiting, matchesSearch } from './entries.js';

const WAITING = 'Waiting for update';
const LAST = 1000;

// Kept while the app is open, so a group stays open after editing something in it.
const openGroups = new Set();

/** `describe(entry)` returns { title, subtitle, category, order }; `open(entry)` runs when a row is tapped. */
export function makeEntryList(entries, categoryNames, describe, open, emptyText) {
  const list = el('div');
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

  const rows = (shown) => el('ul', { class: 'list' }, shown.map(row));
  const placeOf = (entry) => describe(entry).order || LAST;
  const groupOf = (entry) => (isWaiting(entry) ? WAITING : describe(entry).category || 'Other');

  function groupBox(name, shown) {
    const members = shown.filter((entry) => groupOf(entry) === name);
    return el('details', { class: 'group', open: openGroups.has(name), ontoggle: ({ target }) => {
      if (target.open) openGroups.add(name); else openGroups.delete(name);
    } }, el('summary', {}, name, el('span', { class: 'tag' }, String(members.length))), rows(members));
  }

  function refresh() {
    const shown = entries.filter(isShown).sort((a, b) => placeOf(a) - placeOf(b) || (a.createdAt < b.createdAt ? -1 : 1));
    count.textContent = entries.length ? `${shown.length} of ${entries.length}` : emptyText;
    if (search.value.trim() || filter.value) list.replaceChildren(rows(shown));
    else list.replaceChildren(...inStudyOrder([WAITING, ...categoryNames], shown.map(groupOf)).map((name) => groupBox(name, shown)));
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
