// The swing (or putting) score: how close the measured movement is to the tour, out of 100.
//
// Each measurement is judged against its tour range for the club in use, with room for what video can
// and cannot measure: a value a few degrees outside a range, within the error of a camera estimate, is
// not a fault. Every metric gets one vote however many positions it was measured at, and the votes are
// weighted by how much the metric matters to the strike and by how sure the measurement is. Patterns
// the lesson coaches on take a few points more. A tour swing filmed well lands around 90.
import { isNum, clamp } from '../util/math.js';

/**
 * Measurement tolerance from video, in each metric's own unit: about one standard error of a camera
 * estimate. Inside the range plus half of this counts as in range; beyond it credit falls away smoothly.
 */
const TOL = {
  pelvisRot: 7, thoraxRot: 7, xFactor: 8,
  pelvisSway: 0.9, pelvisThrust: 1, pelvisLift: 0.9, thoraxSway: 0.9, thoraxThrust: 1, thoraxLift: 0.9,
  headSway: 0.8, headLift: 0.8, headThrust: 1,
  thoraxBend: 4, spineTilt: 5, shoulderTilt: 5, pelvisTilt: 4, spineDTL: 4,
  leadKnee: 7, trailKnee: 7, leadHeelTop: 0.4, trailHeelImpact: 0.5, trailHeelTiming: 40, leadFootSpin: 8, com: 8,
  leadElbow: 7, trailElbow: 9, armShaft: 8, armHang: 1.2,
  ballPos: 6, stanceRatio: 0.1, shaftLean: 4, handsAhead: 1.5, attackAngle: 2.5, lowPoint: 2, clubPath: 3, clubSpeed: 9,
  p2HeadVsHands: 2, shaftPointsP3: 3, shaftPointsP5: 3, p6HeadVsHands: 2, handPathP5: 1.5, trailElbowP6: 1.5, handleRise: 1.2,
  topShaftAim: 8, topShaftElev: 8, handDepthTop: 2, handHeightTop: 2, bsPlane: 5, dsPlane: 5, planeShift: 5,
  tempoRatio: 0.3, backswingTime: 0.08, downswingTime: 0.03, transitionLead: 40,
  // the key checks' own measurements (see checks.js)
  handsHeelTop: 2, trailElbowTop: 12, pelvisTurnFO: 9, thoraxTurnFO: 10, transitionFO: 50, leadElbow2D: 10, trailElbow2D: 18,
  seqPelvisPeak: 90, seqThoraxPeak: 120, seqArmPeak: 160, seqClubPeak: 300,
};

/**
 * How much each metric counts toward the score. 3: a fundamental of the strike (turn, posture through
 * impact, lag, shaft lean, low point, tempo). 2: set-up and positions that feed those. 1 (the default):
 * detail. Peak rotation speeds and clubhead speed say more about strength than about technique.
 */
const WEIGHT = {
  pelvisRot: 3, thoraxRot: 3, xFactor: 2, pelvisThrust: 3, spineDTL: 3, headSway: 2, headLift: 2,
  pelvisSway: 2, com: 2, leadElbow: 2, armShaft: 3, shaftLean: 3, handsAhead: 2, attackAngle: 2, lowPoint: 3,
  clubPath: 3, tempoRatio: 3, shaftPointsP5: 2, handPathP5: 2, p6HeadVsHands: 2, topShaftElev: 2, topShaftAim: 2,
  thoraxBend: 2, spineTilt: 2, ballPos: 2, stanceRatio: 2, leadKnee: 2, trailElbow: 1.5, handleRise: 2, armHang: 1.5,
  dsPlane: 1.5, bsPlane: 1.5, planeShift: 1.5,
  seqPelvisPeak: 0.4, seqThoraxPeak: 0.4, seqArmPeak: 0.4, seqClubPeak: 0.4, clubSpeed: 0.4,
  backswingTime: 0.6, downswingTime: 0.6,
  // putting
  faceImpact: 3, pathImpact: 2, faceToPath: 2, tempoRatio_putt: 3, shoulderPlaneDiff: 2, wristBreak: 2, headLateral: 2,
  impactOffset: 2, lowPoint_putt: 1.5,
};
/** Positions that decide a swing count fully; the passing positions count a little less. */
const POS_W = { P1: 1, P2: 0.6, P3: 0.6, P4: 1, P5: 0.7, P6: 0.8, P7: 1, P8: 0.6, P9: 0.4, P10: 0.4 };
/** Below this confidence a value is shown but not scored: the video cannot pin it down. */
export const SCORE_MIN_CONF = 0.45;
/** Reasoned estimates count for less than ranges from measurement research. */
const SRC_W = { research: 1, coaching: 0.9, estimate: 0.6, video: 0.6 };

/** The video tolerance for a metric, in its own unit (null: half its range is used). */
export const tolFor = (id) => TOL[id] ?? null;

/** Status as the score sees it: 0 tour level, 1 close, 2 off the range. Null without a range. */
export function judge(v, ref, id) {
  const c = credit(v, ref, tolFor(id));
  return c == null ? null : c >= 0.9 ? 0 : c >= 0.5 ? 1 : 2;
}

/**
 * Credit for one value against a range: 1 inside the range or within half the measurement tolerance of
 * it, then a smooth fall: about 0.6 one half-range plus one tolerance outside, near 0 at twice that.
 */
