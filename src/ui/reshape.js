// The opening's swing, re-shaped for the replay: the pelvis stays centred instead of sliding away from the
// target in the backswing, the hands are wider at the top and through the finish, and the arms and club
// wrap further round the body after the ball. It works on a copy; the home screen's demo keeps the
// captured motion.
//
// In the backswing the knees go with the hip turn instead of sliding with the capture: the lead knee comes
// forward toward the ball and the trail knee goes back, each staying over its foot.
//
// What is kept: the feet; every arm and leg bone length (two-bone IK at each elbow and knee); the shoulder
// width (when an arm would have to stretch, the lead arm straightens to a tour-like bend and the shoulders
// turn a few degrees further about the spine, the way a golfer finds the extra reach); the club fixed in
// the hands; and the whole strike: nothing changes from just before shaft parallel down to just past the
// low point. measure() reads the numbers the opening shows from the same frames it draws.
// Frames are in the golf frame: X toward the target, Y toward the ball, Z up (metres).

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mid = (a, b) => mul(add(a, b), 0.5);
const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const ramp = (k, a, b) => smooth((k - a) / (b - a));

export const OPENING_SHAPE = {
  back: 0.25,          // hands this much further from the sternum at the top (0.25 = 25 %)
  through: 0.2,        // and through the finish
  wrap: 25 * Math.PI / 180, // extra turn of the arms and club round the body by the finish
  turn: 6 * Math.PI / 180,  // most the shoulders may turn further about the spine to reach the hands (backswing)
  turnThrough: 25 * Math.PI / 180, // and after the ball, where the finish asks for a fuller turn
  leadBend: 8 * Math.PI / 180, // the lead elbow keeps at least this bend (tour P4: 0–22°)
  sway: 0.03,          // the pelvis may drift this much (m, soft limit) away from the target in the backswing
  kneeSide: 0.4,       // in the backswing a knee follows this share of its hip's sideways move (1 = all of it)
  trailLift: 0.01,     // the trail hip rises up to this much (m) with the pelvis turn, so the trail knee eases back
  fullTurn: 40 * Math.PI / 180, // the pelvis turn at which the lift is complete
};

const LEAD = { s: 11, e: 13, w: 15, hand: [17, 19, 21] };
const TRAIL = { s: 12, e: 14, w: 16, hand: [18, 20, 22] };
const UPPER = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

/** the angle of the hands round the sternum, seen from above, unwrapped from impact on */
function wrapAngles(F, from) {
  const out = [];
  let prev = null, turns = 0;
  for (let k = from; k < F.length; k++) {
    const L = F[k].lm, r = sub(mid(L[15], L[16]), mid(L[11], L[12]));
    let a = Math.atan2(r[1], r[0]);
    if (prev !== null) { const d = a + turns - prev; if (d > Math.PI) turns -= 2 * Math.PI; else if (d < -Math.PI) turns += 2 * Math.PI; }
    a += turns; out.push(a); prev = a;
  }
  return out;
}

/** the frame of the fullest wrap after the ball: the finish the replay settles on */
export function finishFrame(D) {
  const { P } = D, ang = wrapAngles(D.frames, P.P7);
  const dir = Math.sign(ang[P.P9 - P.P7] - ang[0]) || -1; // the way the arms travel after impact
  let best = P.P9, bestA = -Infinity;
  for (let k = P.P9; k < D.frames.length; k++) { const a = ang[k - P.P7] * dir; if (a > bestA) { bestA = a; best = k; } }
  return best;
}

/** where the clubhead bottoms out, between lead arm parallel down and club parallel through */
export function lowFrame(D) {
  const { P, frames: F } = D;
  let k0 = P.P7, best = Infinity;
  for (let k = P.P5; k <= P.P8; k++) if (F[k].head[2] < best) { best = F[k].head[2]; k0 = k; }
  return k0;
}

/** the middle joint (elbow or knee) for its two ends and bone lengths, bent the way it was bent (or toward `bend` when straight) */
function joint(S, W, a, b, E0, bend = [0, 0, -1]) {
  const v = sub(W, S), d = Math.min(Math.max(len(v), 1e-6), a + b), u = mul(v, 1 / (len(v) || 1));
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  let p = sub(E0, S); p = sub(p, mul(u, dot(p, u)));
  let fb = sub(bend, mul(u, dot(bend, u)));
  fb = mul(fb, 0.03 / (len(fb) || 1));
  p = add(p, fb);
  return add(add(S, mul(u, x)), mul(p, h / (len(p) || 1)));
}

