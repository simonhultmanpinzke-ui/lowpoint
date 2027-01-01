// The shaft, laid on the thin line it makes in the picture.
//
// The network (clubnet.js) says where both ends of the club are, each to a few centimetres, and the end by the hands is the worse of the two: a thumb, a glove or the dark
// trousers behind it are taken for the top of the grip. The line drawn between them then lies beside the shaft one sees. Here the straight line near those two ends is
// looked for that has something thin on it, all the way down, which the scene without the golfer does not have.

/** half how thick what is looked for is, in golfer's heights (a shaft, and one drawn out by its speed); how far to the side the line may lie by the hands and by the head; how unlikely that is; how much of the line has to be there, and how much of one that is short (the club comes at the camera); and how far out of the straight its middle may be */
export const SHAFT = { half: [0.009, 0.018], side: [0.085, 0.035], sd: [0.045, 0.016], least: 0.35, short: 0.55, grain: 9, bow: 0.035 };

/**
 * @param g the picture, b the scene without the golfer (greys, 0: not shown), w, h: their size
 * @param from, to: the end by the hands and the one at the head, S: the golfer's height, all in these pictures' pixels
 * @param T SHAFT, with mid: how far the middle of the line as it is given is to the side of its straight one (in pixels, for `on`)
 * @returns { from, to: the ends moved onto the line, q: how much of it is there (0 to 1), on: how much there is under the line as it was given, lead: how much more than of any other line, bow: how far its middle is to the side of the straight line (to the left of from -> to on the screen's axes: along [-uy, ux]), when it is bent } or null when no line is clear
 */
export function shaftLine(g, b, w, h, from, to, S, T = SHAFT) {
  const dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy), least = L > 0.24 * S ? T.least : T.short; if (!(L > 0.15 * S)) return null;
  const ux = dx / L, uy = dy / L, step = 0.5, R = Math.ceil(T.side[0] * S / step) + 1, r1 = Math.floor((T.side[1] * S) / step), a0 = 0.07 * S, a1 = L - 0.02 * S, n = Math.max(12, Math.min(64, Math.round((a1 - a0) / 1.5))), m = 2 * R + 1;
  const at = (P, x, y) => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return NaN; const u = x - i, v = y - j, o = j * w + i, p = P[o], q = P[o + 1], r = P[o + w], s = P[o + w + 1]; return p && q && r && s ? (p * (1 - u) + q * u) * (1 - v) + (r * (1 - u) + s * u) * v : NaN; };
  // how much of something thin there is at each place along (i) and to the side (j)
  const thin = new Float32Array(n * m), known = new Uint8Array(n), half = T.half.map((v) => Math.max(1.2, v * S) / step), pad = Math.ceil(half[half.length - 1]) + 1, W = m + 2 * pad, I = new Float32Array(W), D = new Float32Array(W);
  for (let i = 0; i < n; i++) {
    const t = a0 + ((a1 - a0) * i) / (n - 1), x0 = from[0] + ux * t, y0 = from[1] + uy * t; let miss = 0;
    for (let j = 0; j < W; j++) { const s = (j - pad - R) * step, x = x0 - uy * s, y = y0 + ux * s, a = at(g, x, y), c = at(b, x, y); I[j] = a; D[j] = a - c; if (!(D[j] === D[j])) miss++; } // (what is not known is no side to stand out from: the edge of the picture is not a line)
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
  if (!best || best.q < least) return null;
  const put = (p, j) => [p[0] - uy * j * step, p[1] + ux * j * step], far = (0.03 * S) / step, most = Math.round((T.bow * S) / step) || 0;
  const bent = (ja, jb, jc) => { let s = 0; for (const i of K) { const u = (a0 + ((a1 - a0) * i) / (n - 1)) / L, y = R + ja + (jb - ja) * u + 4 * jc * u * (1 - u), o = Math.floor(y), f = y - o, z = i * m + o; if (o < 0 || o >= m - 1) continue; s += thin[z] * (1 - f) + thin[z + 1] * f; } return s / K.length; };
  // another line, clearly somewhere else, nearly as good: it cannot be told
  let other = 0; for (const [v, ja, jb] of V) if (v > other && Math.max(Math.abs(ja - best.ja), Math.abs(jb - best.jb)) > far) other = v;
  const lead = best.v - other; if (lead < 0.15) return null; let c = best;
  // on its way down the shaft bends, and a phone that reads its picture line by line bends it more: the same line with a bow in it, where that lies on clearly more of what is there
  const near = Math.round(0.7 * most), tryAt = (ja, jb, jc) => { const q = bent(ja, jb, jc), v = q - (best.q - best.v) - cost(ja - best.ja, T.sd[0]) - cost(jb - best.jb, 2 * T.sd[1]) - 0.06 * (jc / most) ** 2; if (v > c.v) c = { v, q, ja, jb, jc }; };
  if (most > 1) {
    for (let jc = -most; jc <= most; jc += 2) for (let ja = best.ja - near; ja <= best.ja + near; ja += 2) for (let jb = best.jb - near; jb <= best.jb + near; jb += 2) if (jc) tryAt(ja, jb, jc);
    if (c.jc) { const { ja, jb, jc } = c; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) tryAt(ja + x, jb + y, jc + z); }
    if (c.v < best.v + 0.03) c = best;
  }
  const on = Math.max(...[-2, -1, 0, 1, 2].map((j) => bent(j, j, (T.mid || 0) / step)));
  return { from: put(from, c.ja), to: put(to, c.jb), q: c.q, on, lead, ...(c.jc ? { bow: c.jc * step } : null) };
}

