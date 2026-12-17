// Engine checks with synthetic ground truth (exact answers known) and the real down-the-line fixture.
// Run: node test/engine.test.mjs
import fs from 'node:fs';
import { fuse3D } from '../src/engine/geometry.js';
import { computeSwingMetrics } from '../src/engine/metrics.js';
import { computePuttMetrics, principalDir, faceAngle } from '../src/engine/putting.js';
import { detectSwingEvents, _ballLeavesSpot } from '../src/engine/events.js';
import { calibrateView, canonSeries } from '../src/engine/geometry.js';
import { smoothTrack, findWindow, gripToHands, wristsToGrip, repairPairSwaps, repairArms } from '../src/engine/track.js';
import { shaftGeometry, shaftProfile, solveShaft, buildClub, scenePlate, sceneCorrect, BIN, NB } from '../src/engine/clubsolve.js';
import { guessTimeScale } from '../src/engine/analysis.js';
import { smoothClub2D } from '../src/engine/smooth.js';
import { LM } from '../src/engine/landmarks.js';
import { anchorImpact } from '../src/engine/club3d.js';
import { followClubHead } from '../src/engine/headtrack.js';
import { pickFocus, diagnose } from '../src/engine/diagnose.js';
import { reshapeSwing, finishFrame, lowFrame, measure } from '../src/ui/reshape.js';
import { refFor, clubCategory } from '../src/data/reference.js';
import { scoreDiagnosis, credit, SCORE_MIN_CONF } from '../src/engine/score.js';
import { grade } from '../src/engine/diagnose.js';
import { measureBuild, buildShift, personalRef, BUILD_NORM } from '../src/engine/build.js';
import { ANTH } from '../src/engine/geometry.js';
import { idealSwing } from '../src/engine/ideal.js';
import { UNSCORED } from '../src/engine/score.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg); if (!cond) fails++; };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: got ${a?.toFixed?.(2)} expected ${b.toFixed(2)} ±${tol}`);
const DEG = 180 / Math.PI;

// ---------- synthetic golfer ----------
const rotZ = (p, c, th) => { const x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * Math.cos(th) - y * Math.sin(th), c[1] + x * Math.sin(th) + y * Math.cos(th), p[2]]; };
function rotAxis(p, c, k, th) { // Rodrigues about unit axis k through c
  const v = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const cs = Math.cos(th), sn = Math.sin(th), kd = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
  const kx = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return [0, 1, 2].map((i) => c[i] + v[i] * cs + kx[i] * sn + k[i] * kd * (1 - cs));
}
/** 33-landmark body in golf coords (right-handed golfer: lead = left = +X). */
function body({ pelvis = 0, thorax = 0, beta = 38, shift = 0, spineTiltDeg = 0, rockAxisTilt = null }) {
  const J = new Array(33).fill(null).map(() => [0, 0, 0]);
  const hipC = [shift, -0.05, 0.92];
  const b = beta / DEG;
  const spine = [0, Math.sin(b), Math.cos(b)];
  const shC = [hipC[0] + 0.5 * spine[0], hipC[1] + 0.5 * spine[1], hipC[2] + 0.5 * spine[2]];
  // feet / legs (static)
  J[LM.lank] = [0.2, 0, 0.08]; J[LM.rank] = [-0.2, 0, 0.08];
  J[LM.lheel] = [0.2, -0.05, 0.03]; J[LM.rheel] = [-0.2, -0.05, 0.03];
  J[LM.ltoe] = [0.22, 0.15, 0.02]; J[LM.rtoe] = [-0.22, 0.15, 0.02];
  J[LM.lknee] = [0.17, 0.12, 0.48]; J[LM.rknee] = [-0.17, 0.12, 0.48];
  J[LM.lhip] = rotZ([hipC[0] + 0.1, hipC[1], hipC[2]], hipC, pelvis / DEG);
  J[LM.rhip] = rotZ([hipC[0] - 0.1, hipC[1], hipC[2]], hipC, pelvis / DEG);
  const axis = rockAxisTilt == null ? spine : rockAxisTilt;
  const sh = (dx) => rotAxis([shC[0] + dx, shC[1], shC[2]], shC, axis, thorax / DEG);
  J[LM.lsh] = sh(0.19); J[LM.rsh] = sh(-0.19);
  const head = rotAxis([shC[0], shC[1] + 0.12, shC[2] + 0.2], shC, axis, thorax / DEG);
  J[LM.nose] = head; J[LM.lear] = [head[0] + 0.07, head[1] - 0.08, head[2]]; J[LM.rear] = [head[0] - 0.07, head[1] - 0.08, head[2]];
  for (const j of [1, 2, 3]) J[j] = [head[0] + 0.03, head[1], head[2] + 0.03];
  for (const j of [4, 5, 6]) J[j] = [head[0] - 0.03, head[1], head[2] + 0.03];
  J[9] = [head[0] + 0.02, head[1], head[2] - 0.05]; J[10] = [head[0] - 0.02, head[1], head[2] - 0.05];
  // arms hang from the shoulders to the hands in front
  const hands = [(J[LM.lsh][0] + J[LM.rsh][0]) / 2, (J[LM.lsh][1] + J[LM.rsh][1]) / 2 + 0.2, (J[LM.lsh][2] + J[LM.rsh][2]) / 2 - 0.55];
  for (const [s, e, w, d] of [[LM.lsh, LM.lel, LM.lwr, 0.02], [LM.rsh, LM.rel, LM.rwr, -0.02]]) {
    J[w] = [hands[0] + d, hands[1], hands[2]];
    J[e] = [(J[s][0] + J[w][0]) / 2, (J[s][1] + J[w][1]) / 2 + 0.03, (J[s][2] + J[w][2]) / 2];
  }
  for (const [w, list] of [[LM.lwr, [17, 19, 21]], [LM.rwr, [18, 20, 22]]]) for (const j of list) J[j] = [J[w][0], J[w][1] + 0.02, J[w][2] - 0.05];
  return J;
}
// views: face-on sees (X, Z); down-the-line sees (Y, Z). World (MediaPipe-like): x right, y down, z away from camera.
function views(frames3d) {
  const fo = { t: [], canon: [], world: [] }, dtl = { t: [], canon: [], world: [] };
  frames3d.forEach((J, k) => {
    fo.canon.push(J.map((p) => [p[0], p[2], 1]));
    dtl.canon.push(J.map((p) => [p[1], p[2], 1]));
    const hc = [(J[LM.lhip][0] + J[LM.rhip][0]) / 2, (J[LM.lhip][1] + J[LM.rhip][1]) / 2, (J[LM.lhip][2] + J[LM.rhip][2]) / 2];
    fo.world.push(J.map((p) => [p[0] - hc[0], -(p[2] - hc[2]), -(p[1] - hc[1])]));
    dtl.world.push(J.map((p) => [p[1] - hc[1], -(p[2] - hc[2]), p[0] - hc[0]]));
  });
  return { fo, dtl };
}

// ---------- 1. fusion + rotation metrics ----------
console.log('Synthetic swing: fusion and rotation');
{
  const n = 120, fs = 240;
  const T = Array.from({ length: n }, (_, k) => k / fs);
  // pelvis to 45° and thorax (about spine) to 95° at the top (k=70), unwind to -40 / -25 at impact (k=100)
  const prof = (k, top, imp) => (k <= 70 ? top * (1 - Math.cos(Math.PI * k / 70)) / 2 : top + (imp - top) * Math.min(1, (k - 70) / 30));
  const frames = T.map((_, k) => body({ pelvis: prof(k, 45, -40), thorax: prof(k, 95, -25), shift: k > 70 ? 0.1 * Math.min(1, (k - 70) / 30) : 0 }));
  const { fo, dtl } = views(frames);
  fo.t = T; dtl.t = T;
  const fused = fuse3D(fo, dtl, 0, { dFo: 1e6, dDtl: 1e6, camH: 1 });
  const maxErr = Math.max(...fused.frames.flatMap((f, k) => f.map((p, j) => Math.hypot(p[0] - frames[k][j][0], p[1] - frames[k][j][1], p[2] - frames[k][j][2]))));
  ok(maxErr < 1e-6, `two-view fusion reproduces 3D exactly (max error ${maxErr.toExponential(1)} m)`);
  const heading = (J, a, b) => Math.atan2(J[a][1] - J[b][1], J[a][0] - J[b][0]) * DEG;
  const P = {}; const at = { P1: 0, P2: 25, P3: 45, P4: 70, P5: 80, P6: 90, P7: 100, P8: 105, P9: 110, P10: 119 };
  for (const [k, v] of Object.entries(at)) P[k] = { k: v, t: T[v] };
  const ctx = { t: T, frames: fused.frames, mode: fused.mode, P, takeaway: { k: 1, t: T[1] }, fo: { ...fo, club: null }, dtl: { ...dtl, club: null }, club3: null, hand: 'right', club: '7i' };
  const m = computeSwingMetrics(ctx).metrics;
  near(m.pelvisRot.values.P4.v, 45, 0.01, 'pelvis turn at P4');
  near(m.pelvisRot.values.P7.v, -40, 0.01, 'pelvis turn at P7 (open)');
  near(m.thoraxRot.values.P4.v, heading(frames[70], LM.lsh, LM.rsh), 0.01, 'chest turn at P4 (heading of the shoulder line)');
  ok(m.thoraxRot.values.P4.v > 85 && m.thoraxRot.values.P4.v < 100, `chest turn of 95° about a 38° spine reads as a ${m.thoraxRot.values.P4.v.toFixed(1)}° heading`);
  near(m.pelvisSway.values.P7.v, 0.1 * 39.37, 0.01, 'pelvis sway at P7 (in)');
  near(m.thoraxBend.values.P1.v, 38, 0.5, 'forward bend at address');
  ok(m.shoulderTilt.values.P4.v > 20, `lead shoulder lower at the top (tilt ${m.shoulderTilt.values.P4.v.toFixed(1)}°)`);
  // a landmark carries how well it was seen as a fourth number: that must not bend an angle
  const seen = fused.frames.map((f) => f.map((q, j) => [q[0], q[1], q[2], j === LM.lwr ? 0.2 : j === LM.lel ? 0.95 : j === LM.lknee ? 0.3 : 0.7]));
  const m2 = computeSwingMetrics({ ...ctx, frames: seen }).metrics;
  const bend3 = (f, a, b, c) => { const u = [0, 1, 2].map((i) => f[a][i] - f[b][i]), v = [0, 1, 2].map((i) => f[c][i] - f[b][i]); return 180 - Math.acos((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / Math.hypot(...u) / Math.hypot(...v)) * DEG; };
  near(m2.leadElbow.values.P4.v, bend3(frames[70], LM.lsh, LM.lel, LM.lwr), 0.01, 'lead elbow bend is the same however well the wrist was seen');
  near(m2.leadKnee.values.P1.v, bend3(frames[0], LM.lhip, LM.lknee, LM.lank), 0.01, 'lead knee flex is the same however well the knee was seen');
}

console.log('The low point face on: read off the clubhead arc, and sure enough to show in slow motion');
{
  // a still body; the clubhead on a circle of 1.5 m radius through the bottom of the swing at 40 m/s,
  // bottoming out 3 in ahead of the ball (the head at address), seen well in every frame
  const lowAt = (fs, conf = 0.9) => {
    const n = Math.round(1.2 * fs), k7 = Math.round(fs);
    const T = Array.from({ length: n }, (_, k) => k / fs);
    const frames = T.map(() => body({ pelvis: 0, thorax: 0, shift: 0 }));
    const { fo, dtl } = views(frames);
    fo.t = T; dtl.t = T;
    const fused = fuse3D(fo, dtl, 0, { dFo: 1e6, dDtl: 1e6, camH: 1 });
    const R = 1.5, xb = 0.1, lp = 3 * 0.0254, v = 40, phi0 = Math.asin(-lp / R);
    const club = T.map((_, k) => {
      const phi = Math.max(-1.4, Math.min(1.4, phi0 + (((k - k7) / fs) * v) / R));
      const head = k < k7 - Math.round(0.5 * fs) ? [xb, 0.01 + R - R * Math.cos(phi0)] : [xb + lp + R * Math.sin(phi), 0.01 + R - R * Math.cos(phi)];
      return { grip: [head[0] - 0.3, head[1] + 0.9], head, conf };
    });
    const at = { P1: 0, P2: 0.3, P3: 0.45, P4: 0.7, P5: 0.8, P6: 0.9 };
    const P = Object.fromEntries(Object.entries(at).map(([id, s]) => [id, { k: Math.round(s * fs), t: T[Math.round(s * fs)] }]));
    for (const [id, k] of [['P7', k7], ['P8', k7 + Math.round(0.04 * fs)], ['P9', k7 + Math.round(0.08 * fs)], ['P10', n - 1]]) P[id] = { k, t: T[k] };
    const ctx = { t: T, frames: fused.frames, mode: fused.mode, P, takeaway: { k: 1, t: T[1] }, fo: { ...fo, club }, dtl: { ...dtl, club: null }, club3: null, hand: 'right', club: 'driver' };
    return computeSwingMetrics(ctx).metrics.lowPoint?.values?.P7;
  };
  const slow = lowAt(240), real = lowAt(30);
  ok(slow && Math.abs(slow.v - 3) < 0.5, `240 fps: low point ${slow?.v.toFixed(2)} in ahead of the ball (3 in)`);
  ok(slow && slow.conf >= SCORE_MIN_CONF, `240 fps, head seen well: sure enough to draw and score (${slow?.conf.toFixed(2)})`);
  ok(real && real.conf < SCORE_MIN_CONF, `30 fps: shown as an estimate only, the head is a smear there (${real?.conf.toFixed(2)})`);
}

// ---------- 2. putting: shoulder plane (tilt back, turn through) ----------
console.log('Synthetic putt: shoulder plane');
function puttCase(backAxis, fwdAxis, label, expect) {
  const n = 160, fs = 240, beta = 40;
  const T = Array.from({ length: n }, (_, k) => (k - 100) / fs);
  // rock angle: 0 at address (k<20), back to 9° at k=80, through impact k=100, to -11° at k=140
  const ang = (k) => (k < 20 ? 0 : k <= 80 ? 9 * (1 - Math.cos(Math.PI * (k - 20) / 60)) / 2 : 9 - 20 * Math.min(1, (k - 80) / 60) * (1 - 0.0 * (k - 80)));
  const b = beta / DEG;
  const axisFor = (dev) => { // rotate the spine axis about X by dev (deg): + steeper plane (more tilt)
    const a = b - dev / DEG; // axis leaning more toward horizontal makes the motion more vertical
    return [0, Math.sin(b + dev / DEG), Math.cos(b + dev / DEG)];
  };
  const frames = T.map((_, k) => body({ beta, thorax: ang(k), rockAxisTilt: axisFor(k <= 80 ? backAxis : fwdAxis) }));
  const { fo, dtl } = views(frames);
  fo.t = T; dtl.t = T;
  const ph = { address: { k: 10, t: T[10] }, start: { k: 20, t: T[20] }, top: { k: 80, t: T[80] }, impact: { k: 100, t: T[100] }, finish: { k: 140, t: T[140] } };
  const V = { dtl: { view: 'dtl', t: T, canon: dtl.canon, club: null, phases: ph }, fo: { view: 'fo', t: T, canon: fo.canon, club: null, phases: ph } };
  const r = computePuttMetrics(V, null, 'right', { heightM: 1.8 });
  const M = r.metrics;
  const back = M.shoulderPlaneBack?.values.stroke.v, fwd = M.shoulderPlaneFwd?.values.stroke.v;
  console.log(`    ${label}: back ${back?.toFixed(1)}°, through ${fwd?.toFixed(1)}°, spine ${M.spineAngle?.values.address.v.toFixed(1)}°`);
  expect(back, fwd);
}
puttCase(0, 0, 'pure rock', (b, f) => { near(b, 0, 1.5, 'pure rock: backstroke plane'); near(f, 0, 1.5, 'pure rock: forward plane'); });
puttCase(15, -15, 'tilt back, turn through', (b, f) => { ok(b > 8, 'backstroke reads steeper (tilt)'); ok(f < -8, 'forward stroke reads flatter (turn)'); });
puttCase(-15, 15, 'turn back, tilt through', (b, f) => { ok(b < -8, 'backstroke reads flatter'); ok(f > 8, 'forward stroke reads steeper'); });

console.log('Helpers');
{
  const pd = principalDir([[0, 0], [1, 1], [2, 2.01], [3, 3]]);
  near(Math.atan2(pd.u[1], pd.u[0]) * DEG % 180, 45, 0.5, 'principal direction');
  near(faceAngle([0, -0.05], [0, 0.05]), 0, 1e-9, 'square face');
  near(faceAngle([0, -0.05], [-0.0017, 0.05]), 0.97, 0.05, 'toe back = open, positive');
}

// ---------- 3. real down-the-line clip (GolfDB sample, 30 fps real time) ----------
// the pose fixture is private (kept out of the repository); without it these sections are skipped
const HAS_FX = fs.existsSync(new URL('./fixtures/dtl_sample_pose.json', import.meta.url));
console.log('Down-the-line fixture' + (HAS_FX ? '' : ' (skipped: fixture not present)'));
if (HAS_FX) {
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/dtl_sample_pose.json', import.meta.url)));
  const W = fx.w, H = fx.h, fps = fx.fps;
  const tr = { view: 'dtl', W, H, lm: fx.frames.map((f) => f.lm.map((p) => [p[0] * W, p[1] * H, p[2], p[3]])), world: fx.frames.map((f) => f.w), club: null, idx: fx.frames.map((_, i) => i) };
  smoothTrack(tr, fps, 'swing');
  const cal = calibrateView(tr, 5, { hand: 'right', heightM: 1.8 });
  ok(cal.dir !== 0 && cal.s > 50, `calibration: dir ${cal.dir}, ${cal.s.toFixed(0)} px/m`);
  const canon = canonSeries(tr, cal);
  const t = fx.frames.map((_, i) => i / fps);
  const s = { t, p: (k, j) => [NaN, canon[k][j][0], canon[k][j][1], canon[k][j][2]], club: () => null };
  const ev = detectSwingEvents(s, 'right', 5);
  console.log('    positions:', Object.entries(ev.P).map(([k, v]) => `${k}@${v.k}${v.estimated ? '*' : ''}`).join(' '), ' takeaway@' + ev.takeaway.k);
  const order = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].map((P) => ev.P[P].k);
  ok(order.every((k, i) => i === 0 || k >= order[i - 1]), 'positions are in order');
  const fused = fuse3D(null, { t, canon, world: tr.world }, 0);
  const ctx = { t, frames: fused.frames, mode: fused.mode, P: ev.P, takeaway: ev.takeaway, fo: null, dtl: { t, canon, club: null }, club3: null, hand: 'right', club: 'driver' };
  const r = computeSwingMetrics(ctx);
  const show = ['pelvisRot', 'thoraxRot', 'spineDTL', 'pelvisThrust', 'headLift', 'leadElbow', 'tempoRatio', 'handPathP5'];
  for (const id of show) {
    const m = r.metrics[id]; if (!m) { console.log('    (no ' + id + ')'); continue; }
    console.log(`    ${m.label}: ` + Object.entries(m.values).map(([P, x]) => `${P} ${x.v.toFixed(1)}`).join(', '));
  }
  ok(Object.keys(r.metrics).length > 15, `${Object.keys(r.metrics).length} metrics computed from one view`);
}