const norm = (a) => mul(a, 1 / (len(a) || 1));
/** the heading of the line from a to b, seen from above */
const yaw = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** q turned by ang about the unit axis k through c (Rodrigues) */
function rotAxis(q, c, k, ang) {
  if (!ang) return q.slice();
  const v = sub(q, c), cs = Math.cos(ang), sn = Math.sin(ang), kv = dot(k, v);
  const kx = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return add(c, add(add(mul(v, cs), mul(kx, sn)), mul(k, kv * (1 - cs))));
}

const rotZ = (q, c, ang) => {
  const x = q[0] - c[0], y = q[1] - c[1], cs = Math.cos(ang), sn = Math.sin(ang);
  return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs, q[2]];
};

/**
 * A re-shaped copy of decoded demo data ({ fps, P, ball, frames: [{ lm, butt, head, toe, face }] }).
 * P.P10 becomes the fullest-wrap finish.
 */
export function reshapeSwing(D, opt = OPENING_SHAPE) {
  const { P, frames: F } = D;
  const fin = finishFrame(D), kLow = lowFrame(D);
  const ang = wrapAngles(F, P.P7), dir = Math.sign(ang[P.P9 - P.P7] - ang[0]) || -1;
  const A0 = F[P.P1].lm, hipX0 = (A0[23][0] + A0[24][0]) / 2;
  const LEGS = [[23, 25, 27], [24, 26, 28]], yaw0 = yaw(A0[23], A0[24]);
  const frames = F.map((fr, k) => {
    const wS = 1 - ramp(k, P.P5, P.P6 + 2);
    const wB = Math.min(ramp(k, P.P1 + (P.P2 - P.P1) * 0.6, P.P3), 1 - ramp(k, P.P5, P.P6 + 2));
    const wT = ramp(k, kLow + 2, P.P9 + 8);
    const wR = ramp(k, P.P8, fin);
    const lm = fr.lm.map((p) => p.slice());
    let club = { butt: fr.butt.slice(), head: fr.head.slice(), toe: fr.toe ? fr.toe.slice() : null, face: fr.face ? fr.face.slice() : null };
    // 0. no sway: the pelvis slides back toward its address position (a soft limit, so a centimetre or so
    //    of drift is left), the feet stay planted, and it drops a little only if a leg would otherwise have
    //    to stretch. The knees are re-solved on the same bone lengths: in the backswing each points the way
    //    it pointed at address, carried by its hip, so the turn brings the lead knee forward and takes the
    //    trail knee back with no slide away from the target; from the start of the downswing they hand back
    //    to the captured knees, which lead the way to the ball.
    if (wS > 0) {
      const dx = (lm[23][0] + lm[24][0]) / 2 - hipX0;
      const c = Math.max(0, (Math.hypot(dx, opt.sway) - dx - opt.sway) / 2);
      const legs = LEGS.map(([h, kn, an]) => ({ h, kn, an, a: len(sub(lm[kn], lm[h])), b: len(sub(lm[an], lm[kn])), d0: len(sub(lm[an], lm[h])) }));
      const fitsZ = (dz) => legs.every(({ h, an, a, b, d0 }) => len(sub(add(lm[h], [c, 0, dz]), lm[an])) <= Math.max(a + b, d0) + 1e-7);
      let dz = 0;
      if (!fitsZ(0)) { let lo = -0.15, hi = 0; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fitsZ(m)) lo = m; else hi = m; } dz = lo; }
      // the turn so far (+ in the backswing) and the trail hip's lift with it, short of straightening the leg
      let tn = yaw(lm[23], lm[24]) - yaw0;
      while (tn > Math.PI) tn -= 2 * Math.PI;
      while (tn < -Math.PI) tn += 2 * Math.PI;
      const T = legs[1], HT = add(lm[T.h], [c, 0, dz]);
      const lift = Math.min(opt.trailLift * wS * smooth(tn / opt.fullTurn),
        Math.max(0, Math.sqrt(Math.max(0, (0.985 * (T.a + T.b)) ** 2 - (HT[0] - lm[T.an][0]) ** 2 - (HT[1] - lm[T.an][1]) ** 2)) - (HT[2] - lm[T.an][2])));
      for (const { h, kn, an, a, b } of legs) {
        const H2 = add(lm[h], [c, 0, dz + (h === T.h ? lift : 0)]), m = sub(H2, A0[h]);
        const carried = add(A0[kn], [m[0] * opt.kneeSide, m[1], m[2]]), captured = add(lm[kn], [c, 0, dz]);
        lm[kn] = joint(H2, lm[an], a, b, add(mul(captured, 1 - wS), mul(carried, wS)), [0, 0, 0]);
        lm[h] = H2;
      }
    }
    if (wB <= 0 && wT <= 0 && wR <= 0) return { ...fr, lm, ...club };
    const Sm = mid(lm[11], lm[12]);
    // 1. the extra wrap: shoulders, arms, hands and club turn together round a vertical axis at the sternum
    if (wR > 0) {
      const a = dir * opt.wrap * wR;
      for (const j of UPPER) lm[j] = rotZ(lm[j], Sm, a);
      for (const key of ['butt', 'head', 'toe', 'face']) if (club[key]) club[key] = rotZ(club[key], Sm, a);
    }
    // 2. width: the hands move out from the sternum, the club with them; the shoulders turn about the
    //    spine just enough for both arms to reach
    const s = 1 + opt.back * wB + opt.through * wT;
    if (s > 1) {
      const H = mid(lm[15], lm[16]), Hm = mid(lm[23], lm[24]);
      const delta = mul(sub(H, Sm), s - 1), axis = norm(sub(Sm, Hm));
      const arms = [LEAD, TRAIL].map((A) => {
        const a = len(sub(lm[A.e], lm[A.s])), b = len(sub(lm[A.w], lm[A.e]));
        // the lead arm stops just short of straight; the trail arm may straighten
        const reach = A === LEAD ? Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(opt.leadBend)) : a + b;
        return { A, S: lm[A.s], E: lm[A.e], W: lm[A.w], a, b, reach };
      });
      const reaches = (t, phi) => arms.every(({ S, W, reach }) => len(sub(add(W, mul(delta, t)), rotAxis(S, Sm, axis, phi))) <= Math.max(reach, len(sub(W, S))) + 1e-7);
      // the least extra turn that lets both arms reach, or null
      const cap = k < P.P7 ? opt.turn : opt.turnThrough;
      const turnFor = (t) => {
        if (reaches(t, 0)) return 0;
        let best = null;
        for (const sg of [1, -1]) {
          let hi = null;
          for (let ph = 0.004; ph <= cap + 1e-9; ph += 0.004) if (reaches(t, sg * ph)) { hi = ph; break; }
          if (hi === null) continue;
          let lo = Math.max(0, hi - 0.004);
          for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (reaches(t, sg * m)) hi = m; else lo = m; }
          if (best === null || hi < Math.abs(best)) best = sg * hi;
        }
        return best;
      };
      let t = 1, phi = turnFor(1);
      if (phi === null) {
        let lo = 0, hi = 1; phi = 0;
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, f = turnFor(m); if (f !== null) { lo = m; phi = f; } else hi = m; }
        t = lo;
      }
      const dt = mul(delta, t);
      for (const { A, S, E, W, a, b } of arms) {
        const Wt = add(W, dt), S2 = rotAxis(S, Sm, axis, phi);
        lm[A.s] = S2;
        lm[A.e] = joint(S2, Wt, a, b, rotAxis(E, Sm, axis, phi));
        lm[A.w] = Wt;
        for (const j of A.hand) lm[j] = add(lm[j], dt);
      }
      for (const key of ['butt', 'head', 'toe', 'face']) if (club[key]) club[key] = add(club[key], dt);
    }
    return { ...fr, lm, ...club };
  });
  return { ...D, frames, P: { ...P, P10: fin }, low: kLow };
}

const DEG = 180 / Math.PI;
const turned = (a, a0) => { let d = a - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) * DEG; };
const angle = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot(u, v) / ((len(u) * len(v)) || 1)))) * DEG;

/**
 * What the opening shows, read from a frame and the address frame, with the app's definitions (metrics.js):
 * chest and pelvis turn (the shoulder and hip lines seen from above, from address), X-factor (their
 * difference), the lead arm–shaft angle at the hands, the lead elbow bend (0 = straight) and the pelvis
 * sway since address (inches, + toward the target).
 */
export function measure(fr, addr) {
  const L = fr.lm, A = addr.lm;
  const chest = turned(yaw(L[11], L[12]), yaw(A[11], A[12]));
  const pelvis = turned(yaw(L[23], L[24]), yaw(A[23], A[24]));
  return {
    chest, pelvis, xFactor: chest - pelvis,
    armShaft: angle(sub(L[11], L[15]), sub(fr.head, fr.butt)),
    leadBend: 180 - angle(sub(L[11], L[13]), sub(L[15], L[13])),
    sway: ((L[23][0] + L[24][0]) / 2 - (A[23][0] + A[24][0]) / 2) / 0.0254,
  };
}
