// The fixed swing: the golfer's own 3D swing with the lesson's fixes applied, for the 3D viewer to play on
// top of the original. Each fix changes only what it coaches, by just enough to bring its number inside
// the tour range, and keeps the rest of the motion and its timing:
// - the feet stay planted (only a stance-width fix moves them, and then for the whole swing);
// - every arm and leg bone keeps its length: the elbows and knees are re-solved (two-bone IK), bent the
//   way they were bent;
// - the club stays in the hands, and moves or turns with them;
// - a fix that belongs before the ball fades out by impact, so the strike stays the golfer's own unless
//   the fix is about the strike.
// Where a body cannot reach (a leg or an arm would have to stretch), the change is scaled back on that
// frame instead of breaking the figure.
// Frames are in the golf frame: X toward the target, Y toward the ball, Z up (metres), as the engine keeps
// them for either hand; lead and trail come from sides().
import { sides } from './geometry.js';
import { LM } from './landmarks.js';
import { refFor } from '../data/reference.js';
import { personalRef } from './build.js';
import { shoulderWidth } from './metrics.js';

const IN = 0.0254, DEG = 180 / Math.PI, RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth01 = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** 0 before frame a, 1 after frame b, a smooth step between */
const ramp = (k, a, b) => (b <= a ? (k >= b ? 1 : 0) : smooth01((k - a) / (b - a)));
const angleDeg = (u, v) => Math.acos(clamp(dot(u, v) / ((len(u) * len(v)) || 1), -1, 1)) * DEG;

/** q turned by ang (radians) about the unit axis k through c (Rodrigues) */
function rotAxis(q, c, k, ang) {
  const v = sub(q, c), cs = Math.cos(ang), sn = Math.sin(ang), kv = dot(k, v);
  return add(c, add(add(mul(v, cs), mul(cross(k, v), sn)), mul(k, kv * (1 - cs))));
}
const rotDir = (v, k, ang) => rotAxis(v, [0, 0, 0], k, ang);

/**
 * The middle joint (elbow or knee) between S and W for bone lengths a and b, on the side of `hint` (where
 * the joint was). Out of reach, the limb straightens toward W.
 */
function ik(S, W, a, b, hint) {
  const v = sub(W, S), d = clamp(len(v), 1e-6, a + b - 1e-7), u = norm(v);
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  let p = sub(hint, S);
  p = sub(p, mul(u, dot(p, u)));
  if (len(p) < 1e-6) p = Math.abs(u[2]) < 0.9 ? cross(u, [0, 0, 1]) : cross(u, [1, 0, 0]);
  return add(add(S, mul(u, x)), mul(norm(p), h));
}

/** a moving average over ±r frames (shorter at the ends) */
function smoothSeries(a, r) {
  if (r < 1) return a.slice();
  return a.map((_, k) => { let s = 0, n = 0; for (let j = Math.max(0, k - r); j <= Math.min(a.length - 1, k + r); j++) { s += a[j]; n++; } return s / n; });
}
const movingMin = (a, r) => a.map((_, k) => { let m = Infinity; for (let j = Math.max(0, k - r); j <= Math.min(a.length - 1, k + r); j++) m = Math.min(m, a[j]); return m; });

// ---------------------------------------------------------------------------------------------
// what each fix shows: the position the difference is clearest at and the camera that shows it best

export const IDEAL_VIEW = {
  sway: { at: 'P4', cam: 'fo' }, 'hang-back': { at: 'P7', cam: 'fo' }, 'reverse-pivot': { at: 'P4', cam: 'fo' },
  'early-extension': { at: 'P7', cam: 'dtl' }, 'loses-posture': { at: 'P7', cam: 'dtl' },
  'restricted-turn': { at: 'P4', cam: 'top', guide: 'shoulders' }, 'pelvis-impact': { at: 'P7', cam: 'top', guide: 'hips' },
  'lead-arm-top': { at: 'P4', cam: 'fo' }, 'chicken-wing': { at: 'P8', cam: 'fo' },
  casting: { at: 'P5', cam: 'fo' }, 'over-the-top': { at: 'P5', cam: 'dtl' }, 'stuck-under': { at: 'P5', cam: 'dtl' },
  'top-position': { at: 'P4', cam: 'dtl' }, setup: { at: 'P1', cam: 'dtl' },
  head: { at: 'impact', cam: 'fo' }, wrists: { at: 'impact', cam: 'fo' }, 'setup-eyes': { at: 'address', cam: 'dtl' },
};

const TIMING = 'This one is about timing, not a position, so the fixed swing keeps your positions. The drill is the fix.';
const NOT_SHOWN = {
  tempo: TIMING, sequence: TIMING, 'tempo-putt': TIMING, decel: TIMING,
  'face-impact': 'The putter face is too small to show reliably in 3D. Use the numbers in the lesson.',
  path: 'The putter path is shown in the lesson numbers, not in 3D.',
  strike: 'Where the ball meets the face is too small to show in 3D.',
  'tilt-back-turn-through': 'The shoulder plane is shown in the lesson numbers, not in 3D yet.',
  'turn-back-tilt-through': 'The shoulder plane is shown in the lesson numbers, not in 3D yet.',
  'plane-both': 'The shoulder plane is shown in the lesson numbers, not in 3D yet.',
};

const f1 = (v) => (Math.abs(v) < 0.05 ? '0' : Math.abs(v).toFixed(1));
const f0 = (v) => String(Math.round(Math.abs(v)));

/**
 * The fixed swing for the fixes the lesson shows.
 * @param R the analysis result: { kind, hand, club, build, fused: { t, frames }, club3d, P, phases }
 * @param findings the lesson's fixes (diagnose().focus), most important first
 * @returns { frames, club3d, ball, applied: [{ id, title, at, cam, label, before, after, unit }], notShown: [{ id, title, why }] }
 *   frames and club3d have one entry per frame of R.fused (copies; R is not changed). ball, when not
 *   null, is { dx }: the ball moved along the target line (a ball-position fix).
 */
