// The "Update with Claude" part of the Update tab.
import { loadCategories } from './categories.js';
import { el, field, openDialog, showMessage } from './dom.js';
import { isWaiting } from './entries.js';
import { guard, guardSubmit } from './errors.js';
import { listWork, makeRequest, nextBatch, readAnswer } from './phone-update.js';
import { loadEntries } from './store.js';

async function loadInstructions() {
  const response = await fetch('data/claude-instructions.txt');
  if (!response.ok) throw new Error('The instructions for Claude could not be loaded.');
  return response.text();
}

function openPasteForm(review) {
  const text = el('textarea', { placeholder: 'Paste Claude’s answer here' });
  const read = async () => {
    const [entries, categories] = await Promise.all([loadEntries(), loadCategories()]);
    return readAnswer(text.value, entries, categories, new Date().toISOString());
  };
  openDialog((close) => [
    el('h1', {}, 'Paste answer'),
    el('form', { onsubmit: guardSubmit('Reading the answer', async () => {
      if (!text.value.trim()) { showMessage('Paste the answer first.'); return; }
      const { incoming, problems } = await read();
      if (!incoming.entries.length) throw new Error(`Nothing to import. ${problems.join('. ')}`);
      close();
      await review(incoming, problems);
    }) }, field('Claude’s answer', text),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: close }, 'Cancel'),
      el('button', { type: 'button', onclick: guard('Pasting (hold your finger on the box and choose Paste instead)', async () => {
        text.value = await navigator.clipboard.readText();
      }) }, 'Paste'),
      el('button', { type: 'submit', class: 'primary' }, 'Check'))),
  ]);
}

/** `review(incoming, problems)` shows the result before anything is saved. */
export async function phoneUpdateBox(entries, review) {
  const work = listWork(entries, new Date().toISOString());
  if (!work.length) return '';
  const batch = nextBatch(work);
  const waiting = work.filter(isWaiting).length;
  // Made beforehand: an iPad only allows copying straight after the tap.
  const request = makeRequest(await loadInstructions(), await loadCategories(), batch, entries);

  const copy = guard('Copying', async () => {
    await navigator.clipboard.writeText(request);
    showMessage('Copied. Paste it into a new Claude chat.');
  });

  return el('fieldset', {}, el('legend', {}, 'nihongo update on this device'),
    el('p', {}, `${waiting} to complete, ${work.length - waiting} ready for new practice sentences.`),
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'primary', onclick: copy }, `Copy for Claude (${batch.length === work.length ? work.length : `${batch.length} of ${work.length}`})`),
      el('button', { type: 'button', onclick: () => openPasteForm(review) }, 'Paste answer')),
    el('ol', {},
      el('li', {}, 'Tap Copy for Claude.'),
      el('li', {}, 'In the Claude app, start a new chat, paste and send.'),
      el('li', {}, 'Copy the answer with the copy button on the code block.'),
      el('li', {}, 'Come back here and tap Paste answer.')),
    batch.length < work.length ? el('p', { class: 'muted' }, 'After importing, the next part is ready to copy here. You can stop after any part.') : '');
}
