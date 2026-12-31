// Where the two hands are, frame by frame.
//
// Both hands hold the club, so there is one place to find. The body model reads two wrists, and now and then loses one of them: the
// far one behind the golfer's body, or the near one in the blur, dropped onto a hip, the other shoulder or the head. The middle of
// the two is then wrong by half that. Here the clip is gone through once and in each frame the better of three answers is taken, the
// middle of both, the one or the other, so that the hands move as hands do. The wrist that was lost is put back beside the other.
// Where the club itself was found (clubeye.js) its own end says it best: both wrists can be wrong together, up beside the head or behind
// the back, while the grip is in plain sight.
import { isNum } from '../util/math.js';

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const med = (v) => { const a = v.filter(isNum).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };

/** the golfer's height on screen, roughly, off the legs and the trunk */
export function bodyPx(lm) {
  return med(lm.map((f) => (f ? Math.max(dist(f[23], f[25]) + dist(f[25], f[27]), dist(f[24], f[26]) + dist(f[26], f[28])) / 0.45 : NaN)));
}

/** how much the word of each reader is worth: at its surest, and how fast that falls as it is less sure; and how likely the hands are at any one other place */
export const VOTE = { arms: [0.55, 1.15], club: [0.52, 1.25], dot: [0.65, 1.15], other: 0.47, free: 0.04, sd: 0.015 };

/**
 * The places the hands may be in one frame, and how much speaks against each: the arms seen up close (A), the club's own end (M, one place or two) and the body model's
 * two wrists (f) each have their say on every place. (31 December, 90 pictures of 67 real films in which they disagree, the hands marked by eye: within 15 cm in 75, each film
 * judged by what the others taught; the arms alone 66, the club alone 49, between the two wrists 49)
 * @returns [x, y, cost, whose place it is] each
 */
function vote(f, A, M, S, T = VOTE) {
  const w = (p, [most, fall]) => most * Math.max(0, Math.min(1, p ?? 0)) ** fall, on = (p) => p && isNum(p[0]) && isNum(p[1]), says = [[[A[0], A[1], w(A[2], T.arms), 'arms']]], a = f?.[15], b = f?.[16];
  if (M.length) { const l = M.map((m) => [m[0], m[1], w(m[2], T.club), 'club']), all = l.reduce((s, m) => s + m[2], 0); if (all > 0.97) for (const m of l) m[2] *= 0.97 / all; says.push(l); }
  if (on(a)) says.push([[a[0], a[1], w(a[3] ?? 1, T.dot), 'lead']]); if (on(b)) says.push([[b[0], b[1], w(b[3] ?? 1, T.dot), 'trail']]);
  const at = says.flat(); if (on(a) && on(b) && dist(a, b) < 0.13 * S) at.push([...mid(a, b), 0, 'both']);
  return at.map((c) => [c[0], c[1], says.reduce((sum, l) => sum - Math.log(l.reduce((q, m) => q - m[2] * T.other + m[2] * Math.exp(-0.5 * (Math.max(0, dist(c, m) / S - T.free) / T.sd) ** 2), T.other) + 1e-4), 0), c[3]]);
}

/**
 * @param lm per frame the 33 points [x, y, z, how well seen] or null, fs: frames a real second
 * @param more per frame where the club's own end says the hands are: [x, y, how likely] each, or null
 * @param arms per frame where the hands were seen up close: [x, y, how sure] or null (armeye.js handsSeen)
 * @returns per frame { p: [x, y], by: 'both' | 'lead' | 'trail' | 'arms' | 'club' | 'way' (none of them: between the frames beside it) } ('lead': the point of index 15) or null
 */
