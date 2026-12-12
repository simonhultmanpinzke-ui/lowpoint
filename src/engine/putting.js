// Putting stroke measurements from face-on, down-the-line and overhead views.
// Each view is measured at its own phase frames (address, start, top, impact, finish), so a view never
// borrows timing from another camera.
import { sides } from './geometry.js';
import { LM } from './landmarks.js';
import { DEG, isNum, mean, median, M_TO_IN, unwrapDeg, lowpass, fillGaps, interpAt } from '../util/math.js';

export const PUTT_PHASES = ['address', 'top', 'impact', 'finish', 'stroke'];
export const PHASE_NAMES = { address: 'Address', start: 'Start', top: 'End of backstroke', impact: 'Impact', finish: 'Finish', stroke: 'Whole stroke' };

export const PUTT_METRICS = {
  tempoRatio: { label: 'Tempo', group: 'Rhythm', unit: ': 1', def: 'Backstroke time divided by forward-stroke time.' },
  backTime: { label: 'Backstroke time', group: 'Rhythm', unit: 's', def: 'Start of the stroke to the end of the backstroke, real time.' },
  fwdTime: { label: 'Forward-stroke time', group: 'Rhythm', unit: 's', def: 'End of the backstroke to impact, real time.' },
  lengthRatio: { label: 'Through vs back length', group: 'Rhythm', unit: '×', def: 'Follow-through length divided by backstroke length.' },
  backLength: { label: 'Backstroke length', group: 'Rhythm', unit: 'in', def: 'How far the putter head travels back from address.' },
  shoulderPlaneBack: { label: 'Shoulder plane, backstroke', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'steeper (more tilt)', neg: 'flatter (more turn)', def: 'Direction the trail shoulder moves in the backstroke, compared with a rock exactly perpendicular to your spine. 0° means tilt and turn are in the right proportion for your posture.' },
  shoulderPlaneFwd: { label: 'Shoulder plane, forward stroke', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'steeper (more tilt)', neg: 'flatter (more turn)', def: 'Same measurement for the forward stroke and follow-through.' },
  shoulderPlaneDiff: { label: 'Plane change, back to through', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'steeper coming through', neg: 'flatter coming through', def: 'Forward-stroke plane minus backstroke plane. A large negative value means you tilt going back and turn coming through, which swings the putter out-to-in.' },
  shoulderTiltBack: { label: 'Shoulder tilt in the backstroke', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'lead shoulder down', neg: '', def: 'How much the shoulder line rocks vertically from address to the end of the backstroke.' },
  shoulderTurnBack: { label: 'Shoulder turn in the backstroke', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'turned away', neg: '', def: 'How much the shoulders rotate horizontally from address to the end of the backstroke.' },
  shoulderTiltFwd: { label: 'Shoulder tilt, forward stroke', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'lead shoulder up', neg: '', def: 'Vertical rock of the shoulders from the end of the backstroke to the finish.' },
  shoulderTurnFwd: { label: 'Shoulder turn, forward stroke', group: 'Shoulders: tilt vs turn', unit: '°', pos: 'turned toward target', neg: '', def: 'Horizontal rotation of the shoulders from the end of the backstroke to the finish.' },
  spineAngle: { label: 'Spine angle', group: 'Set-up', unit: '°', def: 'Forward bend of the hip-to-shoulder line from vertical, down the line. The shoulders should rock perpendicular to it.' },
  faceAim: { label: 'Face aim at address', group: 'Face & path', unit: '°', pos: 'open (right of target)', neg: 'closed (left)', def: 'Where the face points relative to the target line before the stroke. Right-handed wording; mirrored for left-handers.' },
  faceRotBack: { label: 'Face rotation, backstroke', group: 'Face & path', unit: '°', pos: 'opens', neg: 'closes', def: 'How much the face rotates relative to the target line by the end of the backstroke.' },
  faceImpact: { label: 'Face angle at impact', group: 'Face & path', unit: '°', pos: 'open', neg: 'closed', def: 'Face direction relative to the target line at impact. This decides most of the start line.' },
  pathImpact: { label: 'Path at impact', group: 'Face & path', unit: '°', pos: 'in-to-out', neg: 'out-to-in', def: 'Direction the putter head travels through impact.' },
  faceToPath: { label: 'Face to path', group: 'Face & path', unit: '°', pos: 'open to path (cut)', neg: 'closed to path (hook)', def: 'Face angle minus path. Positive cuts across the ball.' },
  pathBack: { label: 'Putter inside going back', group: 'Face & path', unit: 'in', pos: 'inside', neg: 'outside', def: 'How far the putter head moves inside the target line by the end of the backstroke.' },
  impactOffset: { label: 'Strike location', group: 'Face & path', unit: 'in', pos: 'toward toe', neg: 'toward heel', def: 'Where the ball meets the face, from the centre between the points you tapped.' },
  startLine: { label: 'Start line', group: 'Face & path', unit: '°', pos: 'right of target', neg: 'left', def: 'Direction the ball starts rolling.' },
  startVsFace: { label: 'Start line vs face', group: 'Face & path', unit: '°', pos: 'right of face', neg: 'left of face', def: 'Start line minus face angle.' },
  shaftLeanAddr: { label: 'Shaft lean at address', group: 'Set-up', unit: '°', pos: 'hands ahead', neg: 'hands behind', def: 'Shaft angle from vertical, face on.' },
  shaftLeanImpact: { label: 'Shaft lean at impact', group: 'Strike', unit: '°', pos: 'hands ahead', neg: 'hands behind', def: 'Shaft angle from vertical at impact. Less lean than at address usually means the wrists released.' },
  riseAngle: { label: 'Attack angle', group: 'Strike', unit: '°', pos: 'up', neg: 'down', def: 'Vertical direction of the putter head at impact. Estimated from video.' },
  lowPoint: { label: 'Low point', group: 'Strike', unit: 'in', pos: 'ahead of ball', neg: 'behind ball', def: 'Bottom of the putter head’s arc relative to the ball. Estimated from video.' },
  wristBackstroke: { label: 'Wrist hinge going back', group: 'Arms & wrists', unit: '°', pos: 'hinged', neg: 'pushed', def: 'Change in the angle between the lead forearm and the shaft by the end of the backstroke. Zero means arms and putter moved as one piece.' },
  wristBreak: { label: 'Wrist release at impact', group: 'Arms & wrists', unit: '°', pos: 'released (head passing hands)', neg: 'held', def: 'Change in the lead forearm–shaft angle at impact compared with address.' },
  forearmShaft: { label: 'Forearm–shaft line', group: 'Set-up', unit: '°', pos: 'shaft more upright', neg: 'shaft flatter', def: 'Down the line: angle between the trail forearm and the shaft at address. Close to 0° means the forearms and shaft form one line.' },
  eyesInside: { label: 'Eyes vs ball line', group: 'Set-up', unit: 'in', pos: 'inside the ball', neg: 'outside the ball', def: 'Down the line: eyes relative to the ball, toward or away from you.' },
  ballVsLeadEye: { label: 'Ball vs lead eye', group: 'Set-up', unit: 'in', pos: 'ahead of eye', neg: 'behind eye', def: 'Face on: ball position relative to your lead eye.' },
  ballPos: { label: 'Ball position', group: 'Set-up', unit: '%', def: 'Ball between the ankles: 0% trail ankle, 50% centre, 100% lead ankle.' },
  shoulderAlign: { label: 'Shoulder alignment', group: 'Set-up', unit: '°', pos: 'closed', neg: 'open', def: 'Shoulder line relative to the target line at address.' },
  headLateral: { label: 'Head movement, side to side', group: 'Stability', unit: 'in', pos: 'toward target', neg: 'away', def: 'Head position at impact relative to address, face on.' },
  headVertical: { label: 'Head movement, up and down', group: 'Stability', unit: 'in', pos: 'up', neg: 'down', def: 'Head height at impact relative to address.' },
  headDepth: { label: 'Head movement, toward the ball', group: 'Stability', unit: 'in', pos: 'toward ball', neg: 'away', def: 'Head position at impact relative to address, down the line.' },
  pelvisSway: { label: 'Pelvis movement', group: 'Stability', unit: 'in', pos: 'toward target', neg: 'away', def: 'Pelvis position at impact relative to address, face on.' },
  pelvisRot: { label: 'Pelvis turn', group: 'Stability', unit: '°', pos: 'closed', neg: 'open', def: 'Pelvis rotation by the end of the backstroke.' },
};

