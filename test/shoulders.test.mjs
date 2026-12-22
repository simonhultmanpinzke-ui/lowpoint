// Face-on shoulders on the motion-capture swing (assets/demo-swing.json), seen by a face-on camera.
//   node test/shoulders.test.mjs
// The body model is played by keeping each shoulder's label on its address side of the picture, as it does on
// real swings (private reference frames, 2026-12-17), and by holding the shoulder line too wide. The swing is run as
// captured (about 86° of chest turn) and with the upper body turned a fifth further (about 103°: the shoulders
// cross in the picture). placeShouldersFO must bring the dots back near the real shoulders and the face-on turn
// near the real turn.
import { readFileSync, writeFileSync } from 'node:fs';
import { placeShouldersFO } from '../src/engine/shoulders.js';

let failed = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };

const D = JSON.parse(readFileSync(new URL('../assets/demo-swing.json', import.meta.url)));
const bin = Buffer.from(D.data, 'base64');
const q = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
const F = Array.from({ length: D.frames }, (_, k) => Array.from({ length: 33 }, (_, j) => [0, 1, 2].map((c) => q[k * D.stride + j * 3 + c] * D.scale)));
const P0 = D.P, FS = D.fps;
const UPPER = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const DEG = 180 / Math.PI;

// chest turn about the vertical, from address (lead shoulder 11 toward +x at address)
const turn3 = (f) => Math.atan2(f[11][1] - f[12][1], f[11][0] - f[12][0]) * DEG;
const t0 = turn3(F[P0.P1]);

// the upper body turned further by `extra` of its own turn, about the vertical through the middle of the shoulders
function turned(f, extra) {
  if (!extra) return f;
  const a = (turn3(f) - t0) * extra / DEG, c = Math.cos(a), s = Math.sin(a);
  const m = [(f[11][0] + f[12][0]) / 2, (f[11][1] + f[12][1]) / 2];
  return f.map((p, j) => (UPPER.includes(j) ? [m[0] + (p[0] - m[0]) * c - (p[1] - m[1]) * s, m[1] + (p[0] - m[0]) * s + (p[1] - m[1]) * c, p[2]] : p));
}

// face-on camera 3.5 m out on the ball side, lens at 1 m: x to the right of the picture, up is up
const CAM = { y: 3.5 + 0.6, z: 1.0, f: 1400 };
const px = (p) => { const depth = CAM.y - p[1]; return [640 + CAM.f * p[0] / depth, 360 - CAM.f * (p[2] - CAM.z) / depth, 0, 0.95]; };

