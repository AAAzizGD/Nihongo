// Update tab: update with Claude, export as a backup or for the PC, and import with review.
import { el, showMessage, tick } from './dom.js';
import { currentInput, grammarView, isWaiting, lastChangedAt, wordView } from './entries.js';
import { guard } from './errors.js';
import { applyImport, describeImport, makeDatabaseFile, readDatabaseFile } from './merge.js';
import { offlineStatus } from './offline.js';
import { parkButton, parkedList } from './parked-view.js';
import { phoneUpdateBox } from './phone-update-view.js';
import { loadDatabase, loadMeta, requestSafeStorage, saveDatabase, saveMeta } from './store.js';

function deviceName() {
  if (/Android/i.test(navigator.userAgent)) return 'phone';
  // An iPad reports itself as a Mac, but a Mac has no touch screen.
  return /iPad|iPhone/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ipad' : 'pc';
}

function downloadFile(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function exportDatabase(screen) {
  const now = new Date().toISOString();
  const name = `nihongo-${deviceName()}-${now.slice(0, 16).replace(/[T:]/g, '-')}.json`;
  downloadFile(name, makeDatabaseFile(await loadDatabase(), now));
  await saveMeta('lastExportAt', now);
  await renderData(screen);
  showMessage(`Export started: ${name}. Check it is in Downloads.`);
}

function describeCompleted(entry) {
  if (entry.kind === 'grammar') return grammarView(entry).title;
  const { kanji, kana, romaji, meaning, category } = wordView(entry);
  return `${kanji || kana} (${romaji}) – ${meaning} · ${category}`;
}

/** `problems` are lines about anything that was left out. */
function renderReview(screen, source, incoming, local, problems = []) {
  const { sorted, duplicates, newPractice, completed, added, edited, deleted } = describeImport(local, incoming);
  const rejected = new Set();
  const corrected = completed.filter(({ corrections }) => corrections.length);
  const plain = completed.filter(({ corrections }) => !corrections.length);

  const reviewRow = ({ entry, corrections }) => el('div', {},
    tick(describeCompleted(entry), el('input', { type: 'checkbox', checked: true, onchange: (event) => {
      if (event.target.checked) rejected.delete(entry.id); else rejected.add(entry.id);
    } })),
    entry.kind === 'word' ? el('p', { class: 'muted' }, `You typed: ${currentInput(entry).text} – ${currentInput(entry).meaning}`) : '',
    corrections.map((line) => el('p', { class: 'notice' }, `Corrected: ${line}`)));

  const importNow = guard('Importing', async () => {
    // Read again, in case something was added since the file was opened.
    await saveDatabase(applyImport(await loadDatabase(), incoming, rejected));
    await requestSafeStorage();
    await renderData(screen);
    showMessage('Import finished');
  });

  screen.replaceChildren(
    el('h1', {}, 'Check before importing'),
    el('p', { class: 'muted' }, source),
    problems.length ? el('fieldset', {}, el('legend', {}, `Left out (${problems.length})`), problems.map((line) => el('p', {}, line))) : '',
    el('p', {}, `New: ${added}. Edited on another device: ${edited}. Deleted there: ${deleted}.`),
    newPractice ? el('p', {}, `New practice questions for ${newPractice} entries you already have.`) : '',
    duplicates.length ? el('fieldset', {}, el('legend', {}, `Possible duplicates (${duplicates.length})`),
      duplicates.map((line) => el('p', {}, line)), el('p', { class: 'muted' }, 'Import them, then delete the one you do not need on the Words tab.')) : '',
    sorted.length ? el('fieldset', {}, el('legend', {}, `Parked ideas sorted (${sorted.length})`),
      sorted.map(({ text, into }) => el('p', {}, `${text} → ${into.join(', ')}`))) : '',
    corrected.length ? el('fieldset', {}, el('legend', {}, `Corrected by Claude (${corrected.length})`), corrected.map(reviewRow)) : '',
    plain.length ? el('fieldset', {}, el('legend', {}, `Completed (${plain.length})`), plain.map(reviewRow)) : '',
    completed.length ? el('p', { class: 'muted' }, 'Untick anything you do not agree with. It stays waiting.') : '',
    el('div', { class: 'row' },
      el('button', { onclick: guard('Going back', () => renderData(screen)) }, 'Cancel'),
      el('button', { class: 'primary', onclick: importNow }, 'Import')),
  );
  window.scrollTo(0, 0);
}

export async function renderData(screen) {
  const [database, lastExportAt] = await Promise.all([loadDatabase(), loadMeta('lastExportAt', '')]);
  const live = database.entries.filter((entry) => !entry.deletedAt);
  const notBackedUp = database.entries.filter((entry) => lastChangedAt(entry) > lastExportAt).length;

  const file = el('input', { type: 'file', hidden: true,
    onchange: guard('Reading the file', async (event) => {
      const [chosen] = event.target.files;
      event.target.value = '';
      if (chosen) renderReview(screen, chosen.name, readDatabaseFile(await chosen.text()), await loadDatabase());
    }) });

  const updateBox = await phoneUpdateBox(live, async (incoming, problems) =>
    renderReview(screen, 'Claude’s answer', incoming, await loadDatabase(), problems));

  screen.replaceChildren(
    el('h1', {}, 'Update & backup'),
    el('p', {}, `${live.filter(({ kind }) => kind === 'word').length} words, ${live.filter(({ kind }) => kind === 'grammar').length} grammar notes. `
      + `${live.filter(isWaiting).length} waiting for update.`),
    notBackedUp ? el('p', { class: 'notice' }, `${notBackedUp} changes are only on this device. Export to back them up.`) : '',
    el('p', { class: 'muted' }, lastExportAt ? `Last export: ${new Date(lastExportAt).toLocaleString()}` : 'Never exported.'),
    offlineStatus,
    updateBox,
    parkedList(live, () => renderData(screen)),
    el('div', { class: 'row' },
      el('button', { class: 'primary', onclick: guard('Exporting', () => exportDatabase(screen)) }, 'Export'),
      el('button', { onclick: () => file.click() }, 'Import'),
      parkButton(() => renderData(screen))),
    file,
    el('details', {}, el('summary', {}, 'Update on the PC instead'), el('ol', {},
      el('li', {}, 'Tap Export. The file goes to Downloads.'),
      el('li', {}, 'Copy it to database\\inbox in the project folder on the PC.'),
      el('li', {}, 'Open a Claude chat there and say “nihongo update”.'),
      el('li', {}, 'Copy the new file from database\\outbox to this device and tap Import.'))),
    el('p', { class: 'muted' }, 'Import adds to what you have. Words added in the meantime are kept.'),
  );
}