// ---------------------------------------------------------------------------------------------

/** Orthogonal regression: principal direction of a 2D point cloud and the spread across it. */
export function principalDir(pts) {
  const n = pts.length;
  if (n < 3) return null;
  const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const u = [Math.cos(th), Math.sin(th)];
  let along = 0, across = 0, lo = Infinity, hi = -Infinity;
  for (const [x, y] of pts) {
    const a = (x - mx) * u[0] + (y - my) * u[1], c = -(x - mx) * u[1] + (y - my) * u[0];
    along += a * a; across += c * c; lo = Math.min(lo, a); hi = Math.max(hi, a);
  }
  return { u, rmsAcross: Math.sqrt(across / n), extent: hi - lo, rmsAlong: Math.sqrt(along / n) };
}

/** Measure the ball's radius in pixels (white ball on darker ground) by searching for its edge along rays. */
export function measureBallRadius(gray, W, H, cx, cy, guess) {
  const S = (x, y) => {
    if (x < 1 || y < 1 || x >= W - 2 || y >= H - 2) return NaN;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
    const a = gray[i], b = gray[i + 1], c = gray[i + W], d = gray[i + W + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const radii = [];
  for (let a = 0; a < 32; a++) {
    const th = (a / 32) * 2 * Math.PI, c = Math.cos(th), s = Math.sin(th);
    let best = 0, br = NaN;
    for (let r = guess * 0.4; r <= guess * 2.6; r += 0.5) {
      const inside = S(cx + c * (r - 1.5), cy + s * (r - 1.5)), outside = S(cx + c * (r + 1.5), cy + s * (r + 1.5));
      if (!isNum(inside) || !isNum(outside)) break;
      const g = inside - outside;
      if (g > best) { best = g; br = r; }
    }
    if (best > 12) radii.push(br);
  }
  if (radii.length < 10) return null;
  const m = median(radii);
  const good = radii.filter((r) => Math.abs(r - m) < m * 0.15);
  return good.length >= 8 ? { r: mean(good), n: good.length } : null;
}

/**
 * Overhead calibration. Golf axes: X toward the target, Y away from the golfer (heel to toe).
 * @param seed { heel, toe, ball, aim? } in analysis pixels; ballRadiusPx optional
 * @param track smoothed overhead track (club[k] = {heel,toe,ball,ballMoved,conf}) with phases unknown yet
 */
export function calibrateOverhead(track, seed, ballRadiusPx) {
  const faceLen = Math.hypot(seed.toe[0] - seed.heel[0], seed.toe[1] - seed.heel[1]);
  let s, scaleFrom;
  if (ballRadiusPx && ballRadiusPx > 3) { s = ballRadiusPx / 0.021335; scaleFrom = 'ball'; } else { s = faceLen / 0.105; scaleFrom = 'putter face (assumed 4.1 in between your taps)'; }
  const o = seed.ball.slice();
  let ex, aimFrom;
  if (seed.aim) {
    const d = [seed.aim[0] - o[0], seed.aim[1] - o[1]], L = Math.hypot(...d) || 1;
    ex = [d[0] / L, d[1] / L]; aimFrom = 'target point';
  } else {
    // ball travel after impact, else the follow-through direction, else perpendicular to the face at address
    const C = track.club;
    const moved = C.findIndex((c) => c && c.ballMoved);
    if (moved > 0) {
      const last = Math.min(C.length - 1, moved + 40);
      const d = [C[last].ball[0] - o[0], C[last].ball[1] - o[1]], L = Math.hypot(...d);
      if (L > faceLen * 0.5) { ex = [d[0] / L, d[1] / L]; aimFrom = 'ball’s roll (no target point tapped)'; }
    }
    if (!ex) {
      const u = [(seed.toe[0] - seed.heel[0]) / faceLen, (seed.toe[1] - seed.heel[1]) / faceLen];
      ex = [u[1], -u[0]];
      // orient toward where the ball is relative to the face
      const fc = [(seed.heel[0] + seed.toe[0]) / 2, (seed.heel[1] + seed.toe[1]) / 2];
      if ((o[0] - fc[0]) * ex[0] + (o[1] - fc[1]) * ex[1] < 0) ex = [-ex[0], -ex[1]];
      aimFrom = 'putter face at address (no target point tapped)';
    }
  }
  let ey = [-ex[1], ex[0]];
  const ht = [seed.toe[0] - seed.heel[0], seed.toe[1] - seed.heel[1]];
  if (ht[0] * ey[0] + ht[1] * ey[1] < 0) ey = [-ey[0], -ey[1]];
  const to = (p) => [((p[0] - o[0]) * ex[0] + (p[1] - o[1]) * ex[1]) / s, ((p[0] - o[0]) * ey[0] + (p[1] - o[1]) * ey[1]) / s];
  const from = (q) => [o[0] + (ex[0] * q[0] + ey[0] * q[1]) * s, o[1] + (ex[1] * q[0] + ey[1] * q[1]) * s];
  return { view: 'oh', s, o, ex, ey, to, from, scaleFrom, aimFrom, faceLenM: faceLen / s };
}

/** Face angle (deg, + open) from heel/toe in golf coords. */
export function faceAngle(heel, toe) {
  const u = [toe[0] - heel[0], toe[1] - heel[1]];
  let n = [u[1], -u[0]];
  if (n[0] < 0) n = [-n[0], -n[1]];
  return Math.atan2(n[1], n[0]) * DEG;
}

// ---------------------------------------------------------------------------------------------

/**
 * @param V { fo, dtl, oh } per-view data:
 *   fo/dtl: { t, canon[k][j][h,z,v], club[k]{grip,head,conf}|null, phases{address,start,top,impact,finish:{k,t}} }
 *   oh: { t, ohc[k]{heel,toe,ball:[X,Y], ballMoved, conf}, phases, cal }
 * @param fused 3D frames on the face-on (or first) timeline, with its own phases: { t, frames, mode, phases }
 */
export function computePuttMetrics(V, fused, hand, profile = {}) {
  const S = sides(hand);
  const out = {};
  const put = (id, phase, val, conf = 1, extra = {}) => {
    if (!isNum(val)) return;
    if (!out[id]) out[id] = { id, ...PUTT_METRICS[id], values: {} };
    out[id].values[phase] = { v: val, conf: Math.max(0, Math.min(1, conf)), ...extra };
  };
  const series = {};
  const H = profile.heightM || 1.78;

  // ---------- generic 2D helpers ----------
  const pt = (view, k, j) => view.canon[k][j];
  const midJ = (view, k, a, b) => { const A = pt(view, k, a), B = pt(view, k, b); return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.min(A[2], B[2])]; };
  const headPt = (view, k) => { const a = pt(view, k, LM.lear), b = pt(view, k, LM.rear), c = pt(view, k, LM.nose); return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, Math.min(a[2], b[2], c[2])]; };
  const range = (view, a, b) => { const r = []; for (let k = a; k <= b; k++) r.push(k); return r; };

  // ---------- rhythm (best timing source: overhead > face-on > down-the-line) ----------
  const timing = V.oh || V.fo || V.dtl;
  if (timing) {
    const ph = timing.phases;
    const back = ph.top.t - ph.start.t, fwd = ph.impact.t - ph.top.t;
    const c = timing === V.oh ? 0.95 : timing === V.fo ? 0.85 : 0.6;
    put('backTime', 'stroke', back, c);
    put('fwdTime', 'stroke', fwd, c);
    put('tempoRatio', 'stroke', back / (fwd || 1e-6), c);
  }
  // stroke length from putter head travel along the target line
  {
    let xs = null, c = 0;
    if (V.oh) { xs = V.oh.ohc.map((p) => (p.heel[0] + p.toe[0]) / 2); c = 0.9; } else if (V.fo && V.fo.club) { xs = V.fo.club.map((p) => p.head[0]); c = 0.7; } else if (V.fo) { xs = V.fo.canon.map((f) => (f[S.leadWr][0] + f[S.trailWr][0]) / 2); c = 0.45; }
    if (xs) {
      const src = V.oh || V.fo, ph = src.phases;
      const x0 = xs[ph.address.k];
      const back = x0 - xs[ph.top.k], thru = xs[ph.finish.k] - x0;
      put('backLength', 'stroke', back * M_TO_IN * (V.oh || (V.fo && V.fo.club) ? 1 : 1.9), c * (V.oh || (V.fo && V.fo.club) ? 1 : 0.5));
      if (back > 0.01) put('lengthRatio', 'stroke', thru / back, c);
      series.putterX = { t: src.t, x: xs.map((x) => (x - x0) * M_TO_IN), phases: ph };
    }
  }

  // ---------- down the line: shoulder plane, spine, eyes, forearm line, putter inside ----------
  if (V.dtl) {
    const D = V.dtl, ph = D.phases;
    const kA = ph.address.k, kS = ph.start.k, kT = ph.top.k, kF = ph.finish.k, kI = ph.impact.k;
    const hipMid = (k) => midJ(D, k, LM.lhip, LM.rhip), shMid = (k) => midJ(D, k, LM.lsh, LM.rsh);
    // spine angle at address (average of a few frames)
    const ks = range(D, Math.max(0, kA - 4), Math.min(D.t.length - 1, kA + 4));
    const beta = median(ks.map((k) => { const h = hipMid(k), s = shMid(k); return Math.atan2(s[0] - h[0], s[1] - h[1]) * DEG; }));
    put('spineAngle', 'address', beta, 0.8);
    // trail shoulder relative to the pelvis
    const tsh = (k) => { const s = pt(D, k, S.trailSh), h = hipMid(k); return [s[0] - h[0], s[1] - h[1], s[2]]; };
    const s0 = tsh(kA);
    const rel = (k) => { const s = tsh(k); return [s[0] - s0[0], s[1] - s0[1]]; };
    const planeOf = (ka, kb, dirSign) => {
      const pts = range(D, ka, kb).map(rel);
      const pd = principalDir(pts);
      if (!pd || pd.extent < 0.004) return null;
      let [uh, uz] = pd.u;
      // orient: backstroke goes up (dirSign +1), forward goes down (-1)
      if (Math.sign(uz || 1) !== dirSign) { uh = -uh; uz = -uz; }
      const alpha = dirSign > 0 ? Math.atan2(uz, -uh) * DEG : Math.atan2(-uz, uh) * DEG;
      const vis = mean(range(D, ka, kb).map((k) => pt(D, k, S.trailSh)[2]));
      const lin = Math.max(0, 1 - pd.rmsAcross / (0.22 * pd.extent));
      const mag = Math.min(1, pd.extent / 0.02);
      return { alpha, conf: vis * lin * mag, extent: pd.extent, pts };
    };
    const pb = planeOf(kS, kT, +1), pf = planeOf(kT, kF, -1);
    if (pb) put('shoulderPlaneBack', 'stroke', pb.alpha - beta, pb.conf, { alpha: pb.alpha, beta });
    if (pf) put('shoulderPlaneFwd', 'stroke', pf.alpha - beta, pf.conf, { alpha: pf.alpha, beta });
    if (pb && pf) put('shoulderPlaneDiff', 'stroke', pf.alpha - pb.alpha, Math.min(pb.conf, pf.conf));
    // tilt and turn amounts implied by the trail shoulder's movement (half shoulder width as the lever)
    const half = 0.5 * 0.235 * H;
    const asinD = (v) => Math.asin(Math.max(-1, Math.min(1, v))) * DEG;
    const dT = rel(kT), dF = rel(kF);
    put('shoulderTiltBack', 'top', asinD(dT[1] / half), (pb?.conf ?? 0.4) * 0.9);
    put('shoulderTurnBack', 'top', asinD(-dT[0] / half), (pb?.conf ?? 0.4) * 0.8);
    put('shoulderTiltFwd', 'finish', asinD((dT[1] - dF[1]) / half), (pf?.conf ?? 0.4) * 0.9);
    put('shoulderTurnFwd', 'finish', asinD((dF[0] - dT[0]) / half), (pf?.conf ?? 0.4) * 0.8);
    series.shoulderDTL = { beta, back: pb?.pts || [], fwd: pf?.pts || [], t: D.t, kS, kT, kF, kI };

    // eyes over the ball (ball line ≈ putter face line at address)
    if (D.club) {
      const ballH = D.club[kA].head[0];
      const eye = midJ(D, kA, LM.leye, LM.reye);
      put('eyesInside', 'address', (ballH - eye[0]) * M_TO_IN, 0.75 * eye[2]);
      // forearm–shaft line (trail arm faces this camera)
      const el = pt(D, kA, S.trailEl), wr = pt(D, kA, S.trailWr), c = D.club[kA];
      const fromVert = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]) * DEG; // + leaning toward the ball as it goes down
      put('forearmShaft', 'address', fromVert(el, wr) - fromVert(c.grip, c.head), c.conf * Math.min(el[2], wr[2]) * 0.85);
      // putter head inside going back
      put('pathBack', 'top', -(D.club[kT].head[0] - D.club[kA].head[0]) * M_TO_IN, D.club[kT].conf * 0.7);
      series.putterDTL = { t: D.t, h: D.club.map((c2) => (c2.head[0] - D.club[kA].head[0]) * M_TO_IN), phases: ph };
    }
    const hd = (k) => headPt(D, k);
    put('headDepth', 'impact', (hd(kI)[0] - hd(kA)[0]) * M_TO_IN, 0.75, { max: maxAbs(range(D, kS, kI).map((k) => (hd(k)[0] - hd(kA)[0]) * M_TO_IN)) });
    if (!V.fo) put('headVertical', 'impact', (hd(kI)[1] - hd(kA)[1]) * M_TO_IN, 0.7);
  }

  // ---------- face on: head, pelvis, wrists, shaft lean, ball position, strike ----------
  if (V.fo) {
    const F = V.fo, ph = F.phases;
    const kA = ph.address.k, kS = ph.start.k, kT = ph.top.k, kI = ph.impact.k, kF = ph.finish.k;
    const hd = (k) => headPt(F, k);
    const h0 = hd(kA);
    const lat = range(F, kS, kI).map((k) => (hd(k)[0] - h0[0]) * M_TO_IN);
    const ver = range(F, kS, kI).map((k) => (hd(k)[1] - h0[1]) * M_TO_IN);
    put('headLateral', 'impact', (hd(kI)[0] - h0[0]) * M_TO_IN, 0.85 * h0[2], { max: maxAbs(lat) });
    put('headVertical', 'impact', (hd(kI)[1] - h0[1]) * M_TO_IN, 0.8 * h0[2], { max: maxAbs(ver) });
    const hp = (k) => midJ(F, k, LM.lhip, LM.rhip);
    put('pelvisSway', 'impact', (hp(kI)[0] - hp(kA)[0]) * M_TO_IN, 0.8, { max: maxAbs(range(F, kS, kI).map((k) => (hp(k)[0] - hp(kA)[0]) * M_TO_IN)) });
    series.headFO = { t: F.t, lat: F.t.map((_, k) => (hd(k)[0] - h0[0]) * M_TO_IN), ver: F.t.map((_, k) => (hd(k)[1] - h0[1]) * M_TO_IN), phases: ph };
    // shoulder tilt seen face on (used for the chart and as a cross-check)
    const tiltFO = (k) => { const L = pt(F, k, S.leadSh), T = pt(F, k, S.trailSh); return Math.atan2(T[1] - L[1], Math.abs(L[0] - T[0])) * DEG; };
    series.tiltFO = { t: F.t, v: F.t.map((_, k) => tiltFO(k) - tiltFO(kA)), phases: ph };
    if (!V.dtl) {
      put('shoulderTiltBack', 'top', tiltFO(kT) - tiltFO(kA), 0.7);
      put('shoulderTiltFwd', 'finish', tiltFO(kT) - tiltFO(kF), 0.7);
    }
    if (F.club) {
      const C = F.club;
      const lean = (c) => Math.atan2(c.grip[0] - c.head[0], c.grip[1] - c.head[1]) * DEG;
      put('shaftLeanAddr', 'address', lean(C[kA]), C[kA].conf * 0.9);
      put('shaftLeanImpact', 'impact', lean(C[kI]), C[kI].conf * 0.8);
      // wrist: lead forearm vs shaft in the face-on plane
      const rho = (k) => {
        const el = pt(F, k, S.leadEl), wr = pt(F, k, S.leadWr), c = C[k];
        const sig = Math.atan2(c.head[0] - c.grip[0], c.grip[1] - c.head[1]);
        const phi = Math.atan2(wr[0] - el[0], el[1] - wr[1]);
        return (sig - phi) * DEG;
      };
      const r0 = rho(kA);
      const wc = (k) => C[k].conf * Math.min(pt(F, k, S.leadEl)[2], pt(F, k, S.leadWr)[2]);
      put('wristBackstroke', 'top', -(rho(kT) - r0), 0.7 * wc(kT));
      put('wristBreak', 'impact', rho(kI) - r0, 0.7 * wc(kI));
      series.wristFO = { t: F.t, v: F.t.map((_, k) => rho(k) - r0), phases: ph };
      // ball position: ball sits just ahead of the face
      const ballX = C[kA].head[0] + 0.022;
      const la = pt(F, kA, S.leadAnk), ta = pt(F, kA, S.trailAnk);
      put('ballPos', 'address', (ballX - ta[0]) / ((la[0] - ta[0]) || 1e-6) * 100, 0.8 * C[kA].conf);
      const le = pt(F, kA, S.leadEye);
      put('ballVsLeadEye', 'address', (ballX - le[0]) * M_TO_IN, 0.75 * le[2] * C[kA].conf);
      // attack angle and low point from the head's arc around impact (±60 ms)
      const fs = 1 / ((F.t[F.t.length - 1] - F.t[0]) / (F.t.length - 1));
      const w = Math.max(3, Math.round(0.06 * fs));
      const ks = range(F, Math.max(0, kI - w), Math.min(F.t.length - 1, kI + w));
      const xs = ks.map((k) => C[k].head[0]), zs = ks.map((k) => C[k].head[1]);
      if (Math.max(...xs) - Math.min(...xs) > 0.02) {
        const q = quad(xs, zs);
        const xb = C[kA].head[0];
        put('riseAngle', 'impact', Math.atan(2 * q.a * xb + q.b) * DEG, 0.3);
        if (q.a > 0.05) put('lowPoint', 'impact', (-q.b / (2 * q.a) - xb) * M_TO_IN, 0.25);
      }
    }
  }

  // ---------- overhead: face, path, strike, start line ----------
  if (V.oh) {
    const O = V.oh, ph = O.phases, C = O.ohc;
    const kA = ph.address.k, kT = ph.top.k, kI = ph.impact.k;
    const face = (k) => faceAngle(C[k].heel, C[k].toe);
    const centre = (k) => [(C[k].heel[0] + C[k].toe[0]) / 2, (C[k].heel[1] + C[k].toe[1]) / 2];
    const cf = (k) => C[k].conf;
    const aimC = O.cal.aimFrom === 'target point' ? 1 : 0.55;
    put('faceAim', 'address', face(kA), 0.85 * cf(kA) * aimC);
    put('faceRotBack', 'top', face(kT) - face(kA), 0.85 * cf(kT));
    put('faceImpact', 'impact', face(kI), 0.85 * cf(kI) * aimC);
    // path: centre velocity over the last ~12 ms before contact
    const fs = 1 / ((O.t[O.t.length - 1] - O.t[0]) / (O.t.length - 1));
    const w = Math.max(2, Math.round(0.012 * fs));
    const a = centre(Math.max(0, kI - w)), b = centre(Math.min(C.length - 1, kI + 1));
    const path = Math.atan2(b[1] - a[1], b[0] - a[0]) * DEG;
    put('pathImpact', 'impact', path, 0.8 * Math.min(cf(kI), cf(Math.max(0, kI - w))) * aimC);
    put('faceToPath', 'impact', face(kI) - path, 0.8 * cf(kI));
    put('pathBack', 'top', -(centre(kT)[1] - centre(kA)[1]) * M_TO_IN, 0.85 * cf(kT));
    // strike location: ball centre at address projected on the face line at impact
    const u = [C[kI].toe[0] - C[kI].heel[0], C[kI].toe[1] - C[kI].heel[1]];
    const L = Math.hypot(...u) || 1;
    const ball0 = C[kA].ball, cI = centre(kI);
    put('impactOffset', 'impact', (((ball0[0] - cI[0]) * u[0] + (ball0[1] - cI[1]) * u[1]) / L) * M_TO_IN, 0.6 * cf(kI));
    // start line from the ball's first ~15 cm of roll
    const moved = C.findIndex((c) => c.ballMoved);
    if (moved > 0) {
      let kEnd = -1;
      for (let k = moved; k < C.length; k++) { const d = Math.hypot(C[k].ball[0] - ball0[0], C[k].ball[1] - ball0[1]); if (d > 0.15) { kEnd = k; break; } if (d > 0.06) kEnd = k; }
      if (kEnd > 0) {
        const d = [C[kEnd].ball[0] - ball0[0], C[kEnd].ball[1] - ball0[1]];
        const sl = Math.atan2(d[1], d[0]) * DEG;
        put('startLine', 'impact', sl, 0.7 * aimC);
        put('startVsFace', 'impact', sl - face(kI), 0.6);
      }
    }
    series.overhead = {
      t: O.t, phases: ph,
      face: C.map((_, k) => face(k)),
      cx: C.map((_, k) => centre(k)[0] * M_TO_IN), cy: C.map((_, k) => centre(k)[1] * M_TO_IN),
    };
  }

  // ---------- 3D (two views): shoulder alignment, pelvis turn, path cross-check ----------
  if (fused && fused.mode === 'two-view') {
    const ph = fused.phases, f = fused.frames;
    const heading = (k, a, b) => Math.atan2(f[k][a][1] - f[k][b][1], f[k][a][0] - f[k][b][0]) * DEG;
    put('shoulderAlign', 'address', heading(ph.address.k, S.leadSh, S.trailSh), 0.45);
    put('pelvisRot', 'top', heading(ph.top.k, S.leadHip, S.trailHip) - heading(ph.address.k, S.leadHip, S.trailHip), 0.35);
    if (!V.oh && V.fo?.club && V.dtl?.club) {
      // path from face-on X motion and down-the-line Y motion of the putter head through impact
      const F = V.fo, D = V.dtl;
      const fs = 1 / ((F.t[F.t.length - 1] - F.t[0]) / (F.t.length - 1));
      const w = Math.max(2, Math.round(0.03 * fs));
      const kI = F.phases.impact.k, ka = Math.max(0, kI - w), kb = Math.min(F.t.length - 1, kI + w);
      const dX = F.club[kb].head[0] - F.club[ka].head[0];
      const yAt = (t) => interpAt(D.t, D.club.map((c) => c.head[0]), D.tmapFromFo ? D.tmapFromFo(t) : t);
      const dY = yAt(F.t[kb]) - yAt(F.t[ka]);
      if (dX > 0.02) put('pathImpact', 'impact', Math.atan2(dY, dX) * DEG, 0.3, { method: 'face-on + down-the-line' });
    }
  }

  return { metrics: out, series };
}

function maxAbs(a) { let m = 0, v = 0; for (const x of a) if (isNum(x) && Math.abs(x) > m) { m = Math.abs(x); v = x; } return v; }

function quad(xs, ys) {
  const mx = mean(xs);
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < xs.length; i++) { const x = xs[i] - mx, y = ys[i]; s0++; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4; t0 += y; t1 += x * y; t2 += x * x * y; }
  const M = [[s4, s3, s2], [s3, s2, s1], [s2, s1, s0]], R = [t2, t1, t0];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M) || 1e-12;
  const rep = (col) => M.map((row, i) => row.map((v, j) => (j === col ? R[i] : v)));
  const a = det(rep(0)) / D, b0 = det(rep(1)) / D, c0 = det(rep(2)) / D;
  return { a, b: b0 - 2 * a * mx, c: a * mx * mx - b0 * mx + c0 };
}

export { unwrapDeg, lowpass, fillGaps };
