// Dark or light. The app is dark unless the golfer says otherwise: dark, light, or as the phone is ("auto"). index.html sets the same thing
// before the first picture, so nothing flashes. The colours themselves are in theme.css.
import { barsAgain } from '../native/bars.js';

const KEY = 'tourline:look', phone = () => window.matchMedia?.('(prefers-color-scheme: dark)');
let mode = 'dark';
try { const v = localStorage.getItem(KEY); if (/^(dark|light|auto)$/.test(v)) mode = v; } catch { /* storage may be unavailable */ }

export const look = () => mode;
export const isDark = () => (mode === 'auto' ? !!phone()?.matches : mode === 'dark');

const put = () => {
  const d = document.documentElement, t = isDark() ? 'dark' : 'light'; if (d.dataset.theme === t) return; d.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#11100E' : '#ECEAE4'); barsAgain();
  document.dispatchEvent(new CustomEvent('lowpoint:look', { detail: t }));
};
/** Turns the lights on or off: the whole page changes in one soft cut, as iOS does it */
export function setLook(v) {
  mode = /^(dark|light|auto)$/.test(v) ? v : 'dark'; try { localStorage.setItem(KEY, mode); } catch { /* ignore */ }
  const d = document.documentElement; if ((d.dataset.theme === 'dark') === isDark()) return;
  d.classList.add('turning'); put(); clearTimeout(setLook.t); setLook.t = setTimeout(() => d.classList.remove('turning'), 420);
}
export function followLook() {
  put(); phone()?.addEventListener?.('change', () => { if (mode === 'auto') put(); });
  // the page the preview stands in writes its own look on us: what the golfer picked wins (counted, so that two of these can never play ping-pong)
  let n = 0; new MutationObserver(() => { if ((document.documentElement.dataset.theme === 'dark') !== isDark() && n++ < 40) put(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
