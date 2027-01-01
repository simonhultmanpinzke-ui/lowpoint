// The golfer in three dimensions, from one camera or two.
//
// The body model (pose.js) reads where each joint is in the picture well, but not how far from the lens it is: face
// on, a full shoulder turn came out as a third of itself. Here a small network that has only ever seen golf swings
// reads the same points over half a second of the swing, next to how they stood at address, and gives the joints in
// the golf frame: turn from how the shoulder and hip lines narrow, bend from how the trunk shortens, and which way
// round from how it got there. It was trained on rendered golfers of many builds whose joints are known
// (scratchpad/human/train); there are four for each camera, trained apart, and what they say is averaged. It also says straight out how far the elbows and knees are bent: worked out from three places
// that are each a little unsure, a straight arm always looks bent. What it says is then made into one body: bones that
// keep their length, elbows as bent as they were read with both hands on the club, feet that stay on the ground, and
// motion without jitter.
import { BODY_NET } from './bodynet.js';
import { LM } from './landmarks.js';
import { lambdaFor, whittaker } from './smooth.js';
import { lidarMoves, SAYS } from './lidar.js';

const JIN = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]; // the landmarks it reads
const NJ = JIN.length, IX = Object.fromEntries(JIN.map((j, i) => [j, i]));
const MIRROR = { 7: 8, 11: 12, 13: 14, 15: 16, 23: 24, 25: 26, 27: 28, 29: 30, 31: 32 };
for (const [a, b] of Object.entries(MIRROR)) MIRROR[b] = +a;
// what it gives: the pelvis (from the middle of the ankles at address), then these from the pelvis
export const OUT = ['pelvis', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'ltoe', 'rtoe', 'neck', 'head', 'ears', 'lheel', 'rheel']; // ears: the middle between them
const O = Object.fromEntries(OUT.map((n, i) => [n, i]));
const HZ = 100; // the swing is read on an even clock, a hundredth of a second apart

const med = (v) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---------- the network ----------

const cache = {};
function nets(view) {
  if (cache[view] || !BODY_NET[view]) return cache[view] || null;
  const un = (m) => { // weights are kept as signed bytes, with one scale per column
    const bin = typeof atob === 'function' ? atob(m.d) : Buffer.from(m.d, 'base64').toString('binary'), [r, c] = m.s, W = new Float32Array(r * c);
    for (let i = 0; i < r * c; i++) W[i] = (((bin.charCodeAt(i) + 128) & 255) - 128) * m.k[i % c];
    return { r, c, W };
  };
  return (cache[view] = BODY_NET[view].map((N) => ({ off: N.off, E: un(N.E), e: Float32Array.from(N.e), A: un(N.A), a: Float32Array.from(N.a), B: un(N.B), b: Float32Array.from(N.b), C: un(N.C), c: Float32Array.from(N.c), mu: N.mu, sd: N.sd })));
}
function dense(x, M, bias, act) {
  const { r, c, W } = M, y = Float32Array.from(bias);
  for (let i = 0; i < r; i++) { const v = x[i]; if (v === 0) continue; const o = i * c; for (let j = 0; j < c; j++) y[j] += v * W[o + j]; }
  if (act) for (let j = 0; j < c; j++) if (y[j] < 0) y[j] *= 0.01;
  return y;
}

// whose word is taken on the lead elbow. Face on: the three that learnt from golfers who keep that arm long through the ball, as it looks on real swings.
// From behind the body hides the arm by then, and the first one is closer at the top
const LEAD_ELBOW = { fo: [1, 2, 3], dtl: [0] };

/** a value per frame -> the same on the even clock */
function resample(t, n, get, t0, m) {
  const out = new Array(m); let i = 0;
  for (let g = 0; g < m; g++) {
    const x = t0 + g / HZ; while (i < n - 2 && t[i + 1] < x) i++;
    const u = Math.max(0, Math.min(1, (x - t[i]) / (t[i + 1] - t[i] || 1))), a = get(i), b = get(i + 1);
    out[g] = a + (b - a) * u;
  }
  return out;
}

