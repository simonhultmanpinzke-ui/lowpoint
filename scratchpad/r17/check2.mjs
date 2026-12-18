// Every fix on the motion-capture swing (some with a fault put in first): what it changes, and that the body holds together.
import { demoResult } from './mocap.mjs';
import { idealSwing } from '../../src/engine/ideal.js';
import { sides } from '../../src/engine/geometry.js';

const R0 = demoResult();
const S = sides('right');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => a.map((x) => x * s);
const P = Object.fromEntries(Object.entries(R0.P).map(([k, v]) => [k, v.k]));
const sm = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const ramp = (k, a, b) => sm((k - a) / (b - a));
function clone(R) { return { ...R, fused: { ...R.fused, frames: R.fused.frames.map((f) => f.map((p) => p.slice())) }, club3d: R.club3d.map((c) => ({ ...c, grip: c.grip.slice(), head: c.head.slice(), axis: c.axis.slice(), toe: c.toe.slice(), face: c.face.slice() })) }; }
function ik(Sp, W, a, b, hint) {
  const v = sub(W, Sp), d = Math.min(Math.max(Math.hypot(...v), 1e-6), a + b - 1e-7), u = mul(v, 1 / Math.hypot(...v));
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  let p = sub(hint, Sp); const pu = p[0] * u[0] + p[1] * u[1] + p[2] * u[2]; p = sub(p, mul(u, pu));
  return add(add(Sp, mul(u, x)), mul(p, h / (Math.hypot(...p) || 1)));
}
// faults to put in, each on a copy
const FAULTS = {
  'early-extension': (R) => R.fused.frames.forEach((f, k) => {
    const w = ramp(k, P.P4, P.P6) * (1 - ramp(k, P.P8, P.P10)), d = 0.11 * w;
    for (const [h, kn, an] of [[S.leadHip, S.leadKnee, S.leadAnk], [S.trailHip, S.trailKnee, S.trailAnk]]) {
      const a = dist(f[h], f[kn]), b = dist(f[kn], f[an]);
      f[h][1] += d; const K = ik(f[h], f[an], a, b, f[kn]); f[kn][0] = K[0]; f[kn][1] = K[1]; f[kn][2] = K[2];
    }
  }),
  'lead-arm-top': (R) => R.fused.frames.forEach((f, k) => {
    const w = ramp(k, P.P2, P.P4) * (1 - ramp(k, P.P5, P.P6));
    if (!w) return;
    const a = dist(f[S.leadSh], f[S.leadEl]), b = dist(f[S.leadEl], f[S.leadWr]);
    const v = sub(f[S.leadSh], f[S.leadWr]); const d = mul(v, 0.12 * w);
    for (const j of [15, 16, 17, 18, 19, 20, 21, 22]) { f[j][0] += d[0]; f[j][1] += d[1]; f[j][2] += d[2]; }
    const c = R.club3d[k]; c.grip = add(c.grip, d); c.head = add(c.head, d);
    for (const [s, e, wr] of [[S.leadSh, S.leadEl, S.leadWr], [S.trailSh, S.trailEl, S.trailWr]]) {
      const E = ik(f[s], f[wr], dist(R0.fused.frames[k][s], R0.fused.frames[k][e]), dist(R0.fused.frames[k][e], R0.fused.frames[k][wr]), f[e]); f[e][0] = E[0]; f[e][1] = E[1]; f[e][2] = E[2];
    }
  }),
};
const CASES = [
  ['sway', null], ['reverse-pivot', null], ['hang-back', null], ['early-extension', 'early-extension'], ['loses-posture', null], ['pelvis-impact', null],
  ['restricted-turn', null], ['lead-arm-top', 'lead-arm-top'], ['chicken-wing', null], ['casting', null], ['top-position', null], ['over-the-top', null], ['stuck-under', null],
  ['setup', null, { id: 'stanceRatio', v: 0.8, ref: { lo: 0.95, hi: 1.25, mean: 1.1 } }],
  ['setup', null, { id: 'spineDTL', v: 30, ref: { lo: 34, hi: 46, mean: 40 } }],
  ['setup', null, { id: 'armHang', v: 6, ref: { lo: 0, hi: 4.5, mean: 2 } }],
  ['setup', null, { id: 'ballPos', v: 40, ref: { lo: 47, hi: 63, mean: 55 } }],
  ['tempo', null],
];
for (const [id, fault, extra] of CASES) {
  const R = clone(R0);
  if (fault) FAULTS[fault](R);
  const I = idealSwing(R, [{ id, title: id, extra }]);
  const F = R.fused.frames, G = I?.frames;
  if (!G) { console.log(`${id}${extra ? '/' + extra.id : ''}: not shown (${I?.notShown?.[0]?.why})`); continue; }
  let bone = 0, feet = 0, grip = 0, clubL = 0, bad = 0, moved = 0, imp = 0;
  G.forEach((g, k) => {
    const f = F[k];
    for (const [a, b] of [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) bone = Math.max(bone, Math.abs(dist(g[a], g[b]) - dist(f[a], f[b])));
    for (const j of [27, 28, 29, 30, 31, 32]) feet = Math.max(feet, dist(g[j], f[j]));
    for (let j = 0; j < 33; j++) moved = Math.max(moved, dist(g[j], f[j]));
    const c = R.club3d[k], gc = I.club3d[k];
    grip = Math.max(grip, Math.abs(dist(mid(g[15], g[16]), gc.grip) - dist(mid(f[15], f[16]), c.grip)));
    clubL = Math.max(clubL, Math.abs(dist(gc.grip, gc.head) - dist(c.grip, c.head)));
    if (g.flat().some((x) => !Number.isFinite(x)) || gc.head[2] < -0.006) bad++;
  });
  imp = dist(I.club3d[P.P7].head, R.club3d[P.P7].head);
  const a = I.applied[0];
  console.log(`${id}${extra ? '/' + extra.id : ''}: ${a?.label || '(none)'}\n   bones ${(bone * 1000).toFixed(2)} mm · feet ${(feet * 1000).toFixed(1)} mm · grip ${(grip * 1000).toFixed(1)} mm · club length ${(clubL * 1000).toFixed(2)} mm · bad ${bad} · most moved ${(moved * 100).toFixed(1)} cm · clubhead at impact moved ${(imp * 1000).toFixed(1)} mm${I.ball ? ' · ball dx ' + (I.ball.dx * 100).toFixed(1) + ' cm' : ''}`);
}
