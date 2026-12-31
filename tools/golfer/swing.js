// The swing of the golfer on Home, written by hand, channel by channel, the way an animator keys it: where the hips, chest, head, hands, club and feet
// are at each moment, and how one leads the other. The aims come from watching tour swings in slow motion and from what coaches write about them:
// a quiet head, a full turn against a braced trail leg, hands high and the lead arm long at the top; the hips open while the chest still turns back;
// the club lags, both arms are long after the ball, the trail foot comes up on its toe and the club wraps round the neck. No player's joints or
// pictures are in it. Used by dress.js. Axes here: x toward the target, y up, z toward the ball (metres, degrees); out go golf axes [x, z, y].
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// ---- the moments, in seconds of a real swing; before 0 the waggle, after END the way back to the ball
export const M = { W0: -1.95, W1: -1.45, W2: -1.0, W3: -0.62, A0: -0.2, A: 0, P2: 0.34, P3: 0.52, T0: 0.7, P4: 0.82, T1: 0.885, P5: 0.955, P6: 1.013, P7: 1.06, P8: 1.1, P9: 1.16, F0: 1.23, F1: 1.33, F2: 1.55, P10: 1.86, END: 2.35, R0: 2.66, R1: 2.94, R2: 3.36, R3: 3.76, R4: 4.16, R5: 4.4 };
const K = (o) => Object.entries(o).map(([k, v]) => [M[k], v]);
const C = {
  // hips: where their middle is, how far they are open (+), the lead hip up (+)
  px: K({ W0: 0, W1: 0.012, W2: -0.01, W3: 0.008, A0: 0, A: 0, P2: -0.012, P3: -0.018, T0: -0.012, P4: 0.008, T1: 0.034, P5: 0.062, P6: 0.086, P7: 0.103, P8: 0.115, P9: 0.13, F1: 0.165, F2: 0.192, P10: 0.204, END: 0.2, R1: 0.16, R2: 0.09, R3: 0.02, R4: 0, R5: 0 }),
  py: K({ A: 0, P3: -0.002, P4: -0.014, P5: -0.034, P6: -0.018, P7: 0.008, P8: 0.018, P9: 0.024, F1: 0.03, P10: 0.034, END: 0.03, R1: 0.028, R2: 0.02, R4: 0, R5: 0 }),
  pz: K({ A: 0, P4: 0.002, P5: -0.008, P7: -0.004, P8: 0.004, P9: 0.02, F1: 0.05, F2: 0.075, P10: 0.085, END: 0.085, R1: 0.08, R2: 0.05, R4: 0, R5: 0 }),
  pt: K({ W0: 0, W1: 2, W2: -2, W3: 1, A0: 0, A: 0, P2: -17, P3: -32, T0: -44, P4: -41, T1: -26, P5: -4, P6: 20, P7: 40, P8: 53, P9: 67, F0: 78, F1: 89, F2: 102, P10: 108, END: 105, R1: 88, R2: 48, R3: 14, R4: 0, R5: 0 }),
  pl: K({ A: 0, P2: -2, P4: -7, P5: -2, P7: 9, P8: 10, P9: 8, F1: 4, P10: 1, END: 2, R2: 1, R4: 0, R5: 0 }),
  // the spine: over the ball (+), toward the target (+); the chest round it, open (+)
  fw: K({ W0: 37, W1: 35.5, W2: 37.2, W3: 36.6, A0: 37, A: 37, P3: 36, P4: 34, P5: 37, P6: 37, P7: 33, P8: 28, P9: 20, F0: 14, F1: 7, F2: 0, P10: -5, END: -4, R1: 2, R2: 14, R3: 29, R4: 37, R5: 37 }),
  sd: K({ A: -8, P2: -6.5, P3: -6, T0: -6.5, P4: -8, P5: -10, P6: -13, P7: -16.5, P8: -20, P9: -21, F0: -18, F1: -12, F2: -4, P10: -1, END: -1, R2: -1, R4: -8, R5: -8 }),
  tt: K({ W0: 1, W1: 5, W2: 0, W3: -2, A0: 1, A: 1, P2: -34, P3: -64, T0: -90, P4: -97, T1: -88, P5: -56, P6: -24, P7: 14, P8: 45, P9: 79, F0: 102, F1: 124, F2: 146, P10: 157, END: 152, R1: 104, R2: 50, R3: 14, R4: 1, R5: 1 }),
  // the lead hand on the grip, from the middle of the shoulders
  hx: K({ W0: 0.1, W1: 0.05, W2: 0.1, W3: 0.065, A0: 0.1, A: 0.1, P2: -0.27, P3: -0.49, T0: -0.43, P4: -0.35, T1: -0.42, P5: -0.46, P6: -0.2, P7: 0.115, P8: 0.4, P9: 0.5, F0: 0.47, F1: 0.27, F2: -0.1, P10: -0.2, END: -0.185, R0: 0.03, R1: 0.3, R2: 0.29, R3: 0.17, R4: 0.1, R5: 0.1 }),
  hy: K({ W0: -0.51, W1: -0.495, W2: -0.51, W3: -0.5, A0: -0.51, A: -0.51, P2: -0.43, P3: -0.1, T0: 0.19, P4: 0.28, T1: 0.17, P5: -0.05, P6: -0.4, P7: -0.54, P8: -0.38, P9: 0.0, F0: 0.3, F1: 0.49, F2: 0.35, P10: 0.25, END: 0.215, R0: 0.44, R1: 0.02, R2: -0.32, R3: -0.47, R4: -0.51, R5: -0.51 }),
  hz: K({ A: 0.17, P2: 0.22, P3: 0.17, T0: 0.02, P4: -0.06, T1: 0.0, P5: 0.1, P6: 0.16, P7: 0.18, P8: 0.12, P9: -0.02, F0: -0.12, F1: -0.23, F2: -0.22, P10: -0.2, END: -0.2, R0: -0.27, R1: -0.11, R2: 0.2, R3: 0.24, R4: 0.17, R5: 0.17 }),
  // how long the arms are (1 straight), and how firmly that is held
  la: K({ A: 0.935, P2: 0.975, P3: 0.985, P4: 0.965, P5: 0.985, P7: 0.99, P8: 0.985, P9: 0.95, END: 0.95, R4: 0.935, R5: 0.935 }), lw: K({ A: 1, P8: 1, P9: 0.35, F0: 0, END: 0, R3: 0.2, R4: 1, R5: 1 }),
  ta: K({ A: 0.97, P7: 0.95, P8: 0.985, P9: 0.985, F1: 0.95, R5: 0.97 }), tw: K({ A: 0, P7: 0, P8: 0.4, P9: 0.9, F0: 0.8, F1: 0, R5: 0 }),
  // the club: its angle in the plane as seen from in front (270 straight down, 180 back, 90 up, 0 toward the target), the plane's tilt, a turn about the upright
  ps: K({ W0: 266, W1: 240, W2: 265, W3: 247, A0: 266, A: 266, P2: 182, P3: 101, T0: 42, P4: 16, T1: 26, P5: 74, P6: 176, P7: 263, P8: 352, P9: 432, F0: 480, F1: 535, F2: 640, P10: 700, END: 696, R0: 585, R1: 462, R2: 376, R3: 298, R4: 266, R5: 266 }),
  be: K({ A: 58, P2: 58, P3: 60, P4: 50, P5: 47, P6: 50, P7: 57, P8: 55, P9: 50, F1: 52, F2: 62, P10: 60, END: 60, R2: 55, R4: 58, R5: 58 }),
  ka: K({ A: 0, P9: 0, F1: 8, F2: 24, P10: 33, END: 33, R0: 14, R1: 0, R4: 0, R5: 0 }),
  // the head: which way the face looks (turn toward the target +, up +), its tilt toward the target
  gy: K({ W0: 0, W1: 46, W2: 4, W3: 0, A0: 0, A: 0, P3: -8, P4: -14, P5: -8, P7: -4, P8: 2, P9: 24, F0: 44, F1: 64, F2: 80, P10: 86, END: 88, R1: 80, R2: 40, R3: 8, R4: 0, R5: 0 }),
  gp: K({ W0: -55, W1: -30, W2: -53, W3: -55, A0: -55, A: -55, P4: -54, P7: -55, P8: -52, P9: -36, F0: -22, F1: -6, F2: 6, P10: 9, END: 10, R1: 4, R2: -28, R3: -50, R4: -55, R5: -55 }),
  gr: K({ A: -3, P4: 2, P6: -8, P7: -13, P8: -17, P9: -16, F1: -8, P10: -2, R5: -3 }),
  // the trail foot: heel up, turned toward the target, drawn along the ground
  hu: K({ A: 0, P5: 0, P6: 5, P7: 17, P8: 30, P9: 43, F1: 58, F2: 68, P10: 73, END: 72, R1: 64, R2: 40, R3: 12, R4: 0, R5: 0 }),
  fy: K({ A: -9, P6: -7, P7: 2, P8: 13, P9: 27, F1: 48, F2: 66, P10: 74, END: 74, R1: 66, R2: 40, R3: 8, R4: -9, R5: -9 }),
  fx: K({ A: 0, P7: 0.004, P8: 0.014, P9: 0.035, F1: 0.07, F2: 0.1, P10: 0.112, END: 0.112, R1: 0.09, R2: 0.05, R3: 0.01, R4: 0, R5: 0 }),
  ly: K({ A: 20, P7: 20, P9: 24, F2: 34, P10: 36, END: 36, R1: 34, R3: 22, R4: 20, R5: 20 }), // the lead foot, turned toward the target
};
const POLE = { // where the elbows and knees point
  le: K({ A: [0.35, -0.55, -0.6], P3: [0.1, -1, -0.1], P4: [0.2, -0.95, 0.15], P5: [0.2, -1, -0.1], P7: [0.45, -0.3, -0.75], P8: [0.3, -0.5, -0.8], P9: [0.2, -0.9, -0.4], F1: [0.45, -0.85, -0.45], P10: [0.4, -0.95, -0.45], END: [0.4, -0.95, -0.45], R2: [0.5, -0.8, -0.3], R4: [0.35, -0.55, -0.6], R5: [0.35, -0.55, -0.6] }),
  te: K({ A: [-0.45, -0.55, -0.55], P2: [-0.35, -0.8, -0.45], P3: [-0.25, -1, -0.3], P4: [-0.15, -1, -0.25], P5: [-0.1, -1, 0.05], P6: [-0.2, -0.9, 0], P7: [-0.5, -0.6, -0.3], P8: [-0.4, -0.8, 0.2], P9: [-0.1, -0.9, 0.35], F1: [0.4, -0.7, 0.45], P10: [0.75, -0.65, 0.1], END: [0.75, -0.65, 0.1], R2: [-0.2, -0.9, 0.2], R4: [-0.45, -0.55, -0.55], R5: [-0.45, -0.55, -0.55] }),
  lk: K({ A: [0.24, 0, 1], P3: [0.0, 0, 1], P4: [-0.08, 0, 1], P5: [0.25, 0, 1], P7: [0.42, 0, 1], P9: [0.62, 0, 0.8], F2: [0.9, 0, 0.45], END: [0.9, 0, 0.45], R2: [0.5, 0, 0.9], R4: [0.24, 0, 1], R5: [0.24, 0, 1] }),
  tk: K({ A: [-0.16, 0, 1], P4: [-0.22, 0, 1], P5: [0.0, 0, 1], P6: [0.22, 0, 1], P7: [0.5, 0, 0.9], P8: [0.7, 0, 0.75], P9: [0.86, 0, 0.55], F1: [1, 0, 0.25], P10: [1, 0, -0.02], END: [1, 0, -0.02], R1: [1, 0, 0.1], R2: [0.55, 0, 0.8], R4: [-0.16, 0, 1], R5: [-0.16, 0, 1] }),
};
// ---- slow motion: how much slower than life each part is shown, in seconds of show for one second of swing
const SLOW = K({ W0: 1.15, W3: 1.2, A: 1.7, P2: 2.4, P3: 2.4, T0: 2.7, P4: 3.6, T1: 4.2, P5: 4.4, P7: 4.6, P8: 4.4, P9: 3.8, F1: 2.9, F2: 2.2, P10: 1.5, END: 1.1, R1: 1, R5: 1 });

