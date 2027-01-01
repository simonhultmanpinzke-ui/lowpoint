// Every body and club number at every frame of the swing: what the numbers row under the viewer shows, and what its charts
// draw. The same definitions as the positions table (metrics.js), so a value at P4 reads the same in both places.
import { sides } from './geometry.js';
import { LM } from './landmarks.js';
import { clubSpec, headCentre, pointSpeed } from './club3d.js';
import { POSITIONS, notInClip, stanceLine } from './metrics.js';
import { refFor } from '../data/reference.js';
import { personalRef } from './build.js';
import { judge } from './score.js';
import { checkSeries } from './odd.js';
import { DEG, M_TO_IN, isNum, jointAngle, angleBetween, golfTurns, unwrapDeg, wrap180, sub, dot, unit } from '../util/math.js';

// label, the line under it, unit, the words for a positive and a negative value, and the row of the positions table it equals.
// needs: the camera without which a single view can only guess it. notAt: the position where the body points do not tell it, so it is not judged there
export const LIVE = {
  torsoTurn: { label: 'Chest turn', sub: 'Open–closed', unit: '°', pos: 'closed', neg: 'open', ref: 'thoraxRot', group: 'body', def: 'How far the shoulder line has turned, seen from above. Closed is turned away from the target, open is turned toward it.' },
  pelvisTurn: { label: 'Pelvis turn', sub: 'Open–closed', unit: '°', pos: 'closed', neg: 'open', ref: 'pelvisRot', group: 'body', def: 'How far the hip line has turned, seen from above. Closed is turned away from the target, open is turned toward it.' },
  xFactor: { label: 'X-factor', sub: 'Chest minus pelvis', unit: '°', pos: 'chest–hip', neg: 'chest–hip', ref: 'xFactor', group: 'body', def: 'The chest turn minus the pelvis turn: how much more your shoulders have wound up than your hips.' },
  pelvisSway: { label: 'Pelvis sway', sub: 'Towards–away', unit: 'in', pos: 'towards', neg: 'away', ref: 'pelvisSway', group: 'body', needs: 'fo', def: 'How far the middle of the hips has moved toward the target or away from it since address.' },
  pelvisLift: { label: 'Pelvis lift', sub: 'Up–down', unit: 'in', pos: 'up', neg: 'down', ref: 'pelvisLift', group: 'body', def: 'How far the middle of the hips has risen or dropped since address.' },
  torsoSway: { label: 'Chest sway', sub: 'Towards–away', unit: 'in', pos: 'towards', neg: 'away', ref: 'thoraxSway', group: 'body', needs: 'fo', def: 'How far the middle of the chest has moved toward the target or away from it since address.' },
  torsoLift: { label: 'Chest lift', sub: 'Up–down', unit: 'in', pos: 'up', neg: 'down', ref: 'thoraxLift', group: 'body', def: 'How far the middle of the chest has risen or dropped since address.' },
  torsoBend: { label: 'Forward bend', sub: 'Forward–backward', unit: '°', pos: 'forward', neg: 'backward', ref: 'thoraxBend', group: 'body', def: 'How far the spine leans over in the direction the chest faces, from straight up.' },
  torsoSide: { label: 'Side bend', sub: 'Trail side–lead side', unit: '°', pos: 'trail side', neg: 'lead side', ref: 'spineTilt', notAt: 'P1', group: 'body', def: 'How far the spine leans to one side, seen from where the chest faces.' },
  tempo: { label: 'Tempo', sub: 'Ratio of up swing to down swing times', unit: '', pos: '', neg: '', ref: 'tempoRatio', group: 'body', fixed: 'P7', def: 'The time from the start of the swing to the top, divided by the time from the top to impact. Tour players sit close to 3.' },
  pelvisThrust: { label: 'Pelvis thrust', sub: 'To the ball–away', unit: 'in', pos: 'to the ball', neg: 'away', ref: 'pelvisThrust', group: 'more', needs: 'dtl', def: 'How far the middle of the hips has moved toward the ball or away from it since address. Toward the ball before impact is early extension.' },
  headSway: { label: 'Head sway', sub: 'Towards–away', unit: 'in', pos: 'towards', neg: 'away', ref: 'headSway', group: 'more', needs: 'fo', def: 'How far the head has moved toward the target or away from it since address.' },
  headLift: { label: 'Head lift', sub: 'Up–down', unit: 'in', pos: 'up', neg: 'down', ref: 'headLift', group: 'more', def: 'How far the head has risen or dropped since address.' },
  leadArm: { label: 'Lead elbow bend', sub: '0° is straight', unit: '°', pos: 'bent', neg: '', ref: 'leadElbow', group: 'more', def: 'How far the lead elbow is bent. 0° is a straight arm.' },
  leadKnee: { label: 'Lead knee bend', sub: '0° is straight', unit: '°', pos: 'bent', neg: '', ref: 'leadKnee', group: 'more', def: 'How far the lead knee is bent. 0° is a straight leg.' },
  trailKnee: { label: 'Trail knee bend', sub: '0° is straight', unit: '°', pos: 'bent', neg: '', ref: 'trailKnee', group: 'more', def: 'How far the trail knee is bent. 0° is a straight leg.' },
  lag: { label: 'Wrist hinge', sub: 'Lead arm to shaft', unit: '°', pos: 'arm–shaft', neg: '', ref: 'armShaft', group: 'club', def: 'The angle at the hands between the lead arm and the shaft. Smaller means more hinge, or lag.' },
  clubSpeed: { label: 'Club head speed', short: 'Impact speed', atHit: true, sub: 'Middle of the head, at impact', unit: 'mph', pos: '', neg: '', ref: 'clubSpeed', group: 'club', needs: 'fo', def: 'How fast the middle of the clubhead moves, from its path in 3D. Best filmed at 240 frames a second.' },
  shTilt: { label: 'Shoulder tilt', sub: 'Lead side down–up', unit: '°', pos: 'lead down', neg: 'lead up', ref: null, group: 'putt', def: 'How far the shoulder line has rocked since address, seen from the front.' },
  shTurn: { label: 'Shoulder turn', sub: 'Open–closed', unit: '°', pos: 'closed', neg: 'open', ref: null, group: 'putt', def: 'How far the shoulder line has turned since address, seen from above. A stroke that rocks turns little.' },
  handSpeed: { label: 'Hand speed', sub: 'Middle of the hands', unit: 'mph', pos: '', neg: '', ref: null, group: 'club', def: 'How fast the hands move, from their path in 3D.' },
};
export const PUTT_SET = ['shTilt', 'shTurn', 'headSway', 'headLift', 'pelvisSway', 'pelvisTurn', 'torsoBend'];
export const BODY_TEN = ['torsoTurn', 'pelvisTurn', 'xFactor', 'pelvisSway', 'pelvisLift', 'torsoSway', 'torsoLift', 'torsoBend', 'torsoSide', 'tempo'];

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** All series of a swing: { t, kA, m: { id: number[] }, odd: what the checker put right in them }. Lengths are inches and turns degrees, whatever the screen shows. */
export function liveSeries(R) {
  if (!R?.fused?.frames) return null;
  const putt = R.kind === 'putt', F = R.fused.frames, t = R.fused.t, S = sides(R.hand), kA = putt ? (R.phases?.address?.k ?? 0) : R.P.P1.k, n = F.length, m = {};
  const pt = (k, j) => F[k][j].slice(0, 3), hips = (k) => mid(F[k][S.leadHip], F[k][S.trailHip]), sh = (k) => mid(F[k][S.leadSh], F[k][S.trailSh]);
  const chest = (k) => { const h = hips(k), s = sh(k); return h.map((x, i) => x + 0.72 * (s[i] - x)); };
  const head = (k) => [0, 1, 2].map((i) => (F[k][LM.lear][i] + F[k][LM.rear][i] + F[k][LM.nose][i]) / 3);
  const stance = R.fused.solved ? stanceLine(F, kA, S) : 0;
  const turn = (a, b) => { const u = unwrapDeg(F.map((f) => Math.atan2(f[a][1] - f[b][1], f[a][0] - f[b][0]) * DEG)), d = wrap180(u[kA]) - u[kA]; const v = u.map((x) => x + d - stance); return putt ? v : golfTurns(v); };
  m.pelvisTurn = R.series?.pelvis?.length === n ? R.series.pelvis : turn(S.leadHip, S.trailHip);
  m.torsoTurn = R.series?.thorax?.length === n ? R.series.thorax : turn(S.leadSh, S.trailSh);
  m.xFactor = m.torsoTurn.map((x, k) => x - m.pelvisTurn[k]);
  const moved = (at, i) => { const a = at(kA); return F.map((_, k) => (at(k)[i] - a[i]) * M_TO_IN); };
  m.pelvisSway = moved(hips, 0); m.pelvisThrust = moved(hips, 1); m.pelvisLift = moved(hips, 2);
  m.torsoSway = moved(chest, 0); m.torsoLift = moved(chest, 2);
  m.headSway = moved(head, 0); m.headLift = moved(head, 2);
  m.torsoBend = new Array(n); m.torsoSide = new Array(n);
  for (let k = 0; k < n; k++) {
    const L = sub(pt(k, S.leadSh), pt(k, S.trailSh)), lh = unit([L[0], L[1], 0]), Tr = sub(sh(k), hips(k));
    m.torsoBend[k] = Math.atan2(dot(Tr, [-lh[1], lh[0], 0]), Tr[2]) * DEG; m.torsoSide[k] = Math.atan2(-dot(Tr, lh), Tr[2]) * DEG;
  }
  if (putt) {
    const tilt = F.map((_, k) => { const L = sub(pt(k, S.leadSh), pt(k, S.trailSh)); return Math.atan2(L[2], Math.hypot(L[0], L[1])) * DEG; });
    m.shTilt = tilt.map((x) => tilt[kA] - x); m.shTurn = m.torsoTurn.map((x) => x - m.torsoTurn[kA]); m.pelvisTurn = m.pelvisTurn.map((x) => x - m.pelvisTurn[kA]);
    return { t, kA, m: Object.fromEntries(PUTT_SET.map((id) => [id, m[id]])) };
  }
  const bend = (a, b, c) => F.map((_, k) => 180 - jointAngle(pt(k, a), pt(k, b), pt(k, c)));
  m.leadArm = bend(S.leadSh, S.leadEl, S.leadWr); m.leadKnee = bend(S.leadHip, S.leadKnee, S.leadAnk); m.trailKnee = bend(S.trailHip, S.trailKnee, S.trailAnk);
  m.handSpeed = pointSpeed(F.map((f) => mid(f[S.leadWr], f[S.trailWr])), t, 20);
  if (R.club3d?.some(Boolean)) {
    const spec = clubSpec(R.club, 'swing');
    // from behind, the head comes at the lens through impact: its speed needs many frames a second, or the other camera
    const fast = R.views?.fo || R.fused.mode === 'two-view' || (n - 1) / (t[n - 1] - t[0] || 1) >= 100 || !R.views;
    m.clubSpeed = fast ? pointSpeed(R.club3d.map((c) => headCentre(c, spec)), t) : new Array(n).fill(NaN);
    m.lag = F.map((f, k) => (R.club3d[k] ? angleBetween(sub(pt(k, S.leadSh), pt(k, S.leadWr)), R.club3d[k].axis.map((x) => -x)) : NaN));
  }
  // what shoots up or down for a moment, as no body does, goes its way (odd.js); the X-factor follows the two it is made of
  const P10 = R.P.P10?.k, odd = checkSeries(m, (n - 1) / (t[n - 1] - t[0] || 1), kA, isNum(P10) && P10 > kA ? Math.min(n - 1, Math.round(P10)) : n - 1); if (odd.some((x) => /Turn$/.test(x.id))) m.xFactor = m.torsoTurn.map((x, k) => x - m.pelvisTurn[k]);
  const tp = R.metrics?.tempoRatio?.values?.P7?.v; m.tempo = isNum(tp) ? new Array(n).fill(tp) : new Array(n).fill(NaN);
  return { t, kA, m, odd };
}

