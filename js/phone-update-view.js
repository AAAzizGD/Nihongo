// The "nihongo update on this device" part of the Update tab.
import { loadCategories } from './categories.js';
import { downloadFile, el, field, openDialog, showMessage } from './dom.js';
import { isWaiting } from './entries.js';
import { guard, guardSubmit } from './errors.js';
import { listWork, makeRequest, nextBatch, readAnswer } from './phone-update.js';
import { loadEntries, loadStats } from './store.js';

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

/** Hands the file to the Claude app through the phone's Share menu, or saves it where there is no such menu. */
async function sendFile(text) {
  const file = new File([text], 'nihongo-for-claude.txt', { type: 'text/plain' });
  if (!navigator.canShare?.({ files: [file] })) {
    downloadFile(file.name, file);
    showMessage('Saved in Downloads. Attach it to a new Claude chat.');
    return;
  }
  try { await navigator.share({ files: [file] }); } catch (error) {
    // Closing the Share menu is not an error.
    if (error.name !== 'AbortError') throw error;
  }
}

/** `review(incoming, problems)` shows the result before anything is saved; `openFile()` lets the user pick the answer. */
export async function phoneUpdateBox(entries, review, openFile) {
  const stats = await loadStats();
  const work = listWork(entries, new Date().toISOString(), stats);
  if (!work.length) return '';
  const part = nextBatch(work);
  const waiting = work.filter(isWaiting).length;
  // Made beforehand: sharing and copying are only allowed straight after the tap.
  const [instructions, categories] = await Promise.all([loadInstructions(), loadCategories()]);
  const requestFor = (chosen) => makeRequest(instructions, categories, chosen, entries, stats);
  const [everything, onePart] = [requestFor(work), requestFor(part)];

  const steps = (...lines) => el('ol', {}, lines.map((line) => el('li', {}, line)));
  return el('fieldset', {}, el('legend', {}, 'nihongo update on this device'),
    el('p', {}, `${waiting} to complete, ${work.length - waiting} ready for new practice sentences.`),
    el('button', { type: 'button', class: 'primary wide', onclick: guard('Sending', () => sendFile(everything)) }, `Send everything to Claude (${work.length})`),
    el('div', { class: 'row' }, el('button', { type: 'button', onclick: openFile }, 'Open answer file')),
    steps('Tap Send and choose Claude. Send the file in a new chat.', 'Wait until Claude gives you a file. Download it.', 'Come back here and tap Open answer file.'),
    el('details', {}, el('summary', {}, 'No file from Claude? Copy and paste instead'),
      el('div', { class: 'row' },
        el('button', { type: 'button', onclick: guard('Copying', async () => {
          await navigator.clipboard.writeText(onePart);
          showMessage('Copied. Paste it into a new Claude chat.');
        }) }, `Copy ${part.length} of ${work.length}`),
        el('button', { type: 'button', onclick: () => openPasteForm(review) }, 'Paste answer')),
      el('p', { class: 'muted' }, 'This goes in parts. After importing, the next part is ready to copy.')));
}
