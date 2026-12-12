// P1–P10 of a right-handed swing seen face on, as a stick figure in the app's colours (lead side blue,
// trail side pink). Authored keyframes for illustration only; nothing here is measured.
import { s } from './dom.js';

// x right (toward the target), y down; ground at y = 150
const K = {
  P1: { head: [58, 36], ts: [48, 53], ls: [70, 55], te: [51, 73], le: [65, 74], H: [58, 93], th: [52, 90], lh: [67, 90], tk: [50, 118], lk: [69, 118], ta: [47, 148], la: [73, 148], C: [62, 149] },
  P2: { head: [57, 36], ts: [49, 53], ls: [67, 56], te: [47, 72], le: [58, 76], H: [47, 91], th: [53, 90], lh: [67, 90], tk: [50, 118], lk: [68, 118], ta: [47, 148], la: [73, 148], C: [2, 87] },
  P3: { head: [56, 36], ts: [50, 52], ls: [63, 57], te: [45, 69], le: [50, 63], H: [37, 66], th: [54, 90], lh: [66, 90], tk: [50, 118], lk: [66, 118], ta: [47, 148], la: [73, 148], C: [35, 14] },
  P4: { head: [55, 37], ts: [51, 51], ls: [60, 57], te: [40, 51], le: [49, 47], H: [40, 33], th: [55, 90], lh: [65, 90], tk: [50, 118], lk: [63, 119], ta: [47, 148], la: [73, 148], C: [92, 29] },
  P5: { head: [55, 38], ts: [50, 52], ls: [63, 57], te: [45, 67], le: [51, 63], H: [40, 68], th: [54, 90], lh: [68, 89], tk: [51, 118], lk: [69, 118], ta: [47, 148], la: [73, 148], C: [18, 21] },
  P6: { head: [55, 38], ts: [52, 53], ls: [68, 56], te: [49, 73], le: [60, 75], H: [50, 90], th: [55, 90], lh: [70, 88], tk: [52, 118], lk: [70, 118], ta: [47, 148], la: [73, 148], C: [2, 86] },
  P7: { head: [56, 38], ts: [50, 54], ls: [70, 53], te: [55, 75], le: [69, 74], H: [66, 93], th: [56, 90], lh: [72, 88], tk: [54, 118], lk: [72, 118], ta: [48, 147], la: [73, 148], C: [62, 149] },
  P8: { head: [60, 37], ts: [56, 54], ls: [70, 52], te: [64, 74], le: [76, 70], H: [79, 91], th: [60, 90], lh: [74, 88], tk: [57, 118], lk: [73, 118], ta: [52, 146], la: [74, 148], C: [124, 87] },
  P9: { head: [63, 35], ts: [60, 52], ls: [70, 52], te: [72, 66], le: [80, 58], H: [86, 64], th: [62, 90], lh: [74, 89], tk: [60, 116], lk: [73, 118], ta: [55, 144], la: [74, 148], C: [92, 13] },
  P10: { head: [66, 33], ts: [61, 50], ls: [71, 50], te: [70, 40], le: [80, 42], H: [74, 28], th: [62, 88], lh: [72, 88], tk: [64, 117], lk: [72, 118], ta: [58, 142], la: [74, 148], C: [28, 56] },
};
export const POSE_IDS = Object.keys(K);
export const POSE_INFO = {
  P1: ['Address', 'Posture, ball position, grip and aim'],
  P2: ['Takeaway', 'Club parallel to the ground going back'],
  P3: ['Lead arm parallel', 'Wrist set and width in the backswing'],
  P4: ['Top', 'Shoulder and hip turn, club position'],
  P5: ['Lead arm parallel', 'How the club drops into the downswing'],
  P6: ['Shaft parallel', 'Shaft plane and lag before impact'],
  P7: ['Impact', 'Shaft lean, hips open, head behind the ball'],
  P8: ['Club parallel', 'Extension and release after impact'],
  P9: ['Trail arm parallel', 'Rotation through the ball'],
  P10: ['Finish', 'Balance and full turn to the target'],
};

const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
// the club swings round the hands: interpolate its angle and length, not its end point
function clubAt(A, B, u) {
  const da = [A.C[0] - A.H[0], A.C[1] - A.H[1]], db = [B.C[0] - B.H[0], B.C[1] - B.H[1]];
  let a0 = Math.atan2(da[1], da[0]), a1 = Math.atan2(db[1], db[0]);
  while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
  while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI;
  const l0 = Math.hypot(...da), l1 = Math.hypot(...db);
  const a = a0 + (a1 - a0) * u, l = l0 + (l1 - l0) * u;
  const H = lerp(A.H, B.H, u);
  return [H[0] + Math.cos(a) * l, H[1] + Math.sin(a) * l];
}
export function poseBetween(i, u) {
  const A = K[POSE_IDS[i]], B = K[POSE_IDS[Math.min(POSE_IDS.length - 1, i + 1)]];
  const out = {};
  for (const k of Object.keys(A)) out[k] = k === 'C' ? clubAt(A, B, u) : lerp(A[k], B[k], u);
  return out;
}

