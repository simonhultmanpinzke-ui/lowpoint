// The skeleton drawn on the video. The body model's own dots lose a shoulder behind the neck, put the hips too low and let go
// of an arm or a leg that is hidden, so they are not drawn as they are: the golfer is solved in 3D from this same camera
// (body3d.js), the camera is worked out from the joints both agree on, and the solved body is put back on the picture. Hands,
// elbows, knees and feet are then drawn toward the dots, as far as the body model is sure of them and the two are close.
import { solveBody } from './body3d.js';
import { palm } from './clubdirs.js';
import { armsTogether } from './armeye.js';
import { sides } from './geometry.js';
import { LM } from './landmarks.js';
import { lambdaFor, whittaker } from './smooth.js';

/** the joints that are drawn, in the order they are kept in */
export const DRAWN = [LM.lsh, LM.rsh, LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lhip, LM.rhip, LM.lknee, LM.rknee, LM.lank, LM.rank, LM.lheel, LM.rheel, LM.ltoe, LM.rtoe];
const FIT = [LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lknee, LM.rknee, LM.lank, LM.rank]; // read well by the body model: these find the camera
// for each pair of joints: how much of the dot is taken where the body model is sure of it; and how far off, in metres, it counts
// half as much. The legs it reads well even where one hides the other, the arms only where it says so
export const PULL = { fo: [0.4, 0.6, 0.7, 0.5, 0.8, 0.85, 0.85, 0.7], dtl: [0.5, 0.6, 0.75, 0.4, 0.8, 0.85, 0.85, 0.8] };
export const NEAR = [0.09, 0.2, 0.2, 0.09, 0.25, 0.25, 0.25, 0.25];
// The shoulders on the video go with the dots much further than in the 3D golfer: a dot sits on top of the shoulder, where one looks for it, and the joint a few
// centimetres under it. Against shoulders marked by eye on 29 real golfers they went from 9 cm off to 6 from behind, and from 7.3 to 6.5 face on
export const ON_VIDEO = { fo: [0.7, 0.15, 4], dtl: [0.9, 0.15, 4] }; // how much of the dot, how far off it counts half as much, and how sharply it is let go of further out
// from how sure a sighting of an arm up close (armeye.js) counts, over how much more it comes to count in full, and how much it counts at the least: where neither the close look nor the dot is sure of an
// arm, in the finish above all, what the two make of it together is still nearer than the solved body, which guesses (1 January, 1,207 joints marked by eye in 101 films: 52 in 100 of the solved ones
// lay more than 10 cm off in the finish face on, 10 in 100 of these)
export const UPCLOSE = [0.2, 0.4, 0.8];
export const SURE = { d: 0.08 }; // metres: how much better one way round has to fit than the other before it is certain which dot is which

// how a phone usually stands: where, and how far from it most do (0: anything goes); and how many dots count as one, as they err together
export const PHONE = { at: [0, 3.8, 0, 0, 1.15, 0, 0], sd: [0, 0.9, 0, 0, 0.3, 0.021, 0.12], few: 10, seen: [0, 0.6, 0, 0, 0.12, 0, 0.03] }; // seen: how sure the body net is of it
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/**
 * The phone that puts the solved body on the dots: { p, put(p, q) }, p = [px a metre at the golfer, how far away, how far it is turned
 * sideways, how far down, its height, roll, how far round the golfer it stands from straight on] in metres and radians. Where a phone
 * usually stands is taken into account: the dots of one swing are off together, and hundreds of them would otherwise be believed too much.
 * @param o.seen { round, h, D } (radians, metres): where the body net says it stood (liftView), which is far surer than where a phone usually does
 */
