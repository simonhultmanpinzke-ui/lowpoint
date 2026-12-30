// Full-swing measurements at P1–P10 from the fused 3D body, the 2D views and the tracked club.
import { sides } from './geometry.js';
import { LM } from './landmarks.js';
import { clubSpec, headBetween, headCentre, HEAD_CENTRE, readStrike, slerp } from './club3d.js';
import {
  DEG, isNum, jointAngle, angleBetween, mean, wrap180, golfTurn, unwrapDeg, deriv, lowpass, fillGaps, interpAt, M_TO_IN, sub, norm, cross, dot, unit,
} from '../util/math.js';

export const POSITIONS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];
/** The positions a clip stops before: a finish its last frame does not show, and what was only guessed on the way there (events.js). Nothing is measured there. */
export const notInClip = (P) => (P?.P10?.estimated ? ['P8', 'P9', 'P10'].filter((p) => P[p]?.estimated) : []);
export const P_NAMES = {
  P1: 'Address', P2: 'Shaft parallel (back)', P3: 'Lead arm parallel (back)', P4: 'Top', P5: 'Lead arm parallel (down)',
  P6: 'Shaft parallel (down)', P7: 'Impact', P8: 'Shaft parallel (through)', P9: 'Trail arm parallel', P10: 'Finish',
};

