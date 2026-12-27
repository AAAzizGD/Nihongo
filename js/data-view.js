// Update tab: update with Claude, export as a backup or for the PC, and import with review.
import { loadCategories } from './categories.js';
import { downloadFile, el, showMessage, tick } from './dom.js';
import { currentInput, grammarView, isWaiting, lastChangedAt, wordView } from './entries.js';
import { guard } from './errors.js';
import { FORMAT, applyImport, describeImport, makeDatabaseFile, readDatabaseFile } from './merge.js';
import { offlineStatus } from './offline.js';
import { parkButton, parkedList } from './parked-view.js';
import { readAnswer } from './phone-update.js';
import { phoneUpdateBox } from './phone-update-view.js';
import { loadDatabase, loadMeta, requestSafeStorage, saveDatabase, saveMeta } from './store.js';

function deviceName() {
  if (/Android/i.test(navigator.userAgent)) return 'phone';
  // An iPad reports itself as a Mac, but a Mac has no touch screen.
  return /iPad|iPhone/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ipad' : 'pc';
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

/** Entries that went into other ones. `row(id, label)` gives a tick to refuse it. */
const movedList = (heading, items, row) => (items.length ? el('fieldset', {}, el('legend', {}, `${heading} (${items.length})`),
  items.map(({ id, text, into }) => row(id, `${text} → ${into.join(', ')}`))) : '');

/** Both a database file and an answer from Claude can be opened. */
async function readFile(text, entries) {
  if (text.includes('"answers"') && !text.includes(FORMAT)) return readAnswer(text, entries, await loadCategories(), new Date().toISOString());
  return { incoming: readDatabaseFile(text), problems: [] };
}

/** `problems` are lines about anything that was left out. */
function renderReview(screen, source, incoming, local, problems = []) {
  const { sorted, tidied, duplicates, refreshed, suggested, completed, added, edited, deleted } = describeImport(local, incoming);
  const rejected = new Set();
  const corrected = completed.filter(({ corrections }) => corrections.length);
  const plain = completed.filter(({ corrections }) => !corrections.length);

  const tickRow = (id, label) => tick(label, el('input', { type: 'checkbox', checked: true, onchange: (event) => {
    if (event.target.checked) rejected.delete(id); else rejected.add(id);
  } }));
  const reviewRow = ({ entry, corrections }) => el('div', {},
    tickRow(entry.id, describeCompleted(entry)),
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
    refreshed ? el('p', {}, `New practice questions or a better place in the lists for ${refreshed} entries you already have.`) : '',
    movedList('Tidied up', tidied, tickRow),
    duplicates.length ? el('fieldset', {}, el('legend', {}, `Possible duplicates (${duplicates.length})`),
      duplicates.map((line) => el('p', {}, line)), el('p', { class: 'muted' }, 'Import them, then delete the one you do not need on the Words tab.')) : '',
    movedList('Parked ideas sorted', sorted, tickRow),
    suggested.length ? el('fieldset', {}, el('legend', {}, `Extra words from corrections (${suggested.length})`),
      el('p', { class: 'muted' }, 'Claude suggests these because of a correction. Untick the ones you do not want in your words.'),
      suggested.map(({ entry, from }) => el('div', {}, tickRow(entry.id, describeCompleted(entry)), el('p', { class: 'muted' }, `Goes with: ${from}`)))) : '',
    corrected.length ? el('fieldset', {}, el('legend', {}, `Corrected by Claude (${corrected.length})`), corrected.map(reviewRow)) : '',
    plain.length ? el('fieldset', {}, el('legend', {}, `Completed (${plain.length})`), plain.map(reviewRow)) : '',
    completed.length || tidied.length ? el('p', { class: 'muted' }, 'Untick anything you do not agree with. It stays as it is now, together with what was moved along with it.') : '',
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
      if (!chosen) return;
      const local = await loadDatabase();
      const { incoming, problems } = await readFile(await chosen.text(), local.entries);
      renderReview(screen, chosen.name, incoming, local, problems);
    }) });

  const updateBox = await phoneUpdateBox(live, async (incoming, problems) =>
    renderReview(screen, 'Claude’s answer', incoming, await loadDatabase(), problems), () => file.click());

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
    el('p', {}, el('a', { href: 'guide.html' }, 'How to use this app')),
    el('p', { class: 'muted' }, 'Import adds to what you have. Words added in the meantime are kept.'),
  );
}