export function steadyHands(lm, fs, { S = bodyPx(lm), more = null, arms = null } = {}) {
  const n = lm.length, out = new Array(n).fill(null); if (!(S > 0) || !n) return out;
  const fin = (p) => p && isNum(p[0]) && isNum(p[1]), dt = 1 / (fs > 0 ? fs : 60);
  const C = lm.map((f, k) => {
    const l = []; if (!f && !more?.[k]) return l;
    if (f) {
      const a = f[15], b = f[16], va = fin(a) ? a[3] ?? 1 : 0, vb = fin(b) ? b[3] ?? 1 : 0;
      if (fin(a) && fin(b)) { // together on the grip they are a tenth of the golfer's height apart at the most
        const d = dist(a, b) / S, off = Math.max(0, (d - 0.075) / 0.05); l.push([...mid(a, b), Math.min(8, off * off) + 0.4 * (1 - Math.max(va, vb)), 'both']);
      }
      if (fin(a)) l.push([a[0], a[1], 0.5 + 2.2 * (1 - va), 'lead']); if (fin(b)) l.push([b[0], b[1], 0.5 + 2.2 * (1 - vb), 'trail']);
    }
    const M = more?.[k], A = arms?.[k]; if (A && fin(A)) return vote(f, A, M || [], S);
    // the club says so too, or it does not: the further from where it was found held, the less likely
    if (M?.length) {
      const no = Math.max(0.01, 1 - M.reduce((a, m) => a + m[2], 0));
      for (const c of l) { let v = no; for (const m of M) v += m[2] * Math.exp(-0.5 * (Math.max(0, dist(c, m) / S - 0.04) / 0.03) ** 2); c[2] += 0.3 - Math.log(Math.min(1, v)); }
      for (const m of M) l.push([m[0], m[1], -Math.log(Math.max(0.01, Math.min(1, m[2]))), 'club']);
    }
    return l;
  });
  // the cheapest way through: a step costs once it is longer than hands can go, 11 metres a second, and what the readings shake by
  const free = 6.2 * dt + 0.012, K = C.map((l) => l.length); let prev = null, cost = null; const back = [];
  for (let k = 0; k < n; k++) {
    back.push(null); if (!K[k]) continue;
    if (prev === null) { cost = C[k].map((c) => c[2]); prev = k; continue; }
    const m = k - prev, B = new Int16Array(K[k]), now = C[k].map((c, i) => {
      let best = Infinity; C[prev].forEach((p, j) => { const st = Math.max(0, dist(c, p) / S - free * m) / 0.05, v = cost[j] + Math.min(9, st * st) + (p[3] === c[3] ? 0 : 0.15 + (more ? Math.min(4, dist(c, p) / S / 0.025) : 0)); if (v < best) { best = v; B[i] = j; } }); return best + c[2];
    });
    back[k] = { from: prev, B }; cost = now; prev = k;
  }
  if (prev === null) return out;
  let i = cost.indexOf(Math.min(...cost)); for (let k = prev; k >= 0; ) { const c = C[k][i]; out[k] = { p: [c[0], c[1]], by: c[3] }; const b = back[k]; if (!b) break; i = b.B[i]; k = b.from; }
  return noJumps(out, C, S, dt);
}

/**
 * Hands that are somewhere else for a frame or a few and then back where they were: no hands turn round that fast (250 m/s2 is more than the
 * fastest do). There the reading that lies on the way from before to after, or that way itself ('way').
 */
function noJumps(H, C, S, dt) {
  const n = H.length, most = Math.max(1, Math.round(0.035 / dt)), way = (a, b, k) => [0, 1].map((c) => H[a].p[c] + ((H[b].p[c] - H[a].p[c]) * (k - a)) / (b - a));
  const room = (m) => 0.5 * 140 * ((dt * (m + 1)) / 2) ** 2 + 0.035; // in golfer's heights: how far off that way they can be
  const put = (a, b, k) => { // the cheapest reading near the way there, or a place on it
    const p = way(a, b, k), c = C[k].filter((c) => dist(c, p) / S < 0.7 * room(b - a - 1)).sort((x, y) => x[2] - y[2])[0], on = H[a].by === 'club' && H[b].by === 'club';
    H[k] = c ? { p: [c[0], c[1]], by: c[3], back: true } : { p, by: on ? 'club' : 'way', back: true };
  };
  for (let left = n; left > 0; left--) {
    let w = null;
    for (let a = 0; a < n - 2; a++) for (let m = 1; H[a] && m <= most && a + m + 1 < n; m++) {
      const b = a + m + 1; if (!H[b]) continue; let least = Infinity; for (let k = a + 1; k < b; k++) if (H[k]) least = Math.min(least, dist(H[k].p, way(a, b, k)) / S);
      const over = least < Infinity ? least / room(m) : 0; if (over > 1 && !(over <= w?.over)) w = { a, b, over };
    }
    if (!w) break; for (let k = w.a + 1; k < w.b; k++) if (H[k]) put(w.a, w.b, k);
  }
  for (let k = 1; k < n - 1; k++) if (H[k]?.back && H[k - 1] && H[k + 1]) put(k - 1, k + 1, k); // once more, now that the frames beside it are right too
  return H;
}