// Metric catalogue: label, group, unit, sign wording, which data it needs.
export const SWING_METRICS = {
  pelvisRot: { label: 'Pelvis turn', group: 'Rotation', unit: '°', pos: 'closed', neg: 'open', needs: '3d', def: 'Rotation of the hip line relative to the target line, seen from above.' },
  thoraxRot: { label: 'Chest turn', group: 'Rotation', unit: '°', pos: 'closed', neg: 'open', needs: '3d', def: 'Rotation of the shoulder line relative to the target line, seen from above.' },
  xFactor: { label: 'X-factor', group: 'Rotation', unit: '°', pos: 'chest ahead', neg: 'pelvis ahead', needs: '3d', def: 'Chest turn minus pelvis turn (separation).' },
  pelvisSway: { label: 'Pelvis sway', group: 'Body motion', unit: 'in', pos: 'toward target', neg: 'away from target', needs: 'fo', def: 'Side-to-side movement of the pelvis centre since address.' },
  pelvisThrust: { label: 'Pelvis thrust', group: 'Body motion', unit: 'in', pos: 'toward ball', neg: 'away from ball', needs: 'dtl', def: 'Movement of the pelvis centre toward or away from the ball since address. Large positive values at impact are early extension.' },
  pelvisLift: { label: 'Pelvis lift', group: 'Body motion', unit: 'in', pos: 'up', neg: 'down', needs: 'any', def: 'Vertical movement of the pelvis centre since address.' },
  thoraxSway: { label: 'Chest sway', group: 'Body motion', unit: 'in', pos: 'toward target', neg: 'away from target', needs: 'fo', def: 'Side-to-side movement of the chest since address.' },
  thoraxThrust: { label: 'Chest thrust', group: 'Body motion', unit: 'in', pos: 'toward ball', neg: 'away from ball', needs: 'dtl', def: 'Movement of the chest toward or away from the ball since address.' },
  thoraxLift: { label: 'Chest lift', group: 'Body motion', unit: 'in', pos: 'up', neg: 'down', needs: 'any', def: 'Vertical movement of the chest since address.' },
  headSway: { label: 'Head sway', group: 'Head', unit: 'in', pos: 'toward target', neg: 'away from target', needs: 'fo', def: 'Side-to-side head movement since address.' },
  headLift: { label: 'Head height', group: 'Head', unit: 'in', pos: 'up', neg: 'down', needs: 'any', def: 'Vertical head movement since address.' },
  headThrust: { label: 'Head depth', group: 'Head', unit: 'in', pos: 'toward ball', neg: 'away from ball', needs: 'dtl', def: 'Head movement toward or away from the ball since address.' },
  thoraxBend: { label: 'Forward bend', group: 'Posture', unit: '°', pos: 'bent over', neg: 'behind vertical', needs: '3d', def: 'Forward tilt of the spine (pelvis to shoulders) from vertical, in the chest’s own frame.' },
  spineTilt: { label: 'Side bend', group: 'Posture', unit: '°', pos: 'toward trail side', neg: 'toward lead side', needs: '3d', def: 'Sideways tilt of the spine in the chest’s own frame.' },
  shoulderTilt: { label: 'Shoulder tilt', group: 'Posture', unit: '°', pos: 'lead shoulder lower', neg: 'trail shoulder lower', needs: 'any', def: 'Angle of the shoulder line to the horizontal.' },
  pelvisTilt: { label: 'Pelvis tilt', group: 'Posture', unit: '°', pos: 'lead hip higher', neg: 'lead hip lower', needs: 'any', def: 'Angle of the hip line to the horizontal.' },
  spineDTL: { label: 'Spine angle (down the line)', group: 'Posture', unit: '°', pos: 'more bent', neg: 'more upright', needs: 'dtl', def: 'Hip-to-shoulder line from vertical as seen down the line. Losing it before impact is a sign of early extension.' },
  leadKnee: { label: 'Lead knee flex', group: 'Lower body', unit: '°', pos: 'more flexed', neg: '', needs: '3d', def: '0° is a straight leg.' },
  trailKnee: { label: 'Trail knee flex', group: 'Lower body', unit: '°', pos: 'more flexed', neg: '', needs: '3d', def: '0° is a straight leg.' },
  leadHeelTop: { label: 'Lead heel lift', group: 'Lower body', unit: 'in', pos: 'lifted', neg: '', needs: 'any', def: 'Height of the lead heel above its address height.' },
  trailHeelImpact: { label: 'Trail heel lift', group: 'Lower body', unit: 'in', pos: 'lifted', neg: '', needs: 'any', def: 'Height of the trail heel above its address height.' },
  trailHeelTiming: { label: 'Trail heel release', group: 'Lower body', unit: 'ms', pos: 'after impact', neg: 'before impact', needs: 'any', def: 'When the trail heel first rises 0.6 in, relative to impact.' },
  leadFootSpin: { label: 'Lead foot spin-out', group: 'Lower body', unit: '°', pos: 'opened', neg: '', needs: '3d', def: 'How far the lead foot rotates open from impact to finish.' },
  com: { label: 'Centre of mass', group: 'Lower body', unit: '%', pos: 'toward lead foot', neg: '', needs: 'fo', def: 'Estimated centre of mass between the feet: 0% over the trail ankle, 100% over the lead ankle. A body-segment estimate, not a pressure reading.' },
  leadElbow: { label: 'Lead elbow bend', group: 'Arms & wrists', unit: '°', pos: 'bent', neg: '', needs: '3d', def: '0° is a straight arm.' },
  trailElbow: { label: 'Trail elbow bend', group: 'Arms & wrists', unit: '°', pos: 'bent', neg: '', needs: '3d', def: '0° is a straight arm.' },
  armShaft: { label: 'Lead arm–shaft angle', group: 'Arms & wrists', unit: '°', pos: '', neg: '', needs: 'club-fo', def: 'Angle at the hands between the lead arm and the shaft, face on. Smaller means more wrist hinge (lag).' },
  armHang: { label: 'Arm hang', group: 'Setup', unit: 'in', pos: 'hands outside shoulders', neg: 'hands inside shoulders', needs: 'dtl', def: 'Horizontal distance from the trail shoulder to the hands at address, down the line.' },
  ballPos: { label: 'Ball position', group: 'Setup', unit: '%', pos: 'forward', neg: '', needs: 'club-fo', def: 'The ball between the ankles at address, taken from where the clubhead lies: 0% trail ankle, 50% centre, 100% lead ankle. A phone standing a little to one side moves it, so it is a guide.' },
  stanceRatio: { label: 'Stance width', group: 'Setup', unit: '× shoulders', pos: 'wider', neg: '', needs: 'fo', def: 'Distance between the ankles divided by the width of the shoulders, tip to tip.' },
  shaftLean: { label: 'Shaft lean', group: 'Club', unit: '°', pos: 'hands ahead', neg: 'hands behind', needs: 'club-fo', def: 'Shaft angle from vertical, face on.' },
  handsAhead: { label: 'Hands ahead of clubhead', group: 'Club', unit: 'in', pos: 'ahead', neg: 'behind', needs: 'club-fo', def: 'How far the hands lead the clubhead toward the target at impact.' },
  attackAngle: { label: 'Attack angle', group: 'Club', unit: '°', pos: 'up', neg: 'down', needs: 'club-fo', def: 'Vertical direction of the clubhead through impact, face on. Estimated from video.' },
  clubPath: { label: 'Club path', group: 'Club', unit: '°', pos: 'in-to-out', neg: 'out-to-in', needs: 'club3d', def: 'Horizontal direction of the clubhead through impact. Estimated from video, surest with both cameras.' },
  clubSpeed: { label: 'Clubhead speed', group: 'Club', unit: 'mph', pos: '', neg: '', needs: 'club-fo', def: 'Estimated from video; motion blur makes this approximate.' },
  p2HeadVsHands: { label: 'Clubhead vs hands at P2', group: 'Plane', unit: 'in', pos: 'outside hands', neg: 'inside hands', needs: 'club-dtl', def: 'Down the line: where the clubhead sits relative to the hands when the shaft is parallel.' },
  shaftPointsP3: { label: 'Shaft line at P3', group: 'Plane', unit: 'in', pos: 'outside ball (steep)', neg: 'inside ball (flat)', needs: 'club-dtl', def: 'Down the line: where the butt-end line of the shaft meets the ground, relative to the ball.' },
  shaftPointsP5: { label: 'Shaft line at P5', group: 'Plane', unit: 'in', pos: 'outside ball (steep)', neg: 'inside ball (shallow)', needs: 'club-dtl', def: 'Down the line: where the butt-end line meets the ground in the downswing, relative to the ball.' },
  p6HeadVsHands: { label: 'Clubhead vs hands at P6', group: 'Plane', unit: 'in', pos: 'outside hands (steep)', neg: 'behind hands (shallow)', needs: 'club-dtl', def: 'Down the line: clubhead position relative to the hands with the shaft parallel in the downswing.' },
  headPathP6: { label: 'Downswing clubhead path', group: 'Plane', unit: 'in', pos: 'outside backswing', neg: 'inside backswing', needs: 'club-dtl', def: 'Down the line: the clubhead coming down compared with the clubhead going back at the same height, about where the shaft is parallel. Well outside is over the top.' },
  handPathP5: { label: 'Downswing hand path', group: 'Plane', unit: 'in', pos: 'outside backswing', neg: 'inside backswing', needs: 'dtl', def: 'Down the line: hands in the downswing compared with the backswing at the same height. Positive is over the top.' },
  trailElbowP6: { label: 'Trail elbow at P6', group: 'Plane', unit: 'in', pos: 'in front of hip', neg: 'behind hip', needs: 'dtl', def: 'Down the line: trail elbow relative to the trail hip.' },
  handleRise: { label: 'Handle height at impact', group: 'Plane', unit: 'in', pos: 'higher than address', neg: 'lower', needs: 'dtl', def: 'Hands height at impact compared with address.' },
  topShaftAim: { label: 'Shaft at the top: across / laid off', group: 'Plane', unit: '°', pos: 'across the line', neg: 'laid off', needs: 'club3d', def: 'Direction the shaft points at the top relative to the target line, seen from above.' },
  topShaftElev: { label: 'Shaft at the top: length', group: 'Plane', unit: '°', pos: 'short of parallel', neg: 'past parallel', needs: 'club-any', def: 'Shaft angle above (short) or below (past) horizontal at the top.' },
  handDepthTop: { label: 'Hand depth at the top', group: 'Plane', unit: 'in', pos: 'outside trail shoulder', neg: 'deep (behind)', needs: 'dtl', def: 'Hands relative to the trail shoulder toward or away from the ball at the top.' },
  handHeightTop: { label: 'Hand height at the top', group: 'Plane', unit: 'in', pos: 'above trail shoulder', neg: 'below', needs: 'any', def: 'Hands height above the trail shoulder at the top.' },
  bsPlane: { label: 'Backswing plane', group: 'Plane', unit: '°', pos: '', neg: '', needs: 'club3d', def: 'Inclination from the ground of the plane the club moves on in the backswing (P2–P4).' },
  dsPlane: { label: 'Downswing plane', group: 'Plane', unit: '°', pos: '', neg: '', needs: 'club3d', def: 'Inclination of the downswing plane (P5–P7).' },
  planeShift: { label: 'Plane shift', group: 'Plane', unit: '°', pos: 'steeper down', neg: 'shallower down', needs: 'club3d', def: 'Downswing plane minus backswing plane.' },
  tempoRatio: { label: 'Tempo', group: 'Sequence & tempo', unit: ': 1', pos: '', neg: '', needs: 'any', def: 'Backswing time divided by downswing time.' },
  backswingTime: { label: 'Backswing time', group: 'Sequence & tempo', unit: 's', pos: '', neg: '', needs: 'any', def: 'Takeaway to the top, real time.' },
  downswingTime: { label: 'Downswing time', group: 'Sequence & tempo', unit: 's', pos: '', neg: '', needs: 'any', def: 'Top to impact, real time.' },
  transitionLead: { label: 'Pelvis starts down', group: 'Sequence & tempo', unit: 'ms', pos: 'after top', neg: 'before the arms finish', needs: '3d', def: 'When the pelvis starts rotating toward the target, relative to the top of the swing.' },
  seqPelvisPeak: { label: 'Pelvis peak speed', group: 'Sequence & tempo', unit: '°/s', pos: '', neg: '', needs: '3d', def: 'Peak rotation speed of the pelvis in the downswing.' },
  seqThoraxPeak: { label: 'Chest peak speed', group: 'Sequence & tempo', unit: '°/s', pos: '', neg: '', needs: '3d', def: 'Peak rotation speed of the chest in the downswing.' },
  seqArmPeak: { label: 'Lead arm peak speed', group: 'Sequence & tempo', unit: '°/s', pos: '', neg: '', needs: '3d', def: 'Peak angular speed of the lead arm in the downswing.' },
  seqClubPeak: { label: 'Club peak speed', group: 'Sequence & tempo', unit: '°/s', pos: '', neg: '', needs: 'club-any', def: 'Peak angular speed of the shaft in the downswing.' },
  // the key checks (see checks.js): arm depth and the trail elbow down the line, and, when only the face-on
  // camera saw the swing, the turn from how much narrower the hips and shoulders look, and elbow angles as seen
  handsHeelTop: { label: 'Arm depth at the top', group: 'Arms & wrists', unit: 'in', pos: 'toward the ball (shallow)', neg: 'behind the heels (deep)', needs: 'dtl', def: 'Down the line: the hands at the top against a line straight up from the back of the heels. On the line or a little behind it is good depth.' },
  trailElbowTop: { label: 'Trail elbow at the top', group: 'Arms & wrists', unit: '°', pos: 'points behind you', neg: 'points toward the ball', needs: 'dtl', def: 'Down the line: which way the folded trail elbow points at the top, from straight down (0°). Pointing well behind you is a flying elbow.' },
  pelvisTurnFO: { label: 'Pelvis turn (face on)', group: 'Rotation', unit: '°', pos: 'closed', neg: 'open', needs: 'fo', def: 'Hip turn from address, from how much narrower the hip line looks face on. Used when there is no down-the-line video.' },
  thoraxTurnFO: { label: 'Chest turn (face on)', group: 'Rotation', unit: '°', pos: 'closed', neg: 'open', needs: 'fo', def: 'Shoulder turn from address, from how much narrower the shoulder line looks face on. Used when there is no down-the-line video.' },
  transitionFO: { label: 'Pelvis starts down (face on)', group: 'Sequence & tempo', unit: 'ms', pos: 'after top', neg: 'before the arms finish', needs: 'fo', def: 'When the hips start turning back toward the target, relative to the top, from the face-on turn.' },
  leadElbow2D: { label: 'Lead elbow bend (as seen)', group: 'Arms & wrists', unit: '°', pos: 'bent', neg: '', needs: 'any', def: 'The lead elbow angle as one camera sees it. A straight arm always looks straight; a bent one can look more or less bent than it is.' },
  trailElbow2D: { label: 'Trail elbow bend (as seen)', group: 'Arms & wrists', unit: '°', pos: 'bent', neg: '', needs: 'any', def: 'The trail elbow angle as one camera sees it, so only a rough guide.' },
  handDepthAddress: { label: 'Hands height at address', group: 'Setup', unit: 'in', pos: '', neg: '', needs: 'any', def: 'Height of the hands above the ground at address.' },
};

// ---------------------------------------------------------------------------------------------

function jacobiEigen(A) {
  // symmetric 3x3; returns { values, vectors (columns) }
  const a = A.map((r) => r.slice());
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = a[0][1] ** 2 + a[0][2] ** 2 + a[1][2] ** 2;
    if (off < 1e-14) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-14) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  return { values: [a[0][0], a[1][1], a[2][2]], vectors: v };
}

export function fitPlane(points) {
  const n = points.length;
  if (n < 4) return null;
  const c = [0, 1, 2].map((i) => mean(points.map((p) => p[i])));
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) {
    const d = sub(p, c);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j];
  }
  const { values, vectors } = jacobiEigen(C);
  const mi = values.indexOf(Math.min(...values));
  let nrm = [vectors[0][mi], vectors[1][mi], vectors[2][mi]];
  if (nrm[2] < 0) nrm = nrm.map((x) => -x);
  const incl = Math.acos(Math.min(1, Math.abs(nrm[2]))) * DEG; // angle of plane from ground
  // horizontal direction lying in the plane (aim), oriented toward +X
  let h = cross(nrm, [0, 0, 1]);
  if (h[0] < 0) h = h.map((x) => -x);
  const aim = Math.atan2(h[1], h[0]) * DEG;
  return { normal: nrm, center: c, incl, aim };
}

