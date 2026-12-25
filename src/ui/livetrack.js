import { h } from './dom.js';

// While a clip is read, the golfer sees it being read: the very frame the tracker is on, with the body it found
// and the way the hands have gone so far. Nothing here is acted out; no frame, no picture.

const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
const EVERY = 90; // ms between pictures: the tracking is what the phone is for

export function liveTrack({ label = '' } = {}) {
  const cv = h('canvas', { 'aria-hidden': 'true' }), tag = h('span', { class: 'lt-tag' }, label);
  const el = h('div', { class: 'live-track', hidden: true }, cv, tag);
  let fit = null, hands = [], last = 0;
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
    return { s, x: at(cx, w, W), y: at(cy, hgt, H) };
  };
  return {
    el,
    name(t) { if (tag.textContent !== t) { tag.textContent = t; fit = null; hands = []; } },
    /** the same clip once more, in other pixels: the way of the hands starts again */
    clear() { fit = null; hands = []; },
    /** picture: the tracker's own canvas (w x hgt); lm: 33 body points in its pixels, or null */
    frame(picture, w, hgt, lm, now = performance.now()) {
      if (lm) hands.push([(lm[15][0] + lm[16][0]) / 2, (lm[15][1] + lm[16][1]) / 2]);
      if (now - last < EVERY) return;
      last = now;
      el.hidden = false;
      const W = el.clientWidth, H = el.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (!W || !H) return;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); fit = null; }
      // set once, on the first body seen, so the picture stands still
      if (!fit || (!fit.body && lm)) fit = { ...place(w, hgt, lm, W, H), body: !!lm };
      const g = cv.getContext('2d'), { s, x, y } = fit;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#1A1917'; g.fillRect(0, 0, W, H);
      g.drawImage(picture, x, y, w * s, hgt * s);
      const P = (p) => [x + p[0] * s, y + p[1] * s];
      g.lineCap = g.lineJoin = 'round';
      if (hands.length > 1) {
        g.beginPath(); hands.forEach((p, i) => { const q = P(p); if (i) g.lineTo(...q); else g.moveTo(...q); });
        g.strokeStyle = '#EE6A3C'; g.lineWidth = 3.5; g.stroke();
      }
      if (!lm) return;
      g.beginPath(); for (const [a, b] of BONES) { g.moveTo(...P(lm[a])); g.lineTo(...P(lm[b])); }
      g.strokeStyle = 'rgba(26, 25, 23, 0.45)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#FFFFFF'; g.lineWidth = 2.4; g.stroke();
      g.fillStyle = '#FFFFFF'; g.strokeStyle = '#1A1917'; g.lineWidth = 1.4;
      for (const i of new Set(BONES.flat())) { g.beginPath(); g.arc(...P(lm[i]), 3.4, 0, 7); g.fill(); g.stroke(); }
    },
  };
}
