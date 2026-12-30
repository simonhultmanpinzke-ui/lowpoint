import { h } from './dom.js';
import { still } from './feel.js';
import { LOOK } from './look.js';

// While a clip is read, the golfer sees it being read: the very frame the tracker is on, with the body it found and the way the hands have
// gone so far. Nothing here is acted out; no frame, no picture.

const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
const EVERY = 90; // ms between pictures: the tracking is what the phone is for

export function liveTrack() {
  const cv = h('canvas', { 'aria-hidden': 'true' }), el = h('div', { class: 'live-track' }, cv);
  let fit = null, hands = [], last = 0, shown = null, raf = 0;
  /** where the clip lies in the box: large enough to fill it, unless that would cut the golfer or the club */
  const place = (w, hgt, lm, W, H) => {
    const cover = Math.max(W / w, H / hgt), contain = Math.min(W / w, H / hgt);
    let s = cover, cx = w / 2, cy = hgt / 2;
    if (lm) {
      const ys = [0, 27, 28].map((i) => lm[i][1]), top = Math.min(...ys), foot = Math.max(...ys), tall = foot - top;
      // the hands go a head and a half over the head, the club farther still: about the body's height again is needed
      s = Math.max(contain, Math.min(cover, H / (tall * 1.75)));
      cx = (lm[23][0] + lm[24][0]) / 2; cy = foot + tall * 0.2 - H / s / 2;
    }
    const at = (c, len, box) => (len * s <= box ? (box - len * s) / 2 : Math.min(0, Math.max(box - len * s, box / 2 - c * s)));
    return { s, x: at(cx, w, W), y: at(cy, hgt, H), w, h: hgt };
  };
  const ready = () => {
    const W = el.clientWidth, H = el.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!W || !H) return null;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); fit = null; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = g.lineJoin = 'round'; return { g, W, H };
  };
  // where the clip is narrower than the box, its own colours go on beside it: the picture made tiny and drawn large
  const tiny = document.createElement('canvas'); tiny.width = 12; tiny.height = 12;
  const lay = (b, picture, w, hgt) => {
    const { s, x, y } = fit, { g, W, H } = b;
    if (x > 1 || y > 1) { tiny.getContext('2d').drawImage(picture, 0, 0, w, hgt, 0, 0, 12, 12); const k = Math.max(W / w, H / hgt) * 1.2; g.imageSmoothingQuality = 'high'; g.drawImage(tiny, (W - w * k) / 2, (H - hgt * k) / 2, w * k, hgt * k); g.fillStyle = 'rgba(27, 26, 24, 0.42)'; g.fillRect(0, 0, W, H); }
    g.drawImage(picture, x, y, w * s, hgt * s);
  };
  const line = (g, pts, colour, width) => { g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.strokeStyle = colour; g.lineWidth = width; g.stroke(); };
  const api = {
    el,
    /** another clip, or the same one once more in other pixels: the way of the hands starts again */
    clear() { fit = null; hands = []; },
    /** picture: the tracker's own canvas (w x hgt); lm: 33 body points in its pixels, or null; force: show it even if one was just shown */
    frame(picture, w, hgt, lm, { now = performance.now(), force = false } = {}) {
      if (lm) hands.push([(lm[15][0] + lm[16][0]) / 2, (lm[15][1] + lm[16][1]) / 2]);
      if (now - last < EVERY && !force) return; last = now;
      const b = ready(); if (!b) return; const { g } = b;
      // set once, on the first body seen, so the picture stands still
      if (!fit || fit.w !== w || fit.h !== hgt || (!fit.body && lm)) fit = { ...place(w, hgt, lm, b.W, b.H), body: !!lm };
      lay(b, picture, w, hgt); el.classList.add('on');
      const { s, x, y } = fit, P = (p) => [x + p[0] * s, y + p[1] * s];
      if (hands.length > 1) line(g, hands.map(P), '#EE6A3C', 3.5);
      if (!lm) return;
      g.beginPath(); for (const [a, c] of BONES) { g.moveTo(...P(lm[a])); g.lineTo(...P(lm[c])); }
      g.strokeStyle = 'rgba(26, 25, 23, 0.45)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#FFFFFF'; g.lineWidth = 2.4; g.stroke();
      g.fillStyle = '#FFFFFF'; g.strokeStyle = '#1A1917'; g.lineWidth = 1.4;
      for (const i of new Set(BONES.flat())) { g.beginPath(); g.arc(...P(lm[i]), 3.4, 0, 7); g.fill(); g.stroke(); }
    },
    /** The way the club went, drawn over a picture in one stroke: blue going back, orange coming down. pts: [{ p: [x, y], down }] in the picture's pixels, body: the 33 points of that picture */
    trace(picture, w, hgt, pts, { ms = 1100, body = null } = {}) {
      const copy = document.createElement('canvas'); copy.width = w; copy.height = hgt; copy.getContext('2d').drawImage(picture, 0, 0, w, hgt); shown = copy; el.classList.add('on');
      const turn = pts.findIndex((q) => q.down), cut = turn < 0 ? pts.length : turn;
      return new Promise((res) => {
        const t0 = performance.now(); cancelAnimationFrame(raf);
        const step = (now) => {
          const u = still() ? 1 : Math.min(1, (now - t0) / ms), k = Math.max(2, Math.round((1 - (1 - u) ** 2) * pts.length)), c = ready(); if (!c || shown !== copy) return res();
          if (!fit || fit.w !== w || fit.h !== hgt) fit = { ...place(w, hgt, body, c.W, c.H), body: true }; // (the box may still be growing)
          const { s, x, y } = fit, Q = pts.map((q) => ({ p: [x + q.p[0] * s, y + q.p[1] * s] }));
          lay(c, copy, w, hgt); const back = Q.slice(0, Math.min(k, cut + 1)).map((q) => q.p), down = Q.slice(cut, k).map((q) => q.p);
          for (const [l, colour] of [[back, LOOK.club], [down, LOOK.down]]) if (l.length > 1) { line(c.g, l, 'rgba(18, 17, 15, 0.45)', 7); line(c.g, l, colour, 4.2); }
          const tip = Q[k - 1]?.p; if (tip && u < 1) { c.g.beginPath(); c.g.arc(tip[0], tip[1], 7, 0, 7); c.g.fillStyle = '#FFFFFF'; c.g.fill(); }
          if (u < 1) raf = requestAnimationFrame(step); else res();
        }; raf = requestAnimationFrame(step);
      });
    },
    dispose() { cancelAnimationFrame(raf); shown = null; },
  };
  return api;
}