/**
 * @param ctx {
 *   t, frames (fused [k][j][X,Y,Z,v]), mode, P (events with k), takeaway,
 *   fo, dtl: { t (master clock), canon:[k][j][h,z,v], club:[{grip:[h,z],head:[h,z],conf}]|null, cal },
 *   club3: [{grip,head,conf}|null] | null, hand, club (name)
 * }
 */

/** The heading of the line through the ankles at address (degrees from the target line), 0 where it cannot be a stance. */
export function stanceLine(F, kA, S) {
  const a = []; for (let k = Math.max(0, kA - 3); k <= Math.min(F.length - 1, kA + 3); k++) { const p = F[k][S.leadAnk], q = F[k][S.trailAnk]; a.push(Math.atan2(p[1] - q[1], p[0] - q[0]) * DEG); }
  a.sort((x, y) => x - y); const h = a[a.length >> 1]; return Number.isFinite(h) && Math.abs(h) < 25 ? h : 0;
}

// The width of the shoulders as golfers mean it, tip to tip, from the two joints, which sit further in: 33 cm apart on a golfer of 1.78 m (15 real
// clips from the front), whose shoulders are taken as about 42 cm wide. That is an estimate: healthline.com/health/average-shoulder-width gives 41.1 cm for US
// men, and the survey it names (CDC Vital and Health Statistics 11/249) could not be checked for it
export const shoulderWidth = (a, b) => 1.27 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const BALL_R = 0.0213;

/** What a swing can physically produce, in each metric's unit. Outside these a reading is a failed measurement. */
const PLAUSIBLE = {
  ballPos: [-60, 160], stanceRatio: [0.45, 2.6], clubSpeed: [25, 160], attackAngle: [-20, 20],
  clubPath: [-25, 25], shaftLean: [-50, 50], handsAhead: [-12, 16], tempoRatio: [0.8, 8], backswingTime: [0.3, 2],
  // a full swing comes down in 0.2 to 0.45 s; longer means the clip's speed is set wrong (slow motion)
  downswingTime: [0.12, 0.6], trailHeelTiming: [-700, 900], armShaft: [35, 200],
  // centre of mass between the ankles (0% trail, 100% lead): outside the feet means the feet were lost
  com: [-40, 140],
  // face-on turn from the width of the hip or shoulder line: past these the body model has crossed the two
  // sides over (on a test clip the chest read 144° at the top), not a real turn
  pelvisTurnFO: [-120, 80], thoraxTurnFO: [-135, 125],
};

