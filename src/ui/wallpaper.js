// What lies behind Home: nothing, mown stripes, the contour lines of a green as in a yardage book, dusk, dots, or a picture of the golfer's own
// (kept on this phone only). All of them take their colours from the theme, so they are right by day and by night.
import { h, s } from './dom.js';
import { keepPicture, openPicture } from '../store/library.js';

// a green: a few rises and hollows, and the lines of equal height through them (marching squares, joined up where they meet)
const HILLS = [[0.28, 0.2, 0.34, 1], [0.86, 0.42, 0.3, -0.9], [0.3, 0.72, 0.36, 0.95], [0.95, 0.95, 0.4, 0.8], [0.02, 0.45, 0.2, -0.6], [0.62, 0.02, 0.22, -0.5]];
const height = (x, y) => HILLS.reduce((v, [a, b, r, k]) => v + k * Math.exp(-((x - a) ** 2 + ((y - b) * 1.9) ** 2) / (r * r)), 0) + 0.35 * y;
let drawn = null;
function contours(W = 390, H = 844, step = 13) {
  if (drawn) return drawn; const nx = Math.ceil(W / step), ny = Math.ceil(H / step), F = Array.from({ length: ny + 1 }, (_, j) => Float64Array.from({ length: nx + 1 }, (_, i) => height(i / nx, j / ny))), out = [];
  for (let L = -1.1; L < 1.7; L += 0.105) {
    const seg = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = F[j][i] - L, b = F[j][i + 1] - L, c = F[j + 1][i + 1] - L, d = F[j + 1][i] - L, P = [], cut = (p, q, x0, y0, x1, y1) => { if (p < 0 !== q < 0) { const u = p / (p - q); P.push([(x0 + (x1 - x0) * u) * step, (y0 + (y1 - y0) * u) * step]); } };
      cut(a, b, i, j, i + 1, j); cut(b, c, i + 1, j, i + 1, j + 1); cut(c, d, i + 1, j + 1, i, j + 1); cut(d, a, i, j + 1, i, j); for (let k = 0; k + 1 < P.length; k += 2) seg.push([P[k], P[k + 1]]);
    }
    const key = (p) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`, ends = new Map(); seg.forEach((g, i) => { for (const p of g) { const q = key(p); if (!ends.has(q)) ends.set(q, []); ends.get(q).push(i); } });
    const used = new Set(), from = (p) => (ends.get(key(p)) || []).find((i) => !used.has(i));
    for (let i = 0; i < seg.length; i++) { if (used.has(i)) continue; used.add(i); const line = [...seg[i]]; for (const back of [false, true]) for (;;) { const p = back ? line[0] : line.at(-1), j = from(p); if (j === undefined) break; used.add(j); const g = seg[j], q = key(g[0]) === key(p) ? g[1] : g[0]; if (back) line.unshift(q); else line.push(q); }
      if (line.length < 4) continue; let d = `M${line[0].map((v) => v.toFixed(1)).join(' ')}`; for (let k = 1; k < line.length - 1; k++) { const [x, y] = line[k], [u, v] = line[k + 1]; d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + u) / 2).toFixed(1)} ${((y + v) / 2).toFixed(1)}`; } out.push(d); }
  }
  return (drawn = out.join(''));
}

/** one wallpaper as an element; url: the golfer's picture for 'photo' */
export function paper(name, url = null) {
  const el = h('div', { class: `wp wp-${name}`, 'aria-hidden': 'true' });
  if (name === 'green') el.append(s('svg', { viewBox: '0 0 390 844', preserveAspectRatio: 'xMidYMid slice' }, s('path', { d: contours() })));
  if (name === 'photo' && url) el.append(h('img', { src: url, alt: '', draggable: 'false' }), h('i'));
  return el;
}
let photo = null; // an address for the picture, once it was read
export const photoUrl = async () => { if (photo) return photo; const b = await openPicture('wall'); if (b) photo = URL.createObjectURL(b); return photo; };
/** A picture the golfer picked, brought down to the size of a screen and kept. Gives its address, or null where it could not be read. */
export async function takePhoto(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 1900 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    const b = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86)); if (!b) return null; await keepPicture('wall', b); if (photo) URL.revokeObjectURL(photo); return (photo = URL.createObjectURL(b));
  } catch { return null; } finally { URL.revokeObjectURL(u); }
}

/** The wallpaper under Home: { el, set(name, blur), dispose() } */
export function wallpaper() {
  const el = h('div', { class: 'hw-wall', 'aria-hidden': 'true' }); let now = null, gone = false;
  return {
    el,
    async set(name, blur = false) {
      const url = name === 'photo' ? await photoUrl() : null; if (gone) return; el.classList.toggle('blur', blur); const key = name === 'photo' ? url || 'plain' : name; document.getElementById('app').dataset.wall = name === 'photo' && !url ? 'plain' : name; if (key === now) return; const first = now === null; now = key;
      const p = key === 'plain' ? null : paper(name, url); for (const o of el.children) { o.classList.add('off'); setTimeout(() => o.remove(), 420); } if (p) { if (!first) p.classList.add('coming'); el.append(p); }
    },
    dispose() { gone = true; delete document.getElementById('app').dataset.wall; },
  };
}
