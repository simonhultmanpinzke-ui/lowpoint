// Reference values. Each metric gives the typical tour range at each position and, where it can be
// stated honestly, approximate values for two anonymous model swings (power and classic).
//
// Provenance labels shown in the app:
//  'research' – consistent with published 3D-capture and launch-monitor tour averages
//               (e.g. AMM/K-Vest 3D tour data presented by Dr. Phil Cheetham; Trackman PGA Tour averages)
//  'coaching' – widely used tour-coaching checkpoints from 2D video (down-the-line / face-on lines)
//  'estimate' – reasoned estimate; treat as a guide, not a measurement
// Ranges depend on the club. The general ranges are for a mid iron; `club` gives the driver, wood
// (and hybrid) and wedge versions where they differ, and `byClub` gives a figure for each club where
// the published tour averages have one. Club splits of body positions (set-up, side bend, head and
// centre of mass at impact, plane) are coaching checkpoints, labelled `clubSrc`.
// Model swing values are estimated from widely available swing footage. No 3D lab data of
// either swing is public, so these are approximate (about ±5° / ±1 in) and labelled that way everywhere.

export const SOURCES = {
  research: 'Tour 3D-capture and launch-monitor averages',
  coaching: 'Tour coaching checkpoint (2D video)',
  estimate: 'Estimate',
  video: 'Estimated from swing footage (approximate)',
};

// r(mean, lo, hi) helper
const r = (mean, lo, hi) => ({ mean, lo, hi });

// club categories: 'driver' | 'wood' | 'iron' | 'wedge' (a hybrid swings like a fairway wood)
export function clubCategory(club) {
  if (!club) return 'iron';
  const c = String(club).toLowerCase();
  if (c === 'driver' || c === 'd' || c === '1w') return 'driver';
  if (/wood|hybrid|^\dw$|^\dh$/.test(c)) return 'wood';
  if (/wedge|^(pw|gw|aw|sw|lw)$/.test(c)) return 'wedge';
  return 'iron';
}

// Trackman PGA Tour averages by club (the classic published set): clubhead speed (mph) and attack
// angle (deg). Gap, sand and lob wedges use the pitching-wedge figures, the shortest club in that set.
const TM_CLUB = {
  driver: [113, -1.3], '3w': [107, -2.9], '5w': [103, -3.3], hybrid: [100, -3.5], '4i': [96, -3.4], '5i': [94, -3.7],
  '6i': [92, -4.1], '7i': [90, -4.3], '8i': [87, -4.5], '9i': [85, -4.7], pw: [83, -5], gw: [83, -5], sw: [83, -5], lw: [83, -5],
};
const byClubFrom = (f) => Object.fromEntries(Object.entries(TM_CLUB).map(([c, v]) => [c, { P7: f(v) }]));