export function computeSwingMetrics(ctx) {
  const S = sides(ctx.hand);
  const F = ctx.frames, T = ctx.t;
  const n = T.length;
  const two = ctx.mode === 'two-view';
  const hasFO = !!ctx.fo, hasDTL = !!ctx.dtl;
  const kOf = (P) => ctx.P[P].k;
  // a landmark is [x, y, z, visibility]: positions are read as x, y, z only, or the visibility would join
  // the vector maths as a fourth axis (an elbow angle that changes with how well the wrist was seen)
  // k may lie between two frames: a position is passed at its own moment, and in the downswing the club turns 10 degrees and more
  // from one frame to the next
  const between = new Map();
  const frameAt = (k) => {
    if (Number.isInteger(k)) return F[k];
    if (!between.has(k)) { const i = Math.floor(k), u = k - i, A = F[i], B = F[i + 1]; between.set(k, A.map((q, j) => q.map((x, c) => (c < 3 ? x + (B[j][c] - x) * u : Math.min(x, B[j][c]))))); }
    return between.get(k);
  };
  const along = (a, k) => { const i = Math.floor(k); return i === k ? a[k] : a[i] + (a[i + 1] - a[i]) * (k - i); };
  const p = (k, j) => { const q = frameAt(k)[j]; return [q[0], q[1], q[2]]; };
  const v = (k, j) => frameAt(k)[j][3] ?? 1;
  const midp = (a, b) => [0, 1, 2].map((i) => (a[i] + b[i]) / 2);
  const hipMid = (k) => midp(p(k, S.leadHip), p(k, S.trailHip));
  const shMid = (k) => midp(p(k, S.leadSh), p(k, S.trailSh));
  const chest = (k) => { const h = hipMid(k), s = shMid(k); return [0, 1, 2].map((i) => h[i] + 0.72 * (s[i] - h[i])); };
  const head = (k) => { const a = p(k, LM.lear), b = p(k, LM.rear), c = p(k, LM.nose); return [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3); };
  const handsP = (k) => midp(p(k, S.leadWr), p(k, S.trailWr));
  const heading = (a, b) => Math.atan2(a[1] - b[1], a[0] - b[0]) * DEG; // lead minus trail, from +X toward +Y
  const kA = kOf('P1');
  // the moment itself, as a frame with a fraction: where the positions were found between two frames, and the strike where the head meets the ball
  const strikeAt = ctx.solved && ctx.club3d?.[kA] && ctx.club3d[kOf('P7')] ? readStrike({ head: ctx.club3d.map((c) => headCentre(c, clubSpec(ctx.club, 'swing'))), hands: T.map((_, k) => handsP(k)), shaft: ctx.club3d.map((c) => c && c.axis), t: T, kA, k7: kOf('P7') }) : null;
  const xOf = (P) => {
    const { k, t } = ctx.P[P]; if (P === 'P7' && strikeAt) return strikeAt.x; if (!isNum(t) || P === 'P1') return k;
    const i = t < T[k] ? k - 1 : k; if (i < 0 || i > n - 2) return k; const x = i + (t - T[i]) / (T[i + 1] - T[i]); return Math.abs(x - k) <= 0.51 ? x : k;
  };

  // per-view interpolation at master time
  // each view has its own clock; tmap converts master time to that view's time (identity for the master)
  const vt = (view, k) => (ctx[view] && ctx[view].tmap ? ctx[view].tmap(along(T, k)) : along(T, k));
  const viewPt = (view, k, j) => {
    const V = ctx[view]; if (!V) return null;
    const t = vt(view, k), ts = V.t;
    return [interpAt(ts, V.canon.map((f) => f[j][0]), t), interpAt(ts, V.canon.map((f) => f[j][1]), t), interpAt(ts, V.canon.map((f) => f[j][2]), t)];
  };
  // cache canonical columns to avoid repeated maps
  const colCache = new Map();
  const viewCol = (view, j, c) => {
    const key = view + j + ':' + c;
    if (!colCache.has(key)) colCache.set(key, ctx[view].canon.map((f) => f[j][c]));
    return colCache.get(key);
  };
  const onPicture = (view, k, j) => {
    const V = ctx[view]; if (!V) return null;
    const t = vt(view, k);
    return [interpAt(V.t, viewCol(view, j, 0), t), interpAt(V.t, viewCol(view, j, 1), t), interpAt(V.t, viewCol(view, j, 2), t)];
  };
  // What a camera standing exactly face on, or exactly behind, would see: [across, up, how sure]. The phone hardly ever stands
  // there, things nearer to it look larger, and the body model's hips sit low, so where the golfer is solved in 3D it is read
  // from that and not from the picture (57 swings with known answers: spine angle from behind 5.0 -> 0.9 degrees off at address)
  const vp = (view, k, j) => {
    if (!ctx[view]) return null; if (!ctx.solved) return onPicture(view, k, j);
    const q = frameAt(k)[j]; return [q[view === 'fo' ? 0 : 1], q[2], q[3] ?? 1];
  };
  // the club as solved for the whole swing (clubdirs.js): the middle of its head and which way its shaft points
  const club3 = T.map((_, k) => { const c = ctx.solved && ctx.club3d?.[k]; return c ? { grip: c.grip, head: headCentre(c, clubSpec(ctx.club, 'swing')), axis: c.axis, conf: c.conf } : null; });
  const clubAt = (k) => { // between two frames it turns about the hands
    if (Number.isInteger(k)) return club3[k]; const i = Math.floor(k), a = club3[i], b = club3[i + 1]; if (!a || !b) return null;
    return { head: headBetween(club3.map((c) => c?.head), T.map((_, q) => handsP(q)), k), axis: slerp(a.axis, b.axis, k - i), conf: Math.min(a.conf, b.conf) };
  };
  const clubCols = new Map();
  const vclub = (view, k) => {
    const V = ctx[view]; if (!V || !V.club) return null;
    const c3 = clubAt(k); if (c3) { const { head, axis, conf } = c3, a = view === 'fo' ? 0 : 1; return { grip: [head[a] + 0.9 * axis[a], head[2] + 0.9 * axis[2]], head: [head[a], head[2]], conf }; }
    if (!clubCols.has(view)) {
      clubCols.set(view, {
        gh: V.club.map((c) => c.grip[0]), gz: V.club.map((c) => c.grip[1]), hh: V.club.map((c) => c.head[0]), hz: V.club.map((c) => c.head[1]), cf: V.club.map((c) => c.conf),
      });
    }
    const C = clubCols.get(view), t = vt(view, k);
    return { grip: [interpAt(V.t, C.gh, t), interpAt(V.t, C.gz, t)], head: [interpAt(V.t, C.hh, t), interpAt(V.t, C.hz, t)], conf: interpAt(V.t, C.cf, t) };
  };
  void viewPt;

  const out = {};
  let strike = null; // where the head met the ball and how (readStrike)
  const gone = notInClip(ctx.P);
  const put = (id, P, val, conf = 1, extra = {}) => {
    if (!isNum(val) || gone.includes(P)) return;
    // a value no swing produces is a failed measurement (a lost club, a mislabelled camera): leave it out
    // rather than show it and judge it against the tour
    const B = PLAUSIBLE[id];
    if (B && (val < B[0] || val > B[1])) return;
    if (!out[id]) out[id] = { id, ...SWING_METRICS[id], values: {} };
    out[id].values[P] = { v: val, conf: Math.max(0, Math.min(1, conf)), ...extra };
  };
  const visConf = (k, js) => Math.min(...js.map((j) => v(k, j)));
  // From one camera, anything that needs depth (turn, forward and side bend, knee and elbow angles) is
  // the body model's guess along the camera's line of sight. It is shown, but too unsure to score or coach.
  // A body solved as one (body3d.js) knows its turns, bends and joints from a single camera too: on golfers it was never
  // shown, turns are typically within 5 to 8 degrees. Good enough to coach on, with less weight than two cameras give.
  const depthConf = two ? 1 : ctx.solved ? 0.62 : 0.3;

  // ---------- rotation, posture, body motion ----------
  const pelvisH = T.map((_, k) => heading(p(k, S.leadHip), p(k, S.trailHip)));
  const thoraxH = T.map((_, k) => heading(p(k, S.leadSh), p(k, S.trailSh)));
  const pelvisU = unwrapDeg(pelvisH), thoraxU = unwrapDeg(thoraxH);
  // anchor so address sits within (-180,180]
  const fixA = (u, a) => { const d = wrap180(u[a]) - u[a]; return u.map((x) => x + d); };
  // with one camera the body model's heading at address is mostly its own depth error, not the
  // golfer's alignment: turn is measured from address, so address reads 0
  // a solved body's turns are counted from the line through the ankles at address, the golfer's own stance: a camera that
  // is not quite square to the target then does not read as a turn
  const stance = ctx.solved ? stanceLine(F, kA, S) : 0;
  const zeroA = (u) => (ctx.solved ? u.map((x) => x - stance) : two ? u : u.map((x) => x - u[kA]));
  const pel = zeroA(fixA(pelvisU, kA)).map(golfTurn), tho = zeroA(fixA(thoraxU, kA)).map(golfTurn);
  const hA = hipMid(kA), cA = chest(kA), headA = head(kA);

  const trunkFrame = (k) => {
    const L = sub(p(k, S.leadSh), p(k, S.trailSh));
    const lh = unit([L[0], L[1], 0]);
    const f = [-lh[1], lh[0], 0];
    const Tr = sub(shMid(k), hipMid(k));
    return { lh, f, Tr };
  };

  for (const P of POSITIONS) {
    const k = xOf(P);
    const cRot = visConf(k, [S.leadHip, S.trailHip]) * depthConf;
    put('pelvisRot', P, along(pel, k), cRot);
    put('thoraxRot', P, along(tho, k), visConf(k, [S.leadSh, S.trailSh]) * depthConf);
    put('xFactor', P, along(tho, k) - along(pel, k), cRot);
    const hm = hipMid(k), ch = chest(k), hd = head(k);
    if (hasFO || two) { put('pelvisSway', P, (hm[0] - hA[0]) * M_TO_IN, hasFO ? 0.9 : 0.4); put('thoraxSway', P, (ch[0] - cA[0]) * M_TO_IN, hasFO ? 0.85 : 0.4); put('headSway', P, (hd[0] - headA[0]) * M_TO_IN, hasFO ? 0.9 : 0.4); }
    if (hasDTL) { put('pelvisThrust', P, (hm[1] - hA[1]) * M_TO_IN, 0.8); put('thoraxThrust', P, (ch[1] - cA[1]) * M_TO_IN, 0.8); put('headThrust', P, (hd[1] - headA[1]) * M_TO_IN, 0.85); }
    put('pelvisLift', P, (hm[2] - hA[2]) * M_TO_IN, 0.85);
    put('thoraxLift', P, (ch[2] - cA[2]) * M_TO_IN, 0.85);
    put('headLift', P, (hd[2] - headA[2]) * M_TO_IN, 0.9);
    const { lh, f, Tr } = trunkFrame(k);
    const bend = Math.atan2(dot(Tr, f), Tr[2]) * DEG;
    const side = Math.atan2(-dot(Tr, lh), Tr[2]) * DEG;
    put('thoraxBend', P, bend, depthConf * 0.9);
    // at address the side bend is small and hardly shows in the body points: on 75 made swings the reading followed it by a tenth to a quarter. Not judged there
    put('spineTilt', P, side, depthConf * (P === 'P1' ? 0.4 : 0.85));
    const Ls = p(k, S.leadSh), Ts = p(k, S.trailSh);
    const horizS = Math.hypot(Ls[0] - Ts[0], Ls[1] - Ts[1]);
    // tilt is seen square on from face on; down the line it rests on the model's depth
    put('shoulderTilt', P, Math.atan2(Ts[2] - Ls[2], horizS) * DEG, visConf(k, [S.leadSh, S.trailSh]) * (two ? 1 : hasFO ? 0.75 : 0.3));
    const Lh = p(k, S.leadHip), Th = p(k, S.trailHip);
    const horizH = Math.hypot(Lh[0] - Th[0], Lh[1] - Th[1]);
    // the tilt of the hips does not show in the body points at all: on 75 made swings it read 0 to 4 degrees whatever it was (-11 to 12), with two phones too.
    // Shown as less certain, not judged
    put('pelvisTilt', P, Math.atan2(Lh[2] - Th[2], horizH) * DEG, visConf(k, [S.leadHip, S.trailHip]) * (two ? 0.4 : hasFO ? 0.35 : 0.25));
    put('leadKnee', P, 180 - jointAngle(p(k, S.leadHip), p(k, S.leadKnee), p(k, S.leadAnk)), visConf(k, [S.leadKnee]) * depthConf);
    put('trailKnee', P, 180 - jointAngle(p(k, S.trailHip), p(k, S.trailKnee), p(k, S.trailAnk)), visConf(k, [S.trailKnee]) * depthConf);
    put('leadElbow', P, 180 - jointAngle(p(k, S.leadSh), p(k, S.leadEl), p(k, S.leadWr)), visConf(k, [S.leadEl, S.leadWr]) * depthConf);
    put('trailElbow', P, 180 - jointAngle(p(k, S.trailSh), p(k, S.trailEl), p(k, S.trailWr)), visConf(k, [S.trailEl, S.trailWr]) * depthConf);
    // centre of mass (segment model), lateral position between ankles
    const com = centreOfMass(frameAt(k), S);
    const la = p(k, S.leadAnk), ta = p(k, S.trailAnk);
    if (hasFO || two) put('com', P, (com[0] - ta[0]) / ((la[0] - ta[0]) || 1e-6) * 100, 0.6);
    // spine angle down the line (2D), from the middle of the hips to the middle of the shoulders: the
    // trail shoulder alone swings back and up as the chest turns and would read as standing up
    if (hasDTL) {
      const s1 = vp('dtl', k, S.trailSh), s2 = vp('dtl', k, S.leadSh), h1 = vp('dtl', k, S.trailHip), h2 = vp('dtl', k, S.leadHip);
      if (s1 && s2 && h1 && h2) {
        const sh = [(s1[0] + s2[0]) / 2, (s1[1] + s2[1]) / 2], hp = [(h1[0] + h2[0]) / 2, (h1[1] + h2[1]) / 2];
        put('spineDTL', P, Math.atan2(sh[0] - hp[0], sh[1] - hp[1]) * DEG, Math.min(s1[2], h1[2], Math.max(s2[2], 0.6), Math.max(h2[2], 0.6)));
      }
    }
  }

  // ---------- feet ----------
  const heelZ = (k, j) => p(k, j)[2];
  const kTop = kOf('P4'), kImp = kOf('P7');
  put('leadHeelTop', 'P4', (heelZ(kTop, S.leadHeel) - heelZ(kA, S.leadHeel)) * M_TO_IN, visConf(kTop, [S.leadHeel]) * 0.7);
  put('trailHeelImpact', 'P7', (heelZ(kImp, S.trailHeel) - heelZ(kA, S.trailHeel)) * M_TO_IN, visConf(kImp, [S.trailHeel]) * 0.7);
  for (const P of ['P8', 'P10']) put('trailHeelImpact', P, (heelZ(kOf(P), S.trailHeel) - heelZ(kA, S.trailHeel)) * M_TO_IN, 0.6);
  {
    // The rise is measured from where the heel sits at the top, where the trail heel is down: measured
    // from address, a heel that reads a little high at the top (the body rising, or a dark foot on a
    // backlit clip) "released" at the top itself. A rise already under way at the top is not timed.
    const zAt = (k) => { const zs = []; for (let i = Math.max(0, k - 2); i <= Math.min(n - 1, k + 2); i++) zs.push(heelZ(i, S.trailHeel)); zs.sort((a, b) => a - b); return zs[zs.length >> 1]; };
    const z0 = zAt(kTop);
    const lifted = (z0 - zAt(kA)) * M_TO_IN > 1.5;
    let kr = -1;
    for (let k = kTop + 1; k < n; k++) if ((heelZ(k, S.trailHeel) - z0) * M_TO_IN > 0.6) { kr = k; break; }
    if (kr > kTop + 1 && !lifted) put('trailHeelTiming', 'P7', (T[kr] - T[kImp]) * 1000, visConf(kImp, [S.trailHeel]) * 0.6);
  }
  {
    const footH = (k) => heading(p(k, S.leadToe), p(k, S.leadHeel));
    const d = wrap180(footH(kOf('P10')) - footH(kImp));
    put('leadFootSpin', 'P10', -d, two ? 0.6 : 0.35);
  }

  // ---------- setup ----------
  {
    const la = p(kA, S.leadAnk), ta = p(kA, S.trailAnk), ls = p(kA, S.leadSh), ts = p(kA, S.trailSh);
    put('stanceRatio', 'P1', Math.abs(la[0] - ta[0]) / (shoulderWidth(ls, ts) || 1), hasFO ? 0.85 : 0.4);
    put('handDepthAddress', 'P1', handsP(kA)[2] * M_TO_IN, 0.8);
    if (hasDTL) {
      const sh = vp('dtl', kA, S.trailSh), w1 = vp('dtl', kA, S.leadWr), w2 = vp('dtl', kA, S.trailWr);
      put('armHang', 'P1', ((w1[0] + w2[0]) / 2 - sh[0]) * M_TO_IN, 0.8);
    }
  }

  // ---------- club, face-on ----------
  if (hasFO && ctx.fo.club) {
    for (const P of POSITIONS) {
      const k = xOf(P), c = vclub('fo', k);
      if (!c) continue;
      const sh = vp('fo', k, S.leadSh), wr = vp('fo', k, S.leadWr);
      const armV = [sh[0] - wr[0], sh[1] - wr[1]], shaftV = [c.head[0] - c.grip[0], c.head[1] - c.grip[1]];
      if (['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'].includes(P)) put('armShaft', P, angleBetween(armV, shaftV), c.conf * Math.min(sh[2], wr[2]));
    }
    const c1 = vclub('fo', kA), c7 = vclub('fo', kImp);
    const lean = (c) => Math.atan2(c.grip[0] - c.head[0], c.grip[1] - c.head[1]) * DEG;
    put('shaftLean', 'P1', lean(c1), c1.conf);
    put('shaftLean', 'P7', lean(c7), c7.conf * 0.85);
    put('handsAhead', 'P7', (c7.grip[0] - c7.head[0]) * M_TO_IN * 0.85, c7.conf * 0.7);
    const la = vp('fo', kA, S.leadAnk), ta = vp('fo', kA, S.trailAnk);
    // the ball lies in front of the face, not in the middle of the head. It also lies 70 to 95 cm in front of the ankles, so a phone 6 degrees
    // round to one side moves it by a sixth of the stance, and the picture does not tell: 17 to 20 points off on made golfers. Shown, not judged
    const ball = c1.head[0] + BALL_R - (HEAD_CENTRE[clubSpec(ctx.club, 'swing').type]?.[2] ?? 0);
    put('ballPos', 'P1', (ball - ta[0]) / ((la[0] - ta[0]) || 1e-6) * 100, c1.conf * 0.4);
    // attack angle from the clubhead arc near impact (±25 ms real time). The arc's lowest point is not reported: Simon
    // found it wrong on real swings (2026-12-24), and a few frames of a blurred clubhead cannot place it
    const fsr = 1 / ((T[n - 1] - T[0]) / (n - 1));
    const w = Math.max(2, Math.round(0.025 * fsr));
    const pts = [];
    for (let k = Math.max(0, kImp - w); k <= Math.min(n - 1, kImp + w); k++) { const c = vclub('fo', k); if (c && c.conf > 0.1) pts.push([c.head[0], c.head[1], c.conf]); }
    if (pts.length >= 5) {
      // quadratic z = a x^2 + b x + c
      const fit = quadFit(pts.map((q) => q[0]), pts.map((q) => q[1]));
      const xb = c1.head[0];
      const slope = 2 * fit.a * xb + fit.b;
      const cf = mean(pts.map((q) => q[2])) * 0.5;
      put('attackAngle', 'P7', Math.atan(slope) * DEG, cf);
      // clubhead speed (FO plane only gives a lower bound unless both views)
      const ka = Math.max(0, kImp - w), kb = Math.min(n - 1, kImp);
      const ca = vclub('fo', ka), cb = vclub('fo', kb);
      if (!two && ca && cb) put('clubSpeed', 'P7', Math.hypot(cb.head[0] - ca.head[0], cb.head[1] - ca.head[1]) / (T[kb] - T[ka]) * 2.23694, cf * 0.5);
    }
  }

  // ---------- club, down the line (plane checkpoints) ----------
  if (hasDTL) {
    const handsDTL = (k) => { const a = vp('dtl', k, S.leadWr), b = vp('dtl', k, S.trailWr); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(a[2], b[2])]; };
    const ballY = ctx.dtl.club ? vclub('dtl', kA).head[0] : null;
    if (ctx.dtl.club) {
      const groundHit = (c) => {
        // line through head and grip extended to z = 0 (ground)
        const dz = c.grip[1] - c.head[1];
        if (Math.abs(dz) < 1e-4) return NaN;
        const u = -c.head[1] / dz;
        return c.head[0] + u * (c.grip[0] - c.head[0]);
      };
      const c2 = vclub('dtl', xOf('P2'));
      put('p2HeadVsHands', 'P2', (c2.head[0] - handsDTL(xOf('P2'))[0]) * M_TO_IN, c2.conf * 0.8);
      const c3 = vclub('dtl', xOf('P3'));
      put('shaftPointsP3', 'P3', (groundHit(c3) - ballY) * M_TO_IN, c3.conf * 0.75);
      const c5 = vclub('dtl', xOf('P5'));
      put('shaftPointsP5', 'P5', (groundHit(c5) - ballY) * M_TO_IN, c5.conf * 0.7);
      const c6 = vclub('dtl', xOf('P6'));
      put('p6HeadVsHands', 'P6', (c6.head[0] - handsDTL(xOf('P6'))[0]) * M_TO_IN, c6.conf * 0.75);
      // the clubhead coming down against its own way up: how far apart the two are at the height it has at P6, and 4 and 8 in over and under it, the middle one of the five.
      // Of all the signs of "over the top" the one that tells: 23 tour players filmed from behind come down 14 in inside to 3 in outside, half of 28 amateurs more than that
      const way = (a, b) => { const o = []; for (let k = Math.round(a); k <= b; k++) { const c = vclub('dtl', k); if (c) o.push(c.head); } return o; }, up = way(ctx.takeaway.k, kTop), down = way(kTop, kImp).reverse();
      const outAt = (W, z) => { for (let i = 1; i < W.length; i++) { const [a, b] = [W[i - 1], W[i]]; if (a[1] < z && b[1] >= z) return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]); } return NaN; }; // both from the ball upward
      const gap = [-0.2, -0.1, 0, 0.1, 0.2].map((d) => outAt(down, c6.head[1] + d) - outAt(up, c6.head[1] + d)).filter(isNum).sort((a, b) => a - b);
      if (gap.length > 2) put('headPathP6', 'P6', gap[gap.length >> 1] * M_TO_IN, c6.conf * 0.75);
    }
    // downswing hand path vs backswing at the P5 hand height
    {
      // (two places the picture shows about as far from the lens as each other: there it is the surer of the two)
      const at = (k) => { const a = onPicture('dtl', k, S.leadWr), b = onPicture('dtl', k, S.trailWr); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
      const k5 = xOf('P5'), z5 = at(k5)[1];
      let kb = -1, bd = Infinity;
      for (let k = ctx.takeaway.k; k <= kTop; k++) { const d = Math.abs(at(k)[1] - z5); if (d < bd) { bd = d; kb = k; } }
      if (kb >= 0) put('handPathP5', 'P5', (at(k5)[0] - at(kb)[0]) * M_TO_IN, 0.75);
    }
    {
      const k6 = xOf('P6');
      const el = onPicture('dtl', k6, S.trailEl), hp = onPicture('dtl', k6, S.trailHip);
      put('trailElbowP6', 'P6', (el[0] - hp[0]) * M_TO_IN, Math.min(el[2], hp[2]) * 0.8);
      put('handleRise', 'P7', (handsDTL(kImp)[1] - handsDTL(kA)[1]) * M_TO_IN, 0.8);
      const hT = handsDTL(kTop), shT = vp('dtl', kTop, S.trailSh);
      put('handDepthTop', 'P4', (hT[0] - shT[0]) * M_TO_IN, 0.7);
      // arm depth: the hands at the top against a line straight up from the back of the heels, where they
      // stood at address (a heel that lifts in the backswing must not move the line)
      const hl = vp('dtl', kA, S.leadHeel), ht = vp('dtl', kA, S.trailHeel);
      if (hl && ht) put('handsHeelTop', 'P4', (hT[0] - (hl[0] + ht[0]) / 2) * M_TO_IN, Math.min(hT[2], Math.max(hl[2], ht[2])) * 0.8);
      // which way the folded trail elbow points: the way the forearm hangs from the hand, 0° straight down, positive behind
      // the golfer (away from the ball). On 12 tour players from behind: -15° to 38°, half of them within 15° of straight down
      const se = vp('dtl', kTop, S.trailSh), ee = vp('dtl', kTop, S.trailEl), we = vp('dtl', kTop, S.trailWr);
      if (se && ee && we) {
        const fold = 180 - angleBetween([se[0] - ee[0], se[1] - ee[1]], [we[0] - ee[0], we[1] - ee[1]]);
        const ex = ee[0] - we[0], ez = ee[1] - we[1];
        // an arm that looks almost straight has no direction to point in
        if (fold > 35) put('trailElbowTop', 'P4', Math.atan2(-ex, -ez) * DEG, Math.min(se[2], ee[2], we[2]) * 0.75);
      }
    }
  }
  {
    const hT = handsP(kTop), shT = p(kTop, S.trailSh);
    put('handHeightTop', 'P4', (hT[2] - shT[2]) * M_TO_IN, 0.8);
  }

  // ---------- 3D club ----------
  // the club as solved for the whole swing where there is one (clubdirs.js), else the two pictures put together frame by frame
  const C3 = club3[kImp] ? club3 : ctx.club3;
  if (C3 && C3[kImp] && C3[kTop]) {
    const fsr = 1 / ((T[n - 1] - T[0]) / (n - 1));
    const w = Math.max(1, Math.round(0.006 * fsr));
    const a = C3[Math.max(0, kImp - w)], b = C3[Math.min(n - 1, kImp + Math.max(1, Math.round(w / 2)))];
    if (a && b) {
      const d = sub(b.head, a.head);
      const dtw = T[Math.min(n - 1, kImp + Math.max(1, Math.round(w / 2)))] - T[Math.max(0, kImp - w)];
      put('clubPath', 'P7', Math.atan2(d[1], d[0]) * DEG, Math.min(a.conf, b.conf) * 0.55);
      put('clubSpeed', 'P7', norm(d) / dtw * 2.23694, Math.min(a.conf, b.conf) * 0.45);
    }
    const ct = C3[kTop];
    const u = ct.axis ? ct.axis.map((x) => -x) : sub(ct.head, ct.grip);
    // from one camera: how steep the club moves shows best from behind, face on it is a guide only (shown, not scored)
    const one = two ? 1 : hasDTL ? 0.92 : 0.7;
    put('topShaftAim', 'P4', Math.atan2(u[1], u[0]) * DEG, ct.conf * 0.6 * one);
    put('topShaftElev', 'P4', Math.atan2(u[2], Math.hypot(u[0], u[1])) * DEG, ct.conf * 0.7);
    const ptsB = [], ptsD = [];
    for (let k = kOf('P2'); k <= kTop; k++) if (C3[k] && C3[k].conf > 0.15) ptsB.push(C3[k].grip, C3[k].head);
    for (let k = kOf('P5'); k <= kImp; k++) if (C3[k] && C3[k].conf > 0.15) ptsD.push(C3[k].grip, C3[k].head);
    const pb = fitPlane(ptsB), pd = fitPlane(ptsD);
    if (pb) put('bsPlane', 'P4', pb.incl, 0.5 * one, { aim: pb.aim });
    if (pd) put('dsPlane', 'P7', pd.incl, 0.5 * one, { aim: pd.aim });
    if (pb && pd) put('planeShift', 'P7', pd.incl - pb.incl, 0.45 * one);
  } else if (hasFO && ctx.fo.club) {
    const c = vclub('fo', kTop);
    const u = [c.head[0] - c.grip[0], c.head[1] - c.grip[1]];
    put('topShaftElev', 'P4', Math.atan2(u[1], Math.abs(u[0])) * DEG, c.conf * 0.45);
  }

  // ---------- the strike, read from the middle of the clubhead in 3D ----------
  // Takes over from the readings above, which use the picture alone. From one camera only what that camera sees across the
  // picture is sure: face on the bottom of the arc, the lean and the speed; down the line the lean.
  const C7 = ctx.club3d;
  if (ctx.solved && C7?.[kA] && C7[kImp]) {
    const fsr = (n - 1) / (T[n - 1] - T[0] || 1), w = Math.max(1, Math.round(0.028 * fsr)), st = strikeAt;
    if (st) {
      const cs = []; for (let k = Math.max(0, kImp - w); k <= Math.min(n - 1, kImp + w); k++) cs.push(C7[k]?.conf ?? 0);
      const cf = Math.min(1, 1.15 * mean(cs)), q = two ? [0.85, 0.8, 0.6, 0.85, 0.85, 0.8] : hasFO ? [0.8, 0.65, 0.4, 0.8, 0.75, 0.7] : [0, 0, 0.35, fsr >= 100 ? 0.4 : 0, 0.8, 0.75];
      for (const id of ['attackAngle', 'clubPath', 'clubSpeed']) delete out[id];
      if (q[1]) put('attackAngle', 'P7', st.attack, cf * q[1]);
      put('clubPath', 'P7', st.path, cf * q[2]);
      if (q[3]) put('clubSpeed', 'P7', st.speed * 2.23694, cf * q[3]);
      put('shaftLean', 'P7', st.lean, cf * q[4]); put('handsAhead', 'P7', st.handsAhead * M_TO_IN, cf * q[5]);
      strike = st;
    }
  }

  // ---------- one camera: turn from the face-on video, elbows as seen ----------
  let foTurn = null; // per frame, for the lesson's live numbers
  if (!two) {
    const dt = (T[n - 1] - T[0]) / (n - 1), fs = 1 / dt;
    if (hasFO) {
      // Seen face on, a line across the hips (or shoulders) turning about the spine keeps cos(turn) of its
      // address width: the turn is the arccos of the width ratio. It reads the same on either side of
      // square, so the turn is counted as open after the line is widest again in the downswing. On the
      // motion-capture swing this matches the 3D hip turn within 3°; the chest reads high away from the
      // top (forward bend and side bend narrow the line too), so only its turn at the top is relied on.
      const kEnd = kOf('P10');
      const turnFO = (a, b) => {
        const w = T.map((_, k) => { const A = vp('fo', k, a), B = vp('fo', k, b); return A && B ? A[0] - B[0] : NaN; });
        const wm = w.map((_, k) => { const q = w.slice(Math.max(0, k - 2), k + 3).filter(isNum).sort((x, y) => x - y); return q.length ? q[q.length >> 1] : NaN; });
        const w0 = wm[kA];
        // under 8 cm across at address: the golfer is not side on to this camera
        if (!isNum(w0) || Math.abs(w0) < 0.08) return null;
        const r = wm.map((x) => (isNum(x) ? Math.max(-1, Math.min(1, x / w0)) : NaN));
        let kSq = -1, best = -Infinity;
        for (let k = kTop + 1; k <= kEnd; k++) if (r[k] > best) { best = r[k]; kSq = k; }
        return r.map((x, k) => (kSq > 0 && k > kSq ? -1 : 1) * Math.acos(x) * DEG);
      };
      // (a solved body has the turn itself: nothing to read off the widths)
      const pT = ctx.solved ? pel : turnFO(S.leadHip, S.trailHip), cT = ctx.solved ? null : turnFO(S.leadSh, S.trailSh);
      const inB = (a, id) => a && a.map((v) => (v >= PLAUSIBLE[id][0] && v <= PLAUSIBLE[id][1] ? v : NaN));
      if (!ctx.solved) foTurn = { pelvis: inB(pT, 'pelvisTurnFO'), thorax: inB(cT, 'thoraxTurnFO') };
      if (!ctx.solved) for (const P of POSITIONS) {
        const k = kOf(P);
        if (pT) put('pelvisTurnFO', P, pT[k], 0.6 * visConf(k, [S.leadHip, S.trailHip]));
        if (cT) put('thoraxTurnFO', P, cT[k], (P === 'P4' || P === 'P1' ? 0.55 : 0.3) * visConf(k, [S.leadSh, S.trailSh]));
      }
      // when the hips start back toward the target, relative to the top (as the 3D sequence times it)
      if (pT && pT.every(isNum)) {
        const vel = lowpass(deriv(pT, dt), Math.min(18, fs * 0.2), fs);
        let ms = NaN;
        for (let k = Math.max(1, kTop - Math.round(0.25 * fs)); k <= kImp; k++) {
          if (vel[k - 1] >= 0 && vel[k] < 0) ms = (T[k] - T[kTop]) * 1000;
          if (k >= kTop && isNum(ms)) break;
        }
        put('transitionFO', 'P4', ms, 0.5);
      }
    }
    // elbow angles as the camera sees them: face on for preference, where the arms swing across the picture
    const ev = hasFO ? 'fo' : hasDTL ? 'dtl' : null;
    if (ev) {
      const bend2 = (k, sh, el, wr) => {
        const a = vp(ev, k, sh), b = vp(ev, k, el), c = vp(ev, k, wr);
        return a && b && c ? { v: 180 - angleBetween([a[0] - b[0], a[1] - b[1]], [c[0] - b[0], c[1] - b[1]]), c: Math.min(a[2], b[2], c[2]) } : null;
      };
      // after impact the lead arm points down the line, straight at a down-the-line camera: only face on sees it
      for (const P of ev === 'fo' ? ['P4', 'P8'] : ['P4']) { const x = bend2(kOf(P), S.leadSh, S.leadEl, S.leadWr); if (x) put('leadElbow2D', P, x.v, 0.5 * x.c, { view: ev }); }
      const x = bend2(kTop, S.trailSh, S.trailEl, S.trailWr); if (x) put('trailElbow2D', 'P4', x.v, 0.4 * x.c, { view: ev });
    }
  }

  // ---------- tempo ----------
  // timed to the club's own top where the club was seen (see events.js), else to P4
  const tTA = ctx.takeaway.t, tImp = ctx.P.P7.t;
  const tTop = isNum(ctx.clubTop?.t) && ctx.clubTop.t > tTA && ctx.clubTop.t < tImp ? ctx.clubTop.t : ctx.P.P4.t;
  // Where the club was not seen through the top, the top is taken from the hands, which stop before the
  // club does; on a slow-motion clip that moved the ratio by as much as the whole tour range (2.1 to 3.1),
  // so the timing is shown but not scored or coached on.
  // A slow-motion clock guessed from the swing (see guessTimeScale) is chosen so the downswing lasts about
  // 0.3 s: judging the downswing time against the tour would be circular, and a replay that slows down
  // through the swing (most broadcast replays) bends the ratio too. Shown, not scored, unless the golfer
  // gives the capture rate.
  const cTempo = (ctx.clubTop && ctx.clubTop.seen === false) || ctx.clockGuessed ? 0.4 : 0.9;
  // a clip that opens with the club already on its way does not show how long the backswing took
  const cBack = ctx.opensLate ? Math.min(cTempo, 0.4) : cTempo;
  // the two times share the clip's clock: a downswing no swing has (a slow-motion clip set to normal
  // speed) drops both, and the ratio, which does not depend on the clock, stays
  if (tImp - tTop <= PLAUSIBLE.downswingTime[1]) {
    put('backswingTime', 'P4', tTop - tTA, cBack);
    put('downswingTime', 'P7', tImp - tTop, cTempo);
  }
  put('tempoRatio', 'P7', (tTop - tTA) / ((tImp - tTop) || 1e-6), cBack);

  // ---------- kinematic sequence ----------
  const seq = kinematicSequence(ctx, S, pel, tho);
  if (seq) {
    put('seqPelvisPeak', 'P7', seq.peaks.pelvis.v, depthConf * 0.7, { tMs: seq.peaks.pelvis.tMs });
    put('seqThoraxPeak', 'P7', seq.peaks.thorax.v, depthConf * 0.7, { tMs: seq.peaks.thorax.tMs });
    put('seqArmPeak', 'P7', seq.peaks.arm.v, depthConf * 0.6, { tMs: seq.peaks.arm.tMs });
    if (seq.peaks.club) put('seqClubPeak', 'P7', seq.peaks.club.v, 0.5, { tMs: seq.peaks.club.tMs });
    if (isNum(seq.transitionMs)) put('transitionLead', 'P4', seq.transitionMs, depthConf * 0.6);
  }

  // On a clock no swing has (a slow-motion clip read as real time), every speed and every time in
  // milliseconds is wrong by the same unknown factor: leave them out. Ratios and positions stay.
  const CLOCKED = ['trailHeelTiming', 'transitionLead', 'transitionFO', 'clubSpeed', 'seqPelvisPeak', 'seqThoraxPeak', 'seqArmPeak', 'seqClubPeak'];
  if (tImp - tTop > PLAUSIBLE.downswingTime[1]) for (const id of CLOCKED) delete out[id];
  // on a guessed clock the same values are off by the guess (120 or 240 fps is a factor of two): shown, not scored
  else if (ctx.clockGuessed) for (const id of CLOCKED) for (const x of Object.values(out[id]?.values || {})) x.conf = Math.min(x.conf, 0.4);
  limitConfidence(out, ctx);
  return { metrics: out, sequence: seq, strike, series: { pelvis: pel, thorax: tho, ...(foTurn ? { foTurn } : {}) } };
}