const SEGS = [
  ['ts', 'te', 'trail'], ['te', 'H', 'trail'], ['ls', 'le', 'lead'], ['le', 'H', 'lead'],
  ['th', 'tk', 'trail'], ['tk', 'ta', 'trail'], ['lh', 'lk', 'lead'], ['lk', 'la', 'lead'],
  ['ts', 'ls', 'mid'], ['th', 'lh', 'mid'], ['neck', 'pelvis', 'mid'],
];

/** An SVG stick figure for a pose id, or a live figure you can move with .set(pose). */
export function poseSVG(id, { ball = true, ground = true, cls = '' } = {}) {
  const svg = s('svg', { viewBox: '-12 0 144 160', class: 'pose ' + cls, 'aria-hidden': 'true' });
  if (ground) svg.append(s('path', { d: 'M-8 150.5H128', class: 'pg' }));
  const handTrail = s('polyline', { class: 'pt-hand', points: '' });
  const clubTrail = s('polyline', { class: 'pt-club', points: '' });
  svg.append(clubTrail, handTrail);
  const club = s('line', { class: 'pc' });
  const clubHead = s('circle', { r: 2.6, class: 'pch' });
  const lines = SEGS.map(([, , side]) => s('line', { class: 'p-' + side }));
  const feet = [s('line', { class: 'p-trail' }), s('line', { class: 'p-lead' })];
  const head = s('circle', { r: 8.5, class: 'phd' });
  const ballEl = ball ? s('circle', { cx: 64, cy: 147.6, r: 2.4, class: 'pb' }) : null;
  svg.append(club, ...lines, ...feet, head, clubHead);
  if (ballEl) svg.append(ballEl);
  const set = (p) => {
    const q = { ...p, neck: [(p.ts[0] + p.ls[0]) / 2, (p.ts[1] + p.ls[1]) / 2 - 3], pelvis: [(p.th[0] + p.lh[0]) / 2, (p.th[1] + p.lh[1]) / 2] };
    SEGS.forEach(([a, b], i) => { lines[i].setAttribute('x1', q[a][0]); lines[i].setAttribute('y1', q[a][1]); lines[i].setAttribute('x2', q[b][0]); lines[i].setAttribute('y2', q[b][1]); });
    feet[0].setAttribute('x1', q.ta[0]); feet[0].setAttribute('y1', q.ta[1]); feet[0].setAttribute('x2', q.ta[0] - 8); feet[0].setAttribute('y2', Math.min(150, q.ta[1] + 2.5));
    feet[1].setAttribute('x1', q.la[0]); feet[1].setAttribute('y1', q.la[1]); feet[1].setAttribute('x2', q.la[0] + 8); feet[1].setAttribute('y2', Math.min(150, q.la[1] + 2.5));
    head.setAttribute('cx', q.head[0]); head.setAttribute('cy', q.head[1]);
    club.setAttribute('x1', q.H[0]); club.setAttribute('y1', q.H[1]); club.setAttribute('x2', q.C[0]); club.setAttribute('y2', q.C[1]);
    clubHead.setAttribute('cx', q.C[0]); clubHead.setAttribute('cy', q.C[1]);
  };
  set(K[id] || K.P1);
  svg.set = set;
  svg.trail = (hand, clubPts) => {
    handTrail.setAttribute('points', hand.map((p) => p.join(',')).join(' '));
    clubTrail.setAttribute('points', clubPts.map((p) => p.join(',')).join(' '));
  };
  return svg;
}

/**
 * Play the swing on a live figure: slow back, fast down, hold the finish. Returns a stop function.
 * Timings follow a 3 : 1 tour tempo.
 */
export function playSwing(svg, { onPos, trail = false } = {}) {
  const seg = [0.36, 0.3, 0.3, 0.14, 0.1, 0.08, 0.12, 0.12, 0.3]; // seconds between P1→P2 … P9→P10
  const hold = 1.1, rest = 0.7;
  const total = seg.reduce((a, b) => a + b, 0) + hold + rest;
  let raf = 0, start = performance.now(), lastPos = -1, cycle = -1;
  const hand = [], head = [];
  const tick = (now) => {
    const el = (now - start) / 1000;
    let t = el % total;
    const c = Math.floor(el / total);
    if (c !== cycle) { cycle = c; hand.length = 0; head.length = 0; }
    let i = 0;
    while (i < seg.length && t > seg[i]) { t -= seg[i]; i++; }
    let pose;
    if (i < seg.length) {
      const u = t / seg[i];
      const e = i < 3 ? u * u * (3 - 2 * u) : u; // ease the backswing, keep the downswing quick
      pose = poseBetween(i, e);
      if (onPos && i !== lastPos) { lastPos = i; onPos(i); }
    } else {
      pose = poseBetween(9, 0);
      if (onPos && lastPos !== 9) { lastPos = 9; onPos(9); }
    }
    svg.set(pose);
    if (trail && svg.trail) {
      if (i < seg.length) { hand.push(pose.H.map((v) => +v.toFixed(1))); head.push(pose.C.map((v) => +v.toFixed(1))); }
      // fade the trail out while the finish is held
      const fade = i < seg.length ? 1 : Math.max(0, 1 - t / hold);
      svg.style.setProperty('--fade', fade.toFixed(2));
      svg.trail(hand, head);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
