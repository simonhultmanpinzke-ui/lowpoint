// The camera's own movement during a swing, for a phone held in the hand.
//
// Each frame is laid over the address frame by what stands still in the scene: the ground, the mat, the trees. What comes out says
// where a place in the address picture lies in every other picture, so that the swing can be measured as if the phone had stood on
// a tripod, and drawn back onto the film where it belongs. A phone that did stand still gives null and nothing is touched.

const LIMBS = [[11, 13, 0.055], [13, 15, 0.055], [12, 14, 0.055], [14, 16, 0.055], [11, 12, 0.07], [23, 24, 0.09], [11, 23, 0.08], [12, 24, 0.08], [11, 24, 0.08], [12, 23, 0.08], [23, 25, 0.075], [25, 27, 0.06], [24, 26, 0.075], [26, 28, 0.06], [27, 31, 0.045], [28, 32, 0.045], [29, 31, 0.045], [30, 32, 0.045], [0, 0, 0.11], [15, 15, 0.08], [16, 16, 0.08]];
const LEVELS = 4, CELL = 4; // cell: pixels of the picture to one of the golfer's mask

/** half the size, four pixels to one */
function half(g, w, h) { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0, i = 2 * y * w, j = y * W; x < W; x++, i += 2) o[j + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) / 4; return { g: o, w: W, h: H }; }
function pyramid(g, w, h) { const P = [{ g, w, h }]; while (P.length < LEVELS && Math.min(P[P.length - 1].w, P[P.length - 1].h) > 40) { const q = P[P.length - 1]; P.push(half(q.g, q.w, q.h)); } return P; }

/** where the golfer is in a frame, a little wider than they are: 1 in the cells of the mask */
function golfer(f, w, h, S) {
  const W = Math.ceil(w / CELL), H = Math.ceil(h / CELL), m = new Uint8Array(W * H); if (!f) return { m, W, H };
  for (const [a, b, r] of LIMBS) {
    const A = f[a], B = f[b], R = r * S, x0 = Math.max(0, Math.floor((Math.min(A[0], B[0]) - R) / CELL)), x1 = Math.min(W - 1, Math.floor((Math.max(A[0], B[0]) + R) / CELL)), y0 = Math.max(0, Math.floor((Math.min(A[1], B[1]) - R) / CELL)), y1 = Math.min(H - 1, Math.floor((Math.max(A[1], B[1]) + R) / CELL)), dx = B[0] - A[0], dy = B[1] - A[1], l = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = (x + 0.5) * CELL - A[0], py = (y + 0.5) * CELL - A[1], u = Math.max(0, Math.min(1, (px * dx + py * dy) / l)), ex = px - u * dx, ey = py - u * dy; if (ex * ex + ey * ey < R * R) m[y * W + x] = 1; }
  }
  return { m, W, H };
}
const covered = (M, x, y) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); return i >= 0 && j >= 0 && i < M.W && j < M.H && M.m[j * M.W + i] === 1; };

/** the places to follow in a frame: in every small square the pixel whose surroundings change the most, off the golfer */
function places(P, M, lo) {
  return P.map((L, l) => {
    if (l < lo) return []; const z = 2 ** l, step = l === 0 ? 6 : l === 1 ? 4 : 3, X = [], { g, w, h } = L;
    for (let cy = 1; cy + step < h; cy += step) for (let cx = 1; cx + step < w; cx += step) {
      let b = 36, bi = -1; for (let y = cy; y < cy + step; y++) for (let x = cx; x < cx + step; x++) { const i = y * w + x, gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w], v = gx * gx + gy * gy; if (v > b && !covered(M, (x + 0.5) * z, (y + 0.5) * z)) { b = v; bi = i; } }
      if (bi < 0) continue; const x = bi % w, y = (bi - x) / w; X.push({ x: (x + 0.5) * z - 0.5, y: (y + 0.5) * z - 0.5, v: g[bi], gx: (g[bi + 1] - g[bi - 1]) / 2 / z, gy: (g[bi + w] - g[bi - w]) / 2 / z });
    }
    return X;
  });
}