export function credit(v, ref, tol) {
  if (!ref || !isNum(v)) return null;
  const half = Math.max(1e-6, (ref.hi - ref.lo) / 2);
  const t = isNum(tol) ? tol : half * 0.5;
  const e = v < ref.lo ? ref.lo - v : v > ref.hi ? v - ref.hi : 0;
  const ex = Math.max(0, e - 0.5 * t);
  if (!ex) return 1;
  const s = 0.75 * (half + t);
  return Math.exp(-0.5 * (ex / s) ** 2);
}

/**
 * Score a diagnosis: { score, inRange, measured, faults, metrics, lost, band }.
 * `lost` lists the metrics that cost the most points, largest first: { id, label, P, points }.
 * `band` is the spread the score could have from measurement uncertainty alone (± points).
 */
/**
 * Read out by the key checks but not scored: one-camera stand-ins for 3D values (the score would count the
 * same movement twice, or judge a rough reading as if it were sure), and the depth and elbow checks added
 * after the score's weights were set, so the score of a lesson does not change under the golfer.
 */
export const UNSCORED = new Set(['handsHeelTop', 'trailElbowTop', 'pelvisTurnFO', 'thoraxTurnFO', 'transitionFO', 'leadElbow2D', 'trailElbow2D']);

export function scoreDiagnosis(diag, kind = 'swing') {
  const rows = (diag?.table || []).filter((r) => r.level >= 0 && isNum(r.v) && r.ref?.tour && (r.conf ?? 0.6) >= SCORE_MIN_CONF && !UNSCORED.has(r.id));
  // the base score: one vote per metric, each the confidence-weighted mean credit of its positions
  const baseOf = (vals) => {
    const byId = new Map();
    rows.forEach((r, i) => {
      const c = credit(vals[i], r.ref.tour, TOL[r.id]);
      if (c == null) return;
      const conf = clamp(r.conf ?? 0.6, 0.1, 1);
      const pw = kind === 'swing' ? (POS_W[r.P] ?? 0.6) : 1;
      let m = byId.get(r.id);
      if (!m) { m = { id: r.id, label: r.label || r.id, src: r.ref.src, w: 0, cw: 0, conf: 0, n: 0, worst: null }; byId.set(r.id, m); }
      m.w += pw * conf; m.cw += pw * conf * c; m.conf += conf; m.n++;
      if (!m.worst || c < m.worst.c) m.worst = { c, P: r.P };
    });
    let W = 0, S = 0;
    const per = [];
    for (const m of byId.values()) {
      const cr = m.w ? m.cw / m.w : 1;
      const conf = m.conf / m.n;
      const key = kind === 'putt' && WEIGHT[m.id + '_putt'] != null ? m.id + '_putt' : m.id;
      const w = (WEIGHT[key] ?? 1) * (SRC_W[m.src] ?? 0.8) * (0.35 + 0.65 * conf);
      W += w; S += w * cr;
      per.push({ id: m.id, label: m.label, P: m.worst?.P || null, cr, w });
    }
    return { base: W ? S / W : 0.7, W, per };
  };
  const { base, W, per } = baseOf(rows.map((r) => r.v));
  const inRange = per.filter((p) => p.cr >= 0.9).length;
  // the patterns the lesson coaches on: each costs up to 3 points by how clear and how sure it is
  const faults = (diag?.findings || []);
  const penalty = Math.min(9, faults.reduce((a, f) => a + Math.min(3, 1.2 * (f.rawScore ?? f.score ?? 0)) * clamp(f.confidence ?? 0.6, 0, 1), 0));
  const top = 99, floor = 25;
  const toScore = (b) => clamp(floor + (top - floor) * b - penalty, 20, 99);
  const score = Math.round(toScore(base));
  const lost = per.map((p) => ({ id: p.id, label: p.label, P: p.P, points: W ? ((top - floor) * p.w * (1 - p.cr)) / W : 0 }))
    .filter((p) => p.points >= 0.5).sort((a, b) => b.points - a.points).slice(0, 6)
    .map((p) => ({ ...p, points: Math.round(p.points * 10) / 10 }));
  // How far the score could move from video error alone: score again with every value moved by a
  // random amount on the scale of its tolerance (more for less sure values), and take the spread.
  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const sims = [];
  for (let i = 0; i < 48 && rows.length; i++) {
    const vals = rows.map((r) => {
      const half = (r.ref.tour.hi - r.ref.tour.lo) / 2;
      const tol = TOL[r.id] ?? half * 0.5;
      return r.v + gauss() * tol * (1.6 - clamp(r.conf ?? 0.6, 0, 1));
    });
    sims.push(toScore(baseOf(vals).base));
  }
  const mu = sims.reduce((a, b) => a + b, 0) / (sims.length || 1);
  const sd = Math.sqrt(sims.reduce((a, b) => a + (b - mu) ** 2, 0) / (sims.length || 1));
  const band = Math.round(clamp(2 * sd + (per.length < 10 ? 3 : 0), 2, 15));
  const metrics = per.map((p) => ({ id: p.id, label: p.label, P: p.P, credit: p.cr, level: p.cr >= 0.9 ? 0 : p.cr >= 0.5 ? 1 : 2 }));
  return { score, inRange, measured: per.length, faults: faults.length, base, penalty, lost, band, metrics };
}
