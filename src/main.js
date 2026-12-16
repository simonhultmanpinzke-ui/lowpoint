import { boot } from './ui/app.js';
import { phoneSim } from './util/device.js';

// The app is laid out for the screen: no pinch or double-tap zoom of the page. iOS ignores
// user-scalable=no, so its pinch gesture is cancelled here. Places that handle two fingers themselves
// (the 3D view, the video stage: touch-action: none) still get them; this only stops the page zooming.
(function noPageZoom() {
  if (typeof document === 'undefined') return;
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, stop, { passive: false });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length < 2 || !e.cancelable) return;
    const own = e.target instanceof Element && e.target.closest('canvas, .stage, .v3d, [data-pinch]');
    if (!own) e.preventDefault();
  }, { passive: false });
  // trackpad/ctrl+wheel zoom on computers
  document.addEventListener('wheel', (e) => { if (e.ctrlKey && !(e.target instanceof Element && e.target.closest('canvas, .v3d, [data-pinch]'))) e.preventDefault(); }, { passive: false });
})();

// In the phone screen a computer shows (shell.js) the mouse must not bring the computer's extras: rules for
// a mouse (hover colours, fine-pointer layout tweaks) are switched off and those for touch switched on, so
// the app looks and behaves as it does on a phone. Scrollbars are hidden in styles.css (.phone-sim).
function asPhone(sheet) {
  let rules;
  try { rules = sheet.cssRules; } catch { return; }
  for (const r of rules) {
    if (r.cssRules) asPhone(r);
    if (!(r instanceof CSSMediaRule)) continue;
    const m = r.media.mediaText;
    const t = m.replace(/\(\s*(hover:\s*hover|pointer:\s*fine|any-hover:\s*hover|any-pointer:\s*fine)\s*\)/g, '(max-width: 0px)')
      .replace(/\(\s*(hover:\s*none|pointer:\s*coarse|any-pointer:\s*coarse)\s*\)/g, '(min-width: 0px)');
    if (t !== m) r.media.mediaText = t;
  }
}

// app.js is added by a script at the end of the page, so it can run before app.css has arrived: wait for it
const css = document.querySelector('link[href="app.css"]');
const cssReady = !css || css.sheet ? Promise.resolve()
  : new Promise((ok) => { css.addEventListener('load', ok, { once: true }); css.addEventListener('error', ok, { once: true }); });
cssReady.then(() => {
  if (phoneSim && css?.sheet) asPhone(css.sheet);
  boot();
});