export function idealSwing(R, findings = []) {
  const F = R?.fused?.frames;
  if (!F || F.length < 5 || !findings.length) return null;
  const S = sides(R.hand);
  const C = R.club3d && R.club3d.length === F.length ? R.club3d : null;
  const n = F.length, T = R.fused.t || F.map((_, k) => k / 60);
  const fps = n > 1 ? (n - 1) / ((T[n - 1] - T[0]) || 1) : 60;
  const putt = R.kind === 'putt';
  const P = {};
  if (putt) for (const [id, q] of Object.entries(R.phases || {})) { if (Number.isFinite(q?.k)) P[id] = clamp(Math.round(q.k), 0, n - 1); }
  else for (const [id, q] of Object.entries(R.P || {})) { if (Number.isFinite(q?.k)) P[id] = clamp(Math.round(q.k), 0, n - 1); }
  const kA = putt ? P.address : P.P1;
  if (!Number.isFinite(kA)) return null;
  if (!putt && ['P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].some((p) => !Number.isFinite(P[p]))) return null;
  if (putt && ['top', 'impact'].some((p) => !Number.isFinite(P[p]))) return null;
  if (putt && !Number.isFinite(P.finish)) P.finish = n - 1;
  const X = {
    F, C, S, n, P, kA, fps, putt, r: Math.max(1, Math.round(0.03 * fps)),
    ref: (id, at) => personalRef(refFor(id, at, R.club), R.build, id, at)?.tour || null,
    // the value the lesson measured, so a fix starts from the number the lesson quotes
    metric: (id, at) => { const x = R.metrics?.[id]?.values?.[at]; return x && Number.isFinite(x.v) ? x.v : null; },
    thumbs: R.hand === 'left' ? [LM.rthumb, LM.lthumb] : [LM.lthumb, LM.rthumb],
  };
  X.HEAD = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  X.HANDS = [S.leadWr, S.trailWr, S.leadIndex, S.trailIndex, S.leadPinky, S.trailPinky, ...X.thumbs];
  X.ARMS = [S.leadSh, S.trailSh, S.leadEl, S.trailEl];
  X.UPPER = [...X.HEAD, ...X.ARMS, ...X.HANDS];
  X.HIPS = [S.leadHip, S.trailHip];
  X.KNEES = [S.leadKnee, S.trailKnee];
  X.FEET = [S.leadAnk, S.trailAnk, S.leadHeel, S.trailHeel, S.leadToe, S.trailToe];

  // plan every fix the lesson shows
  const plans = [], notShown = [];
  for (const fd of findings) {
    const def = FIXES[fd.id];
    if (!def || (def.club && !C)) {
      notShown.push({ id: fd.id, title: fd.title, why: NOT_SHOWN[fd.id] || 'This fix is shown in the lesson, not in 3D.' });
      continue;
    }
    let A = null;
    try { A = def.plan(X, fd); } catch (e) { A = null; }
    // a fix the lesson found but the 3D model can't move with confidence (the part was not tracked well
    // enough at that point): said plainly, never as "already fine", since the lesson says it is not
    if (!A) { notShown.push({ id: fd.id, title: fd.title, why: 'The 3D model can’t show this one reliably on this swing. The lesson’s numbers still apply.' }); continue; }
    plans.push({ fd, def, A });
  }
  if (!plans.length) return { frames: null, club3d: null, ball: null, applied: [], notShown };
  // the order a body is changed in: set-up, then the hips and trunk, then the arms, then the club
  plans.sort((a, b) => a.def.order - b.def.order);

  const build = (k, s) => {
    const p = { f: F[k].map((q) => q.slice()), c: C && C[k] ? cloneClub(C[k]) : null, k, X };
    for (const { def, A } of plans) def.apply(p, k, A, s);
    const ok = settle(p, F[k], X);
    return { p, ok };
  };
  // each frame as far as the body can reach, the reach smoothed over time so nothing jerks
  const sc = new Array(n).fill(1);
  for (let k = 0; k < n; k++) {
    if (build(k, 1).ok) continue;
    let lo = 0, hi = 1;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (build(k, m).ok) lo = m; else hi = m; }
    sc[k] = lo;
  }
  const sm = smoothSeries(movingMin(sc, X.r), X.r);
  const frames = new Array(n), club3d = C ? new Array(n) : null;
  for (let k = 0; k < n; k++) {
    const { p } = build(k, sm[k]);
    frames[k] = p.f;
    if (club3d) club3d[k] = p.c;
  }
  // what each fix changed, read with the same definitions before and after
  const applied = [];
  let ball = null;
  for (const { fd, def, A } of plans) {
    const v = IDEAL_VIEW[fd.id] || { at: putt ? 'impact' : 'P4', cam: 'dtl' };
    const rd = def.read ? def.read(X, F, C, frames, club3d, A) : null;
    if (def.ball) ball = def.ball(X, A);
    applied.push({ id: fd.id, title: fd.title, at: A.at || v.at, cam: A.cam || v.cam, guide: v.guide || null, label: rd?.label || def.label, before: rd?.before ?? null, after: rd?.after ?? null, unit: rd?.unit || '' });
  }
  return { frames, club3d, ball, applied, notShown };
}

const cloneClub = (c) => ({ ...c, grip: c.grip.slice(), head: c.head.slice(), axis: c.axis ? c.axis.slice() : null, toe: c.toe ? c.toe.slice() : null, face: c.face ? c.face.slice() : null });

// ---------------------------------------------------------------------------------------------
// moving parts of one frame (p = { f: landmarks, c: club or null })

function move(p, js, d) { for (const j of js) { const q = p.f[j]; q[0] += d[0]; q[1] += d[1]; q[2] += d[2]; } }
function moveClub(p, d) { if (p.c) { p.c.grip = add(p.c.grip, d); p.c.head = add(p.c.head, d); } }
function turn(p, js, c, axis, ang) { for (const j of js) { const q = rotAxis(p.f[j], c, axis, ang); p.f[j][0] = q[0]; p.f[j][1] = q[1]; p.f[j][2] = q[2]; } }
function turnClub(p, c, axis, ang) {
  const k = p.c;
  if (!k || !ang) return;
  k.grip = rotAxis(k.grip, c, axis, ang); k.head = rotAxis(k.head, c, axis, ang);
  for (const d of ['axis', 'toe', 'face']) if (k[d]) k[d] = rotDir(k[d], axis, ang);
}

const hipC = (f, S) => mid(f[S.leadHip], f[S.trailHip]);
const shC = (f, S) => mid(f[S.leadSh], f[S.trailSh]);
const chestC = (f, S) => lerp(hipC(f, S), shC(f, S), 0.72);
const headC = (f) => [0, 1, 2].map((i) => (f[LM.lear][i] + f[LM.rear][i] + f[LM.nose][i]) / 3);
const handsC = (f, S) => mid(f[S.leadWr], f[S.trailWr]);
const heading = (a, b) => Math.atan2(a[1] - b[1], a[0] - b[0]) * DEG;
const bendAt = (f, s, e, w) => 180 - angleDeg(sub(f[s], f[e]), sub(f[w], f[e]));
/** the point of the shaft between the hands (the club turns about it) */
function handsOnShaft(p, S) {
  const h = handsC(p.f, S), c = p.c, ax = c.axis || norm(sub(c.grip, c.head));
  return add(c.head, mul(ax, dot(sub(h, c.head), ax)));
}
/** unwrapped heading series (degrees) of the line from a to b */
function headingSeries(F, a, b) {
  const out = [];
  let prev = null, off = 0;
  for (const f of F) {
    let h = heading(f[a], f[b]);
    if (prev !== null) { while (h + off - prev > 180) off -= 360; while (h + off - prev < -180) off += 360; }
    h += off; out.push(h); prev = h;
  }
  return out;
}

/**
 * After the changes: the hips drop up to 2.5 cm where a leg could not otherwise reach its planted foot,
 * then the knees and elbows are re-solved on the frame's own bone lengths. Returns false when a limb still
 * cannot reach (the caller scales the changes back).
 */
function settle(p, F0, X) {
  const { S } = X, f = p.f;
  let ok = true;
  const legs = [[S.leadHip, S.leadKnee, S.leadAnk], [S.trailHip, S.trailKnee, S.trailAnk]];
  let dz = 0;
  for (const [h, kn, an] of legs) {
    // a leg may straighten to within 3 mm of its length, or as far as it already was on this frame
    const r = Math.max(len(sub(F0[h], F0[an])), len(sub(F0[kn], F0[h])) + len(sub(F0[an], F0[kn])) - 0.003);
    const v = sub(f[h], f[an]), hz2 = r * r - v[0] * v[0] - v[1] * v[1];
    if (len(v) <= r) continue;
    if (hz2 <= 0) { ok = false; continue; }
    dz = Math.min(dz, Math.sqrt(hz2) - v[2]);
  }
  if (dz < -0.025) { ok = false; dz = -0.025; }
  if (dz < 0) move(p, X.HIPS, [0, 0, dz]);
  for (const [h, kn, an] of legs) {
    const a = len(sub(F0[kn], F0[h])), b = len(sub(F0[an], F0[kn]));
    const dH = sub(f[h], F0[h]), dK = sub(f[kn], F0[kn]);
    const hint = add(f[kn], mul(sub(dH, dK), 0.5));
    const kNew = ik(f[h], f[an], a, b, hint);
    f[kn][0] = kNew[0]; f[kn][1] = kNew[1]; f[kn][2] = kNew[2];
  }
  for (const [s, e, w] of [[S.leadSh, S.leadEl, S.leadWr], [S.trailSh, S.trailEl, S.trailWr]]) {
    const a = len(sub(F0[e], F0[s])), b = len(sub(F0[w], F0[e]));
    if (len(sub(f[w], f[s])) > a + b + 0.0005) ok = false;
    const eNew = ik(f[s], f[w], a, b, f[e]);
    f[e][0] = eNew[0]; f[e][1] = eNew[1]; f[e][2] = eNew[2];
  }
  if (p.c && p.c.head[2] < -0.005) ok = false;
  return ok;
}

/** the hands (and the club with them) moved by d, scaled back until the trail arm can still reach */
function moveHands(p, X, d) {
  const { S } = X;
  const reach = (s, e, w, t) => len(sub(add(p.f[w], mul(d, t)), p.f[s])) <= len(sub(X.F[p.k][e], X.F[p.k][s])) + len(sub(X.F[p.k][w], X.F[p.k][e])) - 0.002;
  const fits = (t) => reach(S.leadSh, S.leadEl, S.leadWr, t) && reach(S.trailSh, S.trailEl, S.trailWr, t);
  let t = 1;
  if (!fits(1)) { let lo = 0, hi = 1; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; } t = lo; }
  const dd = mul(d, t);
  move(p, X.HANDS, dd);
  moveClub(p, dd);
}