// ---------- finding address in the whole clip ----------
console.log('\nAddress in the clip');
{
  // the real clip: address must come before the backswing (club parallel is frame 88, the top 115)
  if (HAS_FX) {
    const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/dtl_sample_pose.json', import.meta.url)));
    const wReal = findWindow(fx.frames.map((f, i) => ({ i, lm: f.lm, energy: 0 })), 'dtl');
    ok(wReal.address < 88 && wReal.end > 141, `sample clip: address at frame ${wReal.address}, before club parallel (88); motion to ${wReal.end}`);
  }
  // synthetic swings: hips still, hands on an arc round the shoulders, a stop at the top of `pause` s,
  // filmed in real time or as an iPhone slow-motion export (real speed, then `rate` times slower)
  const swing = ({ fileFps = 30, slow = null, addrReal = 0.6, pause = 0.08 }) => {
    let sd = 5; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5);
    const tTake = addrReal, tTop = tTake + 0.9, tTop2 = tTop + pause, tImp = tTop2 + 0.3, tFin = tImp + 0.5, tEnd = tFin + 0.7;
    const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));
    const phi = (t) => (t < tTake ? 0 : t < tTop ? 160 * ease((t - tTake) / 0.9) : t < tTop2 ? 160
      : t < tImp ? 160 * (1 - ((t - tTop2) / 0.3) ** 2) : t < tFin ? -170 * Math.sin((Math.PI / 2) * ((t - tImp) / 0.5)) : -170);
    const realAt = (f) => {
      if (!slow || f <= slow.from) return f;
      const len = (slow.to - slow.from) * slow.rate;
      return f <= slow.from + len ? slow.from + (f - slow.from) / slow.rate : slow.to + (f - slow.from - len);
    };
    const N = Math.floor((slow ? tEnd + (slow.to - slow.from) * (slow.rate - 1) : tEnd) * fileFps);
    const stride = Math.max(Math.max(1, Math.round(fileFps / 30)), Math.ceil(N / 260));
    const samples = [];
    for (let i = 0; i < N; i += stride) {
      const t = realAt(i / fileFps), a = (phi(t) * Math.PI) / 180;
      const lm = Array.from({ length: 33 }, () => [0.5, 0.5, 0, 0.99]);
      const set = (j, x, y) => { lm[j] = [x + 0.002 * rnd(), y + 0.002 * rnd(), 0, 0.99]; };
      set(11, 0.46, 0.35); set(12, 0.54, 0.35); set(23, 0.47, 0.55); set(24, 0.53, 0.55);
      const hx = 0.5 + 0.3 * Math.sin(a), hy = 0.35 + 0.3 * Math.cos(a);
      set(15, hx, hy); set(16, hx + 0.01, hy);
      samples.push({ i, lm, energy: 0, t });
    }
    const w = findWindow(samples, 'dtl');
    return { at: samples.find((x) => x.i === w.address).t, tTake };
  };
  for (const [name, o] of [
    ['240 fps, a short stop at the top', { fileFps: 240 }],
    ['30 fps, no stop at the top', { fileFps: 30, pause: 0 }],
    ['clip that starts at address', { fileFps: 240, addrReal: 0.15 }],
    ['iPhone slow motion export', { slow: { from: 1.0, to: 2.6, rate: 8 } }],
    ['iPhone slow motion export that starts at address', { addrReal: 0.2, slow: { from: 0.5, to: 2.0, rate: 8 } }],
    ['iPhone slow motion, long stop at the top', { pause: 0.2, slow: { from: 1.0, to: 2.6, rate: 8 } }],
  ]) {
    const { at, tTake } = swing(o);
    ok(at <= tTake + 0.05, `${name}: address found at ${at.toFixed(2)} s, takeaway at ${tTake.toFixed(2)} s`);
  }
}

// ---------- impact from the ball's spot ----------
{
  console.log('\nball spot');
  const N = 289, n = 120, imp = 80;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const base = Array.from({ length: N }, (_, i) => 90 + 20 * Math.sin(i * 1.7));
  const ball = new Set([140, 141, 142, 157, 158, 159, 123, 124, 125]);
  const make = (k, { clubAt = imp - 1 } = {}) => {
    const p = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let v = base[i] + 4 * rnd();
      if (ball.has(i) && k < clubAt + 2) v = 220 + 3 * rnd();
      if (k >= clubAt && k <= clubAt + 1 && i % 7 === 0) v = 30; // the head and shaft cross the patch
      if (k < 10 && i % 5 === 0) v = 40; // the head at address
      p[i] = v;
    }
    return p;
  };
  const t = Array.from({ length: n }, (_, k) => k / 60);
  const spots = Array.from({ length: n }, (_, k) => make(k));
  const k = _ballLeavesSpot({ t, spot: (j) => spots[j] }, 12, 50, 74, 95, 60);
  near(k, imp, 1, 'impact frame from the ball leaving its spot');
  const still = Array.from({ length: n }, (_, j) => make(j, { clubAt: 1e9 }));
  ok(_ballLeavesSpot({ t, spot: (j) => still[j] }, 12, 50, 74, 95, 60) === -1, 'no impact claimed when the spot never changes');
  // at 30 fps the head passes between two frames: the ball, three samples of the patch, is simply gone,
  // too few for the whole patch to change; the ball's own samples still give the frame
  const small = new Set([140, 141, 157]);
  const gone = Array.from({ length: n }, (_, k) => {
    const p = new Float32Array(N);
    for (let i = 0; i < N; i++) p[i] = small.has(i) && k < imp ? 220 + 3 * rnd() : base[i] + 4 * rnd();
    return p;
  });
  near(_ballLeavesSpot({ t, spot: (j) => gone[j] }, 12, 50, 74, 95, 60), imp, 0, 'a small ball gone between frames: impact on the first frame without it');
}

{
  console.log('\nshaft end on to the camera');
  // down the line after impact the shaft points straight down the target line: it shrinks into the hands
  // and comes out on the other side. Seen at 45 degrees, hidden for ten frames, seen again at 225
  const n = 60, NBn = 360 / BIN;
  const prof = Array.from({ length: n }, () => ({ hands: [200, 200], off: new Float32Array(NBn), ext: new Float32Array(NBn).fill(NaN) }));
  const theta = Array.from({ length: n }, (_, k) => (k < 25 ? 45 : k < 35 ? 45 + (k - 24) * 2 : 225));
  const q = theta.map((_, k) => (k >= 25 && k < 35 ? 0 : 1));
  const sol = { theta, q, bin: theta.map((t) => Math.round((((t % 360) + 360) % 360) / BIN) % NBn) };
  const club = buildClub(prof, sol, { L0: 100, sH: 10, fs: 240, mode: 'swing', hands: () => [200, 200], view: 'dtl', seedK: 5, theta0: 45 });
  ok(club[30].len < 0.2 && club[30].flip, `half way through, the shaft is a stub in the hands (${club[30].len.toFixed(2)} of its length)`);
  ok(club[20].len > 0.9 && club[45].len > 0.9, 'either side it is full length');
  const disp = smoothClub2D(club, 240, { anchors: [5] });
  const ang = (k) => (Math.atan2(disp[k].head[1] - disp[k].grip[1], disp[k].head[0] - disp[k].grip[0]) * 180 / Math.PI + 360) % 360;
  ok(Math.abs(ang(37) - 225) < 3 && Math.abs(ang(22) - 45) < 3, `drawn, it is not swept round at full length (${ang(22).toFixed(0)}° before, ${ang(37).toFixed(0)}° after)`);
}