function quadFit(xs, ys) {
  // least squares y = a x^2 + b x + c
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  const mx = mean(xs);
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i] - mx, y = ys[i];
    s0++; s1 += x; s2 += x * x; s3 += x * x * x; s4 += x * x * x * x; t0 += y; t1 += x * y; t2 += x * x * y;
  }
  const M = [[s4, s3, s2], [s3, s2, s1], [s2, s1, s0]], R = [t2, t1, t0];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M) || 1e-12;
  const rep = (col) => M.map((row, i) => row.map((v, j) => (j === col ? R[i] : v)));
  const a = det(rep(0)) / D, b0 = det(rep(1)) / D, c0 = det(rep(2)) / D;
  // undo centring: y = a (x - mx)^2 + b0 (x - mx) + c0
  return { a, b: b0 - 2 * a * mx, c: a * mx * mx - b0 * mx + c0 };
}

// Dempster/Winter segment masses (fraction of body mass) and COM positions along segments.
function centreOfMass(f, S) {
  const P = (j) => f[j];
  const lerp3 = (a, b, u) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * u);
  const midp = (a, b) => lerp3(a, b, 0.5);
  const hipM = midp(P(LM.lhip), P(LM.rhip)), shM = midp(P(LM.lsh), P(LM.rsh));
  const headC = lerp3(midp(P(LM.lear), P(LM.rear)), P(LM.nose), 0.3);
  const parts = [
    [0.081, headC],
    [0.497, lerp3(hipM, shM, 0.5)],
    [0.028, midp(P(LM.lsh), P(LM.lel))], [0.028, midp(P(LM.rsh), P(LM.rel))],
    [0.016, midp(P(LM.lel), P(LM.lwr))], [0.016, midp(P(LM.rel), P(LM.rwr))],
    [0.006, P(LM.lindex)], [0.006, P(LM.rindex)],
    [0.1, lerp3(P(LM.lhip), P(LM.lknee), 0.433)], [0.1, lerp3(P(LM.rhip), P(LM.rknee), 0.433)],
    [0.0465, lerp3(P(LM.lknee), P(LM.lank), 0.433)], [0.0465, lerp3(P(LM.rknee), P(LM.rank), 0.433)],
    [0.0145, midp(P(LM.lheel), P(LM.ltoe))], [0.0145, midp(P(LM.rheel), P(LM.rtoe))],
  ];
  let m = 0; const c = [0, 0, 0];
  for (const [w, q] of parts) { m += w; for (let i = 0; i < 3; i++) c[i] += w * q[i]; }
  return c.map((x) => x / m);
}