/** a smooth line through the keys that never swings past them */
function line(keys) {
  const n = keys.length, x = keys.map((k) => k[0]), y = keys.map((k) => k[1]), d = [], m = new Array(n).fill(0); for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], a = 2 * h1 + h0, b = h1 + 2 * h0; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  return (t) => { if (t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1]; let i = 0; while (x[i + 1] < t) i++; const h = x[i + 1] - x[i], u = (t - x[i]) / h, a = u * u * (3 - 2 * u), b = u * (1 - u) ** 2, c = u * u * (u - 1); return y[i] * (1 - a) + y[i + 1] * a + h * (b * m[i] + c * m[i + 1]); };
}

const BODY = { hip: 0.2, shoulder: 0.385, trunk: 0.475, upper: 0.285, fore: 0.262, hand: 0.072, thigh: 0.445, shin: 0.455, ankle: 0.078, foot: [0.146, 0.042] }, CLUB = 0.9376; // HAND: how much further down the grip the trail hand sits; GIVE: how far a shoulder blade can reach
const HAND = 0.083, GIVE = 0.05, HIPS = V(0, 0.92, -0.085), LEAD = V(0.24, 0, 0), TRAIL = V(-0.24, 0, 0);

/** which way the clubface looks: along the shaft's way in its plane, square at the ball */
function clubface(d0, d, be, ka) { const f = V().crossVectors(d0, V(0, Math.cos(be), Math.sin(be))).multiplyScalar(-1).applyAxisAngle(V(0, 1, 0), -ka); return f.addScaledVector(d, -f.dot(d)).normalize(); }

