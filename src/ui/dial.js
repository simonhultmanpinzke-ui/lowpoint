// A dial to turn to a setting: names or numbers side by side on a strip that runs under a finger and comes to rest on one, with a tick for each that
// passes. It is the browser's own scrolling, so it has the phone's own weight. A mouse can pull it, the arrow keys step.
import { h } from './dom.js';
import { notch, still } from './feel.js';

/**
 * @param o { items: [{ v, label, long }], value, onPick(v), label, cls, tick: only this many are named (a ruler), w: width of one in px (a ruler) }
 * @returns { el, set(v) }
 */
export function createDial({ items, value, onPick, label, cls = '', w = 0 }) {
  const strip = h('div', { class: 'dl-s' }), el = h('div', { class: `dl ${cls}${w ? ' ruler' : ''}`, role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': items.length - 1 }, h('div', { class: 'dl-w' }, strip), h('i', { class: 'dl-at', 'aria-hidden': 'true' }));
  const cells = items.map((it) => h('span', { class: 'dl-c' + (it.big ? ' big' : ''), style: w ? { width: `${w}px` } : null }, it.label == null ? null : h('b', {}, it.label))), win = el.firstChild; strip.append(...cells);
  let i = Math.max(0, items.findIndex((x) => x.v === value)), ready = false, rest = 0, mids = [], byHand = false;
  const mark = (k, tell) => { if (k === i && ready) return; cells[i]?.classList.remove('on'); i = k; cells[k].classList.add('on'); el.setAttribute('aria-valuenow', String(k)); el.setAttribute('aria-valuetext', items[k].long || String(items[k].label ?? items[k].v)); if (tell) { notch(); onPick(items[k].v); } };
  const go = (k, smooth = true) => { const x = mids[k] - win.clientWidth / 2; win.scrollTo({ left: x, behavior: smooth && !still() ? 'smooth' : 'instant' }); };
  const measure = () => { if (!win.clientWidth) return; const W = win.clientWidth; strip.style.paddingInline = `${W / 2 - cells[0].offsetWidth / 2}px ${W / 2 - cells[cells.length - 1].offsetWidth / 2}px`; mids = cells.map((c) => c.offsetLeft + c.offsetWidth / 2); go(i, false); requestAnimationFrame(() => { ready = true; }); };
  const near = () => { const x = win.scrollLeft + win.clientWidth / 2; let b = 0, bd = Infinity; mids.forEach((m, k) => { const d = Math.abs(m - x); if (d < bd) { bd = d; b = k; } }); return b; };
  win.addEventListener('scroll', () => { if (!ready || !mids.length) return; if (byHand) mark(near(), true); clearTimeout(rest); rest = setTimeout(() => { if (byHand && !pull) { go(i); byHand = false; } }, 180); }, { passive: true });
  for (const t of ['touchstart', 'wheel']) win.addEventListener(t, () => { byHand = true; }, { passive: true });
  // a mouse pulls it, a tap on a name goes there
  let pull = null;
  win.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button) return; pull = { x: e.clientX, from: win.scrollLeft, id: e.pointerId, on: false }; });
  win.addEventListener('pointermove', (e) => { if (!pull || e.pointerId !== pull.id) return; if (!pull.on && Math.abs(e.clientX - pull.x) > 4) { pull.on = true; byHand = true; win.classList.add('pull'); try { win.setPointerCapture(pull.id); } catch { /* ignore */ } } if (pull.on) win.scrollLeft = pull.from - (e.clientX - pull.x); });
  for (const t of ['pointerup', 'pointercancel']) win.addEventListener(t, () => { if (!pull) return; const was = pull; pull = null; win.classList.remove('pull'); if (was.on) { go(i); swallow = true; setTimeout(() => { swallow = false; }, 0); } });
  let swallow = false; win.addEventListener('click', (e) => { if (swallow) return; const c = e.target.closest('.dl-c'); let k = c ? cells.indexOf(c) : -1; if (w || k < 0) { const x = win.scrollLeft + e.clientX - win.getBoundingClientRect().left; k = mids.reduce((b, m, j) => (Math.abs(m - x) < Math.abs(mids[b] - x) ? j : b), 0); } byHand = false; mark(k, true); go(k); });
  el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key], k = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : d ? Math.max(0, Math.min(items.length - 1, i + d)) : null; if (k == null) return; e.preventDefault(); byHand = false; mark(k, true); go(k); });
  mark(i, false); new ResizeObserver(measure).observe(win);
  return { el, set(v) { const k = items.findIndex((x) => x.v === v); if (k >= 0) { mark(k, false); go(k); } } };
}

/** Height in centimetres on a tape measure, with the number over it that rolls along */
export function heightDial({ value, onPick, lo = 130, hi = 210 }) {
  const items = []; for (let c = lo; c <= hi; c++) items.push({ v: c, label: c % 10 === 0 ? String(c) : null, big: c % 5 === 0, long: `${c} cm` });
  return createDial({ items, value: Math.max(lo, Math.min(hi, value)), onPick, label: 'Height in centimetres', w: 11, cls: 'tape' });
}