/**
 * One camera's readings -> joints in the golf frame on the even clock.
 * @param v { view, t, addrK, cal: { dir }, tr: { raw: { lm, world } } }: the body model's own readings, before any clean-up
 * @returns { t0, Y: [g][20][3] in heights, B: [g] bends of the lead and trail elbow and knee in radians, phone: { round, h, D } how far round the golfer the phone
 *   stood (radians), how high and how far away (heights) } or null
 */
export function liftView(v, hand = 'right') {
  const NN = nets(v.view), R = v.tr.raw || { lm: v.tr.lm, world: v.tr.world }; if (!NN) return null;
  const keep = []; for (let k = 0; k < R.lm.length; k++) if (R.lm[k] && R.world[k]) keep.push(k);
  if (keep.length < 6) return null;
  const t = keep.map((k) => v.t[k]), n = keep.length, left = hand === 'left', dir = v.cal.dir || 1;
  const src = (j) => (left ? MIRROR[j] ?? j : j);
  const t0 = t[0], m = Math.max(2, Math.floor((t[n - 1] - t0) * HZ) + 1), fps = (n - 1) / (t[n - 1] - t0 || 1);
  // each reading as a series: a slipped frame taken out, then the jitter
  const clean = (get) => {
    let s = keep.map((_, i) => get(i));
    if (fps > 40) s = s.map((x, i) => med([s[Math.max(0, i - 1)], x, s[Math.min(n - 1, i + 1)]]));
    const g = resample(t, n, (i) => s[i], t0, m);
    return fps > 70 ? g.map((x, i) => { let a = 0, w = 0; for (let d = -2; d <= 2; d++) { const y = g[Math.max(0, Math.min(m - 1, i + d))], q = 3 - Math.abs(d); a += y * q; w += q; } return a / w; }) : g;
  };
  const X = [], Y = [], WX = [], WY = [], WZ = [];
  JIN.forEach((j, i) => { const q = src(j); X[i] = clean((k) => dir * R.lm[keep[k]][q][0]); Y[i] = clean((k) => R.lm[keep[k]][q][1]); WX[i] = clean((k) => dir * R.world[keep[k]][q][0]); WY[i] = clean((k) => R.world[keep[k]][q][1]); WZ[i] = clean((k) => R.world[keep[k]][q][2]); });
  // how the golfer stands at address
  const tA = v.t[Math.max(0, Math.min(v.t.length - 1, v.addrK || 0))], gA = Math.round((tA - t0) * HZ), a0 = Math.max(0, gA - 6), a1 = Math.min(m - 1, gA + 3);
  const at = (S) => S.map((s) => med(s.slice(a0, a1 + 1))), AX = at(X), AY = at(Y), BX = at(WX), BY = at(WY), BZ = at(WZ);
  const c0 = [(AX[IX[27]] + AX[IX[28]]) / 2, (AY[IX[27]] + AY[IX[28]]) / 2], seg = (a, b) => Math.hypot(AX[IX[a]] - AX[IX[b]], AY[IX[a]] - AY[IX[b]]);
  const S0 = (seg(23, 25) + seg(25, 27) + seg(24, 26) + seg(26, 28)) / 2 + Math.hypot((AX[IX[11]] + AX[IX[12]] - AX[IX[23]] - AX[IX[24]]) / 2, (AY[IX[11]] + AY[IX[12]] - AY[IX[23]] - AY[IX[24]]) / 2);
  if (!(S0 > 10)) return null;
  // every moment through the first layer once
  const H = NN.map(() => []), x = new Float32Array(NJ * 10);
  for (let g = 0; g < m; g++) {
    for (let i = 0; i < NJ; i++) {
      const px = (X[i][g] - c0[0]) / S0, py = (Y[i][g] - c0[1]) / S0, ax = (AX[i] - c0[0]) / S0, ay = (AY[i] - c0[1]) / S0;
      x[2 * i] = px * 2; x[2 * i + 1] = py * 2; x[2 * NJ + 2 * i] = (px - ax) * 4; x[2 * NJ + 2 * i + 1] = (py - ay) * 4;
      const o = 4 * NJ + 3 * i, p = 7 * NJ + 3 * i; x[o] = WX[i][g] * 2; x[o + 1] = WY[i][g] * 2; x[o + 2] = WZ[i][g] * 2; x[p] = (WX[i][g] - BX[i]) * 2; x[p + 1] = (WY[i][g] - BY[i]) * 2; x[p + 2] = (WZ[i][g] - BZ[i]) * 2;
    }
    NN.forEach((N, i) => H[i].push(dense(x, N.E, N.e, true)));
  }
  const out = [], at0 = 3 * OUT.length, B = [], place = [[], [], []], says = NN.map((N, i) => {
    const D = N.off.map((s) => Math.round(s * HZ)), h = N.E.c, z = new Float32Array(h * D.length);
    return (g) => { D.forEach((d, q) => z.set(H[i][Math.max(0, Math.min(m - 1, g + d))], q * h)); return dense(dense(dense(z, N.A, N.a, true), N.B, N.b, true), N.C, N.c, false).map((y, q) => y * N.sd[q] + N.mu[q]); };
  });
  for (let g = 0; g < m; g++) {
    const all = says.map((say) => say(g)), y = all[0].map((_, q) => all.reduce((a, one) => a + one[q], 0) / all.length); y[at0] = LEAD_ELBOW[v.view].reduce((a, i) => a + all[i][at0], 0) / LEAD_ELBOW[v.view].length;
    out.push(OUT.map((_, j) => [y[3 * j], y[3 * j + 1], y[3 * j + 2]]));
    B.push([0, 1, 2, 3].map((i) => Math.max(0, Math.min(2.9, (y[at0 + i] * Math.PI) / 3))));
    if (g >= gA - 6) for (let i = 0; i < 3; i++) place[i].push(y[at0 + 4 + i]);
  }
  // the phone stands still: what most of the swing says of it
  const [az, up, far] = place.map(med);
  return { t0, Y: out, B, phone: { round: -dir * az * 0.1, h: 0.65 + 0.15 * up, D: 2.2 * Math.exp(0.2 * far) } };
}

