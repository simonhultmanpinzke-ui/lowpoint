// Lowpoint is a phone app. On a computer or a tablet (index.html decides) this page becomes a phone: an iPhone
// body with its Dynamic Island, status bar and home bar, round a screen the size of an iPhone 15's (393 x 852
// points). The app is loaded again inside that screen, so it gets the phone's layout, the phone's safe areas
// and the phone's behaviour (src/util/device.js phoneSim). A window too short for the phone scales it down;
// the app inside keeps its 393 x 852 either way. A button beside it turns the phone on its side and back, on any
// screen. When the swing studio takes the whole screen the phone is turned by itself, as a golfer would hold it.
const W = 393, H = 852, B = 13, PW = W + 2 * B, PH = H + 2 * B;

const css = `
html.lp-shell, html.lp-shell body { margin: 0; height: 100%; overflow: hidden; background: #E3E1DA; }
.lp-stage { position: fixed; inset: 0; overflow: hidden;
  background: radial-gradient(110% 85% at 50% 38%, #EFEDE7 0%, #E3E1DA 58%, #D5D2CA 100%); }
.lp-phone { position: absolute; left: 50%; top: 50%; box-sizing: border-box; width: ${PW}px; height: ${PH}px; padding: ${B}px; border-radius: 68px;
  background: #0E0D10; transform-origin: 50% 50%; transform: translate(-50%, -50%);
  box-shadow: inset 0 0 0 1.5px #3B3A41, 0 0 0 1.5px #7E7C84, 0 0 0 2.5px #C9C7CD, 0 3px 6px rgba(24, 20, 16, 0.16), 0 36px 80px -24px rgba(24, 20, 16, 0.5); }
.lp-key { position: absolute; top: var(--t); width: 3px; height: var(--h); border-radius: 2px; background: linear-gradient(90deg, #6F6D75, #A9A7AE); }
.lp-key.l { left: -4.5px; border-radius: 2px 0 0 2px; } .lp-key.r { right: -4.5px; border-radius: 0 2px 2px 0; }
.side .lp-key { top: auto; left: var(--t); width: var(--h); height: 3px; background: linear-gradient(#A9A7AE, #6F6D75); }
.side .lp-key.l { bottom: -4.5px; border-radius: 0 0 2px 2px; } .side .lp-key.r { top: -4.5px; right: auto; border-radius: 2px 2px 0 0; }
.lp-screen { position: relative; width: ${W}px; height: ${H}px; border-radius: 55px; overflow: hidden; isolation: isolate; background: #ECEAE4; }
.lp-screen iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; background: #ECEAE4; }
.lp-status, .lp-home { position: absolute; z-index: 2; pointer-events: none; color: #0B0A0B; transition: color 0.25s, background-color 0.25s; }
.lp-status { top: 0; left: 0; right: 0; height: 59px; display: grid; grid-template-columns: 1fr 126px 1fr; align-items: center;
  font: 600 17px/1 -apple-system, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif; letter-spacing: -0.01em; }
.lp-time { justify-self: center; padding-left: 14px; font-variant-numeric: tabular-nums; }
.lp-icons { justify-self: center; display: flex; align-items: center; gap: 6px; padding-right: 12px; }
.lp-icons svg { display: block; fill: currentColor; }
.lp-island { position: absolute; z-index: 3; top: 11px; left: 50%; width: 126px; height: 37px; margin-left: -63px; border-radius: 19px; background: #000; pointer-events: none; }
.lp-home { bottom: 8px; left: 50%; width: 139px; height: 5px; margin-left: -69.5px; border-radius: 3px; background: currentColor; }
/* the phone on its side, its top to the left */
.lp-phone.side { width: ${PH}px; height: ${PW}px; } .side .lp-screen { width: ${H}px; height: ${W}px; }
.side .lp-status { display: none; } .side .lp-island { top: 50%; left: 11px; width: 37px; height: 126px; margin: -63px 0 0; }
.lp-turn { position: absolute; z-index: 5; right: 22px; bottom: 22px; display: flex; align-items: center; gap: 9px; height: 44px; margin: 0; padding: 0 18px 0 14px; border: 0; border-radius: 22px;
  background: #0E0D10; color: #fff; font: 600 14px/1 -apple-system, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif; cursor: pointer; box-shadow: 0 8px 22px -8px rgba(24, 20, 16, 0.5); }
.lp-turn:hover { background: #2B2930; } .lp-turn:focus-visible { outline: 3px solid #7B86F4; outline-offset: 3px; }
.lp-turn svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
`;

const icons = `
<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><rect x="0" y="7.5" width="3" height="4.5" rx="0.9"/><rect x="5" y="5.2" width="3" height="6.8" rx="0.9"/><rect x="10" y="2.8" width="3" height="9.2" rx="0.9"/><rect x="15" y="0" width="3" height="12" rx="0.9"/></svg>
<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M8 2.3c2.3 0 4.4.9 6 2.4l1.3-1.4C13.4 1.4 10.8.3 8 .3S2.6 1.4.7 3.3L2 4.7c1.6-1.5 3.7-2.4 6-2.4Z"/><path d="M8 5.6c1.4 0 2.6.5 3.6 1.4l1.3-1.4C11.6 4.4 9.9 3.6 8 3.6s-3.6.8-4.9 2l1.3 1.4c1-.9 2.2-1.4 3.6-1.4Z"/><path d="M8 8.8c.6 0 1.1.2 1.5.6L8 11 6.5 9.4c.4-.4.9-.6 1.5-.6Z"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true"><rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" stroke-opacity="0.4"/><rect x="2" y="2" width="20" height="9" rx="2.5"/><path d="M25 4.4v4.2c.8-.3 1.4-1.1 1.4-2.1S25.8 4.7 25 4.4Z" fill-opacity="0.45"/></svg>`;