{
  console.log('\nface on, the top of the grip sits at the hand dots');
  // a right-handed golfer (lead wrist 15, trail 16) coming down: the shaft's direction and length are
  // right, but the line was carried 9 px to one side and the grip end left 14 px short of the hands
  const L0 = 250, n = 40, S = { leadWr: 15, trailWr: 16 };
  const lm = [], club = [];
  for (let k = 0; k < n; k++) {
    const th = ((-60 + k * 4) * Math.PI) / 180, u = [Math.cos(th), Math.sin(th)], nn = [-u[1], u[0]];
    const mid = [300 - k * 3, 400 + k * 5];
    const lead = [mid[0] - u[0] * 8, mid[1] - u[1] * 8], trail = [mid[0] + u[0] * 8, mid[1] + u[1] * 8];
    const f = new Array(33).fill(null).map(() => [0, 0, 0, 1]);
    f[15] = [...lead, 0, 0.9]; f[16] = [...trail, 0, 0.9];
    lm.push(f);
    const top = [lead[0] - u[0] * 6, lead[1] - u[1] * 6]; // the true top of the grip, 6 px past the lead wrist
    const off = k === 0 ? 0 : 9, short = k === 0 ? 0 : 14; // the marked frame is right
    const g = [top[0] + nn[0] * off + u[0] * short, top[1] + nn[1] * off + u[1] * short];
    club.push({ grip: g, head: [g[0] + u[0] * 200, g[1] + u[1] * 200], hands: [mid[0] + nn[0] * off, mid[1] + nn[1] * off], conf: k > 20 ? 0.05 : 0.9 });
    if (k === 0) club[0].truth = top;
  }
  const truthTop = (k) => { const f = lm[k], c = club[k], d = [c.head[0] - c.grip[0], c.head[1] - c.grip[1]], L = Math.hypot(...d); return [f[15][0] - d[0] / L * 6, f[15][1] - d[1] / L * 6]; };
  const placed = gripToHands(lm, club, S, L0, { seedK: 0, grip0: club[0].truth });
  ok(placed === n, `every frame placed (${placed})`);
  const err = club.map((c, k) => { const t = truthTop(k); return Math.hypot(c.grip[0] - t[0], c.grip[1] - t[1]); });
  const faint = err.slice(21), seen = err.slice(1, 21);
  ok(Math.max(...faint) < 2.1, `where the shaft was a blur the grip top is at the dots (worst ${Math.max(...faint).toFixed(1)} px, was 16.6)`);
  ok(Math.max(...seen) < 7, `where it was plainly seen it stays within a few px of them (worst ${Math.max(...seen).toFixed(1)} px)`);
  const len = club.map((c) => Math.hypot(c.head[0] - c.grip[0], c.head[1] - c.grip[1]));
  ok(len.every((v) => Math.abs(v - 200) < 1e-6), 'the shaft keeps its length on screen');
  // a lost trail wrist (dropped on the hip) is left out
  const lm2 = lm.map((f) => f.map((p) => p.slice()));
  lm2[30][16] = [lm2[30][16][0] + 120, lm2[30][16][1] + 90, 0, 0.1];
  const club2 = club.map((c) => ({ ...c }));
  gripToHands(lm2, club2, S, L0, { seedK: 0, grip0: club[0].truth });
  ok(Math.hypot(club2[30].grip[0] - club[30].grip[0], club2[30].grip[1] - club[30].grip[1]) < 6, 'a wrist the body model lost does not pull the club off the other hand');
  // drawn, the grip top stays on the dots too
  const disp = smoothClub2D(club, 60, { anchors: [0] });
  const dErr = disp.map((d, k) => Math.hypot(d.grip[0] - club[k].grip[0], d.grip[1] - club[k].grip[1]));
  ok(Math.max(...dErr.slice(2, -2)) < 2, `the drawn club keeps it (worst ${Math.max(...dErr.slice(2, -2)).toFixed(1)} px)`);
}

{
  console.log('\na lost wrist is not snapped to the shaft for one frame');
  // the trail wrist is dropped 60 px off the hands for twenty frames; the shaft shows plainly in one of them
  const L0 = 250, n = 40, S = { leadWr: 15, trailWr: 16 };
  const lm = [], club = [];
  for (let k = 0; k < n; k++) {
    const f = new Array(33).fill(null).map(() => [0, 0, 0, 1]);
    const hx = 300 - k * 2, hy = 400 + k * 3;
    f[15] = [hx - 6, hy - 6, 0, 0.9];
    f[16] = k >= 10 && k < 30 ? [hx + 60, hy + 20, 0, 0.2] : [hx + 6, hy + 6, 0, 0.9];
    lm.push(f);
    const seen = k < 10 || k >= 30 || k === 20;
    club.push({ grip: [hx - 10, hy - 10], head: [hx + 140, hy + 140], hands: [hx, hy], conf: seen ? 0.9 : 0.05 });
  }
  wristsToGrip(lm, club, S, L0, 60);
  const step = [];
  for (let k = 11; k < 30; k++) step.push(Math.hypot(lm[k][16][0] - lm[k - 1][16][0], lm[k][16][1] - lm[k - 1][16][1]));
  ok(Math.max(...step) < 30, `the trail dot moves onto the shaft and off it over a few frames, not in one (largest step ${Math.max(...step).toFixed(0)} px, was 57)`);
  ok(Math.hypot(lm[20][16][0] - (300 - 40 + 6), lm[20][16][1] - (400 + 60 + 6)) < 12, 'in the frame the shaft shows, the dot is on the grip');
}

{
  console.log('\nshaft at the top, down the line');
  // across the line at the top the shaft points at the target: on screen it is short, lies back toward
  // the shoulders and along the lead forearm, and shows only in every other frame. Beside the still
  // hands a longer line (the brim of the cap) stands out more than the shaft does
  const n = 96, fs = 240, L0 = 100, NBn = 360 / BIN, hands = [200, 200];
  const lerp = (a, b, u) => a + (b - a) * Math.max(0, Math.min(1, u));
  const armA = (k) => (k < 10 ? 100 : k < 30 ? lerp(100, 224, (k - 10) / 20) : k < 66 ? 224 : lerp(224, 100, (k - 66) / 20));
  const truth = (k) => (k < 10 ? 44 : k < 30 ? lerp(44, 250, (k - 10) / 20) : k < 42 ? lerp(250, 388, (k - 30) / 12)
    : k < 54 ? 388 : k < 66 ? lerp(388, 250, (k - 54) / 12) : lerp(250, 44, (k - 66) / 20));
  const top = (k) => k >= 34 && k <= 62;
  let sd = 5;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const binOf = (t) => Math.round((((t % 360) + 360) % 360) / BIN) % NBn;
  const prof = Array.from({ length: n }, (_, k) => {
    const sc = Float32Array.from({ length: NBn }, () => 1 + 2 * rnd()), ext = new Float32Array(NBn).fill(NaN), off = new Float32Array(NBn);
    const b = binOf(truth(k)), clear = !top(k) || k % 2 === 0;
    for (const d of [-1, 0, 1]) sc[(b + d + NBn) % NBn] = clear ? (d ? 12 : 20) : 3;
    if (top(k)) ext[b] = 26;
    if (k >= 40 && k <= 60) { const c = binOf(0); sc[c] = 16; off[c] = 13; ext[c] = 45; }
    return { hands, sc, ext, off };
  });
  const at = (a, r) => [hands[0] + r * Math.cos((a * Math.PI) / 180), hands[1] + r * Math.sin((a * Math.PI) / 180)];
  const arms = (k) => ({
    swing: [at(armA(k) + 180, 60), hands], leadFore: [at(armA(k) - 174, 25), hands], trailFore: [at(armA(k) - 170, 25), hands],
    leadArm: [at(armA(k) + 188, 50), hands],
  });
  const sol = solveShaft(prof, { theta0: 44, seedK: 5, kImp: 86, impTol: 35, fs, view: 'dtl', L0, arms });
  const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  let worst = 0;
  for (let k = 44; k <= 54; k++) worst = Math.max(worst, Math.abs(wrap(sol.theta[k] - 388)));
  ok(worst < 8, `across the line at the top the short shaft is followed (worst ${worst.toFixed(1)}° off)`);
  ok([...Array(21)].every((_, i) => sol.bin[40 + i] !== binOf(0)), 'the longer line beside the still hands is not taken for the shaft');
  near(wrap(sol.theta[86] - 44), 0, 6, 'and at impact the shaft is back where it was at address');
  // its length on screen: a frame where the line runs on past the head does not stretch the club
  const prof2 = Array.from({ length: 40 }, (_, k) => {
    const ext = new Float32Array(NBn).fill(NaN);
    ext[binOf(30)] = k === 20 || k === 21 ? 110 : 26;
    return { hands, off: new Float32Array(NBn), ext };
  });
  const sol2 = { theta: Array(40).fill(30), q: Array(40).fill(1), bin: Array(40).fill(binOf(30)) };
  const club2 = buildClub(prof2, sol2, { L0, sH: 4, fs, mode: 'swing', hands: () => hands, view: 'dtl', seedK: -1, theta0: 30 });
  ok(club2[20].len < 0.35, `a line that runs on past the head in two frames does not stretch the club (${club2[20].len.toFixed(2)} of its length)`);
}

{
  console.log('\nclub marked at the top');
  // down the line the shaft at the top shows nothing at all for a tenth of a second, and a crisp longer
  // line (a cap brim) sits beside the still hands. Marked at the top, the club follows the mark there
  const n = 96, fs = 240, L0 = 100, NBn = 360 / BIN, hands = [200, 200];
  const lerp = (a, b, u) => a + (b - a) * Math.max(0, Math.min(1, u));
  const armA = (k) => (k < 10 ? 100 : k < 30 ? lerp(100, 224, (k - 10) / 20) : k < 66 ? 224 : lerp(224, 100, (k - 66) / 20));
  const truth = (k) => (k < 10 ? 44 : k < 30 ? lerp(44, 250, (k - 10) / 20) : k < 42 ? lerp(250, 388, (k - 30) / 12)
    : k < 54 ? 388 : k < 66 ? lerp(388, 250, (k - 54) / 12) : lerp(250, 44, (k - 66) / 20));
  let sd = 11;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const binOf = (t) => Math.round((((t % 360) + 360) % 360) / BIN) % NBn;
  const blind = (k) => k >= 38 && k <= 58;
  const prof = Array.from({ length: n }, (_, k) => {
    const sc = Float32Array.from({ length: NBn }, () => 1 + 2 * rnd()), ext = new Float32Array(NBn).fill(NaN), off = new Float32Array(NBn);
    if (!blind(k)) { const b = binOf(truth(k)); for (const d of [-1, 0, 1]) sc[(b + d + NBn) % NBn] = d ? 12 : 20; }
    if (k >= 36 && k <= 60) { const c = binOf(0); sc[c] = 16; off[c] = 4; ext[c] = 45; }
    return { hands, sc, ext, off };
  });
  const at = (a, r) => [hands[0] + r * Math.cos((a * Math.PI) / 180), hands[1] + r * Math.sin((a * Math.PI) / 180)];
  const arms = (k) => ({
    swing: [at(armA(k) + 180, 60), hands], leadFore: [at(armA(k) - 174, 25), hands], trailFore: [at(armA(k) - 170, 25), hands],
    leadArm: [at(armA(k) + 188, 50), hands],
  });
  const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  const base = { theta0: 44, seedK: 5, kImp: 86, impTol: 35, fs, view: 'dtl', L0, arms };
  const worstAt = (sol) => { let w = 0; for (let k = 44; k <= 52; k++) w = Math.max(w, Math.abs(wrap(sol.theta[k] - 388))); return w; };
  const solNo = solveShaft(prof, base);
  const pin = { k: 48, theta: 28, len: 0.3 };
  const sol = solveShaft(prof, { ...base, pin });
  ok(worstAt(sol) < 10 && worstAt(sol) <= worstAt(solNo), `with the mark the club follows it at the top (worst ${worstAt(sol).toFixed(1)}° off; ${worstAt(solNo).toFixed(1)}° without)`);
  near(wrap(sol.theta[48] - 28), 0, 0.5, 'the marked frame is the mark');
  near(wrap(sol.theta[86] - 44), 0, 6, 'impact is still back at the address angle');
  const club = buildClub(prof, sol, { L0, sH: 4, fs, mode: 'swing', hands: () => hands, view: 'dtl', seedK: 5, theta0: 44, kImp: 86, pin });
  near(club[48].len, 0.3, 0.02, 'the club at the marked top is as long as marked');
  ok(Math.abs(club[47].len - 0.3) < 0.1 && Math.abs(club[49].len - 0.3) < 0.1, `and its neighbours ease to it (${club[47].len.toFixed(2)}, ${club[49].len.toFixed(2)})`);
}