export function fitCamera(F, lm, { view, W, H, cal, seen = null }) {
  const fo = view === 'fo', dir = cal.dir || 1, n = F.length;
  const put = (p, q) => { // the golfer stands at the origin; the phone looks along the ball line face on and along the target line from behind
    const [s, D, turn, down, h, roll, round] = p, A = dir * (fo ? q[0] : q[1]), B = fo ? -q[1] : q[0], cr = Math.cos(round), sr = Math.sin(round);
    const a = A * cr - B * sr, b = A * sr + B * cr + D, a1 = a * Math.cos(turn) - b * Math.sin(turn), b1 = a * Math.sin(turn) + b * Math.cos(turn), z = q[2] - h, z1 = z * Math.cos(down) + b1 * Math.sin(down);
    const g = (s * D) / Math.max(0.5, b1 * Math.cos(down) - z * Math.sin(down)), x = g * a1, y = -g * z1, c = Math.cos(roll), e = Math.sin(roll);
    return [W / 2 + x * c - y * e, H / 2 + x * e + y * c];
  };
  const obs = [], step = Math.max(1, Math.floor(n / 80));
  for (let k = 0; k < n; k += step) for (const j of FIT) { const a = lm[k]?.[j]; if (a && a[3] > 0.4 && F[k][j]) obs.push([F[k][j], a, a[3]]); }
  // to begin with: level, straight on, at a usual distance and height
  const at = PHONE.at.slice(), sd = PHONE.sd.slice(); if (seen) { at[1] = seen.D; at[4] = seen.h; at[6] = seen.round; for (const i of [1, 4, 6]) sd[i] = PHONE.seen[i]; }
  const D0 = at[1], h0 = at[4], first = [cal.s, D0, -Math.atan((W / 2 - cal.x0) / cal.s / D0), Math.atan((h0 - (cal.groundY - H / 2) / cal.s) / D0), h0, 0, at[6]];
  let p = first.slice(), sig = 0.05 * cal.s;
  if (obs.length < 12) return { p, put, sig };
  const N = p.length, hold = sd.map((x) => (x ? PHONE.few / (x * x) : 0)), h = [cal.s * 1e-3, 1e-2, 1e-3, 1e-3, 1e-2, 1e-3, 1e-3];
  for (let it = 0; it < 40; it++) {
    const A = Array.from({ length: N }, () => new Float64Array(N + 1)), res = [];
    for (const [q, a, c] of obs) {
      const e = put(p, q), rx = a[0] - e[0], ry = a[1] - e[1], d = Math.hypot(rx, ry), w = c / (1 + (d / (2 * sig)) ** 2), J = [];
      res.push(d);
      for (let i = 0; i < N; i++) { const pp = p.slice(); pp[i] += h[i]; const g = put(pp, q); J.push([(g[0] - e[0]) / h[i], (g[1] - e[1]) / h[i]]); }
      for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) A[i][j] += w * (J[i][0] * J[j][0] + J[i][1] * J[j][1]); A[i][N] += w * (J[i][0] * rx + J[i][1] * ry); }
    }
    for (let i = 0; i < N; i++) { const m = hold[i] * sig * sig; A[i][i] += m + 1e-9; A[i][N] += m * (at[i] - p[i]); }
    for (let i = 0; i < N; i++) {
      let b = i; for (let r = i + 1; r < N; r++) if (Math.abs(A[r][i]) > Math.abs(A[b][i])) b = r;
      [A[i], A[b]] = [A[b], A[i]];
      for (let r = 0; r < N; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let c = i; c <= N; c++) A[r][c] -= m * A[i][c]; }
    }
    let moved = 0; for (let i = 0; i < N; i++) { const d = A[i][N] / A[i][i]; p[i] += d; moved = Math.max(moved, Math.abs(d) / (h[i] * 1000)); }
    if (!p.every(Number.isFinite)) return { p: first, put, sig: 0.05 * cal.s };
    p[1] = Math.max(1.8, Math.min(9, p[1])); sig = Math.max(0.01 * cal.s, 1.48 * med(res));
    if (moved < 1e-4) break;
  }
  return { p, put, sig };
}

/**
 * Where the phone stood (p of fitCamera), for telling directions from its picture. The solved body turns a little less than the golfer
 * does, which puts the phone too far round: by 2.9 degrees face on and 2.1 from behind on average (80 films, `phonefit.mjs`).
 */
export function phoneOf(F, lm, o) { const { p } = fitCamera(F, lm, o); if (!o.seen) p[6] -= ((o.cal.dir || 1) * 2.5 * Math.PI) / 180; return p; }
/** what the body net says of where a view's phone stood, for fitCamera */
export const seenPhone = (v, heightM = v.heightM) => { const s = heightM && v.lift?.phone; return s && [s.round, s.h, s.D].every(Number.isFinite) ? { round: s.round, h: s.h * heightM, D: s.D * heightM } : null; };

/**
 * The drawn joints of one view.
 * @param v { view, t, fs, addrK, cal, tr }: a view as in analysis.js
 * @param o { hand, heightM, F: the body already solved from this camera alone, if there is one }
 * @returns [k][DRAWN.length][x, y] in the picture's pixels, or null when the body could not be solved
 */
export function bodyOnPicture(v, { hand = 'right', heightM = 1.78, F = null } = {}) {
  F = F || solveBody({ [v.view]: v }, { t: v.t, hand, heightM, kA: v.addrK || 0 }); if (!F) return F; const { out, p } = drawnJoints(v, F, heightM, ON_VIDEO[v.view], hand);
  return v.tr.headCentred ? holding(out, v.tr.clubDisp, p[0] * heightM) : out;
}

