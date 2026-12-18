// The golfer's build: arm length, leg length against the torso, and how straight the lead arm sits at
// address, read from the body model at address. Golfers are built differently, and a build pulls a sound
// swing in its own direction: long arms swing on a more upright plane with the hands higher at the top,
// short arms on a flatter one; long legs on a short torso bend over more at address; an arm that does not
// straighten fully at address will not be straight at the top either. The tour ranges for those
// measurements are moved by a small, stated amount for this golfer, so the lesson coaches the swing and
// not the build. Every shift is shown in the lesson and in the numbers table.
import { sides, ANTH } from './geometry.js';
import { isNum, median, clamp } from '../util/math.js';

// Population figures for the ratios below, from the anthropometric fractions in geometry.js (stature
// fractions after Drillis and Contini) and a shoulder-to-hip-joint torso of 0.288 of stature.
const TORSO = 0.288;
const ARM = ANTH.upperArm + ANTH.forearm;             // shoulder to wrist, 0.332 of stature
const LEG = ANTH.thigh + ANTH.shank;                  // hip joint to ankle, 0.491 of stature
export const BUILD_NORM = { arm: ARM / TORSO, leg: LEG / TORSO };
// Arm and leg length vary by about 3–4% of stature between adults of the same height. A ratio more than
// 6% off the norm is called long or short; anything nearer is average and moves nothing.
const BAND = 0.06;

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b) => [0, 1, 2].map((i) => (a[i] + b[i]) / 2);

/**
 * Measure the build at address from the fused body frames.
 * @returns {null | { arm, leg, armClass, legClass, leadElbowP1, conf, frames }}
 */
export function measureBuild(result) {
  if (!result || result.kind !== 'swing') return null;
  const F = result.fused?.frames, P1 = result.P?.P1;
  if (!F || !F.length || !P1 || !isNum(P1.k)) return null;
  const S = sides(result.hand);
  const ks = [];
  for (let k = Math.max(0, P1.k - 4); k <= Math.min(F.length - 1, P1.k + 4); k++) ks.push(k);
  const seg = (a, b) => median(ks.map((k) => (F[k][a] && F[k][b] ? dist3(F[k][a], F[k][b]) : NaN)).filter(isNum));
  const vis = (j) => median(ks.map((k) => F[k][j]?.[3] ?? 1));
  const torso = median(ks.map((k) => dist3(mid(F[k][S.leadSh], F[k][S.trailSh]), mid(F[k][S.leadHip], F[k][S.trailHip]))));
  // each arm and leg separately: take the side the cameras saw better
  const armOf = (sh, el, wr) => ({ len: seg(sh, el) + seg(el, wr), v: Math.min(vis(sh), vis(el), vis(wr)) });
  const legOf = (hp, kn, an) => ({ len: seg(hp, kn) + seg(kn, an), v: Math.min(vis(hp), vis(kn), vis(an)) });
  const arms = [armOf(S.leadSh, S.leadEl, S.leadWr), armOf(S.trailSh, S.trailEl, S.trailWr)].filter((a) => isNum(a.len) && a.len > 0);
  const legs = [legOf(S.leadHip, S.leadKnee, S.leadAnk), legOf(S.trailHip, S.trailKnee, S.trailAnk)].filter((a) => isNum(a.len) && a.len > 0);
  if (!(torso > 0) || !arms.length || !legs.length) return null;
  const best = (xs) => xs.reduce((a, b) => (b.v > a.v + 0.1 ? b : a));
  const arm = best(arms), leg = best(legs);
  const armR = arm.len / torso, legR = leg.len / torso;
  // a reading this far off is a tracking failure, not a body
  if (armR < 0.7 || armR > 1.7 || legR < 1.1 || legR > 2.3) return null;
  const rel = (r, n) => r / n - 1;
  const cls = (x) => (x > BAND ? 'long' : x < -BAND ? 'short' : 'average');
  const armX = rel(armR, BUILD_NORM.arm), legX = rel(legR, BUILD_NORM.leg);
  const el = result.metrics?.leadElbow?.values?.P1;
  const two = result.fused?.mode === 'two-view';
  return {
    arm: { ratio: armR, rel: armX, cls: cls(armX) },
    leg: { ratio: legR, rel: legX, cls: cls(legX) },
    leadElbowP1: el && isNum(el.v) ? { v: el.v, conf: el.conf } : null,
    // depth from one camera is the body model's guess, which shortens or stretches limbs that point at it
    conf: clamp(Math.min(arm.v, leg.v), 0, 1) * (two ? 1 : 0.6),
  };
}