const mul = (A, B) => ({ a: A.a * B.a - A.b * B.b, b: A.b * B.a + A.a * B.b, x: A.a * B.x - A.b * B.y + A.x, y: A.b * B.x + A.a * B.y + A.y });
const inv = (A) => { const d = A.a * A.a + A.b * A.b, a = A.a / d, b = -A.b / d; return { a, b, x: -(a * A.x - b * A.y), y: -(b * A.x + a * A.y) }; };
export const ONE = { a: 1, b: 0, x: 0, y: 0 };
/** where a point of the steady picture is in a frame, and the way back */
export const toFrame = (M, x, y) => (M ? [M.a * x - M.b * y + M.x, M.b * x + M.a * y + M.y] : [x, y]);
export const toSteady = (M, x, y) => { if (!M) return [x, y]; const d = M.a * M.a + M.b * M.b, u = x - M.x, v = y - M.y; return [(M.a * u + M.b * v) / d, (M.a * v - M.b * u) / d]; };

function solve(A, b) { // symmetric, small
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; if (Math.abs(M[p][i]) < 1e-9) return null; [M[i], M[p]] = [M[p], M[i]]; for (let j = i + 1; j < n; j++) { const q = M[j][i] / M[i][i]; for (let c = i; c <= n; c++) M[j][c] -= q * M[i][c]; } }
  const x = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x;
}

/** How badly frame Q fits the places of a reference frame laid at M: 0 to 1, a place that is off by twenty greys or more counts in full */
function misfit(X, Q, mask, M, lo) {
  const l = lo, pts = X[l], { g, w, h } = Q[l], z = 2 ** l, a0 = [], b0 = []; if (pts.length < 24) return { cost: 1, sight: 0 };
  for (const p of pts) { const x = M.a * p.x - M.b * p.y + M.x, y = M.b * p.x + M.a * p.y + M.y, u = (x + 0.5) / z - 0.5, v = (y + 0.5) / z - 0.5, a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1 || covered(mask, x, y)) continue; const j = b * w + a, s = u - a, t = v - b; a0.push(p.v); b0.push((g[j] * (1 - s) + g[j + 1] * s) * (1 - t) + (g[j + w] * (1 - s) + g[j + w + 1] * s) * t); }
  if (a0.length < 24) return { cost: 1, sight: 0 }; const d = b0.map((v, i) => v - a0[i]).sort((x, y) => x - y)[a0.length >> 1]; let c = 0; for (let i = 0; i < a0.length; i++) c += Math.min(1, ((b0[i] - a0[i] - d) / 20) ** 2); return { cost: c / a0.length, sight: a0.length / pts.length };
}