{
  console.log('\nshaft side on after impact, down the line');
  // in the follow-through the shaft lies side on against the sky: a line far crisper than the faint one at
  // address, so its evidence is at the cap for a few degrees either side of it, while the arms turn on past
  // it. Drawn from the edge of that plateau the club is a few degrees off and, over its length, misses its
  // own far end, so it is drawn short
  const n = 100, fs = 480, L0 = 100, NBn = 360 / BIN, T = 228, K = 60;
  const binOf = (t) => Math.round((((t % 360) + 360) % 360) / BIN) % NBn;
  const b = binOf(T), wb = (i) => (i + NBn) % NBn;
  const handsAt = (k) => [260 - 1.5 * k, 260 - 1.5 * k];
  let sd = 9;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const prof = Array.from({ length: n }, (_, k) => {
    const sc = Float32Array.from({ length: NBn }, () => 1 + 2 * rnd()), ext = new Float32Array(NBn).fill(30), off = new Float32Array(NBn);
    // faint and still turning on its way in, then crisp and holding still as the arms turn on past it
    const bt = binOf(T - 8 + (8 * Math.min(k, K)) / K);
    if (k < K) { sc[bt] = 20; sc[wb(bt + 1)] = sc[wb(bt - 1)] = 12; } else {
      sc[b] = 100; ext[b] = 100;
      for (const d of [1, 2]) { sc[wb(b + d)] = sc[wb(b - d)] = d === 1 ? 60 : 40; ext[wb(b + d)] = ext[wb(b - d)] = d === 1 ? 45 : 30; }
    }
    return { hands: handsAt(k), sc, ext, off };
  });
  const at = (p, a, r) => [p[0] + r * Math.cos((a * Math.PI) / 180), p[1] + r * Math.sin((a * Math.PI) / 180)];
  const A = (k) => 200 + 3.5 * Math.max(-20, Math.min(20, k - K));
  const arms = (k) => {
    const h = handsAt(k);
    return { swing: [at(h, A(k) + 180, 60), h], leadFore: [at(h, 48, 25), h], trailFore: [at(h, 60, 25), h], leadArm: [at(h, 45, 50), h] };
  };
  const sol = solveShaft(prof, { theta0: T - 8, seedK: 1, kImp: -1, fs, view: 'dtl', L0, arms });
  let worst = 0;
  for (let k = K + 4; k < n - 4; k++) worst = Math.max(worst, Math.abs(sol.theta[k] - T));
  ok(worst < 1.5, `the shaft is drawn on its strongest line, not the edge of the plateau (worst ${worst.toFixed(1)}° off)`);
  const club = buildClub(prof, sol, { L0, sH: 4, fs, mode: 'swing', hands: handsAt, view: 'dtl', seedK: 1, theta0: T - 8 });
  let shortest = Infinity;
  for (let k = K + 8; k < n - 8; k++) shortest = Math.min(shortest, club[k].len);
  ok(shortest > 0.9, `and as long as the line runs (shortest ${shortest.toFixed(2)} of the club)`);
}

{
  console.log('\nclub shaft solve');
  // a shaft that swings a full loop round the hands (as down the line shows it), a scene with a
  // horizon and a pole that the hands pass, and four frames of blur where the shaft cannot be seen
  const W = 220, H = 240, L0 = 100, n = 110;
  let sd = 11;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5);
  const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, u)));
  const truth = (k) => (k < 20 ? 50 : k < 60 ? 50 + 180 * ease((k - 20) / 40) : k < 66 ? 230 : k < 82 ? 230 + 180 * ease((k - 66) / 16) : 410 + 150 * ease((k - 82) / 24));
  const handsAt = (k) => {
    const a = (truth(k) - 50) / 360;
    const y = a <= 1 ? 150 - 86 * Math.sin(Math.PI * a) : 150 - 70 * Math.sin((Math.PI * (a - 1)) / 0.84);
    return [110 + 25 * Math.sin(2 * Math.PI * a), y];
  };
  const blur = (k) => k >= 74 && k <= 77;
  const frame = (k) => {
    const g = new Float32Array(W * H);
    for (let i = 0; i < g.length; i++) g[i] = 120 + 10 * rnd();
    const dark = (x0, y0, x1, y1, v) => {
      const L = Math.hypot(x1 - x0, y1 - y0);
      for (let r = 0; r <= L; r += 0.5) {
        const x = Math.round(x0 + ((x1 - x0) * r) / L), y = Math.round(y0 + ((y1 - y0) * r) / L);
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) if (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) g[(y + dy) * W + x + dx] = v;
      }
    };
    dark(0, 62, W - 1, 62, 10);   // horizon, darker than the shaft
    dark(118, 0, 118, 50, 10);    // pole above the hands at the top
    if (!blur(k)) {
      const h = handsAt(k), t = (truth(k) * Math.PI) / 180;
      dark(h[0], h[1], h[0] + Math.cos(t) * 0.9 * L0, h[1] + Math.sin(t) * 0.9 * L0, 70);
    }
    return g;
  };
  const geo = shaftGeometry(L0), prof = [], ring = [];
  for (let k = 0; k < n; k++) {
    const g = frame(k), h = handsAt(k), hp = [h[0] + 2 * rnd(), h[1] + 2 * rnd()];
    prof.push(shaftProfile(g, W, H, hp, geo, ring));
    ring.unshift({ g: new Uint8ClampedArray(g), hands: hp }); if (ring.length > 40) ring.pop();
  }
  const sol = solveShaft(prof, { theta0: 50, seedK: 10, kImp: 82, impTol: 35, fs: 60 });
  const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  let worst = 0, bad = 0, seen = 0;
  for (let k = 0; k < n; k++) {
    if (blur(k)) continue;
    const e = Math.abs(wrap(sol.theta[k] - truth(k)));
    worst = Math.max(worst, e); seen++;
    if (e > 4) bad++;
  }
  // where the shaft lies almost along the horizon the two lines merge for a frame or two
  ok(bad <= 0.03 * seen && worst < 8, `shaft angle within 4° in ${seen - bad} of ${seen} visible frames, worst ${worst.toFixed(1)}°`);
  near(sol.theta[82] - sol.theta[10], 360, 6, 'the loop is followed all the way round (unwrapped turn address to impact)');
  ok([74, 75, 76, 77].every((k) => sol.q[k] < 0.3), 'blurred frames are marked as not seen');
}

// ---------- 3D display club meets the ball at impact ----------
console.log('\n3D club at impact');
{
  // hands sweep down and through; the measured shaft at impact is 25° off and the hands sit 5 cm high
  const L = 0.94, butOff = 0.09, n = 40, kA = 5, P = { P1: { k: kA }, P6: { k: 20 }, P7: { k: 24 }, P8: { k: 30 } };
  const nrm = (a) => { const m = Math.hypot(...a); return a.map((v) => v / m); };
  const hands = (k) => (k === 24 ? [0.05, 0.3, 0.78] : [0, 0.3, 0.73]);
  const s0 = nrm([0.05, -0.6, 0.8]);
  const out = [];
  for (let k = 0; k < n; k++) {
    const s = k >= 20 && k <= 30 ? nrm([0.05 + Math.sin(0.44) * 0.9, -0.6 * Math.cos(0.44), 0.8]) : s0;
    const grip = hands(k).map((v, i) => v + s[i] * butOff);
    out.push({ axis: s, grip, head: grip.map((v, i) => v - s[i] * L), len: L });
  }
  const ball = out[kA].head.slice();
  const before = Math.hypot(...out[24].head.map((v, i) => v - ball[i]));
  anchorImpact(out, P, kA, hands, butOff, L);
  const after = Math.hypot(...out[24].head.map((v, i) => v - ball[i]));
  ok(before > 0.2 && after < 0.01, `clubhead meets the ball at impact: miss ${(before * 100).toFixed(1)} cm before, ${(after * 100).toFixed(1)} cm after`);
  ok(out[20].axis.every((v, i) => Math.abs(v - nrm([0.05 + Math.sin(0.44) * 0.9, -0.6 * Math.cos(0.44), 0.8])[i]) < 1e-9) && out[30].axis[0] > 0.3, 'P6 and P8 keep the measured shaft');
  ok(out.every((c) => Math.abs(Math.hypot(...c.grip.map((v, i) => v - c.head[i])) - L) < 1e-9), 'the club keeps its length');
}

// ---------- what one lesson coaches ----------
console.log('\nLesson focus');
{
  const F = (id, score) => ({ id, score });
  const ids = (r) => r.focus.map((f) => f.id).join(',');
  ok(ids(pickFocus([F('early-extension', 3), F('over-the-top', 2.5), F('casting', 2)])) === 'early-extension', 'one movement change at a time');
  ok(ids(pickFocus([F('early-extension', 3), F('over-the-top', 2.5), F('tempo', 1.4)])) === 'early-extension,tempo', 'a change can take one quick fix beside it, from further down the list');
  ok(ids(pickFocus([F('setup', 2), F('tempo', 1.8), F('sway', 1.5), F('lead-arm-top', 1.2)])) === 'setup,tempo,sway', 'up to three quick fixes');
  ok(ids(pickFocus([F('tempo', 2), F('casting', 1.9), F('sway', 1.5)])) === 'tempo,casting', 'a quick fix and a change');
  ok(ids(pickFocus([F('early-extension', 3), F('tempo', 0.5)])) === 'early-extension', 'a minor finding does not make the cut');
  const r = pickFocus([F('early-extension', 3), F('over-the-top', 2.5), F('tempo', 1.4)]);
  ok(r.later.map((f) => f.id).join(',') === 'over-the-top', 'the rest wait for the next lesson');
  ok(pickFocus([]).focus.length === 0, 'nothing to fix, nothing picked');
  // the set-up check names the address fault furthest from the tour range
  const res = { kind: 'swing', club: '7i', metrics: {
    ballPos: { id: 'ballPos', label: 'Ball position', unit: '%', values: { P1: { v: 30, conf: 0.8 } } },
    stanceRatio: { id: 'stanceRatio', label: 'Stance width', unit: '×', values: { P1: { v: 1.12, conf: 0.85 } } },
  } };
  const D = diagnose(res);
  const su = D.findings.find((f) => f.id === 'setup');
  ok(su && su.title === 'Ball too far back in your stance' && su.effort === 'quick' && /toward your lead foot/.test(su.fix), 'set-up fault found, named and counted as quick');
  ok(D.focus[0]?.id === 'setup', 'the lesson picks it');
  // every address check must build its full advice, whichever one is furthest out
  for (const [id, v, name] of [['spineDTL', 22, 'Standing too upright at address'], ['armHang', 9, 'Reaching for the ball at address']]) {
    let d = null, err = null;
    try { d = diagnose({ kind: 'swing', club: '7i', metrics: { [id]: { id, label: id, unit: '', values: { P1: { v, conf: 0.8 } } } } }); } catch (e) { err = e; }
    const f = d?.findings.find((x) => x.id === 'setup');
    ok(!err && f && f.title === name && ['what', 'why', 'effect', 'fix', 'drill', 'feel'].every((k) => typeof f[k] === 'string' && f[k].length > 10),
      `set-up fault "${name}" builds its advice${err ? ` (threw: ${err.message})` : ''}`);
  }
}

// ---------- no measurement can stop the lesson ----------
console.log('\nDiagnosis never throws');
{
  // random sets of the measurements the rules read, with values far inside and far outside every range
  const src = fs.readFileSync(new URL('../src/engine/diagnose.js', import.meta.url), 'utf8');
  const pairs = new Map();
  for (const m of src.matchAll(/g\('(\w+)',\s*'(\w+)'\)/g)) pairs.set(m[1] + m[2], [m[1], m[2]]);
  for (const m of src.matchAll(/\['(\w+)',\s*'(\w+)'\]/g)) pairs.set(m[1] + m[2], [m[1], m[2]]);
  for (const m of src.matchAll(/outside\(g, R, '(\w+)',\s*'(\w+)'\)/g)) pairs.set(m[1] + m[2], [m[1], m[2]]);
  for (const [id, P] of [['transitionLead', 'P4'], ['transitionFO', 'P4'], ['pelvisTurnFO', 'P4'], ['pelvisTurnFO', 'P7'], ['thoraxTurnFO', 'P4'], ['pelvisRot', 'P4'], ['thoraxRot', 'P7']]) pairs.set(id + P, [id, P]);
  let sd = 3, thrown = null, runs = 0;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (const kind of ['swing', 'putt']) for (let it = 0; it < 4000 && !thrown; it++) {
    const metrics = {}, keep = rnd();
    for (const [id, P] of pairs.values()) {
      if (rnd() > keep) continue;
      const scale = [1, 5, 20, 90][Math.floor(rnd() * 4)];
      metrics[id] ??= { id, label: id, unit: '', values: {} };
      metrics[id].values[P] = { v: (rnd() - 0.5) * 2 * scale, conf: rnd(), ...(rnd() < 0.3 ? { max: (rnd() - 0.5) * 2 * scale } : {}) };
    }
    try { diagnose({ kind, club: ['driver', '7i', 'pw', null][it % 4], metrics, fused: { mode: ['two-view', 'face-on only', 'down-the-line only'][it % 3] } }); runs++; } catch (e) { thrown = e; }
  }
  ok(!thrown, thrown ? `diagnosis threw: ${thrown.message}` : `${runs} random swings and putts diagnosed without an error`);
}

