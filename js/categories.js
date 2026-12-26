// Category names come from data/categories.json, which the PC update tools read too.
import { el } from './dom.js';

let loading = null;
export function loadCategories() {
  loading ??= fetch('data/categories.json').then((response) => {
    if (!response.ok) throw new Error('The category list could not be loaded.');
    return response.json();
  }).catch((error) => { loading = null; throw error; });
  return loading;
}

/** The categories in use, in the order they are meant to be studied. */
export const inStudyOrder = (names, inUse) =>
  [...new Set([...names.filter((name) => inUse.includes(name)), ...inUse])].filter(Boolean);

/** Drop-down holding the standard names plus any others already in use. */
export function categorySelect(names, inUse, selected, emptyLabel, onchange) {
  const all = [...new Set([...names, ...inUse.filter(Boolean)])];
  const select = el('select', { onchange }, el('option', { value: '' }, emptyLabel),
    all.map((name) => el('option', { value: name }, name)));
  select.value = selected;
  return select;
}