/** Lays frame Q over the places of a reference frame, from a first guess; slide: only up, down and sideways. @returns { M, good: the share of places in sight that fit, sight: the share in sight } */
function lay(X, Q, mask, M, c0, S, lo, slide = false) {
  let good = 0, sight = 0;
  for (let l = Math.min(Q.length, X.length) - 1; l >= lo; l--) {
    const pts = X[l], { g, w, h } = Q[l], z = 2 ** l, n = pts.length; if (n < 24) continue; const r = new Float32Array(n), on = new Uint8Array(n), val = new Float32Array(n); let gain = 1, bias = 0;
    for (let it = 0; it < (l ? 8 : 5); it++) {
      let k = 0; sight = 0;
      for (let i = 0; i < n; i++) { const p = pts[i], x = M.a * p.x - M.b * p.y + M.x, y = M.b * p.x + M.a * p.y + M.y; on[i] = 0; const u = (x + 0.5) / z - 0.5, v = (y + 0.5) / z - 0.5, a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1 || covered(mask, x, y)) continue; const j = b * w + a, s = u - a, t = v - b; val[i] = (g[j] * (1 - s) + g[j + 1] * s) * (1 - t) + (g[j + w] * (1 - s) + g[j + w + 1] * s) * t; on[i] = 1; k++; }
      sight = k / n; if (k < 24) return null;
      const res = []; for (let i = 0; i < n; i++) if (on[i]) { r[i] = val[i] - gain * pts[i].v - bias; res.push(Math.abs(r[i])); } res.sort((a, b) => a - b); const sg = Math.max(1.2, 1.4826 * res[res.length >> 1]), c = 4 * sg;
      // four numbers for the place, two for the light
      const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), B = new Array(6).fill(0), J = new Array(6); let W = 0, G = 0;
      for (let i = 0; i < n; i++) { if (!on[i]) continue; const p = pts[i], q = r[i] / c; W += 1; if (Math.abs(q) >= 1) continue; G++; const wt = (1 - q * q) ** 2, X0 = (p.x - c0[0]) / S, Y0 = (p.y - c0[1]) / S; J[0] = p.gx * X0 + p.gy * Y0; J[1] = -p.gx * Y0 + p.gy * X0; J[2] = p.gx; J[3] = p.gy; J[4] = -p.v / 100; J[5] = -1; for (let a = 0; a < 6; a++) { const e = wt * J[a]; B[a] -= e * r[i]; for (let b = a; b < 6; b++) A[a][b] += e * J[b]; } }
      for (let a = 0; a < 6; a++) { for (let b = 0; b < a; b++) A[a][b] = A[b][a]; A[a][a] += 1e-6 + (a === 0 || a === 1 ? (slide ? 1e12 : 0.5) : 0); } good = G / W; const d = solve(A, B); if (!d) return null;
      // the step was worked out round c0: the same about the picture's corner
      const da = d[0] / S, db = d[1] / S, D = { a: 1 + da, b: db, x: d[2] - da * c0[0] + db * c0[1], y: d[3] - db * c0[0] - da * c0[1] }; M = mul(M, D); gain += d[4] / 100; bias += d[5];
      if (Math.hypot(d[2], d[3]) < 0.01 * z && Math.hypot(d[0], d[1]) < 0.02 * z) break;
    }
  }
  return { M, good, sight };
}

/** the places about the feet at address, shoes and all, that a frame is laid over with the turn and the size already known: only where it is */
function footing(P, f, S) {
  const X = [27, 28, 29, 30, 31, 32].map((j) => f[j][0]), Y = [27, 28, 29, 30, 31, 32].map((j) => f[j][1]), x0 = Math.min(...X) - 0.16 * S, x1 = Math.max(...X) + 0.16 * S, y0 = Math.min(...Y) - 0.015 * S, y1 = Math.max(...Y) + 0.1 * S;
  return P.slice(0, 3).map((L, l) => { const z = 2 ** l, { g, w, h } = L, o = []; const st = l ? 1 : 2; for (let y = Math.max(1, Math.floor(y0 / z)); y < Math.min(h - 1, y1 / z); y += st) for (let x = Math.max(1, Math.floor(x0 / z)) + (st > 1 ? (y >> 1) & 1 : 0); x < Math.min(w - 1, x1 / z); x += st) { const i = y * w + x, gx = (g[i + 1] - g[i - 1]) / 2, gy = (g[i + w] - g[i - w]) / 2; if (gx * gx + gy * gy > 6) o.push({ x: (x + 0.5) * z - 0.5, y: (y + 0.5) * z - 0.5, v: g[i], gx: gx / z, gy: gy / z }); } return o; });
}
/** @returns { x, y: how far beside M the feet's surroundings lie in a frame, good: how much of them fits } or null */
function besides(X, Q, M, from, lo) {
  let dx = from[0], dy = from[1], good = 0;
  for (let l = Math.min(X.length, Q.length) - 1; l >= lo; l--) {
    const pts = X[l], { g, w, h } = Q[l], z = 2 ** l, n = pts.length; if (n < 30) continue; let gain = 1, bias = 0; const val = new Float32Array(n), on = new Uint8Array(n);
    for (let it = 0; it < 8; it++) {
      const res = []; for (let i = 0; i < n; i++) { const p = pts[i], u = (M.a * p.x - M.b * p.y + M.x + dx + 0.5) / z - 0.5, v = (M.b * p.x + M.a * p.y + M.y + dy + 0.5) / z - 0.5, a = Math.floor(u), b = Math.floor(v); on[i] = 0; if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) continue; const j = b * w + a, s = u - a, q = v - b; val[i] = (g[j] * (1 - s) + g[j + 1] * s) * (1 - q) + (g[j + w] * (1 - s) + g[j + w + 1] * s) * q; on[i] = 1; res.push(Math.abs(val[i] - gain * p.v - bias)); }
      if (res.length < 0.6 * n) return null; res.sort((a, b) => a - b); const c = 4 * Math.max(1.5, 1.4826 * res[res.length >> 1]), A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), B = [0, 0, 0, 0]; let G = 0;
      for (let i = 0; i < n; i++) { if (!on[i]) continue; const p = pts[i], r = val[i] - gain * p.v - bias, q = r / c; if (Math.abs(q) >= 1) continue; if (Math.abs(r) < 12) G++; const wt = (1 - q * q) ** 2, J = [p.gx, p.gy, -p.v / 100, -1]; for (let a = 0; a < 4; a++) { B[a] -= wt * J[a] * r; for (let b = 0; b < 4; b++) A[a][b] += wt * J[a] * J[b]; } }
      good = G / res.length; for (let a = 0; a < 4; a++) A[a][a] += 1e-3; const d = solve(A, B); if (!d) return null; dx += d[0]; dy += d[1]; gain += d[2] / 100; bias += d[3]; if (Math.hypot(d[0], d[1]) < 0.02 * z) break;
    }
  }
  return { x: dx, y: dy, good };
}

