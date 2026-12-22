// The skeleton drawn on the video. The body model's own dots lose a shoulder behind the neck, put the hips too low and let go
// of an arm or a leg that is hidden, so they are not drawn as they are: the golfer is solved in 3D from this same camera
// (body3d.js), the camera is worked out from the joints both agree on, and the solved body is put back on the picture. Hands,
// elbows, knees and feet are then drawn toward the dots, as far as the body model is sure of them and the two are close.
import { solveBody } from './body3d.js';
import { LM } from './landmarks.js';
import { lambdaFor, whittaker } from './smooth.js';

/** the joints that are drawn, in the order they are kept in */
export const DRAWN = [LM.lsh, LM.rsh, LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lhip, LM.rhip, LM.lknee, LM.rknee, LM.lank, LM.rank, LM.lheel, LM.rheel, LM.ltoe, LM.rtoe];
const FIT = [LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lknee, LM.rknee, LM.lank, LM.rank]; // read well by the body model: these find the camera
// for each pair of joints: how much of the dot is taken where the body model is sure of it; and how far off, in metres, it counts
// half as much. The legs it reads well even where one hides the other, the arms only where it says so
export const PULL = { fo: [0.4, 0.6, 0.7, 0.5, 0.8, 0.85, 0.85, 0.7], dtl: [0.5, 0.6, 0.75, 0.4, 0.8, 0.85, 0.85, 0.8] };
export const NEAR = [0.09, 0.2, 0.2, 0.09, 0.25, 0.25, 0.25, 0.25];
// how much of what dots and solved body differ by at address is taken along through the swing: all the way for the shoulders and hips, for
// the arms only near where they hung then
export const STAND = { k: [0.75, 0.8, 0.8, 0.75, 0, 0, 0, 0], hang: 0.3 };

export const SURE = { d: 0.08 }; // metres: how much better one way round has to fit than the other before it is certain which dot is which

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** The camera [px a metre at the golfer, distance, where the lens points (across, up), roll] that puts the solved body on the dots. */
export function fitCamera(F, lm, { view, W, H, cal }) {
  const fo = view === 'fo', dir = cal.dir || 1, n = F.length;
  const put = (p, q) => { // the lens looks along the ball line face on and along the target line from behind
    const u = dir * (fo ? q[0] : q[1]) - p[2], w = q[2] - p[3], dep = fo ? -q[1] : q[0], g = (p[0] * p[1]) / Math.max(0.5, p[1] + dep), a = u * g, b = -w * g, c = Math.cos(p[4]), s = Math.sin(p[4]);
    return [W / 2 + a * c - b * s, H / 2 + a * s + b * c];
  };
  const obs = [], step = Math.max(1, Math.floor(n / 80));
  for (let k = 0; k < n; k += step) for (const j of FIT) { const a = lm[k]?.[j]; if (a && a[3] > 0.4 && F[k][j]) obs.push([F[k][j], a, a[3]]); }
  let p = [cal.s, 3.4, (W / 2 - cal.x0) / cal.s, (cal.groundY - H / 2) / cal.s, 0], sig = 0.05 * cal.s;
  if (obs.length < 12) return { p, put, sig };
  // robust least squares; the distance and the roll are only moved where the swing says so
  const prior = [0, 3.4, 0, 0, 0], hold = [0, 6, 0, 0, 200], h = [cal.s * 1e-3, 1e-2, 1e-3, 1e-3, 1e-3];
  for (let it = 0; it < 25; it++) {
    const A = Array.from({ length: 5 }, () => new Float64Array(6)), res = [];
    for (const [q, a, c] of obs) {
      const e = put(p, q), rx = a[0] - e[0], ry = a[1] - e[1], d = Math.hypot(rx, ry), w = c / (1 + (d / (2 * sig)) ** 2), J = [];
      res.push(d);
      for (let i = 0; i < 5; i++) { const pp = p.slice(); pp[i] += h[i]; const g = put(pp, q); J.push([(g[0] - e[0]) / h[i], (g[1] - e[1]) / h[i]]); }
      for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) A[i][j] += w * (J[i][0] * J[j][0] + J[i][1] * J[j][1]); A[i][5] += w * (J[i][0] * rx + J[i][1] * ry); }
    }
    for (let i = 0; i < 5; i++) { const m = hold[i] * sig * sig * 4; A[i][i] += m + 1e-9; A[i][5] += m * (prior[i] - p[i]); }
    for (let i = 0; i < 5; i++) {
      let b = i; for (let r = i + 1; r < 5; r++) if (Math.abs(A[r][i]) > Math.abs(A[b][i])) b = r;
      [A[i], A[b]] = [A[b], A[i]];
      for (let r = 0; r < 5; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let c = i; c < 6; c++) A[r][c] -= m * A[i][c]; }
    }
    let moved = 0; for (let i = 0; i < 5; i++) { const d = A[i][5] / A[i][i]; p[i] += d; moved = Math.max(moved, Math.abs(d) / (h[i] * 1000)); }
    if (!p.every(Number.isFinite)) return { p: [cal.s, 3.4, (W / 2 - cal.x0) / cal.s, (cal.groundY - H / 2) / cal.s, 0], put, sig: 0.05 * cal.s };
    p[1] = Math.max(1.8, Math.min(9, p[1])); sig = Math.max(0.01 * cal.s, 1.48 * med(res));
    if (moved < 1e-4) break;
  }
  return { p, put, sig };
}

