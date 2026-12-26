// Small helpers for building screens. Text always goes in as text, never as HTML.
import { topLayer } from './errors.js';

/** el('button', { class: 'primary', onclick: save }, 'Save') */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (['value', 'checked', 'disabled', 'hidden'].includes(name)) node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false && child !== ''));
  return node;
}

/** Japanese text, marked as such so the phone uses Japanese letter shapes and not Chinese ones. */
export const ja = (text, props = {}) => el('span', { lang: 'ja', ...props }, text);

export const field = (label, control) => el('label', { class: 'field' }, el('span', {}, label), control);
export const tick = (label, input) => el('label', { class: 'tick' }, input, el('span', {}, label));

/** `content` is text or a File. */
export function downloadFile(name, content) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: 'application/json' }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

let messageTimer = 0;
export function showMessage(text) {
  document.getElementById('message')?.remove();
  const box = el('div', { id: 'message', class: 'message', role: 'status' }, text);
  topLayer().append(box);
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => box.remove(), 3000);
}

/** Opens a pop-up. `build` receives a close function and returns the content. */
export function openDialog(build) {
  const dialog = el('dialog');
  dialog.append(...[build(() => dialog.remove())].flat().filter(Boolean));
  // The phone's Back button closes the pop-up by itself; this clears up after it.
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
