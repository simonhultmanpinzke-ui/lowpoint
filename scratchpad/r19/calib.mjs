// Round 19: sanity numbers for the key checks on the motion-capture demo swing (a real, skilled swing).
import { demoResult, analyse } from '../r17/mocap.mjs';
import { sides } from '../../src/engine/geometry.js';
const R = demoResult(); const D = analyse(R); const S = sides('right');
const F = R.fused.frames, kOf = (P) => R.P[P].k, M_TO_IN = 39.3701;
const p = (k, j) => F[k][j].slice(0, 3);
const mv = (id, P) => R.metrics[id]?.values?.[P]?.v;
const r1 = (x) => Math.round(x * 10) / 10;
console.log('3D pelvisRot P4/P7', r1(mv('pelvisRot', 'P4')), r1(mv('pelvisRot', 'P7')), 'thoraxRot P4/P7', r1(mv('thoraxRot', 'P4')), r1(mv('thoraxRot', 'P7')));
const kA = kOf('P1');
const wX = (k, a, b) => p(k, a)[0] - p(k, b)[0];
for (const P of ['P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']) {
  const k = kOf(P);
  const rp = wX(k, S.leadHip, S.trailHip) / wX(kA, S.leadHip, S.trailHip), rt = wX(k, S.leadSh, S.trailSh) / wX(kA, S.leadSh, S.trailSh);
  const ac = (r) => Math.acos(Math.max(-1, Math.min(1, r))) * 180 / Math.PI;
  console.log(P, 'pelvis 3D', r1(mv('pelvisRot', P)), '2D', r1(ac(rp)), '| chest 3D', r1(mv('thoraxRot', P)), '2D', r1(ac(rt)));
}
const k4 = kOf('P4');
const hands = (k) => [0, 1, 2].map((i) => (p(k, S.leadWr)[i] + p(k, S.trailWr)[i]) / 2);
console.log('hands - trail heel Y at P4 (in, + toward ball)', r1((hands(k4)[1] - p(k4, S.trailHeel)[1]) * M_TO_IN), ' toe', r1((hands(k4)[1] - p(k4, S.trailToe ?? 32)[1]) * M_TO_IN), 'handDepthTop', r1(mv('handDepthTop', 'P4') ?? NaN));
console.log('trail heel Y', r1(p(k4, S.trailHeel)[1] * M_TO_IN), 'trail sh Y', r1(p(k4, S.trailSh)[1] * M_TO_IN), 'hands Y', r1(hands(k4)[1] * M_TO_IN), 'ball-ish? lead toe Y', r1(p(k4, S.leadToe)[1] * M_TO_IN));
// trail elbow pointing direction at the top, in the down-the-line plane (Y toward ball, Z up)
const sh = p(k4, S.trailSh), el = p(k4, S.trailEl), wr = p(k4, S.trailWr);
const mid = [(sh[0] + wr[0]) / 2, (sh[1] + wr[1]) / 2, (sh[2] + wr[2]) / 2];
const e = [el[0] - mid[0], el[1] - mid[1], el[2] - mid[2]];
console.log('elbow points (deg from straight down, + = behind / away from ball)', r1(Math.atan2(-e[1], -e[2]) * 180 / Math.PI), 'upper arm from down', r1(Math.atan2(-(el[1] - sh[1]), -(el[2] - sh[2])) * 180 / Math.PI));
console.log('elbow bends 3D lead P4/P8', r1(mv('leadElbow', 'P4')), r1(mv('leadElbow', 'P8')), 'trail P4', r1(mv('trailElbow', 'P4')));
console.log('transitionLead', r1(mv('transitionLead', 'P4') ?? NaN), 'order', R.sequence?.order);
console.log('head sway/lift P4,P7', r1(mv('headSway', 'P4')), r1(mv('headSway', 'P7')), r1(mv('headLift', 'P4')), r1(mv('headLift', 'P7')), 'pelvisThrust P7', r1(mv('pelvisThrust', 'P7') ?? NaN), 'trailElbowP6', mv('trailElbowP6', 'P6'));
console.log('findings', D.findings.map((f) => f.id));
