// Calibration of each camera view into golf coordinates, and fusion of face-on + down-the-line into 3D.
//
// Golf frame (always right-handed after normalisation):
//   X = toward the target, Y = toward the ball (away from the golfer's toes), Z = up. Metres.
// Face-on camera sees X (horizontal) and Z. Down-the-line camera sees Y (horizontal) and Z.
import { LM } from './landmarks.js';
import { median, mean, isNum, interpAt, dist, mid } from '../util/math.js';

// Anthropometric segment lengths as a fraction of standing height (Drillis & Contini / Winter).
export const ANTH = { thigh: 0.245, shank: 0.246, upperArm: 0.186, forearm: 0.146, shoulderWidth: 0.259 };

/** Lead/trail landmark indices for a golfer of given handedness. Lead = side nearer the target. */
export function sides(hand = 'right') {
  const L = hand === 'right';
  const pick = (l, r) => (L ? l : r);
  return {
    leadSh: pick(LM.lsh, LM.rsh), trailSh: pick(LM.rsh, LM.lsh),
    leadEl: pick(LM.lel, LM.rel), trailEl: pick(LM.rel, LM.lel),
    leadWr: pick(LM.lwr, LM.rwr), trailWr: pick(LM.rwr, LM.lwr),
    leadHip: pick(LM.lhip, LM.rhip), trailHip: pick(LM.rhip, LM.lhip),
    leadKnee: pick(LM.lknee, LM.rknee), trailKnee: pick(LM.rknee, LM.lknee),
    leadAnk: pick(LM.lank, LM.rank), trailAnk: pick(LM.rank, LM.lank),
    leadHeel: pick(LM.lheel, LM.rheel), trailHeel: pick(LM.rheel, LM.lheel),
    leadToe: pick(LM.ltoe, LM.rtoe), trailToe: pick(LM.rtoe, LM.ltoe),
    leadEar: pick(LM.lear, LM.rear), trailEar: pick(LM.rear, LM.lear),
    leadEye: pick(LM.leye, LM.reye), trailEye: pick(LM.reye, LM.leye),
    leadIndex: pick(LM.lindex, LM.rindex), trailIndex: pick(LM.rindex, LM.lindex),
    leadPinky: pick(LM.lpinky, LM.rpinky), trailPinky: pick(LM.rpinky, LM.lpinky),
  };
}

/**
 * Calibrate one 2D view from its smoothed pose at address.
 * @param track { view, lm: [frame][33][x,y,z,vis] px, W, H }
 * @param addrK index into track arrays of the address frame
 * @param profile { heightM, hand }
 */
export function calibrateView(track, addrK, profile, hints = {}) {
  const S = sides(profile.hand);
  const lm = track.lm;
  const around = [];
  for (let k = Math.max(0, addrK - 3); k <= Math.min(lm.length - 1, addrK + 3); k++) around.push(lm[k]);
  const avg = (j, c) => median(around.map((f) => f[j][c]));
  const P = (j) => [avg(j, 0), avg(j, 1)];
  const H = profile.heightM || 1.78;

  // direction: +1 when the golf axis points to image-right
  let dir;
  if (track.view === 'fo') {
    dir = Math.sign(avg(S.leadSh, 0) - avg(S.trailSh, 0) + 0.6 * (avg(S.leadHip, 0) - avg(S.trailHip, 0))) || 1;
  } else {
    // feet point toward the ball; nose is ahead of the ears toward the ball
    const toe = (avg(S.leadToe, 0) + avg(S.trailToe, 0)) / 2, heel = (avg(S.leadHeel, 0) + avg(S.trailHeel, 0)) / 2;
    const face = avg(LM.nose, 0) - (avg(LM.lear, 0) + avg(LM.rear, 0)) / 2;
    dir = Math.sign((toe - heel) + 0.5 * face) || 1;
  }
  const feetY = [S.leadHeel, S.trailHeel, S.leadToe, S.trailToe].map((j) => avg(j, 1));
  const groundY = median(feetY) + 0.004 * track.H;
  const x0 = (avg(S.leadAnk, 0) + avg(S.trailAnk, 0)) / 2;

  // scale (px per metre), from the golfer's height and how long the parts of the body read at address. The body model puts hips,
  // knees and shoulders a little off the joints a tape measure would find (its legs come out a tenth short), so the shares below are its own:
  // measured on 405 rendered golfers of many builds, seen from phone height, whose size is known. A build left out of the fit comes out within
  // 4% face on and 3% down the line. Read off the shin alone, as it was, everything face on came out a sixth too long
  const seg = (a, b) => dist(P(a), P(b)), mean2 = (a, b) => (a + b) / 2;
  const legs = mean2(seg(S.leadHip, S.leadKnee) + seg(S.leadKnee, S.leadAnk), seg(S.trailHip, S.trailKnee) + seg(S.trailKnee, S.trailAnk));
  const arms = mean2(seg(S.leadSh, S.leadEl) + seg(S.leadEl, S.leadWr), seg(S.trailSh, S.trailEl) + seg(S.trailEl, S.trailWr));
  const trunk = dist([mean2(avg(S.leadSh, 0), avg(S.trailSh, 0)), mean2(avg(S.leadSh, 1), avg(S.trailSh, 1))], [mean2(avg(S.leadHip, 0), avg(S.trailHip, 0)), mean2(avg(S.leadHip, 1), avg(S.trailHip, 1))]);
  const s = (track.view === 'dtl' ? 1.084 * legs + 1.873 * trunk : 0.65 * 3.06 * arms + 0.35 * (1.455 * legs + 1.537 * trunk)) / H;
  return { view: track.view, dir, groundY, x0, s, hand: profile.hand, heightM: H };
}