/**
 * How the camera moved over a clip.
 * @param G grey pictures of w x h, one a frame; lm: the golfer's points in them, per frame, or null; S: the golfer's height in them
 * @param k0 the frame everything is laid over (address), fs: frames a real second, until: the frame up to which the feet stand still, about the hit
 * @returns per frame { a, b, x, y }: a place (X, Y) of frame k0 lies at (a X - b Y + x, b X + a Y + y) in that frame; or null when the camera stood still, or when it could not be told
 */
export async function cameraPath(G, w, h, lm, S, k0, fs, { least = 0.005, until = Infinity, info = null, pause = null } = {}) {
  const n = G.length, f0 = lm[k0] || lm.find(Boolean); if (n < 3 || !f0) return null;
  const feet = [(f0[27][0] + f0[28][0]) / 2, (f0[27][1] + f0[28][1]) / 2], hips = [(f0[23][0] + f0[24][0]) / 2, (f0[23][1] + f0[24][1]) / 2], out = new Array(n).fill(null); out[k0] = { ...ONE }; let lost = 0;
  const pyr = new Array(n), at = (k) => (pyr[k] ||= pyramid(G[k], w, h)), lo = S > 150 ? 1 : 0, moved = (M) => Math.max(...[feet, hips].map((p) => { const q = toFrame(M, ...p); return Math.hypot(q[0] - p[0], q[1] - p[1]); })) / S;
  for (const dir of [1, -1]) {
    let ref = k0, Mr = { ...ONE }, X = places(at(k0), golfer(f0, w, h, S), lo), cur = { ...ONE }, held = [], last = k0; // (held: the pictures since `last` in which the phone was taken to be where it was)
    for (let k = k0 + dir; k >= 0 && k < n; k += dir) {
      const Q = at(k), mask = golfer(lm[k], w, h, S);
      // the plainest answer that fits: where it was a moment ago, slid a little, or turned and nearer or further off as well
      const best = (from) => { const L = from.map((M) => [M, 1]); for (const M of from) for (const slide of [true, false]) { const r = lay(X, Q, mask, M, feet, S, lo, slide); if (r) L.push([r.M, slide ? 0.97 : 0.94]); } let b = null; for (const [M, u] of L) { const f = misfit(X, Q, mask, M, lo), c = (f.cost + 0.01) / u; if (!b || c < b.c) b = { M, c, cost: f.cost, sight: f.sight, still: u === 1 }; } return b; };
      const was = mul(cur, inv(Mr)); let r = best(ref === k0 && moved(cur) > 0.01 ? [was, { ...ONE }] : [was]), ok = r.cost < 0.4 && r.sight > 0.5;
      if (!ok && ref !== k - dir) { ref = k - dir; Mr = cur; X = places(at(ref), golfer(lm[ref], w, h, S), lo); r = best([{ ...ONE }]); ok = r.cost < 0.4 && r.sight > 0.3; }
      if (ok && r.still) held.push({ k, cost: r.cost, X, Mr });
      else if (ok && held.length) {
        // it went on all the while, too little at a time to tell: evenly from there to here, where the pictures do not say otherwise (1 January, r020: 2.5 cm in one leap after ten still pictures)
        const A = out[last], B = mul(r.M, Mr), n = Math.min(Math.abs(k - last), Math.max(2, Math.round(0.5 * fs))), far = [feet, hips].map((p) => { const a = toFrame(A, ...p), b = toFrame(B, ...p); return Math.hypot(a[0] - b[0], a[1] - b[1]); });
        if (Math.max(...far) > 0.002 * S) for (const H of held) { const u = Math.max(0, 1 - Math.abs(k - H.k) / n), M = { a: A.a + u * (B.a - A.a), b: A.b + u * (B.b - A.b), x: A.x + u * (B.x - A.x), y: A.y + u * (B.y - A.y) }; if (misfit(H.X, at(H.k), golfer(lm[H.k], w, h, S), mul(M, inv(H.Mr)), lo).cost <= 1.02 * H.cost + 0.002) out[H.k] = M; }
      }
      if (!ok || !r.still) { held = []; last = k; }
      if (ok) cur = mul(r.M, Mr); else { lost++; ref = k; Mr = cur; X = places(Q, mask, lo); }
      out[k] = { ...cur }; info?.push({ k, ok, cost: r?.cost, sight: r?.sight, ref }); if (pause && k % 4 === 0) await pause();
    }
  }
  const far = Math.max(...out.map(moved)); if (info) { info.far = far; info.lost = lost / n; } if (far < least || lost > 0.2 * n) return null;
  // A phone that is also carried a little to the side sees what lies behind the golfer go one way and the golfer the other. What counts is the
  // ground they stand on: how far it lies beside the rest, a slow thing, told by the feet and the ground about them while the feet stand still.
  const F = footing(at(k0), f0, S), D = new Array(n).fill(null); if (F[lo].length >= 30) for (const dir of [1, -1]) { let last = [0, 0]; for (let k = k0 + dir; k >= 0 && k < n && k <= until; k += dir) { const a = besides(F, at(k), out[k], last, lo), b = Math.hypot(...last) > 1 ? besides(F, at(k), out[k], [0, 0], lo) : null, r = b && (!a || b.good > a.good + 0.02) ? b : a; if (r && r.good > 0.45 && Math.hypot(r.x - last[0], r.y - last[1]) < 0.04 * S) { D[k] = [r.x, r.y, r.good]; last = [r.x, r.y]; } if (pause && k % 4 === 0) await pause(); } }
  D[k0] = [0, 0, 1]; if (info) info.D = D;
  const d = slow(D, fs); if (d) out.forEach((M, k) => { M.x += d[k][0]; M.y += d[k][1]; }); if (info) info.near = Math.max(...out.map(moved)); return out;
}

