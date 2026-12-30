// The strike, from the ball: it lies still on every frame until the club comes, and then it is gone. A few frames before and a few after show
// which small bright spot on the ground that is; the frame in which it changes is impact.

import { segDist } from '../shapes.js';

/**
 * @param read(i): Promise<Uint8ClampedArray> the pixels (RGBA) of frame i, w x h
 * @param o { legs: lines [[x, y], [x, y]] (pixels) with nothing to look for within r of them, w, h, top, hit: frames of the top and of the lowest hands, last: the last frame, floor: from which height down (pixels) the ground is, reach: [x0, x1] in pixels }
 * @returns { i: the last frame with the ball still there, x, y (0..1) } or null when no ball is seen to go
 */
export async function findStrike(read, { w, h, top, hit, last, floor, reach = [0, w], legs = [], r = 0 }) {
  const D = Math.max(3, hit - top), lum = (px, k) => 0.35 * px[k] + 0.45 * px[k + 1] + 0.2 * px[k + 2], y0 = Math.max(0, Math.round(floor)), H = h - y0, x0 = Math.max(0, Math.round(reach[0])), W = Math.min(w, Math.round(reach[1])) - x0; if (H < 8 || W < 8) return null;
  const strip = async (i) => { const px = await read(Math.max(0, Math.min(last, i))), out = new Float32Array(W * H); for (let y = 0, n = 0; y < H; y++) for (let x = 0; x < W; x++, n++) out[n] = lum(px, ((y + y0) * w + x + x0) * 4); return out; };
  const from = hit - Math.max(1, Math.round(0.35 * D)), to = Math.min(last, hit + Math.max(2, Math.round(0.8 * D))), spread = (a, b, n) => [...new Set(Array.from({ length: n }, (_, k) => Math.round(a + ((b - a) * k) / (n - 1))))];
  const A = [], B = []; for (const i of spread(top, from, 5)) A.push(await strip(i)); for (const i of spread(to, Math.min(last, to + Math.max(3, D)), 5)) B.push(await strip(i)); if (A.length < 2 || B.length < 2) return null;
  // spots that keep still before, keep still after, and are clearly darker after than before
  const mean = (L, n) => { let s = 0; for (const f of L) s += f[n]; return s / L.length; }, off = (L, n, m) => { let s = 0; for (const f of L) s = Math.max(s, Math.abs(f[n] - m)); return s; }, a = new Float32Array(W * H), b = new Float32Array(W * H), on = new Uint8Array(W * H);
  for (let n = 0; n < W * H; n++) { const p = (a[n] = mean(A, n)), q = (b[n] = mean(B, n)); if (p - q > 26 && off(A, n, p) < 0.42 * (p - q) && off(B, n, q) < 0.5 * (p - q)) on[n] = 1; }
  // gathered into spots; a ball is small and about as wide as it is high
  const seen = new Uint8Array(W * H), spots = [], big = Math.max(5, 0.05 * Math.max(w, h));
  for (let n = 0; n < W * H; n++) if (on[n] && !seen[n]) {
    const st = [n], all = []; seen[n] = 1; let l = W, e = 0, t = H, u = 0, gain = 0; while (st.length) { const k = st.pop(), x = k % W, y = (k - x) / W; all.push(k); l = Math.min(l, x); e = Math.max(e, x); t = Math.min(t, y); u = Math.max(u, y); gain += a[k] - b[k]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, m = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && on[m] && !seen[m]) { seen[m] = 1; st.push(m); } } }
    const bw = e - l + 1, bh = u - t + 1; if (all.length < 3 || bw > big || bh > 1.3 * big || bw > 2.6 * bh || bh > 3 * bw) continue;
    if (legs.some(([p, q]) => segDist([(l + e) / 2 + x0, (t + u) / 2 + y0], p, q) < r)) continue;
    // it stands out from the ground around it
    let ring = 0, c = 0; for (let y = Math.max(0, t - 3); y <= Math.min(H - 1, u + 3); y++) for (let x = Math.max(0, l - 3); x <= Math.min(W - 1, e + 3); x++) if (x < l - 1 || x > e + 1 || y < t - 1 || y > u + 1) { ring += a[y * W + x]; c++; } let me = 0; for (const k of all) me += a[k]; const stand = me / all.length - ring / c; if (stand > 14) spots.push({ all, x: (l + e) / 2, y: (t + u) / 2, score: (stand + gain / all.length) * Math.min(3, Math.sqrt(all.length)) });
  }
  if (!spots.length) return null; spots.sort((p, q) => q.score - p.score); const cand = spots.slice(0, 5).map((q) => ({ ...q, gone: [] })), frames = []; for (let i = from; i <= to; i++) { const f = await strip(i); frames.push(i); for (const q of cand) { let s = 0; for (const k of q.all) s += (a[k] - f[k]) / Math.max(1, a[k] - b[k]); q.gone.push(s / q.all.length); } }
  // gone for good, and all at once: from there on it never comes back
  let best = null; for (const q of cand) { let k = q.gone.length; while (k > 0 && q.gone[k - 1] > 0.5) k--; if (k === 0 || k === q.gone.length) continue; const before = q.gone.slice(0, Math.max(1, k - 1)), calm = before.reduce((m, x) => Math.max(m, Math.abs(x)), 0); if (calm > 0.45) continue; const sc = q.score * (1 - calm); if (!best || sc > best.sc) best = { sc, i: frames[k] - 1, x: (q.x + x0) / w, y: (q.y + y0) / h }; }
  return best;
}
