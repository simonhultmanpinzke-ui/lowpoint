// A third pair of eyes on the arms: MoveNet Thunder (Google, Apache 2.0: LICENCES.md), run by the app's own kernels (tools/clubnet), shown the arms from close by.
//
// The body model and the arm reader (armeye.js) both put elbows and shoulders a hand's width out where the arms lie behind the head or the chest, and often in the same picture. This one learnt from other
// people in other pictures: of the joints the two together have wrong it has nearly half right (1 January, 242 moments marked by hand), so the three can outvote one another.
import { sides } from './geometry.js';

export const LOOK = 0.72; // how much it is shown, in the golfer's height

const sig = (x) => 1 / (1 + Math.exp(-x)), M = 64;

/** The joints in the square picture that is in net.input: 17 x [x, y, how sure], 0 to 1 across the square. The body whose middle is likeliest, and near where that says each joint is the likeliest place for it. */
export function jointsIn(net) {
  const [mid, heat, way, fine] = net.run(), at = (o, i, c) => o.v[i * o.c + c]; let best = 0, m = -1;
  for (let i = 0; i < M * M; i++) { const v = sig(at(mid, i, 0)) / (Math.hypot((i / M | 0) - 32, (i % M) - 32) + 1.8); if (v > m) { m = v; best = i; } }
  const y0 = best / M | 0, x0 = best % M;
  return Array.from({ length: 17 }, (_, j) => {
    const cy = y0 + at(way, best, 2 * j), cx = x0 + at(way, best, 2 * j + 1); let b = 0, v = -1;
    for (let i = 0; i < M * M; i++) { const s = sig(at(heat, i, j)) / (Math.hypot((i / M | 0) - cy, (i % M) - cx) + 1.8); if (s > v) { v = s; b = i; } }
    return [(b % M + at(fine, b, 2 * j + 1)) / M, ((b / M | 0) + at(fine, b, 2 * j)) / M, sig(at(heat, b, j))];
  });
}

/**
 * The third look at the arms, at every second picture the arm reader looked at (each is twice as dear): what lies between two of them goes evenly from one to the other.
 * @param eye clubeye.js: the pictures kept, net: loadJointNet, lm: the body's points per frame or null, E: what the arm reader saw (armeye.js lookAtArms), fs: frames a real second
 * @returns per frame null or [x, y, how sure] for the lead and trail shoulder, elbow and wrist, in the order of armeye.js
 */
export async function lookAtJoints(eye, net, lm, E, { hand = 'right', fs = 60, S = eye.S, onProgress = null, signal = null, pause = null } = {}) {
  const sd = sides(hand), which = [sd.leadSh, sd.trailSh, sd.leadEl, sd.trailEl, sd.leadWr, sd.trailWr].map((j) => j - 6), ks = E.map((e, k) => (e && lm[k] ? k : -1)).filter((k) => k >= 0), out = new Array(E.length).fill(null); let last = -1;
  for (let i = 0; i < ks.length; i += 2) {
    const k = ks[i], all = eye.seeJoints(net, k, lm[k], S), now = (out[k] = which.map((j) => all[j]));
    if (last >= 0 && (k - last) / fs <= 0.12) for (let o = last + 1; o < k; o++) if (E[o]) { const u = (o - last) / (k - last); out[o] = now.map((p, j) => p.map((v, c) => out[last][j][c] * (1 - u) + v * u)); }
    last = k; if (i % 4 === 0) { onProgress?.((i + 1) / ks.length); if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); if (pause) await pause(); }
  }
  return out;
}