/**
 * How fast a direction turns (°/s), signed: about the axis it swings round from mid downswing to impact, so the way back is
 * negative and the way down positive. vec: one unit vector a frame, or null where it was not seen.
 */
export function swingSpeed(vec, dt, ka, kb) {
  const n = vec.length, w = vec.map((_, k) => {
    const a = vec[Math.max(0, k - 1)], b = vec[Math.min(n - 1, k + 1)]; if (!a || !b) return null;
    const x = cross(a, b), l = norm(x), v = (angleBetween(a, b) / ((Math.min(n - 1, k + 1) - Math.max(0, k - 1)) * dt)) / (l || 1); return x.map((c) => c * v);
  });
  const N = [0, 0, 0]; for (let k = Math.max(0, ka); k <= Math.min(n - 1, kb); k++) if (w[k]) for (let i = 0; i < 3; i++) N[i] += w[k][i];
  const u = unit(N); return w.map((x) => (x ? dot(x, u) : NaN));
}

/**
 * The frame a..b where a speed peaks. A part that is still speeding up at the end (a chest let go after the strike) has not peaked
 * there: then it is the highest hill before, if that is at least half as high.
 */
export function topOfHill(v, a, b) {
  let k0 = a, hill = -1; for (let k = a; k <= b; k++) if (v[k] > v[k0] || !isNum(v[k0])) k0 = k;
  if (k0 < b || !(v[b + 1] > v[b])) return k0;
  for (let k = a + 1; k < b; k++) if (v[k] >= v[k - 1] && v[k] > v[k + 1] && (hill < 0 || v[k] > v[hill])) hill = k;
  return hill >= 0 && v[hill] >= 0.5 * v[k0] ? hill : k0;
}

