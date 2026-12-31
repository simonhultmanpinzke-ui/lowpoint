// The clock and the battery at the top of the iPhone: white on a dark screen, black on a light one. The golfer picks dark or light in the
// app (ui/theme.js) and a few screens are black in both, so this cannot be left to the phone's own dark mode.
let now = null, black = false;
const put = () => {
  const dark = black || document.documentElement.dataset.theme === 'dark'; if (now === dark) return; now = dark;
  const C = window.Capacitor, P = typeof C?.isNativePlatform === 'function' && C.isNativePlatform() ? C.Plugins?.SystemBars : null;
  try { Promise.resolve(P?.setStyle?.({ style: dark ? 'DARK' : 'LIGHT' })).catch(() => {}); } catch { /* an older shell */ }
};
export function barsOver(dark) {
  black = !!dark; document.documentElement.classList.toggle('night', black); // the page behind a black screen is black too, so nothing light shows at its edges
  put();
}
/** after dark or light was picked */
export const barsAgain = put;
