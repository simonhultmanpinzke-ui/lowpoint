// The shaft, laid on the thin line it makes in the picture.
//
// The network (clubnet.js) says where both ends of the club are, each to a few centimetres, and the end by the hands is the worse of the two: a thumb, a glove or the dark
// trousers behind it are taken for the top of the grip. The line drawn between them then lies beside the shaft one sees. Here the straight line near those two ends is
// looked for that has something thin on it, all the way down, which the scene without the golfer does not have.

/** half how thick what is looked for is, in golfer's heights (a shaft, and one drawn out by its speed); how far to the side the line may lie by the hands and by the head; how unlikely that is; and how much of the line has to be there */
export const SHAFT = { half: [0.009, 0.018], side: [0.085, 0.035], sd: [0.045, 0.016], least: 0.35, grain: 9 };

/**
 * @param g the picture, b the scene without the golfer (greys, 0: not shown), w, h: their size
 * @param from, to: the end by the hands and the one at the head, S: the golfer's height, all in these pictures' pixels
 * @returns { from, to: the ends moved onto the line, q: how much of it is there (0 to 1) } or null when no line is clear
 */
export function shaftLine(g, b, w, h, from, to, S, T = SHAFT) {
  const dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy); if (!(L > 0.24 * S)) return null;
  const ux = dx / L, uy = dy / L, step = 0.5, R = Math.ceil(T.side[0] * S / step) + 1, r1 = Math.floor((T.side[1] * S) / step), a0 = 0.07 * S, a1 = L - 0.02 * S, n = Math.max(12, Math.min(64, Math.round((a1 - a0) / 1.5))), m = 2 * R + 1;
  const at = (P, x, y) => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return NaN; const u = x - i, v = y - j, o = j * w + i, p = P[o], q = P[o + 1], r = P[o + w], s = P[o + w + 1]; return p && q && r && s ? (p * (1 - u) + q * u) * (1 - v) + (r * (1 - u) + s * u) * v : NaN; };
  // how much of something thin there is at each place along (i) and to the side (j)
  const thin = new Float32Array(n * m), known = new Uint8Array(n), half = T.half.map((v) => Math.max(1.2, v * S) / step), pad = Math.ceil(half[half.length - 1]) + 1, W = m + 2 * pad, I = new Float32Array(W), D = new Float32Array(W);
  for (let i = 0; i < n; i++) {
    const t = a0 + ((a1 - a0) * i) / (n - 1), x0 = from[0] + ux * t, y0 = from[1] + uy * t; let miss = 0;
    for (let j = 0; j < W; j++) { const s = (j - pad - R) * step, x = x0 - uy * s, y = y0 + ux * s, a = at(g, x, y), c = at(b, x, y); I[j] = a; D[j] = a - c; if (!(D[j] === D[j])) { miss++; D[j] = 0; if (!(a === a)) I[j] = 0; } }
    if (miss > 0.3 * W) continue; known[i] = 1;
    for (let j = 0; j < m; j++) {
      let best = 0; const c = j + pad;
      for (const f of half) { const o = Math.round(f), l = D[c - o], r = D[c + o], d = D[c], q = I[c], u = I[c - o], v = I[c + o]; // darker or lighter than on both its sides, in the picture as in what is new in it
        const e = Math.min(d - l, d - r), z = Math.min(l - d, r - d), p = Math.min(q - u, q - v), k = Math.min(u - q, v - q), s = Math.max(Math.min(e, p), Math.min(z, k)); if (s > best) best = s; }
      thin[i * m + j] = best / (best + T.grain);
    }
  }
  const K = []; for (let i = 0; i < n; i++) if (known[i]) K.push(i); if (K.length < 0.4 * n) return null;
  const sum = (ja, jb) => { let s = 0; for (const i of K) { const u = (a0 + ((a1 - a0) * i) / (n - 1)) / L, y = ja + (jb - ja) * u, o = Math.floor(y), f = y - o, z = i * m + o; if (o < 0 || o >= m - 1) continue; s += thin[z] * (1 - f) + thin[z + 1] * f; } return s / K.length; };
  const cost = (j, sd) => 0.12 * ((j * step) / (sd * S)) ** 2, V = []; let best = null;
  for (let ja = -R + 1; ja < R; ja += 1) for (let jb = -r1; jb <= r1; jb += 1) { const q = sum(R + ja, R + jb), v = q - cost(ja, T.sd[0]) - cost(jb, T.sd[1]); V.push([v, ja, jb]); if (!best || v > best.v) best = { v, q, ja, jb }; }
  if (!best || best.q < T.least) return null;
  // another line, clearly somewhere else, nearly as good: it cannot be told
  const far = (0.03 * S) / step; let other = 0; for (const [v, ja, jb] of V) if (v > other && Math.max(Math.abs(ja - best.ja), Math.abs(jb - best.jb)) > far) other = v;
  const put = (p, j) => [p[0] - uy * j * step, p[1] + ux * j * step], lead = best.v - other; if (lead < 0.15) return null;
  return { from: put(from, best.ja), to: put(to, best.jb), q: best.q, lead };
}