/** the lead arm straightened to `want` degrees of bend (0 = straight) by moving the hands out from the lead shoulder */
function straightenLead(p, X, want) {
  const { S } = X, f = p.f, F0 = X.F[p.k];
  const a = len(sub(F0[S.leadEl], F0[S.leadSh])), b = len(sub(F0[S.leadWr], F0[S.leadEl]));
  const v = sub(f[S.leadWr], f[S.leadSh]), d = len(v);
  const dWant = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(want * RAD));
  if (dWant > d + 1e-4) moveHands(p, X, mul(norm(v), dWant - d));
}

// ---------------------------------------------------------------------------------------------
// the fixes: plan(X, finding) reads the golfer's frames and returns what to change on each frame (null
// when nothing needs to move); apply(p, k, A, s) changes one frame, scaled by s; read() measures the coached
// number before and after with the same definition, for the caption

const FIXES = {
  // ----- set-up (the whole swing) -----
  setup: {
    order: 0,
    plan(X, fd) {
      const x = fd.extra || {}, { F, S, kA, P } = X, f = F[kA];
      const mean = (r) => (Number.isFinite(r?.mean) ? r.mean : r ? (r.lo + r.hi) / 2 : NaN);
      const target = mean(x.ref);
      if (!x.id || !Number.isFinite(target) || !Number.isFinite(x.v)) return null;
      if (x.id === 'ballPos') {
        if (!X.C?.[kA]) return null;
        const la = f[S.leadAnk][0], ta = f[S.trailAnk][0];
        const want = ta + (target / 100) * (la - ta);
        const now = ta + (x.v / 100) * (la - ta);
        return Math.abs(want - now) > 0.012 ? { kind: 'ball', dx: want - now, at: 'P1', cam: 'fo' } : null;
      }
      if (x.id === 'stanceRatio') {
        const shW = shoulderWidth(f[S.leadSh], f[S.trailSh]), ank = Math.abs(f[S.leadAnk][0] - f[S.trailAnk][0]);
        const d = target * shW - ank, sg = Math.sign(f[S.leadAnk][0] - f[S.trailAnk][0]) || 1;
        return Math.abs(d) > 0.015 ? { kind: 'stance', d, sg, at: 'P1', cam: 'fo' } : null;
      }
      if (x.id === 'spineDTL') {
        // the trunk pitches toward the ball about the target line through the hips, over the whole swing to
        // impact, the hands and club where they were (the arms re-solve)
        const dBend = clamp(target - x.v, -14, 14);
        if (Math.abs(dBend) < 2.5) return null;
        const probe = (sgn) => { const q = F[kA].map((v) => v.slice()); turn({ f: q }, [...X.HEAD, S.leadSh, S.trailSh, S.leadEl, S.trailEl], hipC(q, S), [1, 0, 0], sgn * RAD); return shC(q, S)[1] - shC(F[kA], S)[1]; };
        const sgn = probe(1) > 0 ? 1 : -1; // + rotation that moves the shoulders toward the ball = more bend
        const w = F.map((_, k) => 1 - ramp(k, P.P8, P.P10));
        return { kind: 'pitch', ang: sgn * dBend * RAD, dBend, w, at: 'P1', cam: 'dtl' };
      }
      if (x.id === 'armHang') {
        // reaching: the body moves to the ball (feet too) and the arms hang; at address and impact the hands
        // stay on the club, through the rest of the swing they go with the body
        const d = clamp((x.v - target) * IN, -0.08, 0.08);
        if (Math.abs(d) < 0.012) return null;
        const g = F.map((_, k) => Math.min(ramp(k, P.P1, P.P2), Math.max(1 - ramp(k, P.P5, P.P7), ramp(k, P.P7, P.P8))));
        return { kind: 'hang', d, g, at: 'P1', cam: 'dtl' };
      }
      return null;
    },
    apply(p, k, A, s) {
      const { X } = p, { S } = X;
      if (A.kind === 'stance') {
        const dl = A.sg * A.d / 2 * s;
        move(p, [S.leadAnk, S.leadHeel, S.leadToe], [dl, 0, 0]);
        move(p, [S.trailAnk, S.trailHeel, S.trailToe], [-dl, 0, 0]);
      } else if (A.kind === 'pitch' && A.w[k] > 0) {
        turn(p, [...X.HEAD, S.leadSh, S.trailSh, S.leadEl, S.trailEl], hipC(p.f, S), [1, 0, 0], A.ang * A.w[k] * s);
      } else if (A.kind === 'hang') {
        const body = [];
        for (let j = 0; j < 33; j++) if (!X.HANDS.includes(j)) body.push(j);
        move(p, body, [0, A.d * s, 0]);
        if (A.g[k] > 0) { move(p, X.HANDS, [0, A.d * s * A.g[k], 0]); moveClub(p, [0, A.d * s * A.g[k], 0]); }
      }
    },
    ball: (X, A) => (A.kind === 'ball' ? { dx: A.dx } : null),
    read(X, F, C, G, GC, A) {
      const { S, kA } = X;
      if (A.kind === 'ball') return { label: `Ball ${f1(A.dx / IN)} in ${A.dx > 0 ? 'further forward' : 'further back'} in your stance`, before: null, after: null, unit: 'in' };
      if (A.kind === 'stance') {
        const w = (f) => Math.abs(f[S.leadAnk][0] - f[S.trailAnk][0]) / (Math.abs(f[S.leadSh][0] - f[S.trailSh][0]) || 1);
        return { label: `Stance ${A.d > 0 ? 'wider' : 'narrower'}: ${w(F[kA]).toFixed(2)} → ${w(G[kA]).toFixed(2)} × your shoulders`, before: w(F[kA]), after: w(G[kA]), unit: '×' };
      }
      if (A.kind === 'pitch') {
        const bend = (f) => { const t = sub(shC(f, S), hipC(f, S)); return Math.atan2(t[1], t[2]) * DEG; };
        return { label: `${A.dBend > 0 ? 'More' : 'Less'} bend from the hips at address: ${f0(bend(F[kA]))}° → ${f0(bend(G[kA]))}°`, before: bend(F[kA]), after: bend(G[kA]), unit: '°' };
      }
      if (A.kind === 'hang') return { label: `Stand ${f1(A.d / IN)} in ${A.d > 0 ? 'closer to' : 'further from'} the ball so your arms hang`, before: null, after: null, unit: 'in' };
      return null;
    },
  },

  // ----- the hips and trunk -----
  sway: {
    order: 1, label: 'Hips stay centred going back',
    plan(X) {
      const { F, S, kA, P, n } = X;
      const h0 = hipC(F[kA], S), c0 = chestC(F[kA], S);
      // just inside the tour range at the top (pelvis −1.8 to 0.8 in, chest −3.5 to −0.5 in)
      const limH = -1.0 * IN, limC = -2.4 * IN;
      const eH = new Array(n).fill(0), eC = new Array(n).fill(0);
      for (let k = kA; k < n; k++) {
        const w = 1 - ramp(k, P.P5, P.P6);
        if (w <= 0) continue;
        eH[k] = w * Math.max(0, limH - (hipC(F[k], S)[0] - h0[0]));
        eC[k] = w * Math.max(0, limC - (chestC(F[k], S)[0] - c0[0]));
      }
      const A = { eH: smoothSeries(eH, X.r), eC: smoothSeries(eC, X.r) };
      return A.eH[P.P4] > 0.4 * IN ? A : null;
    },
    apply(p, k, A, s) {
      if (A.eH[k]) move(p, p.X.HIPS, [A.eH[k] * s, 0, 0]);
      if (A.eC[k]) { move(p, p.X.UPPER, [A.eC[k] * s, 0, 0]); moveClub(p, [A.eC[k] * s, 0, 0]); }
    },
    read(X, F, C, G) {
      const { S, kA, P } = X, sw = (Q) => (hipC(Q[P.P4], S)[0] - hipC(Q[kA], S)[0]) / IN;
      return { label: `Hips stay centred going back: ${f1(sw(F))} → ${f1(sw(G))} in of sway at the top`, before: sw(F), after: sw(G), unit: 'in' };
    },
  },
  'reverse-pivot': {
    order: 1, label: 'Upper body turns behind the ball',
    plan(X) {
      const { F, S, kA, P, n } = X;
      const h0 = headC(F[kA]);
      const e = new Array(n).fill(0);
      for (let k = kA; k < n; k++) {
        const w = ramp(k, P.P1 + (P.P2 - P.P1) * 0.5, P.P3) * (1 - ramp(k, P.P5, P.P6));
        if (w > 0) e[k] = w * Math.max(0, headC(F[k])[0] - h0[0] + 1.0 * IN);
      }
      const A = { e: smoothSeries(e, X.r) };
      return A.e[P.P4] > 0.4 * IN ? A : null;
    },
    apply(p, k, A, s) { if (A.e[k]) { move(p, p.X.UPPER, [-A.e[k] * s, 0, 0]); moveClub(p, [-A.e[k] * s, 0, 0]); } },
    read(X, F, C, G) {
      const { kA, P } = X, hs = (Q) => (headC(Q[P.P4])[0] - headC(Q[kA])[0]) / IN;
      return { label: `Head stays behind the ball at the top: ${hs(F) > 0 ? '+' : '−'}${f1(hs(F))} → ${hs(G) > 0 ? '+' : '−'}${f1(hs(G))} in`, before: hs(F), after: hs(G), unit: 'in' };
    },
  },
  'hang-back': {
    order: 1, label: 'Hips move toward the target into impact',
    plan(X) {
      const { F, S, kA, P, n } = X;
      const sw7 = hipC(F[P.P7], S)[0] - hipC(F[kA], S)[0];
      const ref = X.ref('pelvisSway', 'P7');
      const want = ((ref?.lo ?? 2.8) + 0.4) * IN;
      const d = Math.min(want - sw7, 4 * IN);
      if (d < 0.4 * IN) return null;
      const w = F.map((_, k) => ramp(k, P.P4, P.P6));
      return { d, w };
    },
    apply(p, k, A, s) {
      const { S } = p.X, w = A.w[k] * s;
      if (w <= 0) return;
      move(p, p.X.HIPS, [A.d * w, 0, 0]);
      // the chest follows part of the way; the hands and club stay on the strike
      move(p, [S.leadSh, S.trailSh, S.leadEl, S.trailEl], [0.4 * A.d * w, 0, 0]);
    },
    read(X, F, C, G) {
      const { S, kA, P } = X, sw = (Q) => (hipC(Q[P.P7], S)[0] - hipC(Q[kA], S)[0]) / IN;
      return { label: `Hips move toward the target: ${f1(sw(F))} → ${f1(sw(G))} in forward at impact`, before: sw(F), after: sw(G), unit: 'in' };
    },
  },
  'early-extension': {
    order: 2, label: 'Hips stay back through impact',
    plan(X) {
      const { F, S, kA, P, n } = X;
      const h0 = hipC(F[kA], S), lim = 1.5 * IN;
      const e = new Array(n).fill(0);
      for (let k = kA; k < n; k++) {
        const w = ramp(k, P.P4, P.P5) * (1 - ramp(k, P.P8, P.P10));
        if (w > 0) e[k] = w * Math.max(0, hipC(F[k], S)[1] - h0[1] - lim);
      }
      const A = { e: smoothSeries(e, X.r) };
      return A.e[P.P7] > 0.4 * IN ? A : null;
    },
    apply(p, k, A, s) { if (A.e[k]) move(p, p.X.HIPS, [0, -A.e[k] * s, 0]); },
    read(X, F, C, G) {
      const { S, kA, P } = X, th = (Q) => (hipC(Q[P.P7], S)[1] - hipC(Q[kA], S)[1]) / IN;
      return { label: `Hips stay back: ${f1(th(F))} → ${f1(th(G))} in toward the ball at impact`, before: th(F), after: th(G), unit: 'in' };
    },
  },
  'loses-posture': {
    order: 2, label: 'Head and chest stay down into impact',
    plan(X) {
      const { F, kA, P, n } = X;
      const z0 = headC(F[kA])[2], lim = 0.3 * IN;
      const e = new Array(n).fill(0);
      for (let k = kA; k < n; k++) {
        const w = ramp(k, P.P4, P.P6) * (1 - ramp(k, P.P8, P.P9));
        if (w > 0) e[k] = w * Math.min(1.5 * IN, Math.max(0, headC(F[k])[2] - z0 - lim));
      }
      const A = { e: smoothSeries(e, X.r) };
      return A.e[P.P7] > 0.4 * IN ? A : null;
    },
    apply(p, k, A, s) {
      if (!A.e[k]) return;
      // everything above the knees but the hands lowers: the knees flex a little more, the arms re-solve to the club
      const { X } = p;
      move(p, [...X.HIPS, ...X.HEAD, ...X.ARMS], [0, 0, -A.e[k] * s]);
    },
    read(X, F, C, G) {
      const { kA, P } = X, hl = (Q) => (headC(Q[P.P7])[2] - headC(Q[kA])[2]) / IN;
      return { label: `Head stays down: ${f1(hl(F))} → ${f1(hl(G))} in higher than address at impact`, before: hl(F), after: hl(G), unit: 'in' };
    },
  },
  'pelvis-impact': {
    order: 3, label: 'Hips more open at impact',
    plan(X) {
      const { F, S, P, n } = X;
      const pel = headingSeries(F, S.leadHip, S.trailHip);
      const p7 = pel[P.P7] - 360 * Math.round(pel[P.P7] / 360);
      const ref = X.ref('pelvisRot', 'P7');
      const want = ref?.mean ?? -40;
      const d = Math.min(p7 - want, 25); // degrees to open
      if (d < 4) return null;
      return { d, w: F.map((_, k) => ramp(k, P.P5, P.P6) * (1 - ramp(k, P.P9, P.P10))), n };
    },
    apply(p, k, A, s) {
      const w = A.w[k] * s;
      if (w > 0) turn(p, p.X.HIPS, hipC(p.f, p.X.S), [0, 0, 1], -A.d * w * RAD);
    },
    read(X, F, C, G) {
      const { S, P } = X, pr = (Q) => { const h = heading(Q[P.P7][S.leadHip], Q[P.P7][S.trailHip]); return h - 360 * Math.round(h / 360); };
      return { label: `Hips open: ${f0(pr(F))}° → ${f0(pr(G))}° open at impact`, before: pr(F), after: pr(G), unit: '°' };
    },
  },
  'restricted-turn': {
    order: 4, label: 'A fuller shoulder turn',
    plan(X) {
      const { F, S, kA, P, n } = X;
      const tho = headingSeries(F, S.leadSh, S.trailSh), pel = headingSeries(F, S.leadHip, S.trailHip);
      const t4 = tho[P.P4] - tho[kA], sg = Math.sign(t4) || 1, a4 = Math.abs(t4);
      if (a4 < 15) return null; // no turn read: the shoulders were not tracked
      // the turn at the top as the lesson reads it: with two cameras the shoulder line against the target
      // line, so it counts from the golfer's alignment at address and not from zero
      const m4 = X.metric('thoraxRot', 'P4');
      const now = Number.isFinite(m4) ? Math.abs(m4) : a4;
      const ref = X.ref('thoraxRot', 'P4');
      const want = Math.max(now, Math.min(ref?.mean ?? 92, now + 30));
      const d = want - now;
      if (d < 4) return null;
      const p4 = Math.abs(pel[P.P4] - pel[kA]), refP = X.ref('pelvisRot', 'P4');
      const dp = p4 < (refP?.lo ?? 38) ? Math.min((refP?.mean ?? 46) - p4, 0.5 * d, 12) : 0;
      // the extra turn builds with the golfer's own turn and unwinds with it, gone by shaft parallel down
      const frac = F.map((_, k) => (k < kA ? 0 : clamp((tho[k] - tho[kA]) / t4, 0, 1) * (1 - ramp(k, P.P5, P.P6))));
      const A = { d, dp, sg, now, frac: smoothSeries(frac, X.r), cal: 1 };
      // about a leaning spine the turn seen from above is a little different from the turn about the spine:
      // match it at the top
      const q = { f: F[P.P4].map((v) => v.slice()), c: null, X };
      this.turnChest(q, A.sg * A.d * RAD);
      const got = Math.abs(heading(q.f[S.leadSh], q.f[S.trailSh]) - heading(F[P.P4][S.leadSh], F[P.P4][S.trailSh]));
      if (got > 1) A.cal = clamp(d / got, 0.7, 1.6);
      return A;
    },
    turnChest(p, ang) {
      const { S } = p.X;
      const axis = norm(sub(shC(p.f, S), hipC(p.f, S))), c = shC(p.f, S);
      turn(p, [...p.X.ARMS, ...p.X.HANDS], c, axis, ang);
      turnClub(p, c, axis, ang);
    },
    apply(p, k, A, s) {
      const w = A.frac[k] * s;
      if (w <= 0) return;
      if (A.dp) turn(p, p.X.HIPS, hipC(p.f, p.X.S), [0, 0, 1], A.sg * A.dp * w * RAD);
      this.turnChest(p, A.sg * A.d * A.cal * w * RAD);
    },
    read(X, F, C, G, GC, A) {
      const { S, kA, P } = X;
      const tr = (Q) => { let d = heading(Q[P.P4][S.leadSh], Q[P.P4][S.trailSh]) - heading(Q[kA][S.leadSh], Q[kA][S.trailSh]); while (d > 180) d -= 360; while (d < -180) d += 360; return Math.abs(d); };
      // from the lesson's own number, by the turn the fix adds (address is not moved)
      const b = Number.isFinite(A?.now) ? A.now : tr(F), a = b + tr(G) - tr(F);
      return { label: `A fuller shoulder turn: ${f0(b)}° → ${f0(a)}° at the top`, before: b, after: a, unit: '°' };
    },
  },

  // ----- the arms -----
  'lead-arm-top': {
    order: 5, label: 'Lead arm stays long at the top',
    plan(X) {
      const { F, S, P } = X;
      const want = X.ref('leadElbow', 'P4')?.mean ?? 12;
      const b = F.map((f) => bendAt(f, S.leadSh, S.leadEl, S.leadWr));
      if (b[P.P4] - want < 6) return null;
      const w = F.map((_, k) => ramp(k, P.P2, P.P3) * (1 - ramp(k, P.P6, P.P7)));
      return { want, b, w };
    },
    apply(p, k, A, s) {
      const w = A.w[k] * s;
      if (w > 0 && A.b[k] > A.want) straightenLead(p, p.X, A.b[k] - w * (A.b[k] - A.want));
    },
    read(X, F, C, G) {
      const { S, P } = X, b = (Q) => bendAt(Q[P.P4], S.leadSh, S.leadEl, S.leadWr);
      return { label: `Lead arm long at the top: ${f0(b(F))}° → ${f0(b(G))}° of bend`, before: b(F), after: b(G), unit: '°' };
    },
  },
  'chicken-wing': {
    order: 5, label: 'Both arms extend after the ball',
    plan(X) {
      const { F, S, P } = X;
      const want = (X.ref('leadElbow', 'P8')?.mean ?? 22) + 3;
      const b = F.map((f) => bendAt(f, S.leadSh, S.leadEl, S.leadWr));
      if (b[P.P8] - want < 6) return null;
      const w = F.map((_, k) => ramp(k, P.P7, P.P8) * (1 - ramp(k, P.P9, P.P10)));
      return { want, b, w };
    },
    apply(p, k, A, s) {
      const w = A.w[k] * s;
      if (w > 0 && A.b[k] > A.want) straightenLead(p, p.X, A.b[k] - w * (A.b[k] - A.want));
    },
    read(X, F, C, G) {
      const { S, P } = X, b = (Q) => bendAt(Q[P.P8], S.leadSh, S.leadEl, S.leadWr);
      return { label: `Arms extend after the ball: lead elbow ${f0(b(F))}° → ${f0(b(G))}° of bend`, before: b(F), after: b(G), unit: '°' };
    },
  },

  // ----- the club -----
  casting: {
    order: 6, club: true, label: 'Wrist hinge held longer coming down',
    plan(X) {
      const { F, C, S, P, n } = X;
      const as = F.map((f, k) => (C[k] ? angleDeg(sub(f[S.leadSh], f[S.leadWr]), sub(C[k].head, C[k].grip)) : NaN));
      const t5 = (X.ref('armShaft', 'P5')?.mean ?? 85) + 3, t6 = (X.ref('armShaft', 'P6')?.mean ?? 105) + 3;
      const r5 = Math.max(0, (as[P.P5] || 0) - t5), r6 = Math.max(0, (as[P.P6] || 0) - t6);
      if (Math.max(r5, r6) < 5) return null;
      // the extra hinge: none at the top, the most at P5 and P6, none at impact (the strike is kept)
      const r = new Array(n).fill(0);
      for (let k = P.P4; k <= P.P7; k++) {
        const v = k <= P.P5 ? r5 * ramp(k, P.P4, P.P5) : k <= P.P6 ? r5 + (r6 - r5) * ((k - P.P5) / ((P.P6 - P.P5) || 1)) : r6 * (1 - ramp(k, P.P6, P.P7));
        r[k] = Math.min(35, v);
      }
      return { r, as, at: r6 > r5 ? 'P6' : 'P5' };
    },
    apply(p, k, A, s) {
      const ang = A.r[k] * s;
      if (!(ang > 0) || !p.c) return;
      const { S } = p.X, f = p.f;
      const arm = sub(f[S.leadSh], f[S.leadWr]), shaft = sub(p.c.head, p.c.grip);
      let nAx = cross(arm, shaft);
      if (len(nAx) < 1e-6) return;
      nAx = norm(nAx);
      // turning the shaft about arm × shaft by −θ closes the angle between them
      turnClub(p, handsOnShaft(p, S), nAx, -ang * RAD);
    },
    read(X, F, C, G, GC, A) {
      const { S, P } = X;
      const at = P[A.at];
      const a = (Q, K) => (K[at] ? angleDeg(sub(Q[at][S.leadSh], Q[at][S.leadWr]), sub(K[at].head, K[at].grip)) : NaN);
      return { label: `Wrist hinge held longer: lead arm to shaft ${f0(a(F, C))}° → ${f0(a(G, GC))}° at ${A.at}`, before: a(F, C), after: a(G, GC), unit: '°' };
    },
  },
  'top-position': {
    order: 7, club: true, label: 'Shaft parallel to the target line at the top',
    plan(X) {
      const { F, C, P } = X;
      const c = C[P.P4];
      if (!c) return null;
      const u = sub(c.head, c.grip), aim = Math.atan2(u[1], u[0]) * DEG;
      if (Math.abs(aim) < 10) return null;
      const w = F.map((_, k) => ramp(k, P.P3, P.P4) * (1 - ramp(k, P.P4 + (P.P5 - P.P4) * 0.5, P.P5)));
      return { th: -aim * RAD, w };
    },
    apply(p, k, A, s) { if (A.w[k] > 0 && p.c) turnClub(p, handsOnShaft(p, p.X.S), [0, 0, 1], A.th * A.w[k] * s); },
    read(X, F, C, G, GC) {
      const at = X.P.P4, aim = (K) => { const u = sub(K[at].head, K[at].grip); return Math.atan2(u[1], u[0]) * DEG; };
      return { label: `Shaft ${f0(aim(C))}° → ${f0(aim(GC))}° ${aim(C) > 0 ? 'across the line' : 'laid off'} at the top`, before: aim(C), after: aim(GC), unit: '°' };
    },
  },
  'over-the-top': { order: 6, club: true, label: 'Club drops inside coming down', plan: (X) => planShallow(X, 'otp'), apply: (p, k, A, s) => applyShallow(p, k, A, s), read: (X, F, C, G, GC) => readShallow(X, F, C, G, GC) },
  'stuck-under': { order: 6, club: true, label: 'Club stays in front of you coming down', plan: (X) => planShallow(X, 'stuck'), apply: (p, k, A, s) => applyShallow(p, k, A, s), read: (X, F, C, G, GC) => readShallow(X, F, C, G, GC) },

  // ----- putting -----
  head: {
    order: 8, label: 'Head still through the stroke',
    plan(X) {
      const { F, kA, n } = X;
      const h0 = headC(F[kA]);
      const d = F.map((f, k) => (k < kA ? [0, 0, 0] : sub(h0, headC(f))));
      const big = Math.max(...d.map(len));
      if (big < 0.1 * IN) return null;
      const w = F.map((_, k) => ramp(k, kA, kA + 2));
      return { d, w };
    },
    apply(p, k, A, s) { const w = A.w[k] * s; if (w > 0) move(p, p.X.HEAD, mul(A.d[k], w)); },
    read(X, F, C, G) {
      const { kA, P } = X, at = P.impact, m = (Q) => len(sub(headC(Q[at]), headC(Q[kA]))) / IN;
      return { label: `Head still: ${f1(m(F))} → ${f1(m(G))} in of movement by impact`, before: m(F), after: m(G), unit: 'in' };
    },
  },
  wrists: {
    order: 8, club: true, label: 'Wrists quiet: the putter moves with the arms',
    plan(X) {
      const { F, C, S, kA, n } = X;
      if (!C[kA]) return null;
      const ang = (k) => (C[k] ? angleDeg(sub(F[k][S.leadWr], F[k][S.leadEl]), sub(C[k].head, C[k].grip)) : NaN);
      const a0 = ang(kA);
      const r = F.map((_, k) => (k <= kA || !C[k] ? 0 : ang(k) - a0));
      if (Math.max(...r.map(Math.abs)) < 2.5) return null;
      return { r, w: F.map((_, k) => ramp(k, kA, kA + 2)) };
    },
    apply(p, k, A, s) {
      const ang = A.r[k] * A.w[k] * s;
      if (!ang || !p.c) return;
      const { S } = p.X, f = p.f;
      const fore = sub(f[S.leadWr], f[S.leadEl]), shaft = sub(p.c.head, p.c.grip);
      let nAx = cross(fore, shaft);
      if (len(nAx) < 1e-6) return;
      nAx = norm(nAx);
      turnClub(p, handsOnShaft(p, S), nAx, -ang * RAD);
    },
    read(X, F, C, G, GC) {
      const { S, kA, P } = X, at = P.impact;
      const ch = (Q, K) => angleDeg(sub(Q[at][S.leadWr], Q[at][S.leadEl]), sub(K[at].head, K[at].grip)) - angleDeg(sub(Q[kA][S.leadWr], Q[kA][S.leadEl]), sub(K[kA].head, K[kA].grip));
      return { label: `Wrists quiet: ${f0(ch(F, C))}° → ${f0(ch(G, GC))}° of change by impact`, before: ch(F, C), after: ch(G, GC), unit: '°' };
    },
  },
  'setup-eyes': {
    order: 0, label: 'Eyes over the ball line',
    plan(X, fd) {
      const ev = (fd.evidence || []).find((e) => e.id === 'eyesInside');
      if (!ev || !Number.isFinite(ev.v)) return null;
      const d = clamp((ev.v - 0.6) * IN, -0.08, 0.08); // + eyes inside: the body moves toward the ball
      return Math.abs(d) > 0.01 ? { d } : null;
    },
    apply(p, k, A, s) {
      const body = [];
      for (let j = 0; j < 33; j++) if (!p.X.HANDS.includes(j)) body.push(j);
      move(p, body, [0, A.d * s, 0]);
    },
    read: (X, F, C, G, GC, A) => ({ label: `Stand ${f1(A.d / IN)} in ${A.d > 0 ? 'closer to' : 'further from'} the ball, eyes over the line`, before: null, after: null, unit: 'in' }),
  },
};