/** Angular-velocity curves (°/s) for pelvis, chest, lead arm and club: back negative, down positive; the peaks are the downswing's. */
export function kinematicSequence(ctx, S, pel, tho) {
  const T = ctx.t, n = T.length, F = ctx.frames;
  if (n < 10) return null;
  const dt = (T[n - 1] - T[0]) / (n - 1), fs = 1 / dt;
  const fc = Math.min(18, fs * 0.2), k4 = ctx.P.P4.k, k7 = ctx.P.P7.k, k5 = ctx.P.P5?.k ?? Math.round((k4 + k7) / 2);
  const pelV = lowpass(deriv(pel, dt), fc, fs).map((x) => -x);
  const thoV = lowpass(deriv(tho, dt), fc, fs).map((x) => -x);
  // lead arm: turning speed of the shoulder->wrist direction (3D)
  const armS = lowpass(fillGaps(swingSpeed(F.map((f) => unit(sub(f[S.leadWr].slice(0, 3), f[S.leadSh].slice(0, 3)))), dt, k5, k7)), fc, fs);
  const fcC = Math.min(30, fs * 0.25);
  let clubS = null;
  const shaft = ctx.club3d?.some(Boolean) ? ctx.club3d.map((c) => c && c.axis.map((x) => -x)) : ctx.club3?.every(Boolean) ? ctx.club3.map((c) => unit(sub(c.head, c.grip))) : null;
  if (shaft) clubS = lowpass(fillGaps(swingSpeed(shaft, dt, k5, k7)), fcC, fs);
  else if (ctx.fo && ctx.fo.club) {
    const th = unwrapDeg(ctx.fo.club.map((c) => Math.atan2(c.head[1] - c.grip[1], c.head[0] - c.grip[0]) * DEG));
    const tsF = ctx.fo.t;
    const thM = T.map((t) => interpAt(tsF, th, t)), v = lowpass(deriv(thM, dt), fcC, fs), sg = Math.sign(v[k7] || 1);
    clubS = v.map((x) => x * sg);
  }
  const kEnd = Math.min(n - 1, k7 + Math.round(0.04 * fs));
  const peak = (arr) => { const k = topOfHill(arr, k4, kEnd); return { v: arr[k], k, tMs: (T[k] - T[k7]) * 1000 }; };
  const peaks = { pelvis: peak(pelV), thorax: peak(thoV), arm: peak(armS), club: clubS ? peak(clubS) : null };
  // transition: when pelvis rotation velocity turns toward the target, relative to the top
  let transitionMs = NaN;
  for (let k = Math.max(1, k4 - Math.round(0.25 * fs)); k <= k7; k++) {
    if (pelV[k - 1] <= 0 && pelV[k] > 0) { transitionMs = (T[k] - T[k4]) * 1000; }
    if (k >= k4 && isNum(transitionMs)) break;
  }
  const order = ['pelvis', 'thorax', 'arm', 'club'].filter((s) => peaks[s]).sort((a, b) => peaks[a].tMs - peaks[b].tMs);
  return { t: T.map((t) => t - T[k7]), pelvis: pelV, thorax: thoV, arm: armS, club: clubS, peaks, order, transitionMs };
}