// ---------- one body ----------

export const liftAt = (L, t) => { // joints at a time on that camera's clock
  const g = Math.max(0, Math.min(L.Y.length - 1, (t - L.t0) * HZ)), i = Math.min(L.Y.length - 2, Math.floor(g)), u = g - i, A = L.Y[Math.max(0, i)], B = L.Y[Math.max(0, i) + 1] || A;
  return A.map((p, j) => [0, 1, 2].map((c) => p[c] + (B[j][c] - p[c]) * u));
};
const bendAt = (L, t) => { const g = Math.max(0, Math.min(L.B.length - 1, (t - L.t0) * HZ)), i = Math.max(0, Math.min(L.B.length - 2, Math.floor(g))), u = g - i, b = L.B[i + 1] || L.B[i]; return L.B[i].map((v, c) => v + (b[c] - v) * u); };
// how far each camera is trusted for each axis: it sees across and up, and has to work out depth
const TRUST = { fo: [0.85, 0.3, 0.5], dtl: [0.15, 0.7, 0.5] };
const ALONG = { fo: 1, dtl: 0 }; // the axis each camera looks along

/**
 * @param V { fo?, dtl? }: views as in analysis.js (t: that camera's clock, addrK, cal, tr)
 * @param o { mids: [k][3] where the middle of the hands is, when it is known better than from the readings, t: the master clock's frames, maps: { fo, dtl } master time -> that camera's time, hand, heightM, kA, base: [k][33] frames for the points not solved (face, fingers, heels) }
 * @returns [k][33][x, y, z, visibility] in metres, or null when no camera could be read
 */