console.log('\nOpening swing (wider arms, fuller wrap)');
{
  // the demo swing as the app decodes it
  const d = JSON.parse(fs.readFileSync(new URL('../assets/demo-swing.json', import.meta.url), 'utf8'));
  const bin = Buffer.from(d.data, 'base64'), q = new Int16Array(bin.buffer, bin.byteOffset, bin.length >> 1);
  const v3 = (o) => [q[o] * d.scale, q[o + 1] * d.scale, q[o + 2] * d.scale];
  const frames = [];
  for (let k = 0; k < d.frames; k++) { const o = k * d.stride, lm = []; for (let j = 0; j < 33; j++) lm.push(v3(o + j * 3)); frames.push({ lm, butt: v3(o + 99), head: v3(o + 102), toe: v3(o + 105), face: v3(o + 108) }); }
  const D = { fps: d.fps, P: d.P, ball: d.ball, frames };
  const before = JSON.stringify(D.frames[d.P.P4]);
  const R = reshapeSwing(D);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  ok(JSON.stringify(D.frames[d.P.P4]) === before, 'the captured data is not changed (the home demo keeps it)');
  let bone = 0, club = 0, grip = 0, bad = 0, shw = 0, leg = 0, feet = 0;
  R.frames.forEach((f, k) => {
    const o = D.frames[k];
    for (const [a, b] of [[11, 13], [13, 15], [12, 14], [14, 16]]) bone = Math.max(bone, Math.abs(dist(f.lm[a], f.lm[b]) - dist(o.lm[a], o.lm[b])));
    club = Math.max(club, Math.abs(dist(f.butt, f.head) - dist(o.butt, o.head)));
    shw = Math.max(shw, Math.abs(dist(f.lm[11], f.lm[12]) - dist(o.lm[11], o.lm[12])));
    for (const [a, b] of [[23, 25], [25, 27], [24, 26], [26, 28]]) leg = Math.max(leg, Math.abs(dist(f.lm[a], f.lm[b]) - dist(o.lm[a], o.lm[b])));
    for (const j of [27, 28, 29, 30, 31, 32]) feet = Math.max(feet, dist(f.lm[j], o.lm[j]));
    grip = Math.max(grip, Math.abs(dist(mid(f.lm[15], f.lm[16]), f.butt) - dist(mid(o.lm[15], o.lm[16]), o.butt)));
    if (f.lm.flat().some((x) => !Number.isFinite(x)) || f.head[2] < -0.005) bad++;
  });
  ok(bone < 0.001, `arm bones keep their length (worst ${(bone * 1000).toFixed(2)} mm)`);
  ok(club < 0.001 && grip < 0.001, 'the club stays the same length and in the hands');
  ok(shw < 0.001, `the shoulders keep their width (worst ${(shw * 1000).toFixed(2)} mm)`);
  ok(leg < 0.001 && feet === 0, `leg bones keep their length (worst ${(leg * 1000).toFixed(2)} mm) and the feet stay planted`);
  ok(bad === 0, 'no frame has a bad number or a clubhead under the ground');
  const P = d.P, kLow = lowFrame(D);
  let same = true;
  for (let k = P.P6 + 2; k <= kLow + 2; k++) if (JSON.stringify(R.frames[k]) !== JSON.stringify(D.frames[k])) same = false;
  ok(same, `the strike is the captured one (frames ${P.P6 + 2}–${kLow + 2} untouched)`);
  const width = (F, k) => dist(mid(F[k].lm[15], F[k].lm[16]), mid(F[k].lm[11], F[k].lm[12]));
  ok(width(R.frames, P.P4) > width(D.frames, P.P4) + 0.03, `wider at the top: hands ${width(D.frames, P.P4).toFixed(2)} → ${width(R.frames, P.P4).toFixed(2)} m from the sternum`);
  const fin = finishFrame(D);
  const thru = P.P9 + 8;
  ok(width(R.frames, thru) > width(D.frames, thru) + 0.025, `wider through the ball: ${width(D.frames, thru).toFixed(2)} → ${width(R.frames, thru).toFixed(2)} m (frame ${thru})`);
  ok(width(R.frames, fin) > width(D.frames, fin) + 0.02, `wider at the finish: ${width(D.frames, fin).toFixed(2)} → ${width(R.frames, fin).toFixed(2)} m`);
  const ang = (F, k) => { const r = mid(F[k].lm[15], F[k].lm[16]), s = mid(F[k].lm[11], F[k].lm[12]); return Math.atan2(r[1] - s[1], r[0] - s[0]) * DEG; };
  ok(ang(R.frames, fin) < ang(D.frames, fin) - 15, `arms further round at the finish: ${ang(D.frames, fin).toFixed(0)}° → ${ang(R.frames, fin).toFixed(0)}° (frame ${fin}, before P10 at ${P.P10})`);
  ok(R.P.P10 === fin && fin > P.P9 && fin < P.P10, 'the replay finishes at the fullest wrap, before the arms unwind');
  // the numbers the opening shows sit in the tour ranges of data/reference.js
  const m0 = measure(D.frames[P.P4], D.frames[P.P1]), m = measure(R.frames[P.P4], R.frames[P.P1]);
  ok(m0.sway < -6 && Math.abs(m.sway) < 1, `no hip sway: pelvis ${m0.sway.toFixed(1)} → ${m.sway.toFixed(1)} in at the top (tour −1.8 to 0.8)`);
  // the knees go with the hip turn, not sideways: across the backswing neither drifts more than 3 cm away
  // from the target; at the top the lead knee has come forward (toward the ball) and the trail knee back
  const A = R.frames[P.P1].lm;
  let side = 0;
  for (let k = P.P1; k <= P.P4; k++) for (const j of [25, 26]) side = Math.min(side, R.frames[k].lm[j][0] - A[j][0]);
  const fwd = (j) => (R.frames[P.P4].lm[j][1] - A[j][1]) * 100;
  ok(side > -0.03, `knees stay over the feet in the backswing (most drift ${(side * 100).toFixed(1)} cm, was ${(D.frames[P.P4].lm[25][0] - D.frames[P.P1].lm[25][0]) * 100 | 0} cm)`);
  ok(fwd(25) >= 2 && fwd(26) <= -1, `at the top the lead knee is ${fwd(25).toFixed(1)} cm forward and the trail knee ${(-fwd(26)).toFixed(1)} cm back`);
  ok(m.chest >= 85 && m.chest <= 105, `chest turn at the top ${m.chest.toFixed(0)}° (tour 85–105)`);
  ok(m.pelvis >= 38 && m.pelvis <= 55, `pelvis turn at the top ${m.pelvis.toFixed(0)}° (tour 38–55)`);
  ok(m.xFactor >= 38 && m.xFactor <= 58, `X-factor at the top ${m.xFactor.toFixed(0)}° (tour 38–55, power model 48–62)`);
  ok(m.leadBend <= 22 && m.armShaft >= 74 && m.armShaft <= 100, `lead elbow ${m.leadBend.toFixed(0)}° bent (tour 0–22), arm–shaft ${m.armShaft.toFixed(0)}° (tour 74–100)`);
  const v = dist(R.frames[P.P7].head, R.frames[P.P7 - 1].head) * d.fps / 0.44704;
  ok(v >= 84 && v <= 100, `club speed at impact ${v.toFixed(0)} mph (7-iron tour 84–96)`);
}

console.log('\nPlayback speed read off the downswing');
{
  const a = guessTimeScale(60, 6, 'swing', 'auto', 116 / 60);
  ok(a.scale === 60 / 480, `a 1.9 s downswing in a 60 fps file is a 480 fps capture (${a.reason})`);
  const b = guessTimeScale(30, 6, 'swing', 'auto', 2.4);
  ok(b.scale === 30 / 240, `a 2.4 s downswing in a 30 fps file is a 240 fps capture (${b.reason})`);
  const c = guessTimeScale(30, 1.2, 'swing', 'auto', 0.3);
  ok(c.scale === 1, `a 0.3 s downswing is normal speed (${c.reason})`);
  const d = guessTimeScale(60, 6, 'swing', 240, 116 / 60);
  ok(d.scale === 60 / 240, 'a capture rate the golfer picked is kept');
}

console.log('\nScene lines are discounted, the shaft is not');
{
  // a still diagonal line in the scene beside the hands, and a shaft that turns with the hands
  const W = 240, H = 240, n = 25, frames = [], shafts = [];
  const hands = [120, 120];
  for (let k = 0; k < n; k++) {
    const g = new Float32Array(W * H).fill(90);
    const draw = (x0, y0, th, len, v) => { for (let r = 0; r < len; r += 0.5) { const x = Math.round(x0 + r * Math.cos(th)), y = Math.round(y0 + r * Math.sin(th)); if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = v; } };
    draw(hands[0] + 4, hands[1] - 4, (-40 * Math.PI) / 180, 110, 170);       // the scene line, 40 deg up-right, beside the hands
    const th = 60 + 5 * k; shafts.push(th);
    draw(hands[0], hands[1], (th * Math.PI) / 180, 100, 30);                  // the shaft, dark, turning
    frames.push(g);
  }
  const geo = shaftGeometry(100);
  const prof = frames.map((g) => shaftProfile(g, W, H, hands, geo, [], []));
  const k = 12, i40 = Math.round(320 / BIN), iS = Math.round(shafts[k] / BIN);
  const sceneBefore = prof[k].sc[i40], shaftBefore = prof[k].sc[iS];
  sceneCorrect(prof, scenePlate(frames.filter((_, j) => j % 2 === 0)), W, H, geo, () => []);
  ok(prof[k].sc[i40] < 0.25 * sceneBefore, `the still line drops from ${sceneBefore.toFixed(1)} to ${prof[k].sc[i40].toFixed(1)}`);
  ok(prof[k].sc[iS] > 0.75 * shaftBefore, `the moving shaft keeps its score (${shaftBefore.toFixed(1)} → ${prof[k].sc[iS].toFixed(1)})`);
}


console.log('\nTour ranges follow the club');
{
  ok(clubCategory('driver') === 'driver' && clubCategory('3w') === 'wood' && clubCategory('hybrid') === 'wood' && clubCategory('7i') === 'iron' && clubCategory('sw') === 'wedge', 'clubs fall into driver, wood, iron and wedge');
  ok(refFor('clubSpeed', 'P7', 'driver').tour.mean === 113 && refFor('clubSpeed', 'P7', '7i').tour.mean === 90 && refFor('clubSpeed', 'P7', 'pw').tour.mean === 83, 'clubhead speed is the tour average for that exact club');
  ok(refFor('attackAngle', 'P7', '5i').tour.mean === -3.7 && refFor('attackAngle', 'P7', 'driver').tour.hi > 0, 'attack angle per club, and up is allowed with the driver');
  ok(refFor('ballPos', 'P1', 'driver').tour.mean > refFor('ballPos', 'P1', '7i').tour.mean, 'ball further forward with the driver');
  ok(refFor('shaftLean', 'P7', 'pw').tour.mean > refFor('shaftLean', 'P7', '7i').tour.mean && refFor('shaftLean', 'P7', '7i').tour.mean > refFor('shaftLean', 'P7', 'driver').tour.mean, 'more forward shaft lean the shorter the club');
  ok(refFor('spineTilt', 'P1', 'driver').tour.mean > refFor('spineTilt', 'P1', 'sw').tour.mean, 'more tilt away from the target with the driver at address');
  ok(refFor('topShaftElev', 'P4', 'driver').tour.mean < refFor('topShaftElev', 'P4', 'pw').tour.mean, 'a longer swing at the top with the driver');
  ok(refFor('spineTilt', 'P7', 'driver').src === 'coaching' && refFor('spineTilt', 'P7', '7i').src === 'research', 'a club split of a body position is labelled as a coaching checkpoint');
}

console.log('\nThe swing score: a tour swing scores like one');
{
  // credit is 1 inside the range and within half a tolerance of it, then falls smoothly
  const R = { lo: 40, hi: 50 };
  ok(credit(45, R, 6) === 1 && credit(52.9, R, 6) === 1, 'inside the range, or within half the video tolerance of it, is full credit');
  const c1 = credit(61, R, 6), c2 = credit(80, R, 6);
  ok(c1 > 0.5 && c1 < 0.8 && c2 < 0.1, `credit falls away: ${c1.toFixed(2)} one range-and-tolerance out, ${c2.toFixed(2)} far out`);
  // a table built from tour means (the club's own) with confident values
  const ids = ['pelvisRot', 'thoraxRot', 'spineDTL', 'shaftLean', 'handsAhead', 'armShaft', 'tempoRatio', 'ballPos', 'stanceRatio', 'headSway', 'pelvisSway', 'attackAngle', 'lowPoint', 'topShaftElev', 'leadElbow'];
  const Ps = { pelvisRot: ['P4', 'P7'], thoraxRot: ['P4', 'P7'], spineDTL: ['P1', 'P4', 'P7'], shaftLean: ['P7'], handsAhead: ['P7'], armShaft: ['P5', 'P6'], tempoRatio: ['P7'], ballPos: ['P1'], stanceRatio: ['P1'], headSway: ['P4', 'P7'], pelvisSway: ['P4', 'P7'], attackAngle: ['P7'], lowPoint: ['P7'], topShaftElev: ['P4'], leadElbow: ['P4'] };
  const table = (club, f) => ids.flatMap((id) => Ps[id].map((P) => { const ref = refFor(id, P, club); const v = f(id, P, ref.tour); return { id, P, label: id, v, conf: 0.85, ref, ...grade(v, ref.tour) }; }));
  const tour = scoreDiagnosis({ table: table('driver', (id, P, t) => t.mean), findings: [] });
  ok(tour.score >= 95, `a driver swing at the tour means scores ${tour.score}`);
  // the same driver swing judged against 7-iron ranges scores lower: the club matters
  const asIron = scoreDiagnosis({ table: table('7i', (id, P, t) => refFor(id, P, 'driver').tour.mean), findings: [] });
  ok(asIron.score < tour.score - 5, `judged as a 7-iron it scores ${asIron.score}`);
  // a tour swing measured with video noise (each value off by up to a tolerance) still scores high
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const tol = { pelvisRot: 7, thoraxRot: 7, spineDTL: 4, shaftLean: 4, handsAhead: 1.5, armShaft: 8, tempoRatio: 0.3, ballPos: 6, stanceRatio: 0.1, headSway: 0.8, pelvisSway: 0.9, attackAngle: 2.5, lowPoint: 2, topShaftElev: 8, leadElbow: 7 };
  const noisy = scoreDiagnosis({ table: table('driver', (id, P, t) => t.mean + 2 * rnd() * (t.hi - t.lo) / 2 + 2 * rnd() * tol[id]), findings: [] });
  ok(noisy.score >= 85, `with video noise a tour swing still scores ${noisy.score}`);
  // a clearly faulty swing: every value two ranges out
  const bad = scoreDiagnosis({ table: table('driver', (id, P, t) => t.hi + 2 * (t.hi - t.lo)), findings: [{ id: 'x', score: 2, rawScore: 2.5, confidence: 0.9 }, { id: 'y', score: 2, rawScore: 2.5, confidence: 0.9 }] });
  ok(bad.score <= 40, `a swing far from the tour scores ${bad.score}`);
  // what the video cannot measure is shown, not scored
  const unsure = table('driver', (id, P, t) => t.mean).concat([{ id: 'leadKnee', P: 'P4', label: 'leadKnee', v: 95, conf: SCORE_MIN_CONF - 0.1, ref: refFor('leadKnee', 'P4', 'driver'), level: 2, dev: 5 }]);
  ok(scoreDiagnosis({ table: unsure, findings: [] }).score === tour.score, 'a value below the scoring confidence does not move the score');
  // one metric measured at many positions gets one vote
  ok(tour.measured === ids.length, `one vote per metric (${tour.measured} metrics)`);
  ok(Array.isArray(asIron.lost) && asIron.lost.length && asIron.lost[0].points >= asIron.lost[asIron.lost.length - 1].points, 'the points lost are listed, largest first');
}