/** how far a wrist can lie from the middle of the hands on the grip, and how long the upper arm and the forearm are at most, in golfer's heights */
const HOLD = { wrist: 0.056, upper: 0.195, fore: 0.165 };

/**
 * Both hands hold the club. In the finish, behind the head or in front of a crowd, the arms are read anywhere, one wrist at the clubhead and the other at the belt, while the club lies there in plain sight: a
 * wrist is drawn no further from the hands on it than a wrist can be, and its elbow no further from the wrist and the shoulder than the arm is long (1 January, 177 real films: 9 wrists in 10 lie within 9 cm
 * of them through the whole swing, and 1 in 10 of those face on in the finish was 17 cm off and more).
 * @param out [k][joint][x, y] in DRAWN's order, club: the club as drawn, H: the golfer's height in pixels  @returns out, put right
 */
export function holding(out, club, H) {
  const r = HOLD.wrist * H, within = (a, b, m) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); return d > m ? [b[0] + ((a[0] - b[0]) * m) / d, b[1] + ((a[1] - b[1]) * m) / d] : a; };
  return out.map((row, k) => {
    const h = club?.[k]?.hands; if (!h || !Number.isFinite(h[0]) || !row[4] || !row[5]) return row; const o = row.slice();
    for (const e of [0, 1]) { const w = within(row[4 + e], h, r); if (w === row[4 + e]) continue; o[4 + e] = w; let b = row[2 + e]; for (let i = 0; b && i < 6; i++) b = within(within(b, row[e], HOLD.upper * H), w, HOLD.fore * H); if (b) o[2 + e] = b; }
    return o;
  });
}

/** whether the dots of a leg make one, 0 to 1: seen, the foot well below the hip and the knee between, no bone longer than a golfer's, and not the other leg over again. H: the golfer's height in pixels, solved: the two ankles of the solved body */
function asLeg(f, e, H, solved) {
  const [h, k, a] = [LM.lhip, LM.lknee, LM.lank].map((j) => f[j + e]), o = [LM.lknee, LM.lank].map((j) => f[j + 1 - e]), d = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1]) / H, up = (x, u, v) => Math.max(0, Math.min(1, (x - u) / (v - u)));
  const same = solved ? up(d(...solved), 0.05, 0.09) * (1 - up(d(k, o[0]) + d(a, o[1]), 0.05, 0.09)) : 0;
  return up(Math.min(k[3], a[3]), 0.5, 0.75) * up((a[1] - h[1]) / H, 0.15, 0.22) * up((k[1] - h[1]) / H, 0.02, 0.06) * (1 - up(Math.max(d(h, k), d(k, a)), 0.32, 0.38)) * (1 - same);
}