export function solveBody(V, { t, maps = {}, hand = 'right', heightM = 1.78, kA = 0, base = null, mids = null, film = null, deep = null } = {}) {
  const L = {}; for (const key of ['fo', 'dtl']) if (V[key]?.tr?.lm) { const r = liftView(V[key], hand); if (r) L[key] = r; }
  const keys = Object.keys(L); if (!keys.length) return null;
  const n = t.length, H = heightM;
  let J = t.map((tk) => { // [17][3], metres
    const P = keys.map((key) => liftAt(L[key], maps[key] ? maps[key](tk) : tk));
    const abs = P.map((p) => p.map((q, j) => (j ? add(q, p[0]) : q)));
    return OUT.map((_, j) => [0, 1, 2].map((c) => { let s = 0, w = 0; keys.forEach((key, i) => { const q = TRUST[key][c]; s += q * abs[i][j][c]; w += q; }); return (s / w) * H; }));
  });
  // the jitter out, the motion kept: slow parts smoother than the arms
  const fs = (n - 1) / (t[n - 1] - t[0] || 1), CUT = { lel: 11, rel: 11, lwr: 14, rwr: 14 }, w1 = new Float64Array(n).fill(1);
  if (n > 8) OUT.forEach((name, j) => { const lam = lambdaFor(fs, CUT[name] || 7); for (let c = 0; c < 3; c++) { const s = whittaker(Float64Array.from(J, (f) => f[j][c]), w1, lam); for (let k = 0; k < n; k++) J[k][j][c] = s[k]; } });
  const arm = ['lsh lel', 'rsh rel', 'lel lwr', 'rel rwr'].map((q) => { const [a, b] = q.split(' '); return med(J.map((f) => len(sub(f[O[a]], f[O[b]])))); }), share = (arm[0] + arm[1]) / (arm[0] + arm[1] + arm[2] + arm[3]); // where along an arm the elbow sits
  if (film) J.forEach((f, k) => { // onto the film, where the picture says more than the network: the trunk and the head go with the hips and the shoulders
    // (a few centimetres apart is what either is unsure by: only what is more than that)
    const m = film[k], tau = 0.03, of = (name) => { const d = m?.[side(LANDMARK[name], hand)]; if (!d) return null; const l = len(d), w = Math.max(0, 1 - tau / (l || 1)); return d.map((x) => x * w); }, both = (a, b) => (of(a) && of(b) ? mid(of(a), of(b)) : null); if (!m) return;
    for (const name of Object.keys(LANDMARK)) { const d = of(name); if (d) f[O[name]] = add(f[O[name]], d); }
    const h = both('lhip', 'rhip'), s = both('lsh', 'rsh'); if (h) f[O.pelvis] = add(f[O.pelvis], h); if (s) for (const j of [O.neck, O.head, O.ears]) f[j] = add(f[j], s);
  });
  if (mids) J.forEach((f, k) => { const g = mids[k]; if (!g) return; const v = [0, 1, 2].map((c) => g[c] - (c === 2 ? 0.0415 * H : 0) - (f[O.lwr][c] + f[O.rwr][c]) / 2); for (const w of [O.lwr, O.rwr]) f[w] = add(f[w], v); });
  if (deep) { // where the LiDAR measured the golfer (lidar.js)
    const up = 0.0415 * H, M = lidarMoves(deep, (k, j) => { const q = J[k][O[SAYS[j]]]; return [q[0], q[1], q[2] + up]; }, n, (y, w) => whittaker(y, w.map((x) => x + 0.03), lambdaFor(fs, 5)));
    // (the feet stay: they stand on the ground where they stood at address, and that is surer than what the LiDAR sees of a shoe)
    J.forEach((f, k) => { SAYS.forEach((name, j) => { if (!/lank|rank|toe/.test(name)) f[O[name]] = add(f[O[name]], M[k][j]); }); f[O.pelvis] = add(f[O.pelvis], mid(M[k][6], M[k][7])); });
  }
  // the elbows and knees: an arm pointing at the lens says little about its bend, so the camera that sees it from the side counts most;
  // a leg stands across both, and there the camera counts that looks along the hinge of the knee
  let bend = null;
  {
    const ends = [['lsh', 'lwr'], ['rsh', 'rwr'], ['lhip', 'lank', 'lknee'], ['rhip', 'rank', 'rknee']];
    bend = t.map((tk, k) => { const P = keys.map((key) => bendAt(L[key], maps[key] ? maps[key](tk) : tk)); return ends.map(([a, b, m], i) => { const v = sub(J[k][O[b]], J[k][O[a]]), l = len(v) || 1, h = m && cross(v, sub(J[k][O[m]], J[k][O[a]])), hl = m && (len(h) || 1); let s = 0, w = 0; keys.forEach((key, q) => { const c = ALONG[key], z = m ? 0.05 + (h[c] / hl) ** 2 : 1.12 - (v[c] / l) ** 2; s += z * P[q][i]; w += z; }); return s / w; }); });
    if (n > 8) for (let i = 0; i < 4; i++) { const s = whittaker(Float64Array.from(bend, (b) => b[i]), w1, lambdaFor(fs, i < 2 ? 10 : 7)); for (let k = 0; k < n; k++) bend[k][i] = s[k]; }
  }
  // how freely the hands may be moved to bring the elbows to their bend: along what no camera sees they give most
  J = oneBody(J, kA, bend, [0, 1, 2].map((c) => (mids ? 3 : keys.some((key) => ALONG[key] !== c) ? 0.35 : deep ? 0.15 : 0.04)), keys.length > 1, share);
  for (const f of J) for (const q of f) q[2] += 0.0415 * H; // from the ankles to the ground they stand on
  return toLandmarks(J, base, hand, V, keys, kA);
}