/** Live values for the metric strip at frame k (relative to address frame kA). */
export function frameMetrics(fused, k, kA, hand) {
  const S = sides(hand);
  const f = fused.frames[k], a = fused.frames[kA];
  const mid = (F, i, j) => [0, 1, 2].map((c) => (F[i][c] + F[j][c]) / 2);
  const head = (F) => [0, 1, 2].map((c) => (F[LM.lear][c] + F[LM.rear][c] + F[LM.nose][c]) / 3);
  const hd = (F, i, j) => Math.atan2(F[i][1] - F[j][1], F[i][0] - F[j][0]) * DEG;
  const pel = wrap180(hd(f, S.leadHip, S.trailHip)), tho = wrap180(hd(f, S.leadSh, S.trailSh));
  const h = mid(f, S.leadHip, S.trailHip), h0 = mid(a, S.leadHip, S.trailHip);
  const s = mid(f, S.leadSh, S.trailSh), s0 = mid(a, S.leadSh, S.trailSh);
  const c = [0, 1, 2].map((i) => h[i] + 0.72 * (s[i] - h[i])), c0 = [0, 1, 2].map((i) => h0[i] + 0.72 * (s0[i] - h0[i]));
  const L = sub(f[S.leadSh], f[S.trailSh]);
  const lh = unit([L[0], L[1], 0]);
  const fw = [-lh[1], lh[0], 0];
  const Tr = sub(s, h);
  const hh = head(f), hh0 = head(a);
  return {
    xFactor: wrap180(tho - pel), pelvisRot: pel, thoraxRot: tho,
    pelvisSway: (h[0] - h0[0]) * M_TO_IN, pelvisThrust: (h[1] - h0[1]) * M_TO_IN, pelvisLift: (h[2] - h0[2]) * M_TO_IN,
    thoraxSway: (c[0] - c0[0]) * M_TO_IN, thoraxThrust: (c[1] - c0[1]) * M_TO_IN, thoraxLift: (c[2] - c0[2]) * M_TO_IN,
    thoraxBend: Math.atan2(dot(Tr, fw), Tr[2]) * DEG, spineTilt: Math.atan2(-dot(Tr, lh), Tr[2]) * DEG,
    headSway: (hh[0] - hh0[0]) * M_TO_IN, headLift: (hh[2] - hh0[2]) * M_TO_IN,
  };
}

/**
 * Hold a reading's confidence to what the video can back up, so a hidden joint or a guessed position
 * never becomes a confident fault or strength: the joints it rests on must be seen at that position and
 * at address; a shoulder or hip line whose 3D width changes by over 30% since address was not tracked;
 * a guessed position, a guessed clock, or an impact found only from the hands is an estimate.
 */
export function limitConfidence(metrics, ctx) {
  const S = sides(ctx.hand), P = ctx.P || {}, F = ctx.frames || [];
  const hips = [S.leadHip, S.trailHip], sh = [S.leadSh, S.trailSh], hands = [S.leadWr, S.trailWr];
  const jointsOf = (id) => (/^head/.test(id) ? [0, 7, 8] : /^pelvis/.test(id) ? hips : /^thorax|shoulderTilt/.test(id) ? sh
    : /spine|xFactor/.test(id) ? hips.concat(sh) : /^hand|^handle|handsAhead/.test(id) ? hands
      : /^leadElbow/.test(id) ? [S.leadSh, S.leadEl, S.leadWr] : /^trailElbow/.test(id) ? [S.trailSh, S.trailEl, S.trailWr] : []);
  const width = (k, [a, b]) => (F[k]?.[a] && F[k]?.[b] ? Math.hypot(F[k][a][0] - F[k][b][0], F[k][a][1] - F[k][b][1], F[k][a][2] - F[k][b][2]) : NaN);
  const k1 = P.P1?.k;
  const lowRate = ctx.t?.length > 2 && (ctx.t.at(-1) - ctx.t[0]) > (ctx.t.length - 1) / 50;
  for (const [id, m] of Object.entries(metrics)) {
    for (const [pos, x] of Object.entries(m.values || {})) {
      const e = P[pos];
      if (!e || !x || x.source === 'launch monitor') continue;
      let cap = e.estimated || /estimated/i.test(e.method || '') ? 0.35 : 1;
      for (const k of [e.k, k1]) for (const j of jointsOf(id)) {
        const vis = F[k]?.[j]?.[3];
        if (Number.isFinite(vis)) cap = Math.min(cap, Math.max(vis, 0.3));
      }
      if (/^(pelvisRot|thoraxRot|xFactor)$/.test(id) && Number.isFinite(k1)) {
        for (const pair of id === 'xFactor' ? [hips, sh] : [id === 'pelvisRot' ? hips : sh]) {
          const r = width(e.k, pair) / width(k1, pair);
          if (Number.isFinite(r) && (r < 0.7 || r > 1.3)) cap = Math.min(cap, 0.32);
        }
      }
      if (/^(attackAngle|clubPath|clubSpeed|shaftLean|handsAhead)$/.test(id) && pos === 'P7'
        && (e.method === 'hands return to address' || lowRate)) cap = Math.min(cap, 0.35);
      x.conf = Number.isFinite(x.conf) ? Math.min(cap, x.conf) : 0;
    }
  }
}