/**
 * Puts a wrist the body model lost back beside the other one, in place, and both of them back on the grip when the club shows they are
 * somewhere else. How they sit on it is read off the frames either side where both were seen. The elbows stay as read.
 * @param more per frame where the club's own end says the hands are (steadyHands); tol: how far off it, in golfer's heights, both wrists are put back; arms: as in steadyHands
 * @returns how many wrists were moved
 */
export function wristsTogether(lm, world, fs, S = bodyPx(lm), more = null, tol = 0.06, arms = null) {
  const H = steadyHands(lm, fs, { S, more, arms }), n = lm.length, L = [], Q = [], fin = (p) => p && isNum(p[0]) && isNum(p[1]); let moved = 0;
  for (let k = 0; k < n; k++) {
    const f = lm[k], h = H[k], pair = f && fin(f[15]) && fin(f[16]) && dist(f[15], f[16]) < 0.13 * S, m = pair && mid(f[15], f[16]), on = h?.by === 'club';
    const good = pair && (h?.by === 'both' || (on && dist(m, h.p) < tol * S)); L.push(good ? [f[16][0] - f[15][0], f[16][1] - f[15][1]] : null); Q.push(good && on ? [m[0] - h.p[0], m[1] - h.p[1]] : null);
  }
  // what a list says at k, going by the nearest frames either side that say anything
  const between = (V, k) => { let a = k, b = k; while (a >= 0 && !V[a]) a--; while (b < n && !V[b]) b++; const A = V[a], B = V[b], u = A && B ? (k - a) / (b - a || 1) : A ? 0 : 1; return A || B ? [0, 1].map((c) => (A || B)[c] * (1 - u) + (B || A)[c] * u) : [0, 0]; };
  const put = (k, j, p, z) => { // the fingers go along; how far off it is has nothing to do with the picture
    const f = lm[k], dx = p[0] - f[j][0], dy = p[1] - f[j][1]; for (const i of [j, j + 2, j + 4, j + 6]) if (fin(f[i])) f[i] = [f[i][0] + dx, f[i][1] + dy, z ?? f[i][2], Math.min(0.3, f[i][3] ?? 0.3)]; moved++;
  };
  for (let k = 0; k < n; k++) {
    const h = H[k], f = lm[k]; if (!h || !f || L[k] || !fin(f[15]) || !fin(f[16])) continue; let by = h.by;
    if (by === 'club' || by === 'arms' || by === 'way') { // one of them on the grip, or neither
      const t = by === 'club' ? between(Q, k) : [0, 0], T = [h.p[0] + t[0], h.p[1] + t[1]], d = [15, 16].map((j) => dist(f[j], T) / S), w = d[0] < d[1] ? 0 : 1;
      if (d[w] < 0.08) by = w ? 'trail' : 'lead';
      else {
        const g = between(L, k), px = 1.7 / S; for (const [j, s] of [[15, -0.5], [16, 0.5]]) { const p = [T[0] + s * g[0], T[1] + s * g[1]], W = world?.[k]?.[j]; if (W) world[k][j] = [W[0] + (p[0] - f[j][0]) * px, W[1] + (p[1] - f[j][1]) * px, W[2]]; put(k, j, p); }
        continue;
      }
    }
    if (by !== 'lead' && by !== 'trail') continue;
    const good = by === 'lead' ? 15 : 16, bad = 31 - good, s = good === 15 ? 1 : -1, g = between(L, k);
    const p = [f[good][0] + s * g[0], f[good][1] + s * g[1]]; if (dist(p, f[bad]) / S < 0.05) continue;
    put(k, bad, p, f[good][2]); if (world?.[k]?.[bad] && world[k][good]) world[k][bad] = world[k][good].slice();
  }
  return { moved, H };
}