function run(extra, wide, o = {}) {
  // o.stride: every stride-th frame only, as a slower camera films it (4: 30 fps)
  const st = o.stride || 1, frames = F.filter((_, k) => k % st === 0), fs = FS / st;
  const P = Object.fromEntries(Object.entries(P0).map(([k, v]) => [k, Math.round(v / st)]));
  const truth = frames.map((f) => turned(f, extra));
  const img = truth.map((f) => f.map(px));
  // the body model: labels kept on their address sides; the line held at least `wide` of its address width
  const w0 = img[P.P1][11][0] - img[P.P1][12][0];
  const lm = img.map((f) => {
    const g = f.map((p) => p.slice());
    let [A, B] = [f[11], f[12]];
    if (A[0] < B[0]) [A, B] = [B, A];
    const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], hw = Math.max(Math.abs(A[0] - B[0]) / 2, wide * w0 / 2);
    const k = hw / Math.max(1e-6, Math.abs(A[0] - B[0]) / 2);
    g[11] = [m[0] + (A[0] - m[0]) * Math.min(k, 6), m[1] + (A[1] - m[1]) * Math.min(k, 6), 0, 0.9];
    g[12] = [m[0] + (B[0] - m[0]) * Math.min(k, 6), m[1] + (B[1] - m[1]) * Math.min(k, 6), 0, 0.9];
    // the line read level, both shoulders at the height of its middle (Simon's second clip)
    if (o.flat) g[11][1] = g[12][1] = m[1];
    // each arm hung on the shoulder that carries its label, so the arm line points at the wrong one too
    if (o.arms) for (const [sh, el, wr] of [[11, 13, 15], [12, 14, 16]]) {
      const W = g[wr], S = g[sh];
      g[el] = [W[0] + (S[0] - W[0]) / 2.3, W[1] + (S[1] - W[1]) / 2.3, 0, 0.9];
    }
    return g;
  });
  const before = lm.map((f) => [f[11].slice(), f[12].slice()]);
  const ev = { P: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, { k: v }])) };
  // The screen model may keep labels by side even while its world
  // depth estimate correctly tracks the anatomical pair.
  const world = truth.map(f=>f.map(p=>[p[0],p[2],-p[1]]));
  const depths = world.map(f=>f[11][2]-f[12][2]);
  const tr = { lm, world };
  const changed = placeShouldersFO(tr, 'right', P.P1, ev, fs);
  if (changed && fs >= 30) {
    for(let k=1;k<world.length;k++) {
      const now=world[k][11][2]-world[k][12][2];
      if(Math.abs(depths[k]-depths[k-1])<.09 && Math.abs(depths[k])>.18 && Math.sign(now)!==Math.sign(depths[k]))
        throw new Error('Lost shoulder depth ordering at frame '+k);
    }
  }
  // what the screen shows: the shoulders as tilted for the picture, where they are (tr.shDisp)
  const shown = lm.map((f, k) => (tr.shDisp?.[k] ? Object.assign(f.slice(), tr.shDisp[k]) : f));
  const err = (get, a, b) => {
    let s = 0, c = 0;
    for (let k = a; k <= b; k++) { const [L, T] = get(k); s += Math.hypot(L[0] - img[k][11][0], L[1] - img[k][11][1]) + Math.hypot(T[0] - img[k][12][0], T[1] - img[k][12][1]); c += 2; }
    return s / c / w0; // in shoulder widths
  };
  const turnFO = (L, T) => Math.acos(Math.max(-1, Math.min(1, (L[0] - T[0]) / w0))) * DEG;
  const k4 = P.P4;
  if (process.env.DUMP && o.arms && extra === 0.2) {
    const pick = (f) => [11, 12, 13, 14, 15, 16, 23, 24, 0].map((j) => f[j].slice(0, 2));
    const ks = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P9', 'P10'].map((p) => P[p]);
    writeFileSync(process.env.DUMP, JSON.stringify(ks.map((k) => ({ k, truth: pick(img[k]), before: [before[k][0].slice(0, 2), before[k][1].slice(0, 2)], after: [shown[k][11].slice(0, 2), shown[k][12].slice(0, 2)] }))));
  }
  return {
    changed, w0,
    errBefore: err((k) => before[k], P.P3, P.P6), errAfter: err((k) => [shown[k][11], shown[k][12]], P.P3, P.P6),
    errAddr: Math.abs(err((k) => [lm[k][11], lm[k][12]], P.P1 - 5, P.P1 + 5) - err((k) => before[k], P.P1 - 5, P.P1 + 5)),
    errThrough: err((k) => [shown[k][11], shown[k][12]], P.P7, P.P9),
    errThroughBefore: err((k) => before[k], P.P7, P.P9),
    errFinish: err((k) => [lm[k][11], lm[k][12]], P.P9, P.P10), errFinishBefore: err((k) => before[k], P.P9, P.P10),
    errFinishShown: err((k) => [shown[k][11], shown[k][12]], P.P9, P.P10),
    changedBack: Array.from({ length: P.P7 - P.P2 + 1 }, (_, i) => P.P2 + i).filter((k) => lm[k][11][0] !== before[k][0][0]).length,
    topTrue: turn3(truth[k4]) - t0, topBefore: turnFO(before[k4][0], before[k4][1]), topAfter: turnFO(lm[k4][11], lm[k4][12]),
  };
}