const style = document.createElement('style');
style.textContent = css;
document.head.append(style);

const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
const frame = document.createElement('iframe');
frame.name = 'lp-phone';
frame.title = 'Lowpoint';
frame.allow = 'camera; microphone; fullscreen; autoplay; clipboard-write';
// mobile=1: the phone's analysis path too (src/util/device.js)
const q = new URLSearchParams(location.search);
q.set('mobile', '1');
frame.src = `${location.pathname}?${q}${location.hash}`;

const time = el('span', 'lp-time');
const home = el('div', 'lp-home');
const status = el('div', 'lp-status');
status.append(time, el('span'), el('span', 'lp-icons', icons));
const screen = el('div', 'lp-screen');
screen.append(frame, status, el('div', 'lp-island'), home);
const phone = el('div', 'lp-phone');
// the keys on the sides: the Action button and the volume keys on the left, the side button on the right
for (const [side, top, h] of [['l', 122, 32], ['l', 186, 62], ['l', 262, 62], ['r', 216, 98]]) {
  const k = el('span', `lp-key ${side}`); k.style.setProperty('--t', `${top}px`); k.style.setProperty('--h', `${h}px`); phone.append(k);
}
phone.append(screen);
const stage = el('div', 'lp-stage');
const turnB = el('button', 'lp-turn', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.2" y="3.4" width="8" height="13.4" rx="2"/><path d="M4 12.6a8.4 8.4 0 0 0 7.4 8M2 15l2-2.4L6.4 14.4"/></svg><span>Turn the phone</span>');
turnB.type = 'button';
stage.append(phone, turnB);
document.body.replaceChildren(stage);

// the clock as the phone shows it: hours and minutes in the viewer's own style, no AM or PM
const tick = () => {
  time.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]\.?M\.?$/i, '');
};
tick();
setInterval(tick, 10000);

// the whole phone in view: scaled down in a short or narrow window, never up; on its side it may grow to fill the window
let side = false, scale = 1;
const fit = () => {
  const [w, h] = side ? [PH, PW] : [PW, PH];
  scale = Math.min(side ? 1.7 : 1, (innerHeight - (side ? 148 : 28)) / h, (innerWidth - (side ? 48 : 28)) / w);
  phone.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
  try { frame.contentWindow.__lpScale = scale; } catch { /* the app is out of reach */ }
};
fit();
addEventListener('resize', fit);
const turn = (v) => {
  if (v === side) return; const was = phone.style.transform; side = v;
  phone.classList.toggle('side', v);
  try { frame.contentDocument.documentElement.classList.toggle('on-side', v); } catch { /* the app is out of reach */ }
  fit();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) phone.animate([{ transform: `${was} rotate(${v ? 90 : -90}deg)` }, { transform: `${phone.style.transform} rotate(0deg)` }], { duration: 460, easing: 'cubic-bezier(0.3, 0.75, 0.2, 1)' });
};
let byStudio = false;
turnB.addEventListener('click', () => { byStudio = false; turn(!side); });
// the studio (src/ui/studio.js) says when it opens on the whole screen and when it closes
window.lpStudio = (open) => { if (open) { if (!side && innerWidth > innerHeight) { byStudio = true; turn(true); } } else if (byStudio) { byStudio = false; turn(false); } };
// The status bar and the home bar are black on a light screen and white on a dark one, as a well-made app
// sets them: the colour behind them is read from the app (its backgrounds at that point, front to back).
const rgba = (c) => {
  let m = /^rgba?\(([^)]+)\)/.exec(c);
  if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
  m = /^color\(srgb ([^)]+)\)/.exec(c);
  if (m) { const v = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; }
  return null;
};
const darkAt = (w, x, y) => {
  let r = 0, g = 0, b = 0, a = 0;
  for (const e of w.document.elementsFromPoint(x, y)) {
    const c = rgba(w.getComputedStyle(e).backgroundColor);
    if (!c || c[3] <= 0) continue;
    const k = (1 - a) * c[3];
    r += k * c[0]; g += k * c[1]; b += k * c[2]; a += k;
    if (a > 0.98) break;
  }
  const k = 1 - a; r += k * 236; g += k * 234; b += k * 228;
  return 0.299 * r + 0.587 * g + 0.114 * b < 150;
};
const shade = () => {
  try {
    const w = frame.contentWindow;
    if (!w?.document?.body) return;
    status.style.color = darkAt(w, 70, 30) || darkAt(w, W - 70, 30) ? '#fff' : '#0B0A0B';
    home.style.color = (side ? darkAt(w, H / 2, W - 10) : darkAt(w, W / 2, H - 10)) ? '#fff' : '#0B0A0B';
  } catch { /* the app is out of reach: keep them black */ }
};
setInterval(shade, 200);

// a link to one of the app's pages (#terms) goes on to the app
addEventListener('hashchange', () => { try { frame.contentWindow.location.hash = location.hash; } catch {} });
frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch {} });
