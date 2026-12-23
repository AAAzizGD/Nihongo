// Saves the app on the phone and tells the user whether it is ready to use without internet.
import { el } from './dom.js';

/** One line of status, shown on the Quiz and Update tabs. */
export const offlineStatus = el('p', { class: 'muted', role: 'status' }, 'Saving the app for offline use…');

function show(text, isWarning = false) {
  offlineStatus.textContent = text;
  offlineStatus.className = isWarning ? 'notice' : 'muted';
}

function watchDownload(registration) {
  const worker = registration.installing;
  const isUpdate = Boolean(registration.active);
  worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && isUpdate) show('A new version is saved. Close the app fully and open it again to use it.', true);
    if (worker.state === 'redundant' && !isUpdate) show('Not saved for offline use yet. Stay online, then close and reopen the app.', true);
  });
}

export async function startOffline() {
  if (!('serviceWorker' in navigator)) { show('This browser cannot save the app for offline use.', true); return; }
  navigator.serviceWorker.ready.then(() => show('✓ Ready to use offline'));
  try {
    const registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    watchDownload(registration);
    registration.addEventListener('updatefound', () => watchDownload(registration));
  } catch (error) {
    console.error('Offline set-up', error);
    if (!navigator.serviceWorker.controller) show('Not saved for offline use yet. Stay online, then close and reopen the app.', true);
  }
}