/** Swing references: id -> { src, byP: {P1: r(...)...}, power: {P4:..}, classic: {...}, club: {driver:{...overrides}} } */
export const SWING_REF = {
  pelvisRot: {
    src: 'research',
    byP: { P1: r(0, -5, 5), P2: r(14, 9, 20), P3: r(30, 24, 38), P4: r(46, 38, 55), P5: r(0, -10, 10), P6: r(-28, -38, -18), P7: r(-40, -50, -31), P8: r(-52, -62, -42), P9: r(-64, -76, -52), P10: r(-88, -104, -74) },
    power: { P4: r(50, 45, 55), P7: r(-50, -56, -44) },
    classic: { P4: r(47, 42, 52), P7: r(-42, -48, -36) },
    club: { driver: { P7: r(-37, -47, -28) } },
  },
  // The shoulder line, shoulder tip to shoulder tip, which is what a camera sees and what this app measures. It is not the rib
  // cage: at impact the rib cage is 25 to 35 degrees open while the shoulder line is close to square. Ten professionals, 5 iron
  // (Meister et al. 2011, J Appl Biomech 27:242): shoulder line 99 ± 6 and pelvis 46 ± 6 at their fullest, X-factor 56 ± 4 at its
  // peak early in the downswing and 33 ± 6 at impact, the shoulder line then about parallel to the target line.
  thoraxRot: {
    src: 'research',
    byP: { P1: r(0, -6, 6), P2: r(40, 32, 48), P3: r(70, 62, 80), P4: r(94, 85, 105), P5: r(48, 38, 58), P6: r(14, 4, 24), P7: r(-6, -15, 3), P8: r(-42, -55, -29), P9: r(-70, -84, -56), P10: r(-110, -126, -94) },
    power: { P4: r(105, 98, 112), P7: r(-12, -18, -6) },
    classic: { P4: r(98, 92, 104), P7: r(-8, -14, -2) },
    club: { driver: { P7: r(-4, -13, 5) } },
  },
  xFactor: {
    src: 'research',
    byP: { P1: r(0, -6, 6), P4: r(48, 40, 57), P5: r(49, 41, 58), P6: r(42, 33, 51), P7: r(33, 26, 40) },
    power: { P4: r(55, 48, 62) },
    classic: { P4: r(51, 45, 57) },
  },
  pelvisSway: { src: 'research', clubSrc: 'estimate', byP: { P2: r(-0.2, -1, 0.6), P3: r(-0.4, -1.4, 0.6), P4: r(-0.5, -1.8, 0.8), P5: r(1.8, 0.6, 3), P6: r(3, 1.8, 4.2), P7: r(3.9, 2.8, 5), P8: r(4.4, 3.2, 5.6), P10: r(5.5, 4, 7.5) },
    club: { driver: { P6: r(2.6, 1.4, 3.8), P7: r(3.4, 2.2, 4.6) } }, unit: 'in' },
  pelvisThrust: { src: 'estimate', byP: { P4: r(-0.3, -1.5, 1.5), P6: r(0.5, -1, 2), P7: r(1, -0.5, 2.5) }, unit: 'in' },
  pelvisLift: { src: 'research', byP: { P4: r(-0.4, -1.5, 0.7), P5: r(-1.6, -2.8, -0.4), P6: r(-0.6, -2, 0.6), P7: r(1, -0.5, 2.5) }, power: { P6: r(-1.5, -2.5, -0.5) }, unit: 'in' },
  thoraxSway: { src: 'research', byP: { P4: r(-2, -3.5, -0.5), P7: r(1, -0.5, 2.5) }, unit: 'in' },
  thoraxThrust: { src: 'estimate', byP: { P4: r(-1, -2.5, 0.5), P7: r(0.5, -1, 2) }, unit: 'in' },
  thoraxLift: { src: 'research', byP: { P4: r(0, -1.2, 1.2), P6: r(-2, -3.3, -0.7), P7: r(-0.9, -2.2, 0.6) }, unit: 'in' },
  headSway: { src: 'coaching', byP: { P4: r(-1.5, -3, 0), P7: r(-0.8, -2.5, 0.8) }, club: { driver: { P4: r(-1.8, -3.5, 0), P7: r(-1.8, -3.8, 0) }, wood: { P7: r(-1.3, -3.2, 0.4) }, wedge: { P4: r(-1, -2.4, 0.4), P7: r(-0.3, -1.8, 1.2) } },
    power: { P4: r(-1, -2, 0) }, classic: { P4: r(-1, -2, 0) }, unit: 'in' },
  headLift: { src: 'coaching', byP: { P4: r(-0.3, -1.2, 0.8), P7: r(-1, -2.5, 0.5) }, power: { P7: r(-3, -4.5, -1.5) }, classic: { P7: r(-0.8, -1.8, 0.2) }, unit: 'in' },
  headThrust: { src: 'coaching', byP: { P4: r(-0.5, -2, 1), P7: r(0, -1.5, 1.5) }, unit: 'in' },
  // Forward bend is read the way the chest faces. At the top the chest faces away from the target, so the lean over the ball is side bend there
  // (spineTilt) and forward bend is near zero: 24 tour players' swings read -15 to 25 in this app. The ranges that stood here for P4 (27 to 40) and P8
  // (18 to 34) were the lean seen from behind (spineDTL); nobody met them, and no published figure in the chest's own terms was found.
  thoraxBend: { src: 'research', clubSrc: 'coaching', byP: { P1: r(38, 33, 44), P7: r(30, 24, 36) },
    club: { driver: { P1: r(34, 29, 40), P7: r(27, 21, 33) }, wood: { P1: r(36, 31, 42) }, wedge: { P1: r(40, 35, 46), P7: r(32, 26, 38) } } },
  spineTilt: { src: 'research', clubSrc: 'coaching', byP: { P1: r(8, 4, 12), P4: r(-32, -40, -22), P7: r(30, 22, 38) },
    club: { driver: { P1: r(12, 8, 16), P7: r(34, 26, 42) }, wood: { P1: r(10, 6, 14), P7: r(32, 24, 40) }, wedge: { P1: r(6, 2, 10), P7: r(26, 18, 34) } } },
  shoulderTilt: { src: 'research', byP: { P1: r(-10, -15, -5), P4: r(38, 30, 46), P7: r(-30, -38, -22) } },
  pelvisTilt: { src: 'research', byP: { P1: r(1, -3, 5), P4: r(-7, -12, -2), P7: r(10, 5, 15), P8: r(12, 6, 18) } },
  leadKnee: { src: 'research', byP: { P1: r(22, 15, 30), P4: r(30, 22, 40), P7: r(18, 10, 26), P8: r(9, 0, 16) } },
  trailKnee: { src: 'research', byP: { P1: r(22, 15, 30), P4: r(20, 12, 30), P7: r(30, 20, 40) } },
  leadElbow: { src: 'research', byP: { P4: r(12, 0, 22), P7: r(8, 0, 16), P8: r(22, 8, 38) }, power: { P4: r(8, 2, 14) }, classic: { P4: r(10, 4, 16) } },
  trailElbow: { src: 'research', byP: { P4: r(92, 80, 105), P6: r(80, 65, 95), P7: r(35, 22, 48) } },
  // Seen from the front. At address the arm and the shaft lie almost in line there (172 to 178 on tour players with an iron); the 150 to 160 degrees
  // between them are seen from behind, so there is no range for P1.
  armShaft: {
    src: 'coaching',
    byP: { P2: r(140, 125, 152), P3: r(95, 82, 110), P4: r(86, 74, 100), P5: r(85, 72, 100), P6: r(105, 92, 122), P7: r(167, 159, 176) },
    power: { P5: r(80, 72, 88), P6: r(98, 90, 106) },
    classic: { P5: r(84, 76, 92), P6: r(102, 94, 110) },
    club: { driver: { P7: r(172, 163, 180) }, wood: { P7: r(170, 161, 178) }, wedge: { P7: r(165, 157, 174) } },
  },
  shaftLean: { src: 'research', byP: { P1: r(4, 0, 8), P7: r(10, 6, 14) }, club: { driver: { P1: r(-2, -6, 2), P7: r(2, -2, 6) }, wood: { P1: r(1, -3, 5), P7: r(5, 1, 9) }, wedge: { P1: r(6, 2, 10), P7: r(12, 8, 16) } } },
  handsAhead: { src: 'research', byP: { P7: r(5, 3, 7.5) }, club: { driver: { P7: r(1, -1, 3) }, wood: { P7: r(3, 1, 5) }, wedge: { P7: r(6, 4, 8.5) } }, unit: 'in' },
  ballPos: { src: 'coaching', byP: { P1: r(55, 47, 63) }, club: { driver: { P1: r(80, 72, 90) }, wood: { P1: r(68, 60, 76) }, wedge: { P1: r(50, 42, 58) } }, unit: '%' },
  stanceRatio: { src: 'coaching', byP: { P1: r(1.1, 0.95, 1.25) }, club: { driver: { P1: r(1.3, 1.15, 1.45) }, wood: { P1: r(1.2, 1.05, 1.35) }, wedge: { P1: r(1.0, 0.85, 1.15) } } },
  attackAngle: { src: 'research', byP: { P7: r(-4.3, -6, -2.5) }, club: { driver: { P7: r(-1.3, -3, 2) }, wood: { P7: r(-2.9, -4.5, -1) }, wedge: { P7: r(-5, -7, -3) } },
    byClub: byClubFrom(([, a]) => r(a, +(a - 1.7).toFixed(1), +(a + (a > -2 ? 3.3 : 1.8)).toFixed(1))) },
  clubPath: { src: 'research', byP: { P7: r(0.5, -3, 3) } },
  clubSpeed: { src: 'research', byP: { P7: r(90, 84, 96) }, club: { driver: { P7: r(113, 105, 122) }, wood: { P7: r(103, 96, 110) }, wedge: { P7: r(83, 78, 88) } },
    byClub: byClubFrom(([v]) => r(v, Math.round(v * 0.93), Math.round(v * 1.07))), unit: 'mph' },
  tempoRatio: { src: 'research', byP: { P7: r(3, 2.6, 3.4) }, power: { P7: r(3, 2.8, 3.2) }, classic: { P7: r(3, 2.8, 3.2) } },
  backswingTime: { src: 'research', byP: { P4: r(0.8, 0.68, 0.95) }, unit: 's' },
  downswingTime: { src: 'research', byP: { P7: r(0.27, 0.23, 0.32) }, unit: 's' },
  p2HeadVsHands: { src: 'coaching', byP: { P2: r(1.5, -1, 4) }, power: { P2: r(2, 0, 4) }, classic: { P2: r(1, -1, 3) }, unit: 'in' },
  shaftPointsP3: { src: 'coaching', byP: { P3: r(-2, -6, 2) }, power: { P3: r(-1, -4, 2) }, classic: { P3: r(-1, -4, 2) }, unit: 'in' },
  shaftPointsP5: { src: 'coaching', byP: { P5: r(-4, -9, 0) }, power: { P5: r(-5, -9, -1) }, classic: { P5: r(-4, -8, 0) }, unit: 'in' },
  p6HeadVsHands: { src: 'coaching', byP: { P6: r(-1, -4, 2) }, power: { P6: r(-1, -3, 1) }, classic: { P6: r(-0.5, -2.5, 1.5) }, unit: 'in' },
  // from 23 tour swings filmed from behind and read by this app (December 2026): eight in ten of them lie in this range
  headPathP6: { src: 'video', byP: { P6: r(-3, -10.5, 1.5) }, unit: 'in' },
  handPathP5: { src: 'coaching', byP: { P5: r(-2, -4.5, 0) }, unit: 'in' },
  trailElbowP6: { src: 'coaching', byP: { P6: r(3, 1, 5) }, unit: 'in' },
  handleRise: { src: 'coaching', byP: { P7: r(2, 0.5, 3.5) }, unit: 'in' },
  spineDTL: { src: 'coaching', byP: { P1: r(40, 34, 46), P4: r(38, 32, 45), P7: r(35, 29, 42) },
    club: { driver: { P1: r(37, 31, 43), P4: r(35, 29, 42), P7: r(32, 26, 39) }, wood: { P1: r(38, 32, 44), P4: r(36, 30, 43), P7: r(33, 27, 40) }, wedge: { P1: r(42, 36, 48), P4: r(40, 34, 47), P7: r(37, 31, 44) } } },
  topShaftAim: { src: 'coaching', byP: { P4: r(0, -8, 8) }, classic: { P4: r(0, -4, 4) } },
  topShaftElev: { src: 'coaching', byP: { P4: r(15, 5, 25) }, club: { driver: { P4: r(0, -6, 10) }, wood: { P4: r(5, -3, 14) }, wedge: { P4: r(25, 12, 38) } }, power: { P4: r(3, -3, 9) }, classic: { P4: r(8, 2, 14) } },
  handDepthTop: { src: 'estimate', byP: { P4: r(-2, -6, 2) }, unit: 'in' },
  handHeightTop: { src: 'estimate', byP: { P4: r(8, 4, 12) }, unit: 'in' },
  armHang: { src: 'coaching', byP: { P1: r(2, 0, 4.5) }, unit: 'in' },
  leadHeelTop: { src: 'coaching', byP: { P4: r(0.3, 0, 0.9) }, power: { P4: r(0.3, 0, 0.8) }, unit: 'in' },
  trailHeelImpact: { src: 'coaching', byP: { P7: r(1.5, 0.5, 2.6) }, unit: 'in' },
  trailHeelTiming: { src: 'estimate', byP: { P7: r(-40, -90, 0) }, unit: 'ms' },
  leadFootSpin: { src: 'estimate', byP: { P10: r(10, 0, 25) } },
  com: { src: 'estimate', byP: { P1: r(50, 44, 56), P4: r(38, 28, 46), P7: r(62, 52, 76), P10: r(85, 75, 95) },
    club: { driver: { P1: r(45, 38, 52), P4: r(35, 25, 44), P7: r(58, 48, 70) }, wedge: { P1: r(54, 47, 61), P7: r(68, 58, 80) } }, unit: '%' },
  seqPelvisPeak: { src: 'research', byP: { P7: r(520, 440, 620) }, unit: '°/s' },
  seqThoraxPeak: { src: 'research', byP: { P7: r(760, 640, 880) }, unit: '°/s' },
  seqArmPeak: { src: 'research', byP: { P7: r(1050, 900, 1250) }, unit: '°/s' },
  seqClubPeak: { src: 'research', byP: { P7: r(2200, 1850, 2600) }, unit: '°/s' },
  transitionLead: { src: 'research', byP: { P4: r(-40, -90, 0) }, unit: 'ms' },
  bsPlane: { src: 'estimate', byP: { P4: r(52, 45, 60) }, club: { driver: { P4: r(47, 40, 54) }, wood: { P4: r(49, 42, 56) }, wedge: { P4: r(55, 48, 62) } } },
  dsPlane: { src: 'estimate', byP: { P7: r(48, 42, 56) }, club: { driver: { P7: r(44, 38, 51) }, wood: { P7: r(46, 40, 53) }, wedge: { P7: r(51, 45, 58) } } },
  planeShift: { src: 'estimate', byP: { P7: r(-4, -10, 0) } },
  // Arm depth: hands against a line straight up from the heels, seen down the line. Simon's check is "hands in
  // line with the heel at the top"; GolfWRX ("Add more depth for draws") counts hands on the line or behind it
  // as depth and hands out toward the ball as a depth problem. The band is wide (5 in each side) because the
  // heel is a loose landmark and golfers differ in build; only hands well out toward the ball, over the toes
  // or beyond, or well behind the line count as outside it.
  handsHeelTop: { src: 'coaching', byP: { P4: r(0, -5, 5) }, unit: 'in' },
  // The trail elbow points at the ground at the top on most golfers; well behind the golfer is a flying
  // elbow (TPI, "Flying elbow"), which many good players have, so it is only ever something to watch.
  trailElbowTop: { src: 'coaching', byP: { P4: r(10, -20, 40) } },
};
// One-camera versions of a 3D measurement are judged against the same ranges as the 3D one.
SWING_REF.pelvisTurnFO = SWING_REF.pelvisRot;
SWING_REF.thoraxTurnFO = SWING_REF.thoraxRot;
SWING_REF.transitionFO = SWING_REF.transitionLead;
SWING_REF.leadElbow2D = SWING_REF.leadElbow;
SWING_REF.trailElbow2D = SWING_REF.trailElbow;