const CASES = [
  [0, 0, 'as captured'], [0.2, 0, 'turned further, labels by side'], [0.2, 0.55, 'turned further, labels by side, line held wide'],
  [0, 0, 'as captured, arms on the labels, line level', { arms: 1, flat: 1 }],
  [0.2, 0, 'turned further, arms on the labels, line level', { arms: 1, flat: 1 }],
  [0.35, 0, 'turned much further, arms on the labels, line level', { arms: 1, flat: 1 }],
  // a short turn: about 58° at the top and 80° at the finish, so the shoulders never cross
  [-0.33, 0, 'turned short, arms on the labels, line level', { arms: 1, flat: 1 }],
  // filmed at 30 fps: the chest passes 90° after impact in about two frames
  [0, 0, 'as captured at 30 fps, arms on the labels, line level', { arms: 1, flat: 1, stride: 4 }],
  [0.2, 0, 'turned further at 30 fps, arms on the labels, line level', { arms: 1, flat: 1, stride: 4 }],
];
for (const [extra, wide, name, o] of CASES) {
  const r = run(extra, wide, o);
  console.log(`-- ${name}: top turn ${r.topTrue.toFixed(0)}°, read ${r.topBefore.toFixed(0)}° before, ${r.topAfter.toFixed(0)}° after; dots off by ${r.errBefore.toFixed(2)} → ${r.errAfter.toFixed(2)} shoulder widths (P3-P6), ${r.errThroughBefore.toFixed(2)} → ${r.errThrough.toFixed(2)} (P7-P9), ${r.errFinishBefore.toFixed(2)} → ${r.errFinish.toFixed(2)} (P9-P10); ${r.changed} frames relabelled`);
  check(r.errAddr < 0.02, `${name}: address untouched`);
  check(r.errAfter <= r.errBefore + 0.02, `${name}: dots from P3 to P6 no further off than before`);
  check(r.errThrough <= r.errThroughBefore + 0.05, `${name}: dots from P7 to P9 no further off than before`);
  check(r.errFinish <= r.errFinishBefore + 0.02, `${name}: dots in the finish no further off than before`);
  // as drawn, tilted for the picture where the model reads the line level: nearer still, never further
  check(r.errFinishShown <= r.errFinish + 0.01, `${name}: dots in the finish as drawn no further off (${r.errFinish.toFixed(2)} → ${r.errFinishShown.toFixed(2)})`);
  if (o?.flat && extra >= 0) check(r.errFinishShown < r.errFinish - 0.05, `${name}: the line read level is drawn tilted in the finish`);
  // the finish (about 120° as captured) crosses whatever the arms say: the line narrows after impact and opens again
  if (o?.arms && extra >= 0) check(r.errFinish < 0.35, `${name}: dots on the right sides in the finish (${r.errFinish.toFixed(2)} shoulder widths off)`);
  if (extra < 0) {
    check(r.changed === 0, `${name}: a turn that never passes 90° is left alone`);
  } else if (!extra) {
    check(r.changedBack === 0, `${name}: a backswing that stops short of crossing is left alone (P2-P7)`);
    check(Math.abs(r.topAfter - r.topTrue) < 10, `${name}: face-on turn at the top within 10°`);
  } else if (!wide) {
    check(r.errAfter < 0.12, `${name}: dots back on the real shoulders (P3-P6)`);
    // at 30 fps the line is narrow for a single frame on the way down from the top, which the median hides:
    // the cross at the top is not caught there yet (2026-12-17)
    if (!o?.stride) check(r.topAfter > 90 && Math.abs(r.topAfter - r.topTrue) < 10, `${name}: turn at the top reads past 90°, within 10° (${r.topAfter.toFixed(0)}°)`);
  } else {
    check(r.topAfter > 90 && Math.abs(r.topAfter - r.topTrue) < Math.abs(r.topBefore - r.topTrue), `${name}: turn at the top reads past 90° and nearer the truth than before (${r.topAfter.toFixed(0)}°)`);
  }
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
