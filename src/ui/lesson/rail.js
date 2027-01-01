// The positions of a swing in one row, each with a column that says how its numbers stand: full where they are all in the tour range, with a
// coloured top where some are not. A finger runs along it, a tap picks one; the marker glides between them.
import { h } from '../dom.js';
import { spring, notch } from '../feel.js';

/**
 * @param o { stops: [{ id, short, name, n: [in range, just outside, outside], or dot: only a dot under those with something to work on }], x, onMove(x, byHand), onRest(i), label, say(i) }
 * @returns { el, get x, to(x, quick), mark(i) }
 */
export function createRail({ stops, x = 0, onMove = () => {}, onRest = () => {}, label = 'Position', say = null }) {
  const n = stops.length, pos = h('i', { class: 'pr-at', 'aria-hidden': 'true' });
  const cols = stops.map((q) => { if (!q.n) return h('span', { class: 'pr-c' + (q.dot ? ' dot' : '') }, h('b', {}, q.short)); const all = q.n[0] + q.n[1] + q.n[2]; return h('span', { class: 'pr-c' }, h('b', {}, q.short), h('span', { class: 'pr-bar' + (all ? '' : ' none') }, ['bad', 'warn', 'good'].map((c, i) => { const v = q.n[2 - i]; return v ? h('i', { class: c, style: { flexGrow: v } }) : null; }))); });
  const el = h('div', { class: 'pr', role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': 1, 'aria-valuemax': n, style: { '--n': n } }, pos, cols);
  let near = -1;
  const show = (v, byHand) => {
    const c = Math.max(-0.2, Math.min(n - 0.8, v)); pos.style.transform = `translateX(${(c * 100).toFixed(2)}%)`; const i = Math.max(0, Math.min(n - 1, Math.round(v)));
    if (i !== near) { cols[near]?.classList.remove('on'); cols[i].classList.add('on'); el.setAttribute('aria-valuenow', String(i + 1)); el.setAttribute('aria-valuetext', say ? say(i) : stops[i].name || stops[i].short); if (near >= 0 && byHand) notch(); near = i; }
    onMove(v, byHand);
  };
  const sp = spring(x, { k: 420, c: 34, onStep: (v) => show(v, hand) }); let hand = false, id = null;
  const under = (e) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, ((e.clientX - r.left) / r.width) * n - 0.5)); };
  const rest = (i) => { sp.set(i); onRest(i); };
  el.addEventListener('pointerdown', (e) => { if (e.button) return; id = e.pointerId; hand = true; try { el.setPointerCapture(id); } catch { /* ignore */ } el.classList.add('held'); sp.set(under(e)); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) sp.set(under(e)); });
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, (e) => { if (e.pointerId !== id) return; id = null; el.classList.remove('held'); rest(Math.round(t === 'pointerup' ? under(e) : sp.to)); });
  el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key], to = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : d ? Math.max(0, Math.min(n - 1, near + d)) : null; if (to == null) return; e.preventDefault(); hand = true; rest(to); });
  show(x, false);
  return { el, get x() { return sp.x; }, get at() { return near; }, get held() { return id != null; }, to(v, { quick = false, byHand = false } = {}) { hand = byHand; if (quick) sp.jump(v); else sp.set(v); }, rest, stop: () => sp.stop() };
}