/**
 * The drawn joints of one view.
 * @param v { view, t, fs, addrK, cal, tr }: a view as in analysis.js
 * @param o { hand, heightM, F: the body already solved from this camera alone, if there is one }
 * @returns [k][DRAWN.length][x, y] in the picture's pixels, or null when the body could not be solved
 */
export function bodyOnPicture(v, { hand = 'right', heightM = 1.78, F = null } = {}) {
  const tr = v.tr, lm = tr.lm, view = v.view, n = lm.length;
  F = F || solveBody({ [view]: v }, { t: v.t, hand, heightM, kA: v.addrK || 0 }); if (!F) return null;
  const { p, put } = fitCamera(F, lm, { view, W: tr.W, H: tr.H, cal: v.cal }), s = p[0], g0 = PULL[view] || PULL.fo, fs = v.fs || 60;
  const even = (a, fc) => (n > 8 ? whittaker(Float64Array.from(a), new Float64Array(n).fill(1), lambdaFor(fs, fc)) : a);
  const out = Array.from({ length: n }, () => new Array(DRAWN.length)), near = (k, l) => Math.hypot(k[0] - l[0], k[1] - l[1]), kA = v.addrK || 0;
  const still = []; for (let k = Math.max(0, kA - Math.round(0.3 * fs)); k <= Math.min(n - 1, kA + Math.max(1, Math.round(0.05 * fs))); k++) if (lm[k]) still.push(k);
  for (let i = 0; i < DRAWN.length; i += 2) {
    const g = i >> 1, js = [DRAWN[i], DRAWN[i + 1]], leg = i >= 8, at = js.map((j) => F.map((f) => put(p, f[j])));
    // standing at the ball both are read well: what they differ by there is this golfer's build and stance, not the swing
    const by = [0, 1].map((c) => (still.length && STAND.k[g] ? STAND.k[g] * med(still.map((k) => (lm[k][js[0]][c] + lm[k][js[1]][c] - at[0][k][c] - at[1][k][c]) / 2)) : 0));
    for (const P of at) { const a0 = P[kA]?.slice() || P[0].slice(); for (const q of P) { const f = g === 1 || g === 2 ? 1 / (1 + (near(q, a0) / (s * STAND.hang)) ** 2) : 1; q[0] += f * by[0]; q[1] += f * by[1]; } }
    // which of the two dots is the left one: past the ball the body model tends to swap shoulders and arms, from behind above all
    const cost = leg ? null : even(lm.map((f, k) => { if (!f) return 0; const [l, r] = js.map((j) => f[j]), a = at[0][k], b = at[1][k]; return Math.min(1, near(l, a) / s) + Math.min(1, near(r, b) / s) - Math.min(1, near(l, b) / s) - Math.min(1, near(r, a) / s); }), 5);
    for (const e of [0, 1]) {
      // where it cannot be told, the two dots together say where the pair is and the solved body how the two lie to each other
      const dot = lm.map((f, k) => {
        if (!f || leg) return f?.[js[e]]; const [a, b] = [f[js[e]], f[js[1 - e]]], w = Math.min(1, Math.abs(cost[k]) / SURE.d) * (cost[k] > 0 ? -1 : 1), c = Math.abs(w), q = at[e][k], r = at[1 - e][k];
        return [0, 1].map((x) => (a[x] + b[x]) / 2 + (w * (a[x] - b[x]) + (1 - c) * (q[x] - r[x])) / 2).concat(0, w < 0 ? b[3] : a[3]);
      });
      // (evened out, so that a limb that comes and goes does not make the drawing jump; but a dot that jumps away is let go of at once)
      const close = dot.map((a, k) => (a ? g0[g] / (1 + (near(a, at[e][k]) / (s * NEAR[g])) ** 2) : 0)), pull = even(dot.map((a, k) => (a ? close[k] * Math.max(0, Math.min(1, leg ? (a[3] + 0.3) / 0.4 : (a[3] - 0.05) / 0.45)) : 0)), 6);
      for (let k = 0; k < n; k++) { const q = at[e][k], a = dot[k], w = Math.max(0, Math.min(close[k], pull[k])); out[k][i + e] = [q[0] + w * ((a ? a[0] : 0) - q[0]), q[1] + w * ((a ? a[1] : 0) - q[1])]; }
    }
  }
  return out;
}
