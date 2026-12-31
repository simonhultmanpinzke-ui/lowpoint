// A finished analysis as it is kept on this phone, next to the videos it was made from (library.js), so that a past swing opens
// again as it was: the video with its tracking, the 3D golfer, every number, the lesson. The sample swing is written the same way.
import { pack, unpack } from '../util/pack.js';

export const SHELF = 1; // how it is written: what another version wrote is not opened, that swing is measured again from its video

/** one camera's time for a moment on the common clock, from the pairs it was kept as */
const clockOf = (P) => (t) => {
  let a = 0, b = P.length - 1; if (t <= P[0][0]) return P[0][1] + t - P[0][0]; if (t >= P[b][0]) return P[b][1] + t - P[b][0];
  while (b - a > 1) { const m = (a + b) >> 1; if (P[m][0] <= t) a = m; else b = m; }
  return P[a][1] + ((t - P[a][0]) / (P[b][0] - P[a][0])) * (P[b][1] - P[a][1]);
};

/** The analysis without what only the analysis itself reads (the ball's spot, the raw 3D points, the solver's working) and without the open videos. */
export function slim(R) {
  const T = R.views[R.master].t, views = {};
  for (const [k, w] of Object.entries(R.views)) {
    const { vs, tmap, tr, lift, world, ...rest } = w, { raw, heads, lmRaw, world: _w, spot, arms, ...track } = tr, { src, file, ...how } = vs || {};
    views[k] = { ...rest, tr: track, tmapPts: tmap ? T.map((t) => [t, tmap(t)]) : null, how }; // how: how the clip was read (its window, its speed, where address is)
  }
  if (!R.fused) return { ...R, views }; const { read, ...fused } = R.fused; return { ...R, fused, views };
}
/** Puts the cameras' clocks back. The caller opens the videos and gives each camera its `vs`. */
export function wake(R) { for (const v of Object.values(R.views)) { v.tmap = v.tmapPts ? clockOf(v.tmapPts) : null; delete v.tmapPts; } return R; }

/** R: the analysis, D: its diagnosis (the lesson keeps saying what it said) @returns what can be written down as JSON */
export const toShelf = (R, D) => ({ v: SHELF, R: pack(slim(R)), D });
/** @returns { R, D } or null when it was written by another version */
export function fromShelf(q) { return q && q.v === SHELF ? { R: wake(unpack(q.R)), D: q.D || null } : null; }