function drawnJoints(v, F, heightM, shoulders = null, hand = 'right') {
  const tr = v.tr, lm = tr.lm, view = v.view, n = lm.length;
  const { p, put } = fitCamera(F, lm, { view, W: tr.W, H: tr.H, cal: v.cal, seen: seenPhone(v, heightM) }), s = p[0], g0 = (PULL[view] || PULL.fo).slice(), far = NEAR.slice(), e2 = NEAR.map(() => 2), fs = v.fs || 60; if (shoulders) [g0[0], far[0], e2[0]] = shoulders;
  const even = (a, fc) => (n > 8 ? whittaker(Float64Array.from(a), new Float64Array(n).fill(1), lambdaFor(fs, fc)) : a);
  // on the video an arm that was seen up close is drawn where it was seen, as far as that is sure (told: 0 to 1)
  const arms = shoulders && tr.arms ? armsTogether(lm, tr.arms.E, { fs, S: tr.arms.S, view, hand, third: tr.arms.third }) : null, told = (j) => arms && even(arms.map((f) => Math.max(0, Math.min(1, ((f[j]?.[2] || 0) - UPCLOSE[0]) / UPCLOSE[1]))), 6);
  // a leg that is seen and makes a leg is drawn where it is, however far the solved body, which keeps the feet on the ground, is from there: a trail leg swung out after the hit, a step (r124)
  const legs = [0, 1].map((e) => even(lm.map((f, k) => (f ? asLeg(f, e, s * heightM, F[k] && [LM.lank, LM.rank].map((j) => put(p, F[k][j]))) : 0)), 6));
  const out = Array.from({ length: n }, () => new Array(DRAWN.length)), near = (k, l) => Math.hypot(k[0] - l[0], k[1] - l[1]);
  for (let i = 0; i < DRAWN.length; i += 2) {
    const g = i >> 1, js = [DRAWN[i], DRAWN[i + 1]], leg = i >= 8, at = js.map((j) => F.map((f) => put(p, f[j])));
    // which of the two dots is the left one: past the ball the body model tends to swap shoulders and arms, from behind above all
    const cost = leg ? null : even(lm.map((f, k) => { if (!f) return 0; const [l, r] = js.map((j) => f[j]), a = at[0][k], b = at[1][k]; return Math.min(1, near(l, a) / s) + Math.min(1, near(r, b) / s) - Math.min(1, near(l, b) / s) - Math.min(1, near(r, a) / s); }), 5);
    for (const e of [0, 1]) {
      // where it cannot be told, the two dots together say where the pair is and the solved body how the two lie to each other
      const dot = lm.map((f, k) => {
        if (!f || leg) return f?.[js[e]]; const [a, b] = [f[js[e]], f[js[1 - e]]], w = Math.min(1, Math.abs(cost[k]) / SURE.d) * (cost[k] > 0 ? -1 : 1), c = Math.abs(w), q = at[e][k], r = at[1 - e][k];
        return [0, 1].map((x) => (a[x] + b[x]) / 2 + (w * (a[x] - b[x]) + (1 - c) * (q[x] - r[x])) / 2).concat(0, w < 0 ? b[3] : a[3]);
      });
      // (evened out, so that a limb that comes and goes does not make the drawing jump; but a dot that jumps away is let go of at once)
      const close = dot.map((a, k) => { if (!a) return 0; const u = leg ? Math.max(0, Math.min(1, legs[e][k])) : 0; return (g0[g] + (0.95 - g0[g]) * u) / (1 + (near(a, at[e][k]) / (s * far[g] * (1 + 3 * u))) ** (e2[g] + 2 * u)); }), pull = even(dot.map((a, k) => (a ? close[k] * Math.max(0, Math.min(1, leg ? (a[3] + 0.3) / 0.4 : (a[3] - 0.05) / 0.45)) : 0)), 6);
      for (let k = 0; k < n; k++) { const q = at[e][k], a = dot[k], w = Math.max(0, Math.min(close[k], pull[k])); out[k][i + e] = [q[0] + w * ((a ? a[0] : 0) - q[0]), q[1] + w * ((a ? a[1] : 0) - q[1])]; }
      const sure = leg || g > 2 ? null : told(js[e]); if (sure) for (let k = 0; k < n; k++) { const a = arms[k][js[e]], u = Math.max(UPCLOSE[2], Math.min(1, sure[k])), o = out[k][i + e]; if (a) out[k][i + e] = [o[0] + u * (a[0] - o[0]), o[1] + u * (a[1] - o[1])]; }
    }
  }
  return { out, p, put };
}

/**
 * The solved body against the film: how far each joint has to move, square to the line of sight, to land where it is drawn on the
 * picture. How far from the lens it is stays as solved: the picture does not say. The wrists go together, by where the club shows the
 * hands to be (its grip is seen better than a wrist behind the other one).
 * @returns [k]{ [landmark]: [x, y, z] } in metres
 */
export function offFilm(v, F, { heightM = 1.78, hand = 'right' } = {}) {
  const { out, p, put } = drawnJoints(v, F, heightM), e = 1e-3, S = sides(hand), wrists = [S.leadWr, S.trailWr], club = v.tr.headCentred ? v.tr.clubDisp || v.tr.club : null;
  // how far point X has to move across the line of sight to be seen at d
  const across = (X, d) => {
    const q = put(p, X), G = [0, 1, 2].map((c) => { const Y = X.slice(0, 3); Y[c] += e; const r = put(p, Y); return [(r[0] - q[0]) / e, (r[1] - q[1]) / e]; });
    const a = G.reduce((z, g) => z + g[0] * g[0], 0), b = G.reduce((z, g) => z + g[0] * g[1], 0), c = G.reduce((z, g) => z + g[1] * g[1], 0), D = a * c - b * b || 1, rx = d[0] - q[0], ry = d[1] - q[1], u = (c * rx - b * ry) / D, w = (a * ry - b * rx) / D;
    return G.map((g) => g[0] * u + g[1] * w);
  };
  return out.map((row, k) => {
    const o = {}, at = club?.[k]?.hands, f = F[k]; row.forEach((d, i) => { o[DRAWN[i]] = across(f[DRAWN[i]], d); });
    if (at && Number.isFinite(at[0])) { const g = palm(f, S), d = across(g.map((x, c) => x + (f[wrists[0]][c] + f[wrists[1]][c]) / 2), at); for (const j of wrists) o[j] = d; }
    return o;
  });
}
