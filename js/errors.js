// The one place errors are shown. Anything not caught elsewhere ends up here.

/** An open pop-up covers the rest of the page, so messages have to be placed inside it. */
export const topLayer = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;

export function showError(error, action = '') {
  console.error(action, error);
  document.getElementById('error-banner')?.remove();
  const banner = document.createElement('div');
  banner.id = 'error-banner';
  banner.className = 'error-banner';
  banner.setAttribute('role', 'alert');
  const text = document.createElement('p');
  text.textContent = `${action ? action + ' failed: ' : ''}${error?.message || error}`;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close message';
  close.onclick = () => banner.remove();
  banner.append(text, close);
  topLayer().prepend(banner);
  banner.scrollIntoView();
}

/** Wraps an action: failures are shown with its name, and a second tap while it is still running is ignored. */
export function guard(action, work) {
  let isRunning = false;
  return async (...args) => {
    if (isRunning) return;
    isRunning = true;
    try { await work(...args); } catch (error) { showError(error, action); } finally { isRunning = false; }
  };
}

/** The same for forms. The browser must never submit the form itself, because that reloads the app. */
export function guardSubmit(action, work) {
  const run = guard(action, work);
  return (event) => { event.preventDefault(); return run(); };
}

export function catchEverything() {
  window.addEventListener('error', (event) => showError(event.error ?? event.message, 'App'));
  window.addEventListener('unhandledrejection', (event) => showError(event.reason, 'App'));
}