/** Convert a pixel point to the view's canonical 2D coords [h, z] in metres (h = X for fo, Y for dtl). */
export function toCanon(cal, x, y) {
  return [cal.dir * (x - cal.x0) / cal.s, (cal.groundY - y) / cal.s];
}
export function fromCanon(cal, h, z) {
  return [cal.x0 + cal.dir * h * cal.s, cal.groundY - z * cal.s];
}

/** Canonical series for a whole view: canon[k][j] = [h, z, vis]. */
export function canonSeries(track, cal) {
  return track.lm.map((f) => f.map((p) => {
    const [h, z] = toCanon(cal, p[0], p[1]);
    return [h, z, p[3]];
  }));
}

/**
 * Time-align two views using the vertical coordinate, which both cameras see.
 * Signals: hands height and head height (canonical z), normalised.
 * @returns offset (seconds) such that tB = tA + offset
 */
export function syncByVertical(tA, sigA, tB, sigB, guess = 0, range = 0.35, step = 0.001) {
  const norm = (s) => { const m = mean(s); const d = Math.sqrt(mean(s.map((v) => (v - m) ** 2))) || 1; return s.map((v) => (v - m) / d); };
  const a = norm(sigA), b = norm(sigB);
  let best = guess, bestErr = Infinity;
  const t0 = tA[0], t1 = tA[tA.length - 1];
  for (let off = guess - range; off <= guess + range; off += step) {
    let err = 0, n = 0;
    for (let k = 0; k < tA.length; k += 1) {
      const tb = tA[k] + off;
      if (tb < tB[0] || tb > tB[tB.length - 1]) continue;
      const v = interpAt(tB, b, tb) - a[k];
      err += v * v; n++;
    }
    if (n > (t1 - t0) * 0.5 / ((t1 - t0) / tA.length) && n > 10) {
      const e = err / n;
      if (e < bestErr) { bestErr = e; best = off; }
    }
  }
  return { offset: best, err: bestErr };
}

/**
 * Fuse face-on and down-the-line into 3D landmarks on the master (face-on) timeline.
 * Each input view: { t:[real s], canon:[k][j][h,z,vis], world:[k][j][x,y,z] } (world = MediaPipe world, metres)
 * @param fo face-on view data or null; dtl down-the-line data or null; offset: tDtl = tFo + offset
 * @param cams { dFo, dDtl, camH } camera distances (m) and lens height (m), for perspective correction
 */
