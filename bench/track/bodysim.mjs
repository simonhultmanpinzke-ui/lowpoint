// The body model as the scoreboard plays it: the true pose, spoiled the ways MediaPipe spoils golf swings in
// real clips (seen in Simon's and the test clips): jitter, the wrists lagging the fast hands, single-joint slips,
// the arms scattered for a few frames coming down, left and right arms swapped down the line, and face on the
// shoulders kept on their address sides through a full turn, with each arm hung on the shoulder of its label
// and the shoulder line read level. Seeded, so a run can be repeated exactly.
import { rng } from './scene.mjs';

const ARM_L = [13, 15, 17, 19, 21], ARM_R = [14, 16, 18, 20, 22];

export function simulateBody(film, seed, opt = {}) {
  const { rnd, gauss } = rng(seed);
  const { n, frames, P, view, cam } = film;
  const hPx = Math.abs(frames[P.P1].lm[0][1] - frames[P.P1].lm[27][1]) * 1.12; // golfer height in pixels
  const o = { jitter: 0.006, armJitter: 0.011, lag: 0.55, slip: 0.008, scatter: 0.7, swap: 0.7, foBySide: view === 'fo', ...opt };
  const lm = frames.map((f) => f.lm.map((p, j) => [p[0], p[1], cam.depth(f.p3.lm[j]) - cam.depth(f.p3.lm[23]), 0.95]));
  const world = frames.map((f) => { const m = f.p3.lm[23].map((v, c) => (v + f.p3.lm[24][c]) / 2); return f.p3.lm.map((p) => [p[0] - m[0], -(p[2] - m[2]), p[1] - m[1]]); });

  // the wrists and hands lag the fast hands coming down: the model's own smoothing over frames
  const lagJ = [15, 16, 17, 18, 19, 20, 21, 22, 13, 14];
  for (const j of lagJ) {
    const a = j <= 14 ? 1 - (1 - o.lag) * 0.6 : o.lag;
    let e = lm[0][j].slice(0, 2);
    for (let k = 0; k < n; k++) { e = [e[0] + (lm[k][j][0] - e[0]) * a, e[1] + (lm[k][j][1] - e[1]) * a]; lm[k][j][0] = e[0]; lm[k][j][1] = e[1]; }
  }
  // jitter, more on the arms and more the faster they move
  for (let k = 0; k < n; k++) for (let j = 0; j < 33; j++) {
    const arm = j >= 13 && j <= 22;
    const sp = k > 0 ? Math.hypot(frames[k].lm[j][0] - frames[k - 1].lm[j][0], frames[k].lm[j][1] - frames[k - 1].lm[j][1]) : 0;
    const sd = hPx * (arm ? o.armJitter : o.jitter) + (arm ? 0.06 * Math.min(sp, 80) : 0);
    lm[k][j][0] += sd * gauss(); lm[k][j][1] += sd * gauss();
  }
  // single-joint slips: one or two frames off and back, unsure
  for (let k = 1; k < n - 2; k++) for (let j = 11; j < 33; j++) {
    if (rnd() > o.slip * (j >= 13 && j <= 22 ? 2 : 1)) continue;
    const len = 1 + (rnd() < 0.4), a = rnd() * 2 * Math.PI, r = hPx * (0.08 + 0.1 * rnd());
    for (let i = 0; i < len; i++) { lm[k + i][j][0] += r * Math.cos(a); lm[k + i][j][1] += r * Math.sin(a); lm[k + i][j][3] = 0.25 + 0.2 * rnd(); }
  }
  // the arms scattered for a few frames in the downswing
  if (rnd() < o.scatter) {
    const len = Math.max(2, Math.round(film.fs * (0.03 + 0.03 * rnd()))), k0 = P.P5 + Math.floor(rnd() * Math.max(1, P.P7 - P.P5 - len));
    for (let k = k0; k < Math.min(n, k0 + len); k++) for (const j of [11, 12, ...ARM_L, ...ARM_R]) {
      const r = hPx * 0.12 * rnd(), a = rnd() * 2 * Math.PI;
      lm[k][j][0] += r * Math.cos(a); lm[k][j][1] += r * Math.sin(a); lm[k][j][3] = 0.4;
    }
  }
  // down the line: the arms (and sometimes the shoulders) swapped for a stretch around the top or impact
  if (view === 'dtl' && rnd() < o.swap) {
    const at = rnd() < 0.6 ? P.P4 : P.P7, len = Math.max(3, Math.round(film.fs * (0.05 + 0.08 * rnd())));
    const withSh = rnd() < 0.5;
    for (let k = Math.max(1, at - (len >> 1)); k < Math.min(n, at + (len >> 1)); k++) {
      const pairs = ARM_L.map((l, i) => [l, ARM_R[i]]).concat(withSh ? [[11, 12]] : []);
      for (const [l, r] of pairs) { [lm[k][l], lm[k][r]] = [lm[k][r], lm[k][l]]; [world[k][l], world[k][r]] = [world[k][r], world[k][l]]; }
    }
  }
  // face on: the shoulders keep their address sides, each arm hangs on the shoulder of its label, the line reads level
  if (o.foBySide) {
    const s0 = Math.sign(frames[P.P1].lm[11][0] - frames[P.P1].lm[12][0]) || 1;
    for (let k = 0; k < n; k++) {
      const A = lm[k][11], B = lm[k][12];
      if (Math.sign(A[0] - B[0]) === s0) continue;
      [lm[k][11], lm[k][12]] = [B, A];
      const my = (A[1] + B[1]) / 2; lm[k][11][1] = my; lm[k][12][1] = my;
      for (const [sh, el, wr] of [[11, 13, 15], [12, 14, 16]]) {
        const Wp = lm[k][wr], S = lm[k][sh];
        lm[k][el] = [Wp[0] + (S[0] - Wp[0]) / 2.3, Wp[1] + (S[1] - Wp[1]) / 2.3, lm[k][el][2], lm[k][el][3]];
      }
    }
  }
  return { lm, world, hPx };
}