/**
 * Look up the reference for a metric at a position for the club in use: a figure for that exact club
 * first (clubhead speed, attack angle), then one for its kind of club (driver, wood, iron, wedge), then
 * the general one, which is for a mid iron. `forClub` says which of these was used.
 */
export function refFor(id, P, club) {
  const R = SWING_REF[id] || PUTT_REF[id];
  if (!R) return null;
  const cat = clubCategory(club);
  const exact = club && R.byClub && R.byClub[String(club).toLowerCase()] && R.byClub[String(club).toLowerCase()][P];
  const over = !exact && R.club && R.club[cat] && R.club[cat][P];
  const tour = exact || over || (R.byP && R.byP[P]) || null;
  return {
    tour, src: over && R.clubSrc ? R.clubSrc : R.src,
    forClub: exact ? 'club' : over ? cat : (R.byP && R.byP[P]) ? 'iron' : null,
    power: (R.power && R.power[P]) || null,
    classic: (R.classic && R.classic[P]) || null,
  };
}

// ---------------- putting ----------------
// Putting references are tour ranges consistent with published stroke-analysis research (e.g. SAM PuttLab
// tour data, Pelz short-game research) and Tour Tempo putting timing. Model strokes (power and arc)
// characterised from footage – approximate.
export const PUTT_REF = {
  tempoRatio: { src: 'research', byP: { stroke: r(2, 1.8, 2.3) }, power: { stroke: r(2, 1.9, 2.1) }, arc: { stroke: r(2, 1.9, 2.1) } },
  backTime: { src: 'research', byP: { stroke: r(0.64, 0.55, 0.78) }, unit: 's' },
  fwdTime: { src: 'research', byP: { stroke: r(0.32, 0.27, 0.38) }, unit: 's' },
  faceImpact: { src: 'research', byP: { impact: r(0, -1, 1) } },
  pathImpact: { src: 'research', byP: { impact: r(0.5, -1.5, 2) } },
  faceToPath: { src: 'research', byP: { impact: r(0, -1, 1) } },
  faceAim: { src: 'research', byP: { address: r(0, -1, 1) } },
  faceRotBack: { src: 'research', byP: { top: r(3, 0.5, 6) } },
  shaftLeanAddr: { src: 'coaching', byP: { address: r(3, 0, 6) } },
  shaftLeanImpact: { src: 'research', byP: { impact: r(2, 0, 4.5) } },
  riseAngle: { src: 'research', byP: { impact: r(1.5, -0.5, 3.5) } },
  headLateral: { src: 'research', byP: { impact: r(0, -0.2, 0.2) }, power: { impact: r(0, -0.1, 0.1) }, unit: 'in' },
  headVertical: { src: 'research', byP: { impact: r(0, -0.2, 0.2) }, unit: 'in' },
  headDepth: { src: 'research', byP: { impact: r(0, -0.25, 0.25) }, unit: 'in' },
  pelvisSway: { src: 'research', byP: { impact: r(0, -0.2, 0.2) }, unit: 'in' },
  pelvisRot: { src: 'research', byP: { top: r(0, -1.5, 1.5) } },
  shoulderPlaneBack: { src: 'research', byP: { stroke: r(0, -7, 7) } },
  shoulderPlaneFwd: { src: 'research', byP: { stroke: r(0, -7, 7) } },
  shoulderPlaneDiff: { src: 'research', byP: { stroke: r(0, -6, 6) } },
  wristBreak: { src: 'research', byP: { impact: r(0, -2.5, 2.5) } },
  wristBackstroke: { src: 'research', byP: { top: r(0, -3, 3) } },
  eyesInside: { src: 'coaching', byP: { address: r(0.5, -0.3, 1.5) }, unit: 'in' },
  ballVsLeadEye: { src: 'coaching', byP: { address: r(0, -1.2, 1) }, unit: 'in' },
  ballPos: { src: 'coaching', byP: { address: r(60, 52, 70) }, unit: '%' },
  forearmShaft: { src: 'coaching', byP: { address: r(0, -6, 6) } },
  lengthRatio: { src: 'research', byP: { stroke: r(1.15, 0.95, 1.45) } },
  impactOffset: { src: 'research', byP: { impact: r(0, -0.2, 0.2) }, unit: 'in' },
  startVsFace: { src: 'research', byP: { impact: r(0, -0.5, 0.5) } },
  shoulderAlign: { src: 'coaching', byP: { address: r(0, -3, 3) } },
  pathBack: { src: 'research', byP: { top: r(0.4, -0.2, 1.2) }, unit: 'in' },
};

