// How one screen becomes the next. Sections lie side by side and slide the way the bar goes; a button on Home grows until it is the next
// screen. Where a browser cannot do it, or the golfer has asked for less motion, the next screen is simply there.
import { h } from './dom.js';
import { still } from './feel.js';

/**
 * Do `swap` (which puts the next screen on the page) as a move: 'left' or 'right' for a section beside this one, 'in' and 'out' for one step deeper
 * and back. A picture of the old screen leaves while the new one arrives; the bars stay where they are (view-transition-name in home.css).
 */
export function move(kind, swap) {
  if (still() || !document.startViewTransition || document.visibilityState === 'hidden') { swap(); return Promise.resolve(); }
  const root = document.documentElement; root.dataset.move = kind; let done = false;
  try {
    const t = document.startViewTransition(() => { done = true; swap(); }), off = () => { if (root.dataset.move === kind) delete root.dataset.move; };
    t.ready.catch(() => {}); return t.finished.then(off, off);
  } catch { delete root.dataset.move; if (!done) swap(); return Promise.resolve(); }
}

/** A coloured button grows out to the edges of the screen, `then` puts the next screen there, and the colour lifts off it. round: from a circle */
export function flood(el, then, { color = '', round = false } = {}) {
  if (still() || !el?.isConnected || !el.animate) { then(); return; }
  const r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, cs = getComputedStyle(el), bg = color || cs.backgroundColor;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
  const a = round ? `circle(${r.width / 2}px at ${cx}px ${cy}px)` : `inset(${r.top}px ${W - r.right}px ${H - r.bottom}px ${r.left}px round ${parseFloat(cs.borderTopLeftRadius) || 28}px)`, b = round ? `circle(${far}px at ${cx}px ${cy}px)` : 'inset(0px 0px 0px 0px round 0px)';
  const f = h('div', { class: 'flood', 'aria-hidden': 'true', style: { background: bg, clipPath: a } }); document.body.append(f);
  let went = false; const on = () => { if (went) return; went = true; then(); const o = f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'cubic-bezier(.3,0,.4,1)', fill: 'forwards' }); o.onfinish = o.oncancel = () => f.remove(); };
  const g = f.animate([{ clipPath: a }, { clipPath: b }], { duration: 300, easing: 'cubic-bezier(.55,0,.15,1)', fill: 'forwards' }); g.onfinish = on; g.oncancel = on; setTimeout(on, 700); // (a page in the background never finishes an animation)
}

/** A slab gives under the finger where the finger is: it tips a few degrees that way and springs back. The amounts are read by the CSS (--rx, --ry). */
export function tips(el, most = 5) {
  el.classList.add('tips');
  const set = (e) => { const r = el.getBoundingClientRect(), u = (e.clientX - r.left) / r.width - 0.5, v = (e.clientY - r.top) / r.height - 0.5; el.style.setProperty('--ry', `${(u * most * 2 * Math.min(1, 190 / r.width)).toFixed(2)}deg`); el.style.setProperty('--rx', `${(-v * most * 2).toFixed(2)}deg`); };
  el.addEventListener('pointerdown', set); el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || el.matches(':active')) set(e); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
  return el;
}