// How far each build moves a measurement's tour range. Values are in the measurement's own unit and
// deliberately small: about a third of each range's width at most.
const SHIFTS = {
  arm: {
    // longer arms put the hands further from the chest: a more upright plane and higher hands at the top
    bsPlane: { P4: 3 }, dsPlane: { P7: 3 }, handHeightTop: { P4: 1.5 }, topShaftElev: { P4: 3 },
    handDepthAddress: { P1: 1 },
  },
  leg: {
    // long legs on a short torso: more forward bend at address and through impact
    thoraxBend: { P1: 3, P4: 3, P7: 3 }, spineDTL: { P1: 3, P7: 3 },
  },
};
const WHY = {
  arm: { long: 'your arms are long for your torso, so a more upright plane and higher hands are natural for you', short: 'your arms are short for your torso, so a flatter plane and lower hands are natural for you' },
  leg: { long: 'your legs are long for your torso, so you naturally bend over more', short: 'your legs are short for your torso, so you naturally stand taller' },
  elbow: 'your lead arm is already bent at address, so it will not be fully straight later either',
};

/** The amount this build moves the range of `id` at `P`, with the reason; null when it moves nothing. */
export function buildShift(build, id, P) {
  if (!build || build.conf < 0.35) return null;
  let d = 0;
  const why = [];
  for (const part of ['arm', 'leg']) {
    const b = build[part], s = SHIFTS[part][id]?.[P];
    if (!s || !b || b.cls === 'average') continue;
    // scale with how far off the norm the build is, capped at twice the band
    const k = clamp(Math.abs(b.rel) / (2 * BAND), 0.5, 1) * Math.sign(b.rel);
    d += s * k;
    why.push(WHY[part][b.cls]);
  }
  // the lead arm: judge the bend at the top and through impact from how it sat at address
  if (id === 'leadElbow' && ['P4', 'P7', 'P8'].includes(P) && build.leadElbowP1 && build.leadElbowP1.conf >= 0.5) {
    const extra = clamp(build.leadElbowP1.v - 8, 0, 15); // more than the usual few degrees of address bend
    if (extra >= 3) { d += extra; why.push(WHY.elbow); }
  }
  if (!d) return null;
  return { d: Math.round(d * 10) / 10, why };
}

/** A copy of `ref` with its tour range moved for this build (and the shift recorded on it). */
export function personalRef(ref, build, id, P) {
  const sh = ref && ref.tour ? buildShift(build, id, P) : null;
  if (!sh) return ref;
  const t = ref.tour;
  const tour = { ...t, lo: t.lo + sh.d, hi: t.hi + sh.d, mean: isNum(t.mean) ? t.mean + sh.d : t.mean };
  return { ...ref, tour, build: sh, general: t };
}

/** Plain sentences for the lesson: what was measured and what it changed. */
export function describeBuild(build) {
  if (!build) return null;
  const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
  const lines = [];
  const armW = build.arm.cls === 'average' ? 'Average arm length for your torso.' : `Arms ${pct(build.arm.rel)} ${build.arm.cls === 'long' ? 'longer' : 'shorter'} than average for your torso.`;
  const legW = build.leg.cls === 'average' ? 'Average leg length for your torso.' : `Legs ${pct(build.leg.rel)} ${build.leg.cls === 'long' ? 'longer' : 'shorter'} than average for your torso.`;
  lines.push(armW, legW);
  if (build.leadElbowP1 && build.leadElbowP1.conf >= 0.5) lines.push(`Lead elbow at address: ${Math.round(build.leadElbowP1.v)}° of bend.`);
  const moved = [];
  if (build.conf >= 0.35) {
    if (build.arm.cls !== 'average') moved.push(build.arm.cls === 'long' ? 'plane and hand height a little more upright' : 'plane and hand height a little flatter');
    if (build.leg.cls !== 'average') moved.push(build.leg.cls === 'long' ? 'a little more forward bend' : 'a little less forward bend');
    if (build.leadElbowP1 && build.leadElbowP1.conf >= 0.5 && build.leadElbowP1.v - 8 >= 3) moved.push('lead arm bend judged from where it starts');
  }
  return {
    lines,
    moved,
    sure: build.conf >= 0.6 ? 'two cameras' : build.conf >= 0.35 ? 'one camera, approximate' : 'too unsure to use',
  };
}
