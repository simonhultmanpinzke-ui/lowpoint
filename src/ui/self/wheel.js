// The jog wheel: a ribbed drum on its side, one rib a frame. It follows the finger one to one, clicks at every frame, rolls on when it
// is flicked and slows down by itself; a finger laid on it stops it, and a finger that slides off it still has it. Past the first
// and the last frame it gives a little and comes back. A tap on its left or right half goes one frame.
import { h } from '../dom.js';
import { density } from '../../util/device.js';
import { rubber, spring, notch, still } from '../feel.js';

const RIB = 11; // pixels of the drum's rim a frame

/**
 * @param o { count(): frames, at(): the frame shown, to(i): show frame i, start(), end(): a turn begins, ends, mark(i): the colour of a rib or null }
 * @returns { el, paint(), stop(), step(d), get busy }
 */
export function createWheel({ count, at, to, start = () => {}, end = () => {}, mark = () => null, label = 'Frame wheel' }) {
  const cv = h('canvas', { 'aria-hidden': 'true' }), el = h('div', { class: 'sf-wheel', role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': 1 }, cv, h('i', { class: 'sf-needle', 'aria-hidden': 'true' }));
  let pos = null, g = null, roll = 0, shown = -1, drawn = '';
  const home = spring(0, { k: 420, c: 34, onStep: (x, done) => { pos = done ? null : x; paint(); if (done) end(); } });
  const last = () => Math.max(0, count() - 1), clampI = (x) => Math.max(0, Math.min(last(), x));
  const show = (x) => { pos = x; const i = Math.round(clampI(x)); if (i !== shown) { shown = i; to(i); notch(mark(i) ? 'snap' : 'ratchet', 24); } paint(); };
  const halt = () => { cancelAnimationFrame(roll); roll = 0; home.stop(); };
  const settle = (x) => { home.jump(x); home.set(Math.round(clampI(x))); };

  el.addEventListener('pointerdown', (e) => {
    if (e.button || !count()) return; e.preventDefault(); const was = !!roll || home.moving; halt(); try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pos === null) { start(); shown = at(); pos = shown; }
    g = { id: e.pointerId, x: e.clientX, p0: pos, v: 0, lx: e.clientX, lt: performance.now(), far: 0, was, t: performance.now() }; el.classList.add('on');
  });
  el.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return; const now = performance.now(), dt = Math.max(1, now - g.lt);
    g.v = 0.7 * ((g.lx - e.clientX) / dt) + 0.3 * g.v; g.lx = e.clientX; g.lt = now; g.far = Math.max(g.far, Math.abs(e.clientX - g.x)); if (g.far < 4) return;
    let x = g.p0 + (g.x - e.clientX) / RIB; const n = last(); if (x < 0) x = rubber(x, 6); else if (x > n) x = n + rubber(x - n, 6); show(x);
  });
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return; const q = g; g = null; el.classList.remove('on');
    if (q.far < 4) { pos = null; end(); if (!q.was && e.type === 'pointerup' && performance.now() - q.t < 350) { const r = el.getBoundingClientRect(); step(e.clientX < r.left + r.width / 2 ? -1 : 1); } else paint(); return; }
    let v = performance.now() - q.lt < 70 ? q.v / RIB : 0; // frames a millisecond
    if (Math.abs(v) < 0.012 || still() || pos < 0 || pos > last()) return settle(pos);
    // let go in a flick: it rolls on, slower and slower, and comes to rest on a frame
    let t = performance.now(); const go = (now) => { const dt = Math.min(40, now - t); t = now; let x = pos + v * dt; v *= Math.exp(-dt / 420); const n = last(); if (x < 0 || x > n) { pos = Math.max(-1.5, Math.min(n + 1.5, x)); roll = 0; show(pos); return settle(pos); } show(x); if (Math.abs(v) < 0.004) { roll = 0; return settle(pos); } roll = requestAnimationFrame(go); };
    roll = requestAnimationFrame(go);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); step(d); } });
  /** one frame on or back, the drum turning with it */
  function step(d) { halt(); const i0 = at(), i = clampI(i0 + d); start(); if (i === i0) { home.jump(i0); home.set(i0, 5 * Math.sign(d)); notch('ratchet', 0); return; } shown = i; to(i); notch(mark(i) ? 'snap' : 'ratchet', 0); home.jump(i0); home.set(i); }

  function paint(force = false) {
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return; const d = Math.min(3, density()), x = pos === null ? at() : pos, n = count(), key = `${W}|${H}|${x.toFixed(3)}|${n}`;
    if (!force && key === drawn) return; drawn = key; el.setAttribute('aria-valuemax', String(n)); el.setAttribute('aria-valuenow', String(Math.round(clampI(x)) + 1));
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const c = cv.getContext('2d'), R = W * 0.53, mid = W / 2; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); c.lineCap = 'round';
    const span = Math.ceil((Math.PI / 2) * (R / RIB)) + 1;
    for (let i = Math.floor(x) - span; i <= x + span; i++) {
      const a = ((i - x) * RIB) / R; if (Math.abs(a) > 1.45) continue; const near = Math.cos(a), px = mid + R * Math.sin(a), out = i < 0 || i >= n, col = out ? null : mark(i), ten = i % 10 === 0, five = i % 5 === 0;
      const ht = out ? 0.16 : col ? 0.6 : ten ? 0.56 : five ? 0.42 : 0.32, w = col ? 3 : ten ? 2.2 : 1.6;
      c.globalAlpha = (out ? 0.12 : col ? 1 : ten ? 0.95 : 0.55) * near ** 1.4; c.strokeStyle = col || '#F4F0E6'; c.lineWidth = Math.max(0.7, w * (0.35 + 0.65 * near));
      c.beginPath(); c.moveTo(px, H / 2 - (H * ht) / 2); c.lineTo(px, H / 2 + (H * ht) / 2); c.stroke();
    }
    c.globalAlpha = 1;
  }
  const ro = new ResizeObserver(() => paint(true)); ro.observe(el);
  return { el, paint, step, stop: () => { const b = !!roll || home.moving || !!g; halt(); g = null; pos = null; el.classList.remove('on'); if (b) end(); }, get busy() { return pos !== null; }, dispose: () => { halt(); ro.disconnect(); } };
}