/** the club as it is drawn, looked at once more (clubeye.js layOn): only a line that is nearly all there counts, and it may lie a little further beside the head than where that was found */
export const LAID = { ...SHAFT, side: [0.065, 0.05], sd: [0.05, 0.035], least: 0.6, short: 0.65, more: 0.2 };

/** every line from the hands (shaftRays): from how far off to how far out it is followed and in what steps, how far beside the hands it may start (in golfer's heights), every how many degrees, and how much of it (times `full`) makes a clear one */
export const RAYS = { half: SHAFT.half, side: 0.06, from: 0.06, to: 0.42, step: 0.012, turn: 3, least: 0.42, grain: 9, full: 0.15 };

/** the same from the clubhead on, towards the hands: they may be hidden behind the golfer, or out of place, while the shaft is there to see beside its head */
export const FROM_HEAD = { ...RAYS, side: 0.035, from: 0.04, turn: 2, within: 35 };

/**
 * The straight thin lines that start at the hands, whatever the network named: just after the hit it takes the turf or the ball in the air for the clubhead, while the shaft is there for all to see.
 * @param c the hands, else as in shaftLine; toward: only the lines this way, T.within degrees to either side @returns up to three, the clearest first: { from: beside the hands, u: which way, q: how much of it there is, to: how far out from the hands it is seen }
 */
