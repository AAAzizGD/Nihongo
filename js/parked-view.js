// "Park it": rough ideas the user cannot place yet. Claude sorts them into words and grammar at the next update.
import { el, field, openDialog, showMessage } from './dom.js';
import { currentInput, deleteEntry, isWaiting, newParked } from './entries.js';
import { guard, guardSubmit } from './errors.js';
import { requestSafeStorage, saveEntry } from './store.js';

function openParkForm(onSaved) {
  const text = el('textarea', { placeholder: 'e.g. kunai becomes kunakatta' });
  openDialog((close) => [
    el('h1', {}, 'Park it'),
    el('p', { class: 'muted' }, 'Not sure if it is a word or grammar? Write it here. It gets sorted at the next “nihongo update”.'),
    el('form', { onsubmit: guardSubmit('Parking the idea', async () => {
      if (!text.value.trim()) { showMessage('Write something first.'); return; }
      await saveEntry(newParked({ text: text.value.trim() }, new Date().toISOString()));
      close();
      await onSaved();
      showMessage('Parked. You can see it on the Update tab.');
      await requestSafeStorage();
    }) }, field('What did you learn?', text),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: close }, 'Cancel'),
      el('button', { class: 'primary', type: 'submit' }, 'Save'))),
  ]);
}

export const parkButton = (onSaved = () => {}) => el('button', { type: 'button', onclick: () => openParkForm(onSaved) }, 'Park it');

/** The ideas still waiting to be sorted, for the Update tab. */
export function parkedList(entries, reload) {
  const parked = entries.filter((entry) => entry.kind === 'parked' && isWaiting(entry));
  if (!parked.length) return '';
  return el('fieldset', {}, el('legend', {}, `Parked ideas (${parked.length})`), parked.map((entry) =>
    el('div', { class: 'parked' }, el('p', { class: 'pre' }, currentInput(entry).text),
      el('button', { type: 'button', class: 'danger', onclick: guard('Deleting the idea', async () => {
        if (!confirm('Delete this idea?')) return;
        await saveEntry(deleteEntry(entry, new Date().toISOString()));
        await reload();
      }) }, 'Delete'))));
}