export function fuse3D(fo, dtl, offset, cams = {}) {
  const dFo = cams.dFo || 3.2, dDtl = cams.dDtl || 3.2, camH = cams.camH || 1.0;
  const master = fo || dtl;
  const nJ = 33;
  const frames = [];
  const at = (view, t, j) => {
    // linear interpolation of a view's canonical point j at time t
    const ts = view.t;
    if (t <= ts[0]) return view.canon[0][j];
    if (t >= ts[ts.length - 1]) return view.canon[ts.length - 1][j];
    let lo = 0, hi = ts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
    const u = (t - ts[lo]) / (ts[hi] - ts[lo] || 1);
    const A = view.canon[lo][j], B = view.canon[hi][j];
    return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, Math.min(A[2], B[2])];
  };
  const worldAt = (view, t) => {
    const k = Math.max(0, Math.min(view.t.length - 1, nearest(view.t, t)));
    return view.world[k];
  };
  for (let k = 0; k < master.t.length; k++) {
    const t = master.t[k];
    const pts = new Array(nJ);
    if (fo && dtl) {
      const td = typeof offset === 'function' ? offset(t) : t + offset;
      const wF = worldAt(fo, t), wD = worldAt(dtl, td);
      // hip centre from each view (for anchoring relative depth estimates)
      const hipF = mid(at(fo, t, LM.lhip), at(fo, t, LM.rhip));
      const hipD = mid(at(dtl, td, LM.lhip), at(dtl, td, LM.rhip));
      const hipWF = mid(wF[LM.lhip], wF[LM.rhip]), hipWD = mid(wD[LM.lhip], wD[LM.rhip]);
      for (let j = 0; j < nJ; j++) {
        const F = at(fo, t, j), D = at(dtl, td, j);
        const vf = Math.max(0.05, F[2]), vd = Math.max(0.05, D[2]);
        // depth estimates from the other camera's monocular 3D
        const yFromFo = hipD[0] + -(wF[j][2] - hipWF[2]);        // FO camera looks along -Y
        const xFromDtl = hipF[0] + (wD[j][2] - hipWD[2]);                   // DTL camera looks along +X
        let X = F[0], Y = D[0];
        const wy2d = vd * vd, wyMono = 0.35 * (1 - vd);
        Y = (D[0] * wy2d + yFromFo * wyMono) / (wy2d + wyMono);
        const wx2d = vf * vf, wxMono = 0.35 * (1 - vf);
        X = (F[0] * wx2d + xFromDtl * wxMono) / (wx2d + wxMono);
        let Z = (F[1] * vf + D[1] * vd) / (vf + vd);
        // perspective correction (two passes)
        for (let it = 0; it < 2; it++) {
          const kF = (dFo - Y) / dFo, kD = (dDtl + X) / dDtl;
          X = F[0] * kF * (wx2d / (wx2d + wxMono)) + xFromDtl * (wxMono / (wx2d + wxMono));
          Y = D[0] * kD * (wy2d / (wy2d + wyMono)) + yFromFo * (wyMono / (wy2d + wyMono));
          const zF = camH + (F[1] - camH) * kF, zD = camH + (D[1] - camH) * kD;
          Z = (zF * vf + zD * vd) / (vf + vd);
        }
        pts[j] = [X, Y, Z, Math.max(vf, vd)];
      }
    } else if (fo) {
      const wF = fo.world[k];
      const hipWF = mid(wF[LM.lhip], wF[LM.rhip]);
      for (let j = 0; j < nJ; j++) {
        const F = fo.canon[k][j];
        pts[j] = [F[0], -(wF[j][2] - hipWF[2]), F[1], F[2] * 0.8];
      }
    } else {
      const wD = dtl.world[k];
      const hipWD = mid(wD[LM.lhip], wD[LM.rhip]);
      for (let j = 0; j < nJ; j++) {
        const D = dtl.canon[k][j];
        pts[j] = [(wD[j][2] - hipWD[2]), D[0], D[1], D[2] * 0.8];
      }
    }
    frames.push(pts);
  }
  return { t: master.t.slice(), frames, mode: fo && dtl ? 'two-view' : fo ? 'face-on only' : 'down-the-line only' };
}

function nearest(ts, t) {
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  return Math.abs(ts[lo] - t) <= Math.abs(ts[hi] - t) ? lo : hi;
}

/** Fuse a 2D club (grip + head) from both views into 3D, same timeline as fuse3D. */
export function fuseClub(fo, dtl, offset, cams = {}) {
  const dFo = cams.dFo || 3.2, dDtl = cams.dDtl || 3.2, camH = cams.camH || 1.0;
  const master = fo || dtl;
  const out = [];
  const at = (view, t, key) => {
    const ts = view.t; const arr = view.club;
    const k = Math.max(0, Math.min(ts.length - 1, nearest(ts, t)));
    // interpolate between neighbours
    let lo = k, hi = k;
    if (ts[k] <= t && k < ts.length - 1) hi = k + 1; else if (k > 0) lo = k - 1;
    const u = hi === lo ? 0 : (t - ts[lo]) / (ts[hi] - ts[lo]);
    const A = arr[lo][key], B = arr[hi][key];
    return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, Math.min(arr[lo].conf, arr[hi].conf)];
  };
  for (let k = 0; k < master.t.length; k++) {
    const t = master.t[k];
    if (fo && dtl && fo.club && dtl.club) {
      const r = {};
      for (const key of ['grip', 'head']) {
        const F = at(fo, t, key), D = at(dtl, typeof offset === 'function' ? offset(t) : t + offset, key);
        let X = F[0], Y = D[0], Z = (F[1] + D[1]) / 2;
        for (let it = 0; it < 2; it++) {
          const kF = (dFo - Y) / dFo, kD = (dDtl + X) / dDtl;
          X = F[0] * kF; Y = D[0] * kD;
          Z = ((camH + (F[1] - camH) * kF) + (camH + (D[1] - camH) * kD)) / 2;
        }
        r[key] = [X, Y, Z];
        r.conf = Math.min(r.conf ?? 1, F[2], D[2]);
      }
      out.push(r);
    } else out.push(null);
  }
  return out;
}

export { isNum };
