// The frames under the timeline: the swing as a strip of small pictures that runs under a fixed gold line. Dragging it moves
// through the swing finely, a frame at a time. The pictures fill in as they are read, a few across the whole swing first.
import { density } from '../util/device.js';
import { h } from './dom.js';
import { nearestIndex, clamp } from '../util/math.js';
import { swingBox } from './overlay.js';

const TW = 30, TH = 44, PX = 2; // a picture's size, and the pixels kept for each

/** o: { v (the view shown), t0, t1 (the clock it runs on), idle(): may it read a frame now, onGrab, onScrub(T) } */
export function createFilm({ v, t0, t1, idle, onGrab, onScrub }) {
  const n = clamp(Math.ceil((t1 - t0) * 20), 24, 80), dt = (t1 - t0) / n, rate = TW / dt, have = new Uint8Array(n), W = v.tr.W, H = v.tr.H;
  const cv = h('canvas', { class: 'st-film-cv', role: 'img', 'aria-label': 'The frames of the swing. Drag to move through them.' }), el = h('div', { class: 'st-film' }, cv, h('i', { 'aria-hidden': 'true' }));
  const sheet = document.createElement('canvas'); sheet.width = n * TW * PX; sheet.height = TH * PX; const g = sheet.getContext('2d');
  // the part of the picture round the golfer, in the shape of a frame of the strip
  const b = swingBox(v)?.body || [0, 0, W, H], cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, sc = Math.min((TW * PX) / Math.min(W, Math.max(b[2] - b[0], ((b[3] - b[1]) * TW) / TH)), (TH * PX) / Math.min(H, b[3] - b[1])), ox = clamp(cx - (TW * PX) / sc / 2, 0, Math.max(0, W - (TW * PX) / sc)), oy = clamp(cy - (TH * PX) / sc / 2, 0, Math.max(0, H - (TH * PX) / sc));
  const order = []; for (const q of [16, 8, 4, 2, 1]) for (let i = 0; i < n; i += q) if (!order.includes(i)) order.push(i);
  let now = t0, shown = false, gone = false, busy = false;

  function paint() {
    const w = cv.clientWidth, ht = cv.clientHeight; if (!w || !shown) return; const d = Math.min(3, density());
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(ht * d)) { cv.width = Math.round(w * d); cv.height = Math.round(ht * d); }
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, ht);
    const x0 = w / 2 + (t0 - now) * rate, a = Math.max(0, Math.floor(-x0 / TW)), z = Math.min(n - 1, Math.floor((w - x0) / TW));
    for (let i = a; i <= z; i++) {
      let j = i; for (let q = 0; q < n && !have[j]; q++) { j = i - q >= 0 && have[i - q] ? i - q : i + q < n && have[i + q] ? i + q : i; if (have[j]) break; }
      if (have[j]) c.drawImage(sheet, j * TW * PX, 0, TW * PX, TH * PX, x0 + i * TW, 0, TW, ht); else { c.fillStyle = '#1C1C1F'; c.fillRect(x0 + i * TW, 0, TW, ht); }
      c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x0 + (i + 1) * TW - 0.5, 0, 1, ht);
    }
  }
  async function read() {
    if (busy) return; busy = true;
    while (order.length && shown && !gone) {
      if (!idle()) { await new Promise((r) => setTimeout(r, 120)); continue; }
      const i = order.shift(), T = t0 + (i + 0.5) * dt, k = nearestIndex(v.t, v.tmap ? v.tmap(T) : T);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(i * TW * PX, 0, TW * PX, TH * PX); g.clip(); g.setTransform(sc, 0, 0, sc, i * TW * PX - ox * sc, -oy * sc);
      try { await v.vs.src.drawFrame(v.tr.idx[k], g, W, H); have[i] = 1; } catch { /* the nearest one stands in for it */ }
      g.restore(); paint();
    }
    busy = false;
  }
  let x = null, T0 = 0;
  el.addEventListener('pointerdown', (e) => { if (e.button) return; x = e.clientX; T0 = now; el.setPointerCapture?.(e.pointerId); onGrab?.(); });
  el.addEventListener('pointermove', (e) => { if (x != null) onScrub(clamp(T0 - (e.clientX - x) / rate, t0, t1)); });
  for (const q of ['pointerup', 'pointercancel']) el.addEventListener(q, () => { x = null; });
  const ro = new ResizeObserver(paint); ro.observe(cv);
  return { el, setT(T) { now = T; paint(); }, show(on) { shown = on; el.hidden = !on; if (on) { paint(); read(); } }, dispose() { gone = true; ro.disconnect(); } };
}