// ---------- the golfer's build ----------
console.log('\nbuild');
{
  // a standing golfer with chosen limb lengths (metres), right handed: lead = left (11, 13, 15, 23, 25, 27)
  const body = (arm, leg, torso = 0.288 * 1.8) => {
    const f = Array.from({ length: 33 }, () => [0, 0, 1, 1]);
    const hipZ = leg, shZ = leg + torso;
    for (const [s, x] of [[0, 0.2], [1, -0.2]]) {
      const sh = [x, 0, shZ, 1], hip = [x * 0.6, 0, hipZ, 1];
      const ua = arm * ANTH.upperArm / (ANTH.upperArm + ANTH.forearm);
      const el = [x, 0.05, shZ - ua, 1], wr = [x, 0.05, shZ - arm, 1];
      const kn = [x * 0.6, 0, hipZ / 2, 1], an = [x * 0.6, 0, 0, 1];
      const [Sh, El, Wr, Hp, Kn, An] = s === 0 ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28];
      Object.assign(f, { [Sh]: sh, [El]: el, [Wr]: wr, [Hp]: hip, [Kn]: kn, [An]: an });
    }
    return f;
  };
  const res = (arm, leg, elbow) => ({ kind: 'swing', hand: 'right', P: { P1: { k: 5 } }, fused: { mode: 'two-view', frames: Array.from({ length: 11 }, () => body(arm, leg)) },
    metrics: elbow == null ? {} : { leadElbow: { values: { P1: { v: elbow, conf: 0.8 } } } } });
  const H = 1.8, T = 0.288 * H;
  const avg = measureBuild(res(BUILD_NORM.arm * T, BUILD_NORM.leg * T));
  ok(avg && avg.arm.cls === 'average' && avg.leg.cls === 'average', `an average build reads average (arm ${avg?.arm.ratio.toFixed(2)}, leg ${avg?.leg.ratio.toFixed(2)})`);
  ok(buildShift(avg, 'bsPlane', 'P4') === null, 'an average build moves no range');
  const long = measureBuild(res(BUILD_NORM.arm * T * 1.12, BUILD_NORM.leg * T));
  ok(long?.arm.cls === 'long', 'arms 12% long read long');
  const sh = buildShift(long, 'bsPlane', 'P4');
  ok(sh && sh.d > 0 && sh.d <= 3, `long arms move the backswing plane up a little (${sh?.d}°)`);
  const short = measureBuild(res(BUILD_NORM.arm * T * 0.88, BUILD_NORM.leg * T));
  ok(buildShift(short, 'handHeightTop', 'P4')?.d < 0, 'short arms lower the hand height range');
  const ref = refFor('bsPlane', 'P4', '7i'), pr = personalRef(ref, long, 'bsPlane', 'P4');
  ok(pr.tour.lo === ref.tour.lo + sh.d && pr.general === ref.tour && ref.tour.lo !== pr.tour.lo, 'the personal range is a shifted copy; the general one is untouched');
  const bent = measureBuild(res(BUILD_NORM.arm * T, BUILD_NORM.leg * T, 20));
  ok(buildShift(bent, 'leadElbow', 'P4')?.d === 12, 'a lead arm bent 20° at address is judged 12° more leniently at the top');
  ok(buildShift(bent, 'leadElbow', 'P1') === null, 'but not at address itself');
  const one = measureBuild({ ...res(BUILD_NORM.arm * T * 1.12, BUILD_NORM.leg * T), fused: { mode: 'face on only', frames: Array.from({ length: 11 }, () => body(BUILD_NORM.arm * T * 1.12, BUILD_NORM.leg * T)) } });
  ok(one.conf < long.conf, 'one camera makes the build less certain');
  ok(measureBuild({ kind: 'putt' }) === null && measureBuild({ kind: 'swing' }) === null, 'no body frames, no build');
}