export function puttRefFor(id, phase) {
  const R = PUTT_REF[id];
  if (!R) return null;
  return {
    tour: (R.byP && R.byP[phase]) || null,
    src: R.src,
    power: (R.power && R.power[phase]) || null,
    arc: (R.arc && R.arc[phase]) || null,
  };
}

// Qualitative models used in the coaching briefing (text, not measurements).
export const MODELS = {
  power: {
    name: 'Power model',
    notes: [
      'Very wide, one-piece takeaway; clubhead slightly outside the hands at P2.',
      'Full shoulder turn (well past 90°) over a resisting pelvis: a large X-factor at the top.',
      'Lead arm straight at the top; shaft close to parallel with the driver, short of parallel with irons.',
      'Noticeable lowering of the head and pelvis in transition (a "squat"), then explosive pelvis rotation.',
      'Hips very open at impact (around 45–55°) with the chest far less open; the lead leg straightens hard through impact.',
      'Shaft leaning forward at impact with irons; strong, compressed strike.',
      'Putting: very still head and lower body, roughly 2:1 tempo, shoulders rocking on a consistent plane with quiet wrists.',
    ],
  },
  classic: {
    name: 'Classic model',
    notes: [
      'Neutral, on-plane takeaway; clubhead roughly over the hands at P2.',
      'Full, centred turn: chest around 95–100° and pelvis around 45–50° at the top, minimal lateral sway.',
      'Flat lead wrist at the top with the shaft close to parallel to the target line.',
      'Shaft shallows in transition; hands work down and slightly inside the backswing path.',
      'Excellent posture retention through impact; balanced, full finish.',
      'Smooth tempo close to 3:1.',
    ],
  },
  arc: {
    name: 'Arc model',
    notes: [
      'Relaxed set-up with the eyes just inside the ball line and arms hanging naturally.',
      'Gentle arc stroke: the face opens and closes with the arc rather than being manipulated.',
      'Shoulders rock on a plane close to perpendicular to the spine; very little wrist action.',
      'Even rhythm close to 2:1 regardless of putt length.',
    ],
  },
};