export function shaftRays(g, b, w, h, c, S, T = RAYS, toward = null) {
  const n = Math.round((T.to - T.from) / T.step) + 1, R = Math.ceil(T.side * S), half = T.half.map((v) => Math.round(Math.max(1.2, v * S))), pad = half[half.length - 1] + 1, m = 2 * R + 1, W = m + 2 * pad, I = new Float32Array(W), D = new Float32Array(W), full = (T.full / T.step) * (1 - T.least), all = [];
  const sum = new Float32Array(m), top = new Float32Array(m), end = new Float32Array(m);
  for (let deg = 0; deg < 360; deg += T.turn) {
    const a = (deg * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a); if (toward && ux * toward[0] + uy * toward[1] < Math.cos((T.within * Math.PI) / 180)) continue; sum.fill(0); top.fill(0); end.fill(0);
    for (let i = 0; i < n; i++) {
      const t = (T.from + i * T.step) * S, x0 = c[0] + ux * t, y0 = c[1] + uy * t; let miss = 0;
      for (let j = 0; j < W; j++) {
        const s = j - pad - R, x = x0 - uy * s, y = y0 + ux * s, X = Math.floor(x), Y = Math.floor(y); if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) { miss++; I[j] = D[j] = NaN; continue; } // (not known: no side to stand out from)
        const o = Y * w + X, u = x - X, v = y - Y, p0 = g[o], p1 = g[o + 1], p2 = g[o + w], p3 = g[o + w + 1], q0 = b[o], q1 = b[o + 1], q2 = b[o + w], q3 = b[o + w + 1]; if (!(p0 && p1 && p2 && p3 && q0 && q1 && q2 && q3)) { miss++; I[j] = D[j] = NaN; continue; }
        const e = (1 - u) * (1 - v), f = u * (1 - v), k = (1 - u) * v, l = u * v; I[j] = p0 * e + p1 * f + p2 * k + p3 * l; D[j] = I[j] - (q0 * e + q1 * f + q2 * k + q3 * l);
      }
      if (miss > 0.3 * W) break;
      for (let j = 0; j < m; j++) {
        let best = 0; const z = j + pad, d = D[z], q = I[z];
        for (const o of half) { const s = Math.max(Math.min(d - D[z - o], d - D[z + o], q - I[z - o], q - I[z + o]), Math.min(D[z - o] - d, D[z + o] - d, I[z - o] - q, I[z + o] - q)); if (s > best) best = s; }
        sum[j] += best / (best + T.grain) - T.least; if (sum[j] > top[j]) { top[j] = sum[j]; end[j] = t; }
      }
    }
    let bj = R; for (let j = 0; j < m; j++) if (top[j] - (0.02 * Math.abs(j - R)) / R > top[bj] - (0.02 * Math.abs(bj - R)) / R) bj = j;
    if (top[bj] > 0) all.push({ from: [c[0] - uy * (bj - R), c[1] + ux * (bj - R)], u: [ux, uy], q: top[bj] / full, to: end[bj] });
  }
  all.sort((x, y) => y.q - x.q); const out = []; for (const r of all) { if (out.length > 2) break; if (!out.some((k) => k.u[0] * r.u[0] + k.u[1] * r.u[1] > 0.97)) out.push(r); } return out;
}

// the bones a line may run along: arms, legs, the sides, across the shoulders and the hips (the belt is well above those), and how near, in golfer's heights
const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [11, 12], [23, 24, 0.09]];

/**
 * How likely such a line is the shaft. A leg, a sleeve and a crease in the trousers are long and thin too: what runs along a limb says nothing.
 * (31 December, 1,700 lines in 698 pictures of real films with the clubhead marked by eye: of the clear ones, 0.7 and up, 399 of 408 that lie off the limbs were the shaft and 12 of 89 along one)
 * @param r from shaftRays, f: the golfer's points or null, S: the golfer's height, all in one picture's pixels
 */
export function rayOdds(r, f, S) {
  const clear = 0.97 / (1 + Math.exp((0.57 - r.q) / 0.04)); if (!f) return clear; let on = 0, m = 0;
  for (let t = 0.08 * S; t <= r.to; t += 0.02 * S) {
    const x = r.from[0] + r.u[0] * t, y = r.from[1] + r.u[1] * t; m++;
    if (BONES.some(([i, j, near = 0.055]) => { const a = f[i], b = f[j], p = b[0] - a[0], q = b[1] - a[1], l = Math.hypot(p, q) || 1, z = Math.max(0, Math.min(l, ((x - a[0]) * p + (y - a[1]) * q) / l)); return Math.abs(p * r.u[0] + q * r.u[1]) > 0.9 * l && Math.hypot(x - a[0] - (p * z) / l, y - a[1] - (q * z) / l) < near * S; })) on++;
  }
  return clear * Math.max(0, Math.min(1, (0.7 - (m ? on / m : 0)) / 0.35));
}