/**
 * Bones of nearly the same length all the way through, and feet that stand where they stand.
 * @param bend [k] bends of the lead and trail elbow and knee in radians; without them they are taken from the joints
 * @param hold how firmly the hands are held where they were read, along each axis
 * @param legs whether the knees too are bent as `bend` says (two cameras: from one, where the joints are says as much)
 * @param share how much of an arm the upper arm is, when that is known better than from J
 */
export function oneBody(J, kA = 0, bend = null, hold = [0.35, 0.35, 0.35], legs = false, share = null) {
  const n = J.length, L = (a, b) => med(J.map((f) => len(sub(f[O[a]], f[O[b]])))), d = (p, q) => sub(p, q), unit = (v) => { const l = len(v) || 1; return v.map((x) => x / l); };
  const hipW = L('lhip', 'rhip'), shW = L('lsh', 'rsh'), trunk = med(J.map((f) => len(sub(mid(f[O.lsh], f[O.rsh]), f[O.pelvis])))), neck = med(J.map((f) => len(sub(f[O.neck], mid(f[O.lsh], f[O.rsh]))))), headL = L('neck', 'head');
  const reach = (a, b, th) => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(th));
  // where it is unsure which way an arm points, the arm comes out short, never long: its length is taken from where it was sure
  const long = (a, b) => { const v = J.map((f) => len(sub(f[O[a]], f[O[b]]))).sort((x, y) => x - y); return v[Math.floor((v.length - 1) * (bend ? 0.8 : 0.5))]; };
  const bones = { ua: (long('lsh', 'lel') + long('rsh', 'rel')) / 2, fa: (long('lel', 'lwr') + long('rel', 'rwr')) / 2, th: (L('lhip', 'lknee') + L('rhip', 'rknee')) / 2, sk: (L('lknee', 'lank') + L('rknee', 'rank')) / 2 };
  // But the hands are moved onto the film and the club and the elbows are not, and a forearm measured between the two came out up to 6 cm too long: the
  // arm then bent to make up for it. A whole arm is as long as it has to be to get from the shoulder to the hand where it is nearly straight
  if (bend && share) { const T = []; J.forEach((f, k) => [['lsh', 'lwr'], ['rsh', 'rwr']].forEach(([a, b], i) => { if (bend[k][i] < 0.9) T.push(len(sub(f[O[a]], f[O[b]])) / reach(share, 1 - share, bend[k][i])); })); if (T.length > 5) { const l = med(T); bones.ua = share * l; bones.fa = (1 - share) * l; } }
  // the feet: small wandering of a planted foot is the reading, not the foot
  const plant = (j) => { const a = [0, 1, 2].map((c) => med(J.slice(Math.max(0, kA - 4), kA + 5).map((f) => f[j][c]))); return (p) => { const v = d(p, a), l = len(v), x = Math.max(0, Math.min(1, (l - 0.025) / 0.06)), s = x * x * (3 - 2 * x); return add(a, v, s); }; };
  const feet = ['lank', 'rank', 'ltoe', 'rtoe'].map((q) => [O[q], plant(O[q])]);
  // the middle joint, bent as much as it was read: the angle at a knee says more than its length, and a hip read 2 cm low
  // would otherwise straighten a bent leg by 15 degrees. The bones give a little instead (up to 7%)
  const limb = (f, f0, r, m, e, a, b, th = null) => {
    const R = f[r], v = d(f[e], R), raw = len(v); if (!(raw > 1e-6)) return;
    const p = d(f0[r], f0[m]), q = d(f0[e], f0[m]), cos = Math.max(-1, Math.min(1, (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / ((len(p) * len(q)) || 1)));
    const s = Math.max(0.93, Math.min(1.07, raw / ((th == null ? Math.sqrt(a * a + b * b - 2 * a * b * cos) : reach(a, b, th)) || raw))); a *= s; b *= s;
    const u = v.map((c) => c / raw), D = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, raw)), w = d(f[m], R), al = w[0] * u[0] + w[1] * u[1] + w[2] * u[2], o = w.map((c, i) => c - al * u[i]), ol = len(o) || 1;
    if (raw > a + b) f[e] = add(R, u, D); // an arm cannot be longer than itself
    const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(Math.max(0, a * a - x * x)); f[m] = R.map((c, i) => c + u[i] * x + (o[i] / ol) * h);
  };
  // both hands moved together, as they hold one club, to where each arm reaches as far as its elbow lets it
  const hands = (f, th) => {
    const A = [[O.lsh, O.lwr, reach(bones.ua, bones.fa, th[0])], [O.rsh, O.rwr, reach(bones.ua, bones.fa, th[1])]], x = [0, 0, 0];
    for (let it = 0; it < 5; it++) {
      const N = [[hold[0], 0, 0], [0, hold[1], 0], [0, 0, hold[2]]], g = [0, 1, 2].map((c) => -hold[c] * x[c]);
      for (const [s, w, R] of A) { const v = [0, 1, 2].map((c) => f[w][c] + x[c] - f[s][c]), l = len(v) || 1, u = v.map((c) => c / l), e = R - l; for (let i = 0; i < 3; i++) { g[i] += u[i] * e; for (let j = 0; j < 3; j++) N[i][j] += u[i] * u[j]; } }
      const d3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), D = d3(...N) || 1;
      for (let i = 0; i < 3; i++) { const M = N.map((r, q) => r.map((c, j) => (j === i ? g[q] : c))); x[i] += d3(...M) / D; }
    }
    const l = len(x), k = Math.min(1, (0.27 * (bones.ua + bones.fa)) / (l || 1)); for (const w of [O.lwr, O.rwr]) f[w] = add(f[w], x, k);
  };
  return J.map((f0, k) => {
    const f = f0.map((p) => p.slice()), pel = f[O.pelvis], th = bend?.[k] || [null, null, null, null];
    const hd = unit(d(f[O.lhip], f[O.rhip])); f[O.lhip] = add(pel, hd, hipW / 2); f[O.rhip] = add(pel, hd, -hipW / 2);
    const sm0 = mid(f[O.lsh], f[O.rsh]), sm = add(pel, unit(d(sm0, pel)), trunk), sd = unit(d(f[O.lsh], f[O.rsh])), mv = d(sm, sm0);
    f[O.lsh] = add(sm, sd, shW / 2); f[O.rsh] = add(sm, sd, -shW / 2);
    f[O.neck] = add(sm, unit(d(f0[O.neck], sm0)), neck); f[O.head] = add(f[O.neck], unit(d(f0[O.head], f0[O.neck])), headL); void mv;
    for (const [j, p] of feet) f[j] = p(f[j]);
    if (bend) hands(f, th);
    limb(f, f0, O.lsh, O.lel, O.lwr, bones.ua, bones.fa, th[0]); limb(f, f0, O.rsh, O.rel, O.rwr, bones.ua, bones.fa, th[1]);
    limb(f, f0, O.lhip, O.lknee, O.lank, bones.th, bones.sk, legs ? th[2] : null); limb(f, f0, O.rhip, O.rknee, O.rank, bones.th, bones.sk, legs ? th[3] : null);
    return f;
  });
}