/** a slow curve through what was seen of the shift, more by where it fits well; where it was not seen it stays as it was */
function slow(D, fs) {
  const a = D.findIndex(Boolean), z = D.length - 1 - [...D].reverse().findIndex(Boolean), E = D.slice(a, z + 1), m = E.length; if (E.filter(Boolean).length < 0.5 * m || m < 4) return null; const lam = (Math.max(8, fs) / (2 * Math.PI * 1.5)) ** 4, w = E.map((d) => (d ? Math.max(0.02, (d[2] - 0.4) / 0.5) ** 2 : 0));
  let o = null; for (let pass = 0; pass < 3; pass++) o = [0, 1].map((j) => curve(E.map((d) => (d ? d[j] : 0)), E.map((d, k) => (d ? w[k] * (o ? 1 / (1 + (Math.hypot(d[0] - o[0][k], d[1] - o[1][k]) / 0.8) ** 2) : 1) : 0)), lam));
  return D.map((_, k) => { const i = Math.max(0, Math.min(m - 1, k - a)); return [o[0][i], o[1][i]]; });
}
/** weighted, with a cost on how fast the slope changes (Whittaker), solved as a band */
function curve(y, w, lam) {
  const n = y.length, d0 = new Float64Array(n), d1 = new Float64Array(n), d2 = new Float64Array(n), b = new Float64Array(n); for (let i = 0; i < n; i++) { d0[i] = w[i] + 1e-9; b[i] = w[i] * y[i]; }
  for (let i = 0; i + 2 < n; i++) { const c = [1, -2, 1]; d0[i] += lam; d0[i + 1] += 4 * lam; d0[i + 2] += lam; d1[i] += c[0] * c[1] * lam; d1[i + 1] += c[1] * c[2] * lam; d2[i] += lam; }
  const D = new Float64Array(n), E = new Float64Array(n), F = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0; i < n; i++) { D[i] = d0[i] - (i > 0 ? E[i - 1] ** 2 * D[i - 1] : 0) - (i > 1 ? F[i - 2] ** 2 * D[i - 2] : 0); E[i] = (d1[i] - (i > 0 ? E[i - 1] * F[i - 1] * D[i - 1] : 0)) / D[i]; F[i] = d2[i] / D[i]; z[i] = b[i] - (i > 0 ? E[i - 1] * z[i - 1] : 0) - (i > 1 ? F[i - 2] * z[i - 2] : 0); }
  const x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) x[i] = z[i] / D[i] - (i + 1 < n ? E[i] * x[i + 1] : 0) - (i + 2 < n ? F[i] * x[i + 2] : 0); return Array.from(x);
}