console.log('\nThe fixed swing (your own 3D swing with the lesson\'s fixes)');
{
  // the motion-capture demo as a two-camera result: its golfer sways about 7.7 in away from the target
  const d = JSON.parse(fs.readFileSync(new URL('../assets/demo-swing.json', import.meta.url), 'utf8'));
  const bin = Buffer.from(d.data, 'base64'), q = new Int16Array(bin.buffer, bin.byteOffset, bin.length >> 1);
  const v3 = (o) => [q[o] * d.scale, q[o + 1] * d.scale, q[o + 2] * d.scale];
  const nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const frames = [], club3d = [], t = [];
  for (let k = 0; k < d.frames; k++) {
    const o = k * d.stride, lm = [];
    for (let j = 0; j < 33; j++) lm.push([...v3(o + j * 3), 1]);
    const butt = v3(o + 99), head = v3(o + 102), f0 = v3(o + 108), axis = nrm(butt.map((x, i) => x - head[i]));
    const fd = f0[0] * axis[0] + f0[1] * axis[1] + f0[2] * axis[2], face = nrm(f0.map((x, i) => x - axis[i] * fd));
    const toe = [axis[1] * face[2] - axis[2] * face[1], axis[2] * face[0] - axis[0] * face[2], axis[0] * face[1] - axis[1] * face[0]];
    frames.push(lm); club3d.push({ grip: butt, head, axis, face, toe, conf: 1 }); t.push(k / d.fps);
  }
  const P = Object.fromEntries(Object.entries(d.P).map(([id, k]) => [id, { k, t: t[k] }]));
  const R = { kind: 'swing', hand: 'right', club: '7i', fused: { mode: 'two-view', t, frames }, club3d, P };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const midp = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const whole = (R, I) => {
    let bone = 0, feet = 0, clubL = 0, bad = 0;
    I.frames.forEach((g, k) => {
      const f = R.fused.frames[k];
      for (const [a, b] of [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) bone = Math.max(bone, Math.abs(dist(g[a], g[b]) - dist(f[a], f[b])));
      for (const j of [27, 28, 29, 30, 31, 32]) feet = Math.max(feet, dist(g[j], f[j]));
      clubL = Math.max(clubL, Math.abs(dist(I.club3d[k].grip, I.club3d[k].head) - dist(R.club3d[k].grip, R.club3d[k].head)));
      if (g.flat().some((x) => !Number.isFinite(x)) || I.club3d[k].head[2] < -0.006) bad++;
    });
    return { bone, feet, clubL, bad, impact: dist(I.club3d[d.P.P7].head, R.club3d[d.P.P7].head) };
  };
  const before = JSON.stringify(R.fused.frames[d.P.P4]);
  const I = idealSwing(R, [{ id: 'sway', title: 'Sway' }]);
  ok(JSON.stringify(R.fused.frames[d.P.P4]) === before, 'the golfer\'s own frames are not changed');
  const sway = (F) => ((F[d.P.P4][23][0] + F[d.P.P4][24][0]) / 2 - (F[d.P.P1][23][0] + F[d.P.P1][24][0]) / 2) / 0.0254;
  ok(sway(R.fused.frames) < -6 && Math.abs(sway(I.frames)) < 1.5, `sway fixed: ${sway(R.fused.frames).toFixed(1)} → ${sway(I.frames).toFixed(1)} in at the top`);
  const w = whole(R, I);
  ok(w.bone < 0.0006 && w.feet === 0 && w.clubL < 1e-6 && w.bad === 0, `the body holds together: bones within ${(w.bone * 1000).toFixed(2)} mm, feet planted, club the same length`);
  ok(w.impact < 1e-6, 'the strike is the golfer\'s own (clubhead at impact unchanged)');
  ok(I.applied[0].id === 'sway' && /centred/.test(I.applied[0].label) && I.applied[0].at === 'P4' && I.applied[0].cam === 'fo', `captioned "${I.applied[0].label}", shown at P4 face on`);
  // the grip stays in the hands where the hands move with the trunk
  let grip = 0;
  I.frames.forEach((g, k) => { grip = Math.max(grip, Math.abs(dist(midp(g[15], g[16]), I.club3d[k].grip) - dist(midp(R.fused.frames[k][15], R.fused.frames[k][16]), R.club3d[k].grip))); });
  ok(grip < 0.001, 'the club stays in the hands');
  // the left-handed mirror: lead and trail swapped by name; the fix is the same
  const swap = (j) => (j >= 11 && j <= 32 ? (j % 2 ? j + 1 : j - 1) : j === 0 ? 0 : j <= 10 ? [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9][j] : j);
  const L = { ...R, hand: 'left', fused: { ...R.fused, frames: R.fused.frames.map((f) => f.map((_, j) => f[swap(j)].slice())) } };
  const IL = idealSwing(L, [{ id: 'sway', title: 'Sway' }]);
  ok(IL && Math.abs(IL.applied[0].after - I.applied[0].after) < 0.05, `left-handed, the same fix (${IL?.applied[0].after.toFixed(2)} in)`);
  // club fixes before the ball fade out by impact
  for (const id of ['casting', 'over-the-top', 'lead-arm-top', 'restricted-turn']) {
    const J = idealSwing(R, [{ id, title: id }]);
    if (!J?.applied.length) continue;
    const ww = whole(R, J);
    ok(ww.impact < 1e-6 && ww.bone < 0.0006 && ww.bad === 0, `${id}: the strike and the body kept (${J.applied[0].label})`);
  }
  const tm = idealSwing(R, [{ id: 'tempo', title: 'Tempo' }]);
  ok(tm && !tm.applied.length && /timing/.test(tm.notShown[0].why), 'tempo is not drawn: it is timing, and the lesson says so');
  const ball = idealSwing(R, [{ id: 'setup', title: 'Ball back', extra: { id: 'ballPos', v: 40, ref: { lo: 47, hi: 63, mean: 55 } } }]);
  ok(ball?.ball && ball.ball.dx > 0.05 && /forward/.test(ball.applied[0].label), `a ball-position fix moves the ball, not the golfer (${(ball.ball.dx / 0.0254).toFixed(1)} in forward)`);
  ok(idealSwing({ kind: 'swing', fused: null }, [{ id: 'sway' }]) === null && idealSwing(R, []) === null, 'no 3D frames or no fixes: no fixed swing');
}

console.log('\nThe four areas every swing is checked on: head, toward the ball and target, arms, rotation');
{
  // the motion-capture demo seen by each camera: face on keeps X and height, down the line Y and height
  const d = JSON.parse(fs.readFileSync(new URL('../assets/demo-swing.json', import.meta.url), 'utf8'));
  const bin = Buffer.from(d.data, 'base64'), q = new Int16Array(bin.buffer, bin.byteOffset, bin.length >> 1);
  const frames = [], t = [];
  for (let k = 0; k < d.frames; k++) {
    const o = k * d.stride, lm = [];
    for (let j = 0; j < 33; j++) lm.push([q[o + j * 3] * d.scale, q[o + j * 3 + 1] * d.scale, q[o + j * 3 + 2] * d.scale, 1]);
    frames.push(lm); t.push(k / d.fps);
  }
  const P = Object.fromEntries(Object.entries(d.P).map(([id, k]) => [id, { k, t: t[k] }]));
  const view = (axis) => ({ t, canon: frames.map((f) => f.map((p) => [p[axis], p[2], 1])), club: null, tmap: null });
  const run = (mode, fo, dtl) => {
    const ctx = { t, frames, mode, P, takeaway: { k: P.P1.k + 10, t: t[P.P1.k + 10] }, clubTop: null, club3: null, hand: 'right', club: '7i', fo, dtl };
    const m = computeSwingMetrics(ctx);
    const R = { kind: 'swing', hand: 'right', club: '7i', fused: { mode, t, frames }, views: {}, P, metrics: m.metrics, sequence: m.sequence };
    return { R, D: diagnose(R) };
  };
  const two = run('two-view', view(0), view(1));
  const fo = run('face-on only', view(0), null);
  const dtl = run('down-the-line only', null, view(1));
  const v = (R, id, P) => R.metrics[id]?.values?.[P]?.v;
  // the turn from the face-on picture alone, against the 3D turn of the same swing
  near(v(fo.R, 'pelvisTurnFO', 'P4'), v(two.R, 'pelvisRot', 'P4'), 4, 'hip turn at the top from face on alone matches the 3D turn');
  near(v(fo.R, 'pelvisTurnFO', 'P7'), v(two.R, 'pelvisRot', 'P7'), 5, 'hips at impact from face on alone: open, and as far as the 3D turn');
  near(v(fo.R, 'thoraxTurnFO', 'P4'), v(two.R, 'thoraxRot', 'P4'), 6, 'chest turn at the top from face on alone matches the 3D turn');
  ok(isFinite(v(fo.R, 'transitionFO', 'P4')) && Math.abs(v(fo.R, 'transitionFO', 'P4') - (v(two.R, 'transitionLead', 'P4') ?? 0)) <= 60, `hips start down from face on alone: ${v(fo.R, 'transitionFO', 'P4')?.toFixed(0)} ms (3D ${v(two.R, 'transitionLead', 'P4')?.toFixed(0)} ms)`);
  ok(two.R.metrics.pelvisTurnFO === undefined, 'with both cameras the 3D turn is used, not the face-on stand-in');
  // arm depth and the trail elbow, down the line: the same numbers as the 3D frames give
  const k4 = P.P4.k, f4 = frames[k4], fA = frames[P.P1.k];
  const hands = (f4[15][1] + f4[16][1]) / 2, heels = (fA[29][1] + fA[30][1]) / 2;
  near(v(dtl.R, 'handsHeelTop', 'P4'), (hands - heels) * 39.3701, 0.05, 'arm depth: hands against the line up from the heels');
  const sh = f4[12], el = f4[14], wr = f4[16];
  const want = Math.atan2(-(el[1] - (sh[1] + wr[1]) / 2), -(el[2] - (sh[2] + wr[2]) / 2)) * DEG;
  near(v(dtl.R, 'trailElbowTop', 'P4'), want, 0.5, 'trail elbow direction at the top, down the line');
  const NEW = ['head-depth', 'arm-depth', 'flying-elbow', 'hip-turn', 'chest-impact', 'late-hips'];
  // the demo golfer's own numbers: hands 12.7 in out past the heel line, a folded trail elbow pointing 106° behind, the chest 8° closed at impact
  const demoNew = two.D.findings.filter((f) => NEW.includes(f.id)).map((f) => f.id);
  ok(['arm-depth', 'flying-elbow', 'chest-impact'].every((id) => demoNew.includes(id)) && !demoNew.includes('hip-turn'), `the motion-capture golfer's own faults are found, and its in-range hip turn is not (${demoNew.join(', ')})`);
  // the score only moves through findings: the new measurements are read out, never scored
  ok(!scoreDiagnosis(two.D).metrics.some((m) => UNSCORED.has(m.id)), 'the new measurements are not scored themselves');

  // each fault, set on a result by hand: it is found, in the right place, with a fix and a drill; a value inside the range is not
  const result = (vals, mode = 'two-view') => {
    const metrics = {};
    for (const [id, P, val, conf = 0.8] of vals) { metrics[id] ??= { id, label: id, unit: '', values: {} }; metrics[id].values[P] = { v: val, conf }; }
    return { kind: 'swing', hand: 'right', club: '7i', metrics, fused: { mode } };
  };
  const find = (vals, id, mode) => diagnose(result(vals, mode)).findings.find((f) => f.id === id);
  const complete = (f) => f && f.what && f.why && f.fix && f.drill && f.feel && f.evidence.length;
  let f = find([['headThrust', 'P7', 5]], 'head-depth');
  ok(complete(f) && /toward the ball|in toward/.test(f.title), `head ${f?.evidence[0].v} in toward the ball: "${f?.title}"`);
  f = find([['headThrust', 'P4', -6]], 'head-depth');
  ok(complete(f) && /away from the ball/.test(f.title), 'head moving away from the ball is named as such');
  ok(!find([['headThrust', 'P4', 0.4], ['headThrust', 'P7', -0.3]], 'head-depth') && !find([['headThrust', 'P4', 2.5], ['headThrust', 'P7', 0.7]], 'head-depth'), 'a steady head depth is not flagged, nor a drift of an inch or two (as on the tour sample clip)');
  f = find([['handsHeelTop', 'P4', 14]], 'arm-depth');
  ok(complete(f) && /out in front/.test(f.title) && f.evidence[0].P === 'P4', `hands 14 in past the heel line: "${f?.title}"`);
  f = find([['handsHeelTop', 'P4', -14]], 'arm-depth');
  ok(complete(f) && /too deep/.test(f.title), `hands 14 in behind the heel line: "${f?.title}"`);
  ok([-1.1, 0.8, 4, 8, -8].every((x) => !find([['handsHeelTop', 'P4', x]], 'arm-depth')), 'hands on the heel line, or within a hand\'s breadth either side: good depth, not flagged');
  f = find([['trailElbowTop', 'P4', 80]], 'flying-elbow');
  ok(complete(f) && f.score < 1.2, `a flying elbow is found, but only as a small one (score ${f?.score.toFixed(2)})`);
  ok(!find([['trailElbowTop', 'P4', 25]], 'flying-elbow') && !find([['trailElbowTop', 'P4', -15]], 'flying-elbow'), 'an elbow pointing at the ground, or in toward the ball, is not flagged');
  f = find([['pelvisRot', 'P4', 22]], 'hip-turn');
  ok(complete(f) && /barely turn/.test(f.title), `hips turn 22° at the top: "${f?.title}"`);
  f = find([['pelvisRot', 'P4', 78]], 'hip-turn');
  ok(complete(f) && /too far/.test(f.title) && f.score < 1.2, `hips turn 78° at the top: "${f?.title}", a smaller fault`);
  ok(!find([['pelvisRot', 'P4', 44]], 'hip-turn'), 'a 44° hip turn is not flagged');
  f = find([['pelvisTurnFO', 'P4', 20, 0.6]], 'hip-turn', 'face-on only');
  ok(complete(f) && /face-on video alone/.test(f.what), 'from one camera the hip turn is found from the face-on picture, and says it is a guide');
  f = find([['thoraxTurnFO', 'P4', 42, 0.55]], 'restricted-turn', 'face-on only');
  ok(complete(f) && f.confidence >= 0.45 && /face-on video alone/.test(f.what), `a short chest turn is found from the face-on picture alone (${f?.evidence[0].id})`);
  ok(!find([['thoraxTurnFO', 'P4', 62, 0.55]], 'restricted-turn', 'face-on only'), 'face on alone, 62° is not called short (the body model reads full turns that low)');
  f = find([['thoraxRot', 'P7', -48]], 'chest-impact');
  ok(complete(f) && /too early/.test(f.title), `chest 48° open at impact: "${f?.title}"`);
  f = find([['thoraxRot', 'P7', 12]], 'chest-impact');
  ok(complete(f) && /late/.test(f.title), `chest still 12° closed at impact: "${f?.title}"`);
  ok(!find([['thoraxRot', 'P7', -25]], 'chest-impact') && !find([['thoraxRot', 'P7', -48, 0.3]], 'chest-impact', 'face-on only'), 'a chest 25° open is not flagged, and one camera does not judge the chest at impact');
  f = find([['transitionLead', 'P4', 130]], 'late-hips');
  ok(complete(f) && /late/.test(f.title), `hips start down 130 ms after the top: "${f?.title}"`);
  f = find([['transitionLead', 'P4', -260]], 'late-hips');
  ok(complete(f) && /before the top/.test(f.title), 'hips starting well before the top are found too');
  ok(!find([['transitionLead', 'P4', -40]], 'late-hips') && !find([['transitionLead', 'P4', 20]], 'late-hips'), 'hips starting 40 ms before the top, or 20 after, are not flagged');
  f = find([['transitionFO', 'P4', 140, 0.5]], 'late-hips', 'face-on only');
  ok(complete(f) && /face-on video alone/.test(f.what), 'from one camera the hip timing comes from the face-on picture, and says it is a guide');
  // the free check: the new fixes are ranked and counted like any other
  // straight or bent arms from one camera: the angle as the camera sees it
  f = find([['leadElbow2D', 'P4', 52, 0.5]], 'lead-arm-top', 'face-on only');
  ok(complete(f) && f.confidence >= 0.45 && /one camera/.test(f.what), `a lead arm seen bent 52° from one camera is found, and says so (${f?.evidence[0].id})`);
  ok(!find([['leadElbow2D', 'P4', 10, 0.5]], 'lead-arm-top', 'face-on only'), 'a lead arm that looks straight is not flagged');
  f = find([['leadElbow2D', 'P8', 80, 0.5]], 'chicken-wing', 'face-on only');
  ok(complete(f) && /one camera/.test(f.what), 'a lead elbow seen folding after impact from one camera is found');
  // a good swing, all in range: none of the new findings
  const good = diagnose(result([['handsHeelTop', 'P4', -1], ['headThrust', 'P4', -0.3], ['headThrust', 'P7', 0.3], ['pelvisRot', 'P4', 46], ['thoraxRot', 'P4', 92], ['thoraxRot', 'P7', -25], ['pelvisRot', 'P7', -40], ['transitionLead', 'P4', -40], ['trailElbowTop', 'P4', 20]]));
  ok(!good.findings.some((x) => NEW.includes(x.id) || x.id === 'restricted-turn'), `a swing with every number in range raises none of the new findings (${good.findings.map((x) => x.id).join(', ') || 'none'})`);
  const dd = diagnose(result([['handsHeelTop', 'P4', 14], ['headThrust', 'P7', 5], ['pelvisRot', 'P4', 22], ['transitionLead', 'P4', 130]]));
  ok(dd.focus.length >= 1 && dd.focus.length <= 3 && dd.focus.every((x) => x.score > 0), `four faults at once: a focus of ${dd.focus.length} (${dd.focus.map((x) => x.id).join(', ')}), the rest later`);
}

// ---------- the shoulder dots are not handed back the wrong way round at the top ----------
{
  console.log('\nshoulder dots keep their sides through the backswing');
  const n = 120, truth = [];
  for (let k = 0; k < n; k++) {
    // the shoulders close up toward the top (frames 45-75) as the chest turns, then open again
    const t = Math.sin((Math.PI * k) / (n - 1)), gap = 0.16 * (1 - 0.93 * t);
    const f = Array.from({ length: 33 }, () => [0.5, 0.5, 0, 0.9]);
    f[11] = [0.5 + gap / 2, 0.30 + 0.01 * t, 0, 0.9]; f[12] = [0.5 - gap / 2, 0.30 - 0.01 * t, 0, 0.9];
    f[13] = [0.5 + gap / 2 + 0.02 - 0.10 * t, 0.42 - 0.05 * t, 0, 0.9]; f[14] = [0.5 - gap / 2 - 0.02 - 0.06 * t, 0.42 - 0.08 * t, 0, 0.9];
    truth.push(f);
  }
  const clone = () => truth.map((f) => f.map((p) => p.slice()));
  const worst = (lm) => Math.max(...lm.map((f, k) => Math.hypot(f[11][0] - truth[k][11][0], f[11][1] - truth[k][11][1])));
  const a = clone();
  for (let k = 50; k < 82; k++) [a[k][11], a[k][12]] = [a[k][12], a[k][11]]; // a long swap that starts where the dots overlap
  const fixedA = repairPairSwaps(a, a.map(() => null));
  ok(worst(a) < 1e-9 && fixedA === 32, `a 32-frame swap from the top is put back (${fixedA} frames, worst ${worst(a).toExponential(1)})`);
  const b = clone();
  for (const k of [58, 59, 63, 70]) [b[k][11], b[k][12]] = [b[k][12], b[k][11]];
  repairPairSwaps(b, b.map(() => null));
  ok(worst(b) < 1e-9, 'single flickering frames are put back');
  const c = clone();
  ok(repairPairSwaps(c, c.map(() => null)) === 0, 'a clean swing is left alone');
}

// ---------- frames where the body model scatters the arms are rebuilt from the frames either side ----------
{
  console.log('\nscattered arm frames are rebuilt');
  const n = 90, truth = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1), f = Array.from({ length: 33 }, () => [200, 300, 0, 0.9]);
    f[11] = [230, 200 + 4 * t, 0, 1]; f[12] = [180 + 10 * t, 205, 0, 1];
    f[13] = [215 - 40 * t, 240 - 60 * t, 0, 0.9]; f[14] = [170 - 30 * t, 250 - 50 * t, 0, 0.9];
    f[15] = [190 - 70 * t, 270 - 150 * t, 0, 0.9]; f[16] = [184 - 70 * t, 274 - 150 * t, 0, 0.9];
    truth.push(f);
  }
  const lm = truth.map((f) => f.map((p) => p.slice()));
  for (let k = 40; k < 47; k++) { lm[k][15] = [lm[k][13][0] + 6, lm[k][13][1] + 5, 0, 0.05]; lm[k][16] = [lm[k][12][0] + 30, lm[k][12][1] + 60, 0, 0.3]; lm[k][12] = [lm[k][11][0] - 8, lm[k][11][1] + 2, 0, 1]; }
  const fixed = repairArms(lm, lm.map(() => null), 30);
  const err = (j) => Math.max(...lm.map((f, k) => Math.hypot(f[j][0] - truth[k][j][0], f[j][1] - truth[k][j][1])));
  ok(fixed.length >= 7 && fixed.length <= 11 && err(15) < 4 && err(16) < 4 && err(12) < 2, `seven scattered frames rebuilt (${fixed.length} frames; wrists within ${Math.max(err(15), err(16)).toFixed(1)} px, shoulder ${err(12).toFixed(1)} px)`);
  const clean = truth.map((f) => f.map((p) => p.slice()));
  ok(repairArms(clean, clean.map(() => null), 30).length === 0, 'a clean swing is left alone');
}