// over the top and stuck: the hands' path and the shaft's line coming down, moved to the tour's
function shaftGround(c) {
  const dz = c.grip[2] - c.head[2];
  if (Math.abs(dz) < 1e-4) return NaN;
  const u = -c.head[2] / dz;
  return c.head[1] + u * (c.grip[1] - c.head[1]);
}
function planShallow(X, mode) {
  const { F, C, S, kA, P, n } = X;
  if (!C[P.P5] || !C[P.P6] || !C[kA]) return null;
  const ballY = C[kA].head[1];
  // hands at P5 against the backswing at the same height
  const h5 = handsC(F[P.P5], S);
  let kb = -1, bd = Infinity;
  for (let k = kA; k <= P.P4; k++) { const d = Math.abs(handsC(F[k], S)[2] - h5[2]); if (d < bd) { bd = d; kb = k; } }
  const hp = kb >= 0 ? h5[1] - handsC(F[kb], S)[1] : 0;
  const otp = mode === 'otp';
  // tour: hands about 2 in inside, shaft at or a few inches inside the ball, clubhead about level with the hands at P6
  const eh = otp ? Math.max(0, hp + 1.5 * IN) : Math.min(0, hp + 4 * IN);
  const A = { eh: Math.max(-3 * IN, Math.min(3 * IN, eh)), phi5: 0, phi6: 0, n, mode };
  A.wh = F.map((_, k) => ramp(k, P.P4, P.P5) * (1 - ramp(k, P.P6, P.P7)));
  // the shaft tilt (about the target line through the hands) that puts the shaft line where the tour's is
  const tiltFor = (k, hit) => {
    const q = { f: F[k].map((v) => v.slice()), c: cloneClub(C[k]), k, X };
    const dh = A.eh * A.wh[k];
    if (dh) { const d = [0, -dh, -0.3 * Math.abs(dh)]; move(q, X.HANDS, d); moveClub(q, d); }
    const c0 = q.c, hc = handsOnShaft(q, S);
    const val = (ph) => { const c = cloneClub(c0); turnClub({ c }, hc, [1, 0, 0], ph); return hit(c, q); };
    const v0 = val(0);
    if (!Number.isFinite(v0) || v0 <= 0) return 0; // already where it should be
    // step out in the direction that lowers the error, then halve the step
    const dir = val(0.01) < v0 ? 1 : -1;
    let lo = 0, hi = null;
    for (let ph = 0.02; ph <= 0.45; ph += 0.02) { const v = val(dir * ph); if (!Number.isFinite(v) || v <= 0) { hi = ph; break; } lo = ph; }
    if (hi === null) return dir * lo;
    for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, v = val(dir * m); if (Number.isFinite(v) && v > 0) lo = m; else hi = m; }
    return dir * hi;
  };
  if (otp) {
    A.phi5 = tiltFor(P.P5, (c) => shaftGround(c) - (ballY - 4 * IN));
    A.phi6 = tiltFor(P.P6, (c, q) => (c.head[1] - handsC(q.f, S)[1]) - (-1 * IN));
  } else {
    A.phi5 = tiltFor(P.P5, (c) => (ballY - 6 * IN) - shaftGround(c));
    A.phi6 = tiltFor(P.P6, (c, q) => (-2 * IN) - (c.head[1] - handsC(q.f, S)[1]));
  }
  if (Math.abs(A.eh) < 0.4 * IN && Math.abs(A.phi5) < 2 * RAD && Math.abs(A.phi6) < 2 * RAD) return null;
  const phi = new Array(n).fill(0);
  for (let k = P.P4; k <= P.P7; k++) {
    phi[k] = k <= P.P5 ? A.phi5 * ramp(k, P.P4, P.P5) : k <= P.P6 ? A.phi5 + (A.phi6 - A.phi5) * ((k - P.P5) / ((P.P6 - P.P5) || 1)) : A.phi6 * (1 - ramp(k, P.P6, P.P7));
  }
  A.phi = phi;
  A.ballY = ballY;
  return A;
}
function applyShallow(p, k, A, s) {
  const { X } = p;
  const dh = A.eh * A.wh[k] * s;
  if (dh) moveHands(p, X, [0, -dh, -0.3 * Math.abs(dh)]);
  if (A.phi[k] && p.c) turnClub(p, handsOnShaft(p, X.S), [1, 0, 0], A.phi[k] * s);
}
function readShallow(X, F, C, G, GC) {
  const { P, kA } = X, ballY = C[kA].head[1];
  const sp = (K) => (K[P.P5] ? (shaftGround(K[P.P5]) - ballY) / IN : NaN);
  const b = sp(C), a = sp(GC);
  const side = (v) => `${f1(v)} in ${v > 0 ? 'outside' : 'inside'}`;
  return { label: `Shaft line at P5: ${side(b)} → ${side(a)} the ball`, before: b, after: a, unit: 'in' };
}

export { NOT_SHOWN as IDEAL_NOT_SHOWN };
