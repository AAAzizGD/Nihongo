// Chooses which cards or questions come next, so that everything is seen once before anything repeats.
import { el } from './dom.js';
import { loadMeta, saveMeta } from './store.js';

// At most this share of a round is things answered wrong last time; the rest is new to this pass.
const WEAK_SHARE = 0.25;
const SIZES = [10, 20, 50, 100];

function shuffle(items, random) {
  return items.map((item) => ({ item, order: random() })).sort((a, b) => a.order - b.order).map(({ item }) => item);
}

/**
 * Picks `count` ids at random. `seen` holds the ids already shown in this pass.
 * Returns the chosen ids and the `seen` list to carry on with (emptied when a new pass starts).
 */
export function drawIds(ids, seen, weakIds, count, random = Math.random) {
  const seenSet = new Set(seen);
  const weak = shuffle(ids.filter((id) => weakIds.has(id)), random).slice(0, Math.floor(count * WEAK_SHARE));
  const rest = ids.filter((id) => !weak.includes(id));
  const unseen = shuffle(rest.filter((id) => !seenSet.has(id)), random);
  const wanted = Math.min(count, ids.length) - weak.length;
  if (unseen.length >= wanted) return { chosen: shuffle([...weak, ...unseen.slice(0, wanted)], random), seen };

  const again = shuffle(rest.filter((id) => seenSet.has(id)), random).slice(0, wanted - unseen.length);
  const pool = new Set(ids);
  return { chosen: shuffle([...weak, ...unseen, ...again], random), seen: seen.filter((id) => !pool.has(id)) };
}

/** Draws from a named deck whose progress is remembered. Call `markSeen(id)` when an item has really been shown. */
export async function openDeck(name, ids, weakIds, count) {
  const key = `seen:${name}`;
  const { chosen, seen } = drawIds(ids, await loadMeta(key, []), weakIds, count);
  const seenNow = new Set(seen);
  return { chosen, markSeen: (id) => { seenNow.add(id); return saveMeta(key, [...seenNow]); } };
}

/** Drop-down for how many to review. The value 'all' means everything available. */
export function sizeSelect(selected, onchange) {
  const select = el('select', { onchange }, SIZES.map((size) => el('option', { value: String(size) }, String(size))),
    el('option', { value: 'all' }, 'All'));
  select.value = selected;
  return select;
}

export const readSize = (value, available) => (value === 'all' ? available : Math.min(Number(value), available));
