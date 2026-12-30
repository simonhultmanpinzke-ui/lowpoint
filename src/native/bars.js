// The clock and the battery at the top of the iPhone: white on a dark screen, black on a light one. The app is always light but for
// a few black screens, so this cannot be left to the phone's own dark mode.
let now = null;
export function barsOver(dark) {
  document.documentElement.classList.toggle('night', !!dark); // the page behind a dark screen is dark too, so nothing light shows at its edges
  if (now === dark) return; now = dark;
  const C = window.Capacitor, P = typeof C?.isNativePlatform === 'function' && C.isNativePlatform() ? C.Plugins?.SystemBars : null;
  try { Promise.resolve(P?.setStyle?.({ style: dark ? 'DARK' : 'LIGHT' })).catch(() => {}); } catch { /* an older shell */ }
}
