// Words tab: quick add, list, word details, edit, and flip cards.
import { categorySelect, loadCategories } from './categories.js';
import { openDeck, readSize, sizeSelect } from './deck.js';
import { el, field, ja, openDialog, showMessage, tick } from './dom.js';
import { deleteEntry, editEntry, editableFields, newWord, readTypedWord, wordView } from './entries.js';
import { exampleBox, makeEntryList } from './entry-list.js';
import { guard, guardSubmit } from './errors.js';
import { parkButton } from './parked-view.js';
import { loadEntries, loadMeta, loadStats, requestSafeStorage, saveEntry, saveMeta } from './store.js';
import { weakWordIds } from './word-quiz-logic.js';

const describeWord = (entry) => {
  const { kanji, kana, romaji, meaning, category } = wordView(entry);
  const reading = kanji && kana ? `${kana} · ` : '';
  return { title: kanji || kana || romaji, subtitle: `${reading}${romaji || 'reading not known yet'} · ${meaning}`, category };
};

/** The word form, used for both adding and editing. */
function wordForm(values, buttonLabel, extraFields, save) {
  const text = el('input', { type: 'text', value: values.text, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
  const isLoanword = el('input', { type: 'checkbox', checked: values.isLoanword });
  const meaning = el('input', { type: 'text', value: values.meaning, autocomplete: 'off' });
  const note = el('input', { type: 'text', value: values.note, autocomplete: 'off' });
  const preview = el('p', { class: 'muted', role: 'status' });

  const refresh = () => {
    if (!text.value.trim()) { preview.textContent = ''; return; }
    const { kana, romaji, kanji } = readTypedWord(text.value, isLoanword.checked);
    if (kana) preview.replaceChildren('Will be saved as ', ja(kana), ` (${romaji})`);
    else if (kanji) preview.textContent = 'Kanji: the reading will be added at the next update.';
    else preview.textContent = 'Could not turn this into kana. It is still saved. If it is a loanword, tick the box below.';
  };
  text.addEventListener('input', refresh);
  isLoanword.addEventListener('change', refresh);
  refresh();

  return el('form', { onsubmit: guardSubmit('Saving the word', async () => {
    const form = { text: text.value.trim(), isLoanword: isLoanword.checked, meaning: meaning.value.trim(), note: note.value.trim() };
    if (!form.text || !form.meaning) { showMessage('Fill in the word and the meaning.'); return; }
    await save(form);
  }) },
  field('Word (romaji or kana)', text), preview,
  tick('Loanword (katakana)', isLoanword),
  field('Meaning', meaning), field('Note (optional)', note), extraFields,
  el('button', { class: 'primary', type: 'submit' }, buttonLabel));
}

function openAddForm(words, onSaved) {
  openDialog((close) => [
    el('h1', {}, 'Add word'),
    wordForm({ text: '', isLoanword: false, meaning: '', note: '' }, 'Save', null, async (form) => {
      const { kana } = readTypedWord(form.text, form.isLoanword);
      const same = kana && words.find((entry) => wordView(entry).kana === kana);
      if (same && !confirm(`You already have ${kana} (${wordView(same).meaning}). Add it anyway?`)) return;
      await saveEntry(newWord(form, new Date().toISOString()));
      close();
      showMessage('Saved');
      await requestSafeStorage();
      await onSaved();
    }),
    el('div', { class: 'row' }, el('button', { onclick: close }, 'Cancel')),
  ]);
}

function openEditForm(entry, categories, onSaved) {
  const values = editableFields(entry);
  const category = categorySelect(categories, [values.category], values.category, 'No category');
  openDialog((close) => [
    el('h1', {}, 'Edit word'),
    wordForm(values, 'Save changes', field('Category', category), async (form) => {
      await saveEntry(editEntry(entry, { ...form, category: category.value }, new Date().toISOString()));
      close();
      await onSaved();
    }),
    el('div', { class: 'row' }, el('button', { onclick: close }, 'Cancel')),
  ]);
}

function openWord(entry, categories, onSaved) {
  const { kanji, kana, romaji, meaning, category, note, done } = wordView(entry);
  const formRow = ([name, value]) => el('tr', {}, el('th', {}, name), el('td', {}, ja(value)));
  openDialog((close) => [
    el('div', { class: 'big-word', lang: 'ja' }, kanji || kana || romaji),
    el('p', {}, kanji ? ja(kana) : '', kanji && kana ? ' · ' : '', romaji),
    el('p', {}, el('strong', {}, meaning)),
    el('p', { class: 'muted' }, [category, done?.wordType, done?.verbGroup].filter(Boolean).join(' · ')),
    done?.forms ? el('table', {}, Object.entries(done.forms).map(formRow)) : '',
    done?.example ? exampleBox(done.example) : '',
    done?.note ? el('p', { class: 'pre' }, done.note) : '',
    note ? el('p', { class: 'pre' }, `My note: ${note}`) : '',
    done ? el('p', { class: 'muted' }, `You typed: ${entry.user.text} – ${entry.user.meaning}`)
      : el('p', { class: 'notice' }, 'Waiting for update: kanji, category and an example will be added then.'),
    el('div', { class: 'row' },
      el('button', { onclick: () => { close(); openEditForm(entry, categories, onSaved); } }, 'Edit'),
      el('button', { class: 'danger', onclick: guard('Deleting the word', async () => {
        if (!confirm(`Delete ${kanji || kana || romaji}?`)) return;
        await saveEntry(deleteEntry(entry, new Date().toISOString()));
        close();
        await onSaved();
      }) }, 'Delete'),
      el('button', { onclick: close }, 'Close')),
  ]);
}

/** Shows the drawn cards one by one. `again` draws the next lot. */
function showCards(cards, frontSide, markSeen, again) {
  let index = 0;
  let isFlipped = false;
  const card = el('button', { type: 'button', class: 'flip-card', onclick: () => { isFlipped = !isFlipped; show(); } });
  const count = el('p', { class: 'muted' });
  const next = el('button', { type: 'button', class: 'primary' });

  function show() {
    const { kanji, kana, romaji, meaning } = wordView(cards[index]);
    const japanese = [el('span', { class: 'big-word', lang: 'ja' }, kana || kanji || romaji), kanji && kana ? el('div', { lang: 'ja' }, kanji) : ''];
    const sides = {
      japanese: [...japanese, isFlipped ? el('div', { class: 'muted' }, romaji) : ''],
      meaning: [el('strong', {}, meaning)],
    };
    const hidden = frontSide === 'japanese' ? 'meaning' : 'japanese';
    card.replaceChildren(...sides[frontSide], ...(isFlipped ? sides[hidden] : [el('div', { class: 'muted' }, 'Tap to turn')]));
    count.textContent = `Card ${index + 1} of ${cards.length}`;
    next.textContent = index === cards.length - 1 ? 'More cards' : 'Next';
  }
  const move = guard('Showing the card', async (step) => {
    index = Math.max(0, index + step);
    isFlipped = false;
    show();
    await markSeen(cards[index].id);
  });
  openDialog((close) => {
    next.addEventListener('click', guard('Drawing more cards', async () => {
      if (index < cards.length - 1) { await move(1); return; }
      close();
      await again();
    }));
    return [count, card, el('div', { class: 'row' },
      el('button', { type: 'button', onclick: () => move(-1) }, 'Back'),
      el('button', { type: 'button', onclick: close }, 'Close'),
      next)];
  });
  move(0);
}

async function openFlipCards(entries) {
  const settings = { size: '20', frontSide: 'japanese', ...await loadMeta('cardSettings', {}) };
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  async function draw() {
    const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
    const { chosen, markSeen } = await openDeck('cards', [...byId.keys()], weakWordIds(entries, stats), readSize(settings.size, entries.length));
    showCards(chosen.map((id) => byId.get(id)), settings.frontSide, markSeen, draw);
  }

  const side = el('select', { onchange: (event) => { settings.frontSide = event.target.value; } },
    el('option', { value: 'japanese' }, 'Japanese first'), el('option', { value: 'meaning' }, 'English first'));
  side.value = settings.frontSide;
  openDialog((close) => [
    el('h1', {}, 'Flip cards'),
    el('p', { class: 'muted' }, `Random cards from ${entries.length} words. Each comes up once before any repeats, except words you got wrong in the quiz.`),
    field('How many', sizeSelect(settings.size, (event) => { settings.size = event.target.value; })),
    field('Show', side),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: close }, 'Cancel'),
      el('button', { type: 'button', class: 'primary', onclick: guard('Drawing the cards', async () => {
        await saveMeta('cardSettings', settings);
        close();
        await draw();
      }) }, 'Start')),
  ]);
}

export async function renderWords(screen) {
  const [entries, categories] = await Promise.all([loadEntries(), loadCategories()]);
  const words = entries.filter((entry) => entry.kind === 'word' && !entry.deletedAt);
  const reload = () => renderWords(screen);
  const list = makeEntryList(words, categories.word, describeWord,
    (entry) => openWord(entry, categories.word, reload), 'No words yet. Add the first one you learned today.');

  screen.replaceChildren(
    el('h1', {}, 'Words'),
    el('div', { class: 'row' },
      el('button', { class: 'primary', onclick: () => openAddForm(words, reload) }, '+ Add word'),
      el('button', { disabled: !words.length, onclick: guard('Opening flip cards', async () => {
        const shown = list.shown();
        if (shown.length) await openFlipCards(shown); else showMessage('No words match the search.');
      }) }, 'Flip cards'),
      parkButton()),
    list.node,
  );
}