// ---------- the 3D drawing keeps steady limbs, without touching the measured frames ----------
{
  const { rigFrames } = await import('../src/engine/rig.js');
  console.log('\n3D limbs keep their length');
  const fr = []; for (let k = 0; k < 20; k++) { const f = Array.from({ length: 33 }, () => [0, 0, 0, 1]); f[11] = [0, 1.4, 0, 1]; f[13] = [0.1, 1.1 + (k % 3) * 0.05, 0.1, 1]; f[15] = [0.1, 0.85, 0.3, 1]; fr.push(f); }
  const before = JSON.stringify(fr), g = rigFrames(fr), L = (f, a, b) => Math.hypot(...[0, 1, 2].map((c) => f[a][c] - f[b][c]));
  ok(new Set(g.map((f) => L(f, 11, 13).toFixed(4))).size === 1 && new Set(g.map((f) => L(f, 13, 15).toFixed(4))).size === 1, 'upper arm and forearm one length all swing');
  ok(JSON.stringify(fr) === before && g.every((f, k) => f[15].join() === fr[k][15].join()), 'hands stay where measured, measured frames untouched');
}

console.log('\nclubhead followed where the shaft is not seen (slow motion; face on only through impact)');
{
  // a dark head on a thin shaft swinging round still hands over a lightly textured scene; the solver saw
  // the shaft in the first and last ten frames and nothing in the twenty between. The drawn head is where
  // the shaft meets it (the hosel), as the solver draws it
  const W = 200, H = 200, hands = [100, 100], L0 = 100, R = 60, rH = 6, Rh = R - rH, sH = 10;
  let sd = 3; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const tex = Float32Array.from({ length: W * H }, () => 185 + 20 * rnd());
  const frame = (ang, show = true) => {
    const g = Float32Array.from(tex), u = [Math.cos(ang), Math.sin(ang)], hd = [hands[0] + u[0] * R, hands[1] + u[1] * R];
    if (show) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = x - hands[0], dy = y - hands[1], t = dx * u[0] + dy * u[1], d = Math.abs(dx * -u[1] + dy * u[0]);
        if (t > 0 && t < R && d < 1.2) g[y * W + x] = 70;
        if (Math.hypot(x - hd[0], y - hd[1]) < rH) g[y * W + x] = 35;
      }
    }
    return { g, hosel: [hands[0] + u[0] * Rh, hands[1] + u[1] * Rh] };
  };
  const run = async (stepDeg, { view = 'dtl', hidden = false, imp = false } = {}) => {
    const n = 40, frames = [], club = [];
    for (let k = 0; k < n; k++) {
      const ang = (200 + stepDeg * k) * Math.PI / 180, seen = k < 10 || k >= 30;
      const f = frame(ang, seen || !hidden);
      frames.push(f);
      // unseen frames carry what a lost solver draws: a wrong angle, nothing to trust
      const a2 = seen ? ang : ang + 1.2, u2 = [Math.cos(a2), Math.sin(a2)];
      club.push({ grip: [hands[0] - u2[0] * sH, hands[1] - u2[1] * sH], head: [hands[0] + u2[0] * Rh, hands[1] + u2[1] * Rh], hands: hands.slice(), theta: a2 * 180 / Math.PI, len: (Rh + sH) / L0, conf: seen ? 1 : 0 });
    }
    const plate = scenePlate(frames.filter((_, k) => k % 4 === 0).map((f) => f.g));
    const tr = { club, clubL0: L0, W, H, view };
    // impact at frame 20: the head is back where it was at address (frame 0 stands in for address here)
    if (imp) club[0] = { ...club[0], head: frames[20].hosel.slice() };
    const filled = await followClubHead(tr, async (k) => frames[k].g, { fs: 240, plate, ...(imp ? { kImp: 20, addrK: 0 } : {}) });
    let worst = 0, minConf = 1;
    for (let k = 10; k < 30; k++) { worst = Math.max(worst, Math.hypot(club[k].head[0] - frames[k].hosel[0], club[k].head[1] - frames[k].hosel[1])); minConf = Math.min(minConf, club[k].conf); }
    return { filled, worst, minConf, club };
  };
  const slow = await run(2);
  ok(slow.filled === 20, `a slow head is followed through all twenty unseen frames (${slow.filled})`);
  ok(slow.worst < 4, `and lands within 4 px of where the shaft meets it (worst ${slow.worst.toFixed(1)} px)`);
  ok(slow.minConf >= 0.5, `and is drawn solid there (lowest confidence ${slow.minConf.toFixed(2)})`);
  let turns = true;
  for (let k = 1; k < 40; k++) if (Math.abs(slow.club[k].theta - slow.club[k - 1].theta) > 10) turns = false;
  ok(turns, 'the drawn angle carries on smoothly into and out of the followed frames');
  const fast = await run(9);
  ok(fast.filled === 20 && fast.worst < 6, `a head moving most of its size a frame (a smear to a patch) is followed by what moves (${fast.filled} filled, worst ${fast.worst.toFixed(1)} px)`);
  let fturns = true;
  for (let k = 1; k < 40; k++) if (Math.abs(fast.club[k].theta - fast.club[k - 1].theta) > 20) fturns = false;
  ok(fturns, 'and its drawn angle carries on round without a jump');
  const gone = await run(9, { hidden: true });
  let kept = 0;
  for (let k = 10; k < 30; k++) if (!gone.club[k].followed) kept++;
  ok(kept >= 14, `a head that cannot be seen is not made up over a long stretch (${kept} of 20 frames left as the solver had them)`);
  const thru = await run(9, { hidden: true, imp: true });
  let tf = 0, tmax = 0;
  for (let k = 10; k < 30; k++) if (thru.club[k].followed) { tf++; tmax = Math.max(tmax, thru.club[k].conf); }
  const e20 = Math.hypot(thru.club[20].head[0] - thru.club[0].head[0], thru.club[20].head[1] - thru.club[0].head[1]);
  ok(tf === 20 && e20 < 10, `through impact the hidden head is bridged by way of the ball (${tf} of 20 filled, ${e20.toFixed(1)} px from it at impact)`);
  ok(tmax <= 0.35, `and drawn faint there, as a guess between frames that had something (highest confidence ${tmax.toFixed(2)})`);
  // face on the shaft is seen side on and the solver's line holds better than a followed head, except
  // through impact, where the shaft is a blur
  const fo = await run(2, { view: 'fo' });
  ok(fo.filled === 0, 'face on, away from impact, nothing is filled (the shaft is seen side on there)');
  const foImp = await run(9, { view: 'fo', imp: true });
  ok(foImp.filled === 20 && foImp.worst < 6, `face on through impact, a fast head the solver lost is followed (${foImp.filled} filled, worst ${foImp.worst.toFixed(1)} px)`);
  ok(foImp.minConf >= 0.5, `and drawn solid, as it was seen (lowest confidence ${foImp.minConf.toFixed(2)})`);
}

console.log('\nimpact is not found at the top when a wrist is lost there');
{
  // face on: hands on an arc round the shoulders (address, a 0.9 s backswing, a short stop, a 0.3 s
  // downswing, the finish). Near the top the body model loses the lead wrist for 60 ms and it flickers to a
  // spot 0.7 m away, as it can on a phone: that jump is faster than the downswing
  const fs = 240, tTake = 0.4, tTop = tTake + 0.9, tTop2 = tTop + 0.08, tImp = tTop2 + 0.3, tFin = tImp + 0.5, n = Math.round((tFin + 0.6) * fs);
  const t = Array.from({ length: n }, (_, k) => k / fs);
  const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));
  const phi = (x) => (x < tTake ? 0 : x < tTop ? 160 * ease((x - tTake) / 0.9) : x < tTop2 ? 160 : x < tImp ? 160 * (1 - ((x - tTop2) / 0.3) ** 2) : x < tFin ? -170 * Math.sin((Math.PI / 2) * ((x - tImp) / 0.5)) : -170);
  const series = (glitch) => ({ t, club: () => null, p: (k, j) => {
    const a = (phi(t[k]) * Math.PI) / 180;
    let x = -0.6 * Math.sin(a), z = 1.4 - 0.6 * Math.cos(a);
    if (j === LM.lwr || j === LM.rwr) {
      if (glitch && j === LM.lwr && t[k] > tTop2 + 0.01 && t[k] < tTop2 + 0.07 && k % 3) { x += 0.7; z -= 0.5; }
      return [x, NaN, z, 1];
    }
    if (j === LM.lsh || j === LM.rsh) return [j === LM.lsh ? 0.2 : -0.2, NaN, 1.45, 1];
    if (j === LM.lhip || j === LM.rhip) return [j === LM.lhip ? 0.15 : -0.15, NaN, 0.95, 1];
    if (j === LM.lel || j === LM.rel) return [x / 2, NaN, (z + 1.45) / 2, 1];
    return [0, NaN, 0.5, 1];
  } });
  const clean = detectSwingEvents(series(false), 'right', 5), lost = detectSwingEvents(series(true), 'right', 5);
  const ms = (ev) => Math.round((ev.P.P7.t - tImp) * 1000);
  ok(Math.abs(ms(clean)) <= 15, `a clean swing: impact ${ms(clean)} ms from the real one`);
  ok(Math.abs(ms(lost)) <= 15, `a wrist lost near the top: impact still ${ms(lost)} ms from the real one, not at the top`);
  const order = ['P4', 'P5', 'P6', 'P7'].map((P) => lost.P[P].t);
  ok(order[3] - order[0] > 0.2, `and the top is ${Math.round((order[3] - order[0]) * 1000)} ms before it (the downswing is not squeezed into the top)`);
  // a clip that stops just after impact (the window can end there), with the lead wrist flickering at
  // address: that flicker is low and fast, but it comes before the hands ever went up
  const nCut = Math.round(tImp * fs) + 3;
  const s0 = series(false), cut = { t: t.slice(0, nCut), club: s0.club, p: (k, j) => {
    const q = s0.p(k, j);
    if (j === LM.lwr && t[k] > 0.1 && t[k] < 0.16 && k % 3) return [q[0] + 0.7, q[1], q[2] - 0.3, 1];
    return q;
  } };
  const cutEv = detectSwingEvents(cut, 'right', 5);
  ok(cutEv.P.P4.t > tTop - 0.15 && Math.abs(ms(cutEv)) <= 25, `a clip that ends at impact, a wrist lost at address: the top at ${Math.round(cutEv.P.P4.t * 1000)} ms (real ${Math.round(tTop * 1000)}), impact ${ms(cutEv)} ms from the real one`);
}

console.log('\nThe end of the shaft, to the pixel (down the line the head sat well down the shaft at P3)');
{
  // a shaft against the sky at an angle half way between two direction bins, ending in a head: the bin's
  // line drifts off the shaft before its end, so the run judged in pieces stops short of the head
  const scene = (W, H, hands, len, thDeg) => {
    const g = new Float32Array(W * H).fill(228);
    const th = (thDeg * Math.PI) / 180, u = [Math.cos(th), Math.sin(th)], nn = [-u[1], u[0]];
    const hx = hands[0] + u[0] * (len + 16), hy = hands[1] + u[1] * (len + 16);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x - hands[0], dy = y - hands[1], a = dx * u[0] + dy * u[1], s = Math.abs(dx * nn[0] + dy * nn[1]);
      if (a >= 0 && a <= len && s <= 1.6) g[y * W + x] = 45;
      if (Math.hypot(x - hx, y - hy) <= 17) g[y * W + x] = 35;
    }
    return g;
  };
  const best = (p) => { let bi = 0; for (let i = 0; i < NB; i++) if (p.sc[i] > p.sc[bi]) bi = i; return bi; };
  const W = 520, H = 520, L0 = 300, len = 330, thDeg = 309, u = [Math.cos((thDeg * Math.PI) / 180), Math.sin((thDeg * Math.PI) / 180)];
  {
    const hands = [110, 430], p = shaftProfile(scene(W, H, hands, len, thDeg), W, H, hands, shaftGeometry(L0), [], []), bi = best(p);
    ok(Math.abs(bi * BIN - thDeg) <= 1, `the line is found at ${bi * BIN}° (the shaft is at ${thDeg}°)`);
    ok(p.ext[bi] < len - 10, `judged in pieces, its run stops short of the head (${p.ext[bi].toFixed(0)} px of ${len})`);
    ok(Math.abs(p.extF[bi] - len) <= 4, `read to the pixel, it ends where the shaft meets the head (${p.extF[bi].toFixed(0)} px)`);
  }
  {
    const hands = [W - 10 - u[0] * len, H - 20], p = shaftProfile(scene(W, H, hands, len, thDeg), W, H, hands, shaftGeometry(L0), [], []), bi = best(p);
    ok(Math.abs(p.extF[bi] - len) <= 4, `with the head at the edge of the frame it still ends there (${p.extF[bi].toFixed(0)} px)`);
  }
  {
    const hands = [W + 40 - u[0] * len, H - 20], p = shaftProfile(scene(W, H, hands, len, thDeg), W, H, hands, shaftGeometry(L0), [], []), bi = best(p);
    ok(Number.isNaN(p.extF[bi]), 'a shaft still seen where the frame ends has no end in the picture');
  }
}

console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