/** The tour range of a number at a position, moved for the golfer's build as the score has it. */
export const liveRef = (R, id, P) => (P && LIVE[id]?.ref && LIVE[id].notAt !== P && !notInClip(R.P).includes(P) ? personalRef(refFor(LIVE[id].ref, P, R.club), R.build, LIVE[id].ref, P)?.tour || null : null);

/** What a number says at a frame: { v, word, P, ref, level, more }. Club speed is always the one at impact. more: outside the range, is the value shown (its size, in the direction of its word) above it? P, ref and level only where the frame is a position with a tour range. */
export function liveAt(L, R, id, k) {
  const d = LIVE[id]; if (d?.atHit && isNum(R.P?.P7?.k)) k = Math.round(R.P.P7.k);
  const v = L.m[id]?.[k]; if (!d || !isNum(v)) return { v: NaN, word: '', P: null, ref: null, level: null, more: null };
  const eps = d.unit === '°' ? 0.5 : 0.05, word = Math.abs(v) < eps && d.neg ? (d.unit === '°' ? 'square' : 'level') : v >= 0 ? d.pos : d.neg;
  let P = null; if (R.P) for (const p of POSITIONS) if (R.P[p] && isNum(R.P[p].k) && Math.abs(R.P[p].k - k) < 0.75) P = p;
  if (d.fixed) P = d.fixed;
  const ref = liveRef(R, id, P), level = ref ? judge(v, ref, d.ref) : null;
  return { v, word: id === 'xFactor' ? 'chest–hip' : word, P, ref, level, more: level ? (v > (ref.lo + ref.hi) / 2) === (v >= 0) : null };
}

/** Is this number read straight from the picture, or does this camera have to work it out from the body's shape? */
export const liveSure = (R, id) => { const d = LIVE[id]; return R.fused?.mode === 'two-view' || (d?.needs ? !!R.views?.[d.needs] : !/Turn$|xFactor|Bend$|Arm$|Knee$/.test(id)); };