/** @param fps pictures a second of show. Returns { frames: [{ lm, butt, head, face, toe }], T: the swing's second at each, P, ball, show(second) } */
export function writtenSwing(fps = 60) {
  // the show's clock
  const slow = line(SLOW), t0 = M.W0 - 0.25, t1 = M.R5, N = 4000, sh = [0]; for (let i = 0; i < N; i++) sh.push(sh[i] + slow(t0 + ((i + 0.5) / N) * (t1 - t0)) * ((t1 - t0) / N));
  const show = (t) => { const x = clamp((t - t0) / (t1 - t0)) * N, i = Math.min(N - 1, Math.floor(x)); return sh[i] + (sh[i + 1] - sh[i]) * (x - i); }, len = sh[N];
  const n = Math.round(len * fps) + 1, T = []; for (let i = 0, j = 0; i < n; i++) { const s = (i / (n - 1)) * len; while (j < N - 1 && sh[j + 1] < s) j++; T.push(t0 + ((j + (s - sh[j]) / (sh[j + 1] - sh[j])) / N) * (t1 - t0)); }
  // every channel at every picture, then rounded off over a few pictures so that no key can be felt
  const soft = (a) => { const S = 0.075 * fps, r = Math.ceil(3 * S), g = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / S) ** 2)); return a.map((_, k) => { let s = 0, w = 0; for (let i = -r; i <= r; i++) { const q = a[clamp(k + i, 0, a.length - 1)]; s += q * g[i + r]; w += g[i + r]; } return s / w; }); };
  const ch = Object.fromEntries(Object.entries(C).map(([k, v]) => { const f = line(v); return [k, soft(T.map(f))]; }));
  const po = Object.fromEntries(Object.entries(POLE).map(([k, v]) => { const f = [0, 1, 2].map((i) => line(v.map(([t, p]) => [t, p[i]]))); const a = f.map((q) => soft(T.map(q))); return [k, T.map((_, i) => V(a[0][i], a[1][i], a[2][i]).normalize())]; }));
  const joint = (a, b, l1, l2, pole) => { const r = b.clone().sub(a), d = Math.min(r.length(), (l1 + l2) * 0.9995); r.normalize(); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), o = pole.clone().addScaledVector(r, -pole.dot(r)).normalize(); return a.clone().addScaledVector(r, x).addScaledVector(o, h); };
  const solved = T.map((_, k) => {
    const c = (q) => ch[q][k], hip = HIPS.clone().add(V(c('px'), c('py'), c('pz')));
    // hips and spine
    const pt = c('pt') * R, pl = c('pl') * R, lat = V(Math.cos(pt) * Math.cos(pl), Math.sin(pl), -Math.sin(pt) * Math.cos(pl)), hL = hip.clone().addScaledVector(lat, BODY.hip / 2), hT = hip.clone().addScaledVector(lat, -BODY.hip / 2);
    const up = V(Math.tan(c('sd') * R), 1, Math.tan(c('fw') * R)).normalize(), sM = hip.clone().addScaledVector(up, BODY.trunk);
    const across = V(1, 0, 0).addScaledVector(up, -up.x).normalize().applyAxisAngle(up, c('tt') * R);
    const sL = sM.clone().addScaledVector(across, BODY.shoulder / 2), sT = sM.clone().addScaledVector(across, -BODY.shoulder / 2);
    // the club, and the hands on it: as far from the shoulders as the arms are long
    const ps = c('ps') * R, be = c('be') * R, ka = c('ka') * R, d0 = V(Math.cos(ps), Math.sin(ps) * Math.sin(be), -Math.sin(ps) * Math.cos(be)), d = V(Math.cos(ka) * d0.x - Math.sin(ka) * d0.z, d0.y, Math.sin(ka) * d0.x + Math.cos(ka) * d0.z);
    const L = BODY.upper + BODY.fore + BODY.hand, H = sM.clone().add(V(c('hx'), c('hy'), c('hz'))), far = HAND;
    for (let i = 0; i < 6; i++) {
      for (const [s, w, a, off] of [[sT, c('tw'), c('ta'), far], [sL, c('lw'), c('la'), 0]]) { const q = H.clone().addScaledVector(d, off), r = q.clone().sub(s), l = r.length(); H.addScaledVector(r, (w * (L * a - l)) / l); }
      for (const [s, off] of [[sT, far], [sL, 0]]) { const q = H.clone().addScaledVector(d, off), r = q.clone().sub(s), l = r.length(); const most = L * 0.985 + GIVE; if (l > most) H.addScaledVector(r, (most - l) / l); }
    }
    // what the arms still lack, the shoulder blades give
    for (const [s, off] of [[sT, far], [sL, 0]]) { const r = H.clone().addScaledVector(d, off).sub(s), l = r.length(); s.addScaledVector(r, clamp(l - L * 0.985, 0, GIVE) / l); }
    const wrist = (s, off) => { const q = H.clone().addScaledVector(d, off); return q.addScaledVector(q.clone().sub(s).normalize(), -BODY.hand); }, wL = wrist(sL, 0), wT = wrist(sT, far), eL = joint(sL, wL, BODY.upper, BODY.fore, po.le[k]), eT = joint(sT, wT, BODY.upper, BODY.fore, po.te[k]);
    // feet: the lead one flat, the trail one up on its toe
    const foot = (at, yaw, up_) => { const y = yaw * R, p = up_ * R, f = V(Math.sin(y), 0, Math.cos(y)), [a, b] = BODY.foot, toe = at.clone().add(V(0, BODY.ankle - b, 0)); return { toe, ank: toe.clone().addScaledVector(f, -a * Math.cos(p) + b * Math.sin(p)).add(V(0, a * Math.sin(p) + b * Math.cos(p), 0)), f }; };
    const flat = (at, yaw) => { const y = yaw * R; return at.clone().add(V(Math.sin(y) * BODY.foot[0], 0, Math.cos(y) * BODY.foot[0])); };
    const fL = foot(flat(LEAD, 20), c('ly'), 0), fT = foot(flat(TRAIL, -9).add(V(c('fx'), 0, 0)), c('fy'), c('hu'));
    const kL = joint(hL, fL.ank, BODY.thigh, BODY.shin, po.lk[k]), kT = joint(hT, fT.ank, BODY.thigh, BODY.shin, po.tk[k]);
    // the head: where the face looks
    const gy = c('gy') * R, gp = c('gp') * R, look = V(Math.sin(gy) * Math.cos(gp), Math.sin(gp), Math.cos(gy) * Math.cos(gp)), side = V(Math.cos(gy), 0, -Math.sin(gy)).applyAxisAngle(look, c('gr') * R), neck = sM.clone().addScaledVector(up, 0.2);
    return { p: { sL, sT, eL, eT, wL, wT, hL, hT, kL, kT, H, neck, aL: fL.ank, aT: fT.ank, oL: fL.toe, oT: fT.toe }, v: { d, look, side, fL: fL.f, fT: fT.f, face: clubface(d0, d, be, ka) } };
  });
  // where a limb reaches its limit the joints would jerk: every joint is eased over its neighbours
  const S = 0.035 * fps, r = Math.ceil(3 * S), W = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / S) ** 2)), ease = (get) => solved.map((_, k) => { const o = V(); let w = 0; for (let i = -r; i <= r; i++) { o.addScaledVector(get(solved[clamp(k + i, 0, n - 1)]), W[i + r]); w += W[i + r]; } return o.divideScalar(w); });
  const p = Object.fromEntries(Object.keys(solved[0].p).map((q) => [q, ease((f) => f.p[q])])), v = Object.fromEntries(Object.keys(solved[0].v).map((q) => [q, ease((f) => f.v[q]).map((x) => x.normalize())])), g = (q) => [q.x, q.z, q.y];
  const frames = T.map((_, k) => {
    const at = (q) => p[q][k], d = v.d[k], neck = at('neck'), lm = Array.from({ length: 33 }, () => neck), put = (i, q) => { lm[i] = q; };
    put(7, neck.clone().addScaledVector(v.side[k], 0.075)); put(8, neck.clone().addScaledVector(v.side[k], -0.075)); put(0, neck.clone().addScaledVector(v.look[k], 0.1));
    ['sL', 'sT', 'eL', 'eT', 'wL', 'wT'].forEach((q, i) => put(11 + i, at(q))); [0, HAND].forEach((off, i) => { const o = at('H').clone().addScaledVector(d, off); put(17 + i, o.clone().addScaledVector(d, -0.03)); put(19 + i, o.clone().addScaledVector(d, 0.03)); put(21 + i, o); });
    ['hL', 'hT', 'kL', 'kT', 'aL', 'aT'].forEach((q, i) => put(23 + i, at(q))); [['oL', 'fL'], ['oT', 'fT']].forEach(([o, f], i) => { put(29 + i, at(o).clone().addScaledVector(v[f][k], -0.2)); put(31 + i, at(o)); });
    const butt = at('H').clone().addScaledVector(d, -0.055); return { lm: lm.map(g), butt: g(butt), head: g(butt.clone().addScaledVector(d, CLUB)), face: g(v.face[k]) };
  });
  const near = (t) => { let b = 0; T.forEach((v, i) => { if (Math.abs(v - t) < Math.abs(T[b] - t)) b = i; }); return b; }, P = Object.fromEntries(['P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].map((p) => [p, near(M[p])])); P.P1 = near(M.A); P.END = near(M.END); P.F1 = near(M.F1); P.F2 = near(M.F2); P.R1 = near(M.R1);
  const h = frames[n - 1].head; return { frames, T, P, fps, ball: [h[0] + 0.036, h[1] + 0.012, 0.0213] }; // the ball: just ahead of where the clubhead rests
}