// the joints that are landmarks too; solved, the left side is the one toward the target
const LANDMARK = { lsh: LM.lsh, rsh: LM.rsh, lel: LM.lel, rel: LM.rel, lwr: LM.lwr, rwr: LM.rwr, lhip: LM.lhip, rhip: LM.rhip, lknee: LM.lknee, rknee: LM.rknee, lank: LM.lank, rank: LM.rank, ltoe: LM.ltoe, rtoe: LM.rtoe };
const side = (j, hand) => (hand === 'left' ? MIRROR33[j] ?? j : j);

/** The 17 joints as the 33 landmarks the rest of the app reads; face, fingers and heels hang on the joints they belong to. */
const HEEL = 0.06; // metres: how far behind and below the ankle the heel is when the foot is flat
function toLandmarks(J, base, hand, V, keys, kA = 0) {
  const left = hand === 'left', n = J.length, MAP = LANDMARK, real = (j) => side(j, hand);
  const flat = [['lank', 'ltoe'], ['rank', 'rtoe']].map(([a, b]) => med(J.slice(Math.max(0, kA - 3), kA + 4).map((f) => { const d = sub(f[O[left ? a.replace(/^./, (c) => (c === 'l' ? 'r' : 'l')) : a]], f[O[left ? b.replace(/^./, (c) => (c === 'l' ? 'r' : 'l')) : b]]); return Math.atan2(d[2], Math.hypot(d[0], d[1])); })));
  return Array.from({ length: n }, (_, k) => {
    const f = J[k], b = base?.[k], out = new Array(33);
    const vis = (j) => b?.[j]?.[3] ?? 0.9;
    for (const [name, j] of Object.entries(MAP)) { const q = real(j); out[q] = [...f[O[name]], vis(q)]; }
    // the face goes with the ears
    const ears = f[O.ears], face = b ? [LM.lear, LM.rear].map((j) => b[j]) : null, bc = face ? mid(face[0], face[1]) : null;
    for (let j = 0; j <= 10; j++) { const q = b?.[j]; out[j] = q && bc ? [...add(ears, sub(q, bc)), q[3]] : [...add(ears, [0, j === 0 ? 0.1 : 0, 0]), 0.5]; }
    // the hands from the wrists, the heels from the ankles
    for (const [w, js] of [[LM.lwr, [17, 19, 21]], [LM.rwr, [18, 20, 22]]]) for (const j of js) { const o = b ? sub(b[j], b[w]) : [0, 0, -0.06]; out[j] = [...add(out[w], len(o) < 0.25 ? o : [0, 0, -0.06]), vis(j)]; }
    for (const [a, toe, heel, i] of [[LM.lank, LM.ltoe, LM.lheel, 0], [LM.rank, LM.rtoe, LM.rheel, 1]]) { // (the foot turns as one piece: up on the toe, the heel comes up round the ankle)
      const A = out[a], d = sub(A, out[toe]), h = Math.hypot(d[0], d[1]) || 1, w = Math.atan2(d[2], h) - flat[i], back = HEEL * (Math.cos(w) + Math.sin(w)), down = HEEL * (Math.cos(w) - Math.sin(w));
      out[heel] = [A[0] + (d[0] / h) * back, A[1] + (d[1] / h) * back, A[2] - down, vis(heel)];
    }
    return out;
  });
}
const MIRROR33 = (() => { const m = { 1: 4, 2: 5, 3: 6, 7: 8, 9: 10, 11: 12, 13: 14, 15: 16, 17: 18, 19: 20, 21: 22, 23: 24, 25: 26, 27: 28, 29: 30, 31: 32 }; for (const [a, b] of Object.entries(m)) m[b] = +a; return m; })();
