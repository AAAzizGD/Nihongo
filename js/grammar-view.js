// Grammar tab: rough notes in, full explanations out after an update.
import { categorySelect, loadCategories } from './categories.js';
import { el, field, openDialog, showMessage } from './dom.js';
import { currentInput, deleteEntry, editEntry, editableFields, findLive, grammarView, newGrammar, wordView } from './entries.js';
import { exampleBox, makeEntryList } from './entry-list.js';
import { guard, guardSubmit } from './errors.js';
import { parkButton } from './parked-view.js';
import { loadEntries, requestSafeStorage, saveEntry } from './store.js';

const describeNote = (entry) => {
  const { title, category, order, done } = grammarView(entry);
  return { title, subtitle: done ? done.explanation.slice(0, 70) : '', category, order };
};

function openNoteForm(heading, values, extraField, save, onSaved) {
  const text = el('textarea', { value: values.text, placeholder: 'e.g. past of desu is deshita' });
  openDialog((close) => [
    el('h1', {}, heading),
    el('form', { onsubmit: guardSubmit('Saving the note', async () => {
      if (!text.value.trim()) { showMessage('Write something first.'); return; }
      await save(text.value.trim());
      close();
      showMessage('Saved');
      await onSaved();
    }) },
    field('What did you learn? Rough is fine.', text), extraField,
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: close }, 'Cancel'),
      el('button', { class: 'primary', type: 'submit' }, 'Save'))),
  ]);
}

function textList(heading, lines) {
  return lines?.length ? [el('h2', {}, heading), el('ul', {}, lines.map((line) => el('li', {}, line)))] : '';
}

export async function renderGrammar(screen) {
  const [allEntries, categories] = await Promise.all([loadEntries(), loadCategories()]);
  const entries = allEntries.filter((entry) => !entry.deletedAt);
  const byId = new Map(allEntries.map((entry) => [entry.id, entry]));
  const notes = entries.filter((entry) => entry.kind === 'grammar');
  const reload = () => renderGrammar(screen);

  const addNote = () => openNoteForm('Add grammar note', { text: '' }, null, async (text) => {
    await saveEntry(newGrammar({ text }, new Date().toISOString()));
  }, async () => { await reload(); await requestSafeStorage(); });

  function editNote(entry) {
    const values = editableFields(entry);
    const category = categorySelect(categories.grammar, [values.category], values.category, 'No topic');
    openNoteForm('Edit grammar note', values, field('Topic', category), async (text) => {
      await saveEntry(editEntry(entry, { text, category: category.value }, new Date().toISOString()));
    }, reload);
  }

  function linkButton(linked, close) {
    if (linked.kind === 'grammar') return el('button', { onclick: () => { close(); openNote(linked); } }, grammarView(linked).title);
    const word = wordView(linked);
    return el('p', {}, `${word.kanji || word.kana} – ${word.meaning}`);
  }

  // Several links can lead to the same entry after tidying up.
  const linkedEntries = (ids) => [...new Set(ids.flatMap((id) => findLive(byId, id)))].filter(({ kind }) => kind !== 'parked');

  function openNote(entry) {
    const { title, category, done } = grammarView(entry);
    openDialog((close) => [
      el('h1', {}, title),
      category ? el('p', { class: 'muted' }, category) : '',
      done ? el('p', { class: 'pre' }, done.explanation)
        : el('p', { class: 'notice' }, 'Waiting for update: the full explanation and examples will be added then.'),
      ...[textList('How to form it', done?.formation)].flat(),
      ...(done?.examples?.length ? [el('h2', {}, 'Examples'), ...done.examples.map(exampleBox)] : []),
      ...[textList('Common mistakes', done?.mistakes)].flat(),
      ...(done?.links?.length ? [el('h2', {}, 'Related'), ...linkedEntries(done.links).map((linked) => linkButton(linked, close))] : []),
      el('h2', {}, 'My note'),
      el('p', { class: 'pre' }, currentInput(entry).text),
      el('div', { class: 'row' },
        el('button', { onclick: () => { close(); editNote(entry); } }, 'Edit'),
        el('button', { class: 'danger', onclick: guard('Deleting the note', async () => {
          if (!confirm('Delete this note?')) return;
          await saveEntry(deleteEntry(entry, new Date().toISOString()));
          close();
          await reload();
        }) }, 'Delete'),
        el('button', { onclick: close }, 'Close')),
    ]);
  }

  screen.replaceChildren(
    el('h1', {}, 'Grammar'),
    el('div', { class: 'row' }, el('button', { class: 'primary', onclick: addNote }, '+ Add note'), parkButton()),
    makeEntryList(notes, categories.grammar, describeNote, openNote, 'No notes yet. Rough is fine: “past of desu is deshita”.').node,
  );
}