/** The pictures of a phone held in the hand, each laid over the address picture: as big as all of them together, or as `box` lets it be ([x0, y0, x1, y1]). What a picture does not show is 0 */
export async function relay(G, w, h, cam, box = null, pause = null) {
  const X = [], Y = []; for (const M of cam) for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) { const p = toSteady(M, x, y); X.push(p[0]); Y.push(p[1]); }
  let x0 = Math.floor(Math.min(...X)), y0 = Math.floor(Math.min(...Y)), x1 = Math.ceil(Math.max(...X)) + 1, y1 = Math.ceil(Math.max(...Y)) + 1; if (box) { x0 = Math.max(x0, Math.floor(box[0])); y0 = Math.max(y0, Math.floor(box[1])); x1 = Math.min(x1, Math.ceil(box[2])); y1 = Math.min(y1, Math.ceil(box[3])); }
  const W = x1 - x0, H = y1 - y0, cub = (u) => [((2 - u) * u - 1) * u * 0.5, ((3 * u - 5) * u * u + 2) * 0.5, ((4 - 3 * u) * u + 1) * u * 0.5, (u - 1) * u * u * 0.5];
  // the sharpest way to read between pixels that is still quick: four by four, by weights worked out once for every 32nd of a pixel
  const T = Array.from({ length: 33 }, (_, i) => cub(i / 32));
  const out = [];
  for (let k = 0; k < G.length; k++) {
    const g = G[k], M = cam[k], o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = M.a * (x + x0) - M.b * (y + y0) + M.x, v = M.b * (x + x0) + M.a * (y + y0) + M.y; if (u < 0 || v < 0 || u > w - 1 || v > h - 1) continue; const a = Math.floor(u), b = Math.floor(v), A = T[Math.round((u - a) * 32)], B = T[Math.round((v - b) * 32)]; let s = 0;
      if (a > 0 && b > 0 && a < w - 2 && b < h - 2) for (let j = 0, i = (b - 1) * w + a - 1; j < 4; j++, i += w) s += B[j] * (A[0] * g[i] + A[1] * g[i + 1] + A[2] * g[i + 2] + A[3] * g[i + 3]);
      else for (let j = 0; j < 4; j++) { const r = Math.max(0, Math.min(h - 1, b - 1 + j)) * w; for (let i = 0; i < 4; i++) s += B[j] * A[i] * g[r + Math.max(0, Math.min(w - 1, a - 1 + i))]; }
      o[y * W + x] = s < 1 ? 1 : s > 255 ? 255 : s + 0.5;
    }
    out.push(o); if (pause && k % 8 === 7) await pause();
  }
  return { x0, y0, w: W, h: H, G: out };
}
