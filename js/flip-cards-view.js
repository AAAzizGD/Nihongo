// Flip cards with Hard / Medium / Easy, opened from the Words tab.
import { DEFAULT_SCHEDULE, cardKey, nextDays, rateCard, sortCards } from './card-schedule.js';
import { readSize, sizeSelect } from './deck.js';
import { el, field, openDialog } from './dom.js';
import { wordView } from './entries.js';
import { guard } from './errors.js';
import { loadMeta, loadStats, saveMeta, saveStat } from './store.js';

const RATINGS = { hard: 'Hard', medium: 'Medium', easy: 'Easy' };
const DAYS = [1, 2, 3, 4, 5, 7, 10, 14];
const GROWTH = { 1: 'Stays the same', 1.3: 'Slowly longer', 1.8: 'Longer', 2.5: 'Much longer' };
// A Hard card returns after this many other cards in the same session.
const REPEAT_AFTER = 5;

const inDays = (days) => (Math.round(days) === 1 ? '1 day' : `${Math.round(days)} days`);

function cardFace(entry, front, isFlipped) {
  const { kanji, kana, romaji, meaning } = wordView(entry);
  const japanese = [el('span', { class: 'big-word', lang: 'ja' }, kana || kanji || romaji),
    kanji && kana ? el('div', { lang: 'ja' }, kanji) : '', isFlipped ? el('div', { class: 'muted' }, romaji) : ''];
  const sides = { japanese, meaning: [el('strong', {}, meaning)] };
  const back = front === 'japanese' ? 'meaning' : 'japanese';
  return [...sides[front], ...(isFlipped ? sides[back] : [el('div', { class: 'muted' }, 'Tap to turn')])];
}

/** One session. `again` starts the next one. */
function playCards(cards, front, schedule, stats, again) {
  const queue = [...cards];
  const ratings = new Map();
  let isFlipped = false;

  const count = el('p', { class: 'muted' });
  const card = el('button', { type: 'button', class: 'flip-card', onclick: () => { isFlipped = !isFlipped; show(); } });
  const buttons = el('div', { class: 'row ratings' });
  const closeRow = el('div', { class: 'row' });

  const rate = guard('Saving the card', async (rating) => {
    const entry = queue[0];
    // A repeat in the same session is practice: the first rating decides the day it returns.
    if (!ratings.has(entry.id)) {
      const key = cardKey(entry.id, front);
      const record = rateCard(stats.get(key), key, rating, schedule, new Date());
      await saveStat(record);
      stats.set(key, record);
      ratings.set(entry.id, rating);
    }
    queue.shift();
    if (rating === 'hard') queue.splice(REPEAT_AFTER, 0, entry);
    isFlipped = false;
    show();
  });

  function ratingButton([rating, label]) {
    const { id } = queue[0];
    const returns = ratings.has(id) ? (rating === 'hard' ? 'once more' : 'done for now')
      : inDays(nextDays(stats.get(cardKey(id, front)), rating, schedule, new Date()));
    return el('button', { type: 'button', class: rating, onclick: () => rate(rating) }, label, el('small', {}, returns));
  }

  function show() {
    if (!queue.length) { finish(); return; }
    count.textContent = `${queue.length} left${ratings.has(queue[0].id) ? ' · repeat' : ''}`;
    card.replaceChildren(...cardFace(queue[0], front, isFlipped));
    buttons.replaceChildren(...(isFlipped ? Object.entries(RATINGS).map(ratingButton) : [el('p', { class: 'muted' }, 'Turn the card, then choose how well you knew it.')]));
  }

  function finish() {
    const totals = Object.entries(RATINGS).map(([rating, label]) => `${label} ${[...ratings.values()].filter((given) => given === rating).length}`);
    count.textContent = 'Finished';
    card.replaceWith(el('p', {}, `${cards.length} cards: ${totals.join(' · ')}`));
    buttons.remove();
    closeRow.append(el('button', { type: 'button', class: 'primary', onclick: again }, 'More cards'));
  }

  openDialog((close) => {
    const next = again;
    again = guard('Drawing more cards', async () => { close(); await next(); });
    closeRow.append(el('button', { type: 'button', onclick: close }, 'Close'));
    return [count, card, buttons, closeRow];
  });
  show();
}

/** Saved at once, so a change also counts if the user then cancels. */
function scheduleSettings(schedule) {
  const choose = (name, options) => {
    const select = el('select', { onchange: guard('Saving the setting', async (event) => {
      schedule[name] = Number(event.target.value);
      await saveMeta('cardSchedule', schedule);
    }) }, options.map(([value, label]) => el('option', { value }, label)));
    select.value = String(schedule[name]);
    return select;
  };
  const days = DAYS.map((number) => [number, inDays(number)]);
  const growth = Object.entries(GROWTH);
  return el('details', {}, el('summary', {}, 'When cards come back'),
    field('Hard: again in the same session, then after', choose('hardDays', days)),
    field('Medium: first after', choose('mediumDays', days)),
    field('Medium: each next time', choose('mediumGrowth', growth)),
    field('Easy: first after', choose('easyDays', days)),
    field('Easy: each next time', choose('easyGrowth', growth)),
    el('p', { class: 'muted' }, 'A change counts from the next time you rate a card.'));
}

export async function openFlipCards(entries) {
  const settings = { size: '20', frontSide: 'japanese', ...await loadMeta('cardSettings', {}) };
  const schedule = { ...DEFAULT_SCHEDULE, ...await loadMeta('cardSchedule', {}) };
  const stats = new Map((await loadStats()).map((stat) => [stat.key, stat]));
  const sorted = () => sortCards(entries, settings.frontSide, stats, new Date());

  function draw() {
    const { due, fresh, later } = sorted();
    const ready = [...due, ...fresh];
    // With nothing due, practise ahead instead of refusing.
    const cards = ready.length ? ready : later;
    playCards(cards.slice(0, readSize(settings.size, cards.length)), settings.frontSide, schedule, stats, draw);
  }

  const status = el('p', { class: 'muted' });
  const refresh = () => {
    const { due, fresh, later } = sorted();
    status.textContent = `${due.length} due today, ${fresh.length} new, ${later.length} for later.`
      + (due.length + fresh.length ? '' : ' Nothing is due, so this practises the next ones early.');
  };
  const side = el('select', { onchange: (event) => { settings.frontSide = event.target.value; refresh(); } },
    el('option', { value: 'japanese' }, 'Japanese first'), el('option', { value: 'meaning' }, 'English first'));
  side.value = settings.frontSide;
  refresh();

  openDialog((close) => [
    el('h1', {}, 'Flip cards'),
    status,
    field('How many at most', sizeSelect(settings.size, (event) => { settings.size = event.target.value; })),
    field('Show', side),
    scheduleSettings(schedule),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: close }, 'Cancel'),
      el('button', { type: 'button', class: 'primary', onclick: guard('Drawing the cards', async () => {
        await saveMeta('cardSettings', settings);
        close();
        draw();
      }) }, 'Start')),
  ]);
}