// Trackman PGA Tour averages (classic published set) for ball-flight context.
export const TRACKMAN_TOUR = {
  driver: { clubSpeed: 113, attack: -1.3, ballSpeed: 167, smash: 1.48, launch: 10.9, spin: 2686, height: 32, landing: 38, carry: 275 },
  '3w': { clubSpeed: 107, attack: -2.9, ballSpeed: 158, smash: 1.48, launch: 9.2, spin: 3655, height: 30, landing: 43, carry: 243 },
  '5i': { clubSpeed: 94, attack: -3.7, ballSpeed: 135, smash: 1.44, launch: 12.1, spin: 5361, height: 31, landing: 47, carry: 194 },
  '6i': { clubSpeed: 92, attack: -4.1, ballSpeed: 132, smash: 1.43, launch: 14.1, spin: 6231, height: 30, landing: 47, carry: 183 },
  '7i': { clubSpeed: 90, attack: -4.3, ballSpeed: 120, smash: 1.33, launch: 16.3, spin: 7097, height: 32, landing: 50, carry: 172 },
  '8i': { clubSpeed: 87, attack: -4.5, ballSpeed: 115, smash: 1.32, launch: 18.1, spin: 7998, height: 31, landing: 50, carry: 160 },
  '9i': { clubSpeed: 85, attack: -4.7, ballSpeed: 109, smash: 1.28, launch: 20.4, spin: 8647, height: 30, landing: 51, carry: 148 },
  pw: { clubSpeed: 83, attack: -5, ballSpeed: 102, smash: 1.23, launch: 24.2, spin: 9304, height: 29, landing: 52, carry: 136 },
};
