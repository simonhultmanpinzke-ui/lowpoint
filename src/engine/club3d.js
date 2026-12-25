// Display club for the 3D view.
//
// The club is drawn as one rigid object of the right length for the club in use, held in the 3D hands,
// pointing the way the shaft points in the video. With both cameras the direction comes from the
// triangulated shaft. With one camera the direction in the image is measured and the component along the
// camera's line of sight comes from how short the shaft looks (foreshortening); its sign follows the swing
// (the clubhead trails behind the hands going back, points at the target at the top, trails again at P6,
// points at the target at P8). Frames where the shaft was not seen are filled by rotating smoothly
// between the frames on either side, with the address angle standing in at impact.

import { sides, isNum } from './geometry.js';
import { lowpass } from '../util/math.js';

// length: butt to the sole at the heel (m); loft and lie in degrees
export const CLUB_SPECS = {
  driver: { len: 1.143, loft: 10.5, lie: 58, type: 'driver', name: 'Driver' },
  '3w': { len: 1.086, loft: 15, lie: 58, type: 'wood', name: '3 wood' },
  '5w': { len: 1.06, loft: 18, lie: 58.5, type: 'wood', name: '5 wood' },
  hybrid: { len: 1.016, loft: 21, lie: 59.5, type: 'hybrid', name: 'Hybrid' },
  '4i': { len: 0.978, loft: 21, lie: 60.5, type: 'iron', name: '4 iron' },
  '5i': { len: 0.965, loft: 24, lie: 61, type: 'iron', name: '5 iron' },
  '6i': { len: 0.953, loft: 27.5, lie: 61.5, type: 'iron', name: '6 iron' },
  '7i': { len: 0.94, loft: 31.5, lie: 62, type: 'iron', name: '7 iron' },
  '8i': { len: 0.927, loft: 35.5, lie: 62.5, type: 'iron', name: '8 iron' },
  '9i': { len: 0.914, loft: 40, lie: 63, type: 'iron', name: '9 iron' },
  pw: { len: 0.902, loft: 45, lie: 63.5, type: 'wedge', name: 'Pitching wedge' },
  gw: { len: 0.895, loft: 50, lie: 64, type: 'wedge', name: 'Gap wedge' },
  sw: { len: 0.889, loft: 56, lie: 64, type: 'wedge', name: 'Sand wedge' },
  lw: { len: 0.889, loft: 60, lie: 64, type: 'wedge', name: 'Lob wedge' },
  putter: { len: 0.864, loft: 3, lie: 70, type: 'putter', name: 'Putter' },
};

// the middle of the head from the end of the shaft: toward the toe, up the shaft, the way the face looks (m)
export const HEAD_CENTRE = {
  driver: [0.044, -0.02, -0.058], wood: [0.037, -0.022, -0.043], hybrid: [0.036, -0.02, -0.033],
  iron: [0.044, -0.0125, -0.016], wedge: [0.043, -0.0085, -0.034], putter: [0.059, -0.011, -0.02],
};

export function clubSpec(key, kind) {
  if (kind === 'putt') return CLUB_SPECS.putter;
  return CLUB_SPECS[key] || CLUB_SPECS['7i'];
}

// ---- small vector helpers (golf frame: X toward the target, Y toward the ball, Z up) ----
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const n = len3(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const perpTo = (v, axis) => norm(add(v, axis, -dot(v, axis)));

/** The middle of the clubhead (HEAD_CENTRE from the end of the shaft), or the end of the shaft where the head's turn is not known. */
export function headCentre(c, spec) {
  if (!c) return null; const o = HEAD_CENTRE[spec.type]; if (!c.toe || !c.face || !o) return c.head;
  return [0, 1, 2].map((i) => c.head[i] + c.toe[i] * o[0] + c.axis[i] * o[1] + c.face[i] * o[2]);
}

/** Speed (mph) of a point through the frames, or NaN where it was not seen. */
export function pointSpeed(pts, t, fc = 30) {
  const n = pts.length, dt = (t[n - 1] - t[0]) / (n - 1 || 1), fs = 1 / dt, w = Math.max(1, Math.round(0.004 * fs));
  const v = pts.map((_, k) => { const a = Math.max(0, k - w), b = Math.min(n - 1, k + w); return pts[a] && pts[b] ? (len3(add(pts[b], pts[a], -1)) / (t[b] - t[a])) * 2.23694 : NaN; });
  return v.some(isNum) ? lowpass(v, Math.min(fc, fs * 0.25), fs) : v;
}

export function slerp(a, b, u) {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  const w = Math.acos(d);
  if (w < 1e-4) return norm(add(scl(a, 1 - u), b, u));
  if (w > Math.PI - 0.06) {
    // nearly opposite: pass through a direction perpendicular to both, tilted up
    const mid = perpTo(Math.abs(a[2]) > .99 ? [1, 0, 0] : [0, 0, 1], a);
    return u < 0.5 ? slerp(a, mid, u * 2) : slerp(mid, b, (u - 0.5) * 2);
  }
  const s = Math.sin(w);
  return add(scl(a, Math.sin((1 - u) * w) / s), b, Math.sin(u * w) / s);
}

/** The middle of the head between two frames: the hands slide, the club turns about them. head, hands: one point a frame. */
export function headBetween(head, hands, x) {
  const k = Math.max(0, Math.min(head.length - 2, Math.floor(x))), u = Math.max(0, Math.min(1, x - k)); if (!head[k] || !head[k + 1]) return head[k] || head[k + 1] || null;
  const a = add(head[k], hands[k], -1), b = add(head[k + 1], hands[k + 1], -1), la = len3(a), lb = len3(b), h = add(scl(hands[k], 1 - u), hands[k + 1], u);
  return la > 0.05 && lb > 0.05 ? add(h, slerp(scl(a, 1 / la), scl(b, 1 / lb), u), la + (lb - la) * u) : add(scl(head[k], 1 - u), head[k + 1], u);
}

/**
 * The strike, read from the clubhead's path in 3D. Impact falls between two frames (at 60 a second the head moves half a metre
 * from one to the next), so everything is read at the moment the head comes back to where it stood at address.
 * head, hands: a point a frame; shaft: the club's direction, head to grip; kA, k7: address and impact frames.
 * @returns { x (frame, with a fraction), lean (deg, + hands ahead), handsAhead (m), low (m past the ball), attack (deg), path (deg, + in to out), speed (m/s) } or null
 */
export function readStrike({ head, hands, shaft, t, kA, k7 }) {
  const n = head.length, fs = (n - 1) / (t[n - 1] - t[0] || 1), ball = head[kA]; if (!ball || !(k7 > 2) || k7 > n - 3) return null;
  const at = (x) => headBetween(head, hands, x), reach = Math.max(1.5, 0.02 * fs); let x7 = null, best = Infinity;
  // where the head passes the ball on its way to the target, nearest to the frame of impact
  for (let x = Math.max(0, k7 - reach); x < Math.min(n - 1.05, k7 + reach); x += 0.05) { const a = at(x), b = at(x + 0.05); if (a && b && a[0] <= ball[0] && b[0] > ball[0] && Math.abs(x - k7) < best) { best = Math.abs(x - k7); x7 = x + 0.05 * (ball[0] - a[0]) / (b[0] - a[0] || 1); } }
  if (x7 == null) return null;
  const k = Math.min(n - 2, Math.floor(x7)), u = x7 - k, s = shaft[k] && shaft[k + 1] ? slerp(shaft[k], shaft[k + 1], u) : shaft[k] || shaft[k + 1], h = add(scl(hands[k], 1 - u), hands[k + 1], u), H = at(x7);
  // the bottom of the arc and the way through the ball: a curve through the head 28 ms either side. The club turns a third of the way
  // round in that time: a curve of the second degree cannot follow it and reads the speed 9 % low, the third degree can
  const w = 0.028 * fs, X = [], Y = [], Z = [], T = []; for (let i = -14; i <= 14; i++) { const x = x7 + (i / 14) * w, p = x >= 0 && x <= n - 1 ? at(x) : null; if (p) { T.push(i / 14); X.push(p[0]); Y.push(p[1]); Z.push(p[2]); } }
  if (T.length < 15) return null;
  const qx = curve(T, X, 3), qy = curve(T, Y, 3), qz = curve(T, Z, 3), sec = w / fs, v = [qx[1] / sec, qy[1] / sec, qz[1] / sec], on = (q, u) => q[0] + u * (q[1] + u * (q[2] + u * q[3]));
  // where the head is lowest, along the target line; not known if it is still going down (or was never higher) at the edge
  let t0 = T[0]; for (let u = T[0]; u <= T[T.length - 1]; u += 0.01) if (on(qz, u) < on(qz, t0)) t0 = u;
  const low = t0 > T[0] && t0 < T[T.length - 1] - 0.011 ? on(qx, t0) - ball[0] : NaN;
  return { x: x7, lean: s ? (Math.atan2(s[0], s[2]) * 180) / Math.PI : NaN, handsAhead: h[0] - H[0], low, attack: (Math.atan2(v[2], Math.hypot(v[0], v[1])) * 180) / Math.PI, path: (Math.atan2(v[1], v[0]) * 180) / Math.PI, speed: len3(v) };
}
/** least squares y = a + b x + c x^2 + ... of that degree */
function curve(xs, ys, deg) {
  const m = deg + 1, M = Array.from({ length: m }, () => new Float64Array(m + 1));
  xs.forEach((x, i) => { for (let a = 0; a < m; a++) { for (let b = 0; b < m; b++) M[a][b] += x ** (a + b); M[a][m] += x ** a * ys[i]; } });
  for (let i = 0; i < m; i++) for (let r = 0; r < m; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= m; c++) M[r][c] -= f * M[i][c]; }
  return M.map((r, i) => r[m] / r[i]);
}

/** Fill frames without a direction by rotating between the nearest frames that have one. */
function fillGaps(dirs) {
  const n = dirs.length;
  const out = dirs.slice();
  let prev = -1;
  for (let k = 0; k < n; k++) {
    if (dirs[k]) { prev = k; continue; }
    let next = k + 1;
    while (next < n && !dirs[next]) next++;
    for (let j = k; j < Math.min(next, n); j++) {
      if (prev >= 0 && next < n) out[j] = slerp(dirs[prev], dirs[next], (j - prev) / (next - prev));
      else if (prev >= 0) out[j] = dirs[prev];
      else if (next < n) out[j] = dirs[next];
    }
    k = next - 1;
  }
  return out;
}

function smoothDirs(dirs, passes) {
  let d = dirs;
  for (let p = 0; p < passes; p++) {
    d = d.map((v, k) => {
      if (!v) return v;
      const a = d[k - 1] || v, b = d[k + 1] || v;
      const blend = add(add(scl(a, 0.25), v, 0.5), b, 0.25);
      // Exact cancellation has no direction. Retain the central sample.
      return len3(blend) < 1e-6 ? v : norm(blend);
    });
  }
  return d;
}

// Where the clubhead sits around the swing plane at each position, in degrees: 0 pointing at the ball,
// 90 pointing straight back, about 180 pointing up, 255 at the top (toward the target), then back down
// through 0 at impact and on round to the finish. Used to fill frames where the shaft was not seen, so
// the club travels the long way round the plane, as it does, instead of the shortest way between two
// seen frames.
let PLANE_TOL = 45;
export const _setPlaneTol = (v) => { PLANE_TOL = v; }; // for tests
const PLANE_TEMPLATE = [['P1', 0], ['P2', 90], ['P3', 165], ['P4', 255], ['P5', 200], ['P6', 100], ['P7', 0], ['P8', -90], ['P9', -170], ['P10', -240]];

/**
 * Fill gaps in swing shaft directions by turning around the address shaft plane. Seen frames that sit
 * far from where the template says the club should be (more than 45° round the plane) are treated as tracking errors:
 * a blurred shaft at 30 fps is often traced along the forearms instead, with full confidence.
 * dirs: unit head → grip vectors or null; Pk: position name → frame index on the same timeline.
 */
export function planeFill(dirs, Pk, kA) {
  const n = dirs.length;
  const s0 = dirs[kA] || dirs.find(Boolean);
  if (!s0) return dirs;
  const b1 = scl(s0, -1); // head direction at address
  let b2 = add([-1, 0, 0], b1, -dot([-1, 0, 0], b1));
  if (len3(b2) < 0.2) return dirs;
  b2 = norm(b2); // in the plane, pointing away from the target
  const nn = norm(cross(b1, b2));
  const keys = PLANE_TEMPLATE.filter(([P]) => isNum(Pk[P])).map(([P, a]) => [Pk[P], a]).sort((a, b) => a[0] - b[0]);
  if (keys.length < 3) return dirs;
  const tmpl = (k) => {
    if (k <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [ka, a] = keys[i - 1], [kb, b] = keys[i]; return a + (b - a) * (k - ka) / (kb - ka || 1); }
    return keys[keys.length - 1][1];
  };
  const res = new Array(n).fill(null), beta = new Array(n).fill(null);
  for (let k = 0; k < n; k++) {
    if (!dirs[k]) continue;
    const h = scl(dirs[k], -1);
    const phiM = Math.atan2(dot(h, b2), dot(h, b1)) / Math.PI * 180;
    const t = tmpl(k);
    const phi = phiM + 360 * Math.round((t - phiM) / 360);
    if (Math.abs(phi - t) > PLANE_TOL) continue; // too far from where the swing can be: a tracking error
    res[k] = phi - t;
    beta[k] = Math.asin(Math.max(-1, Math.min(1, dot(h, nn))));
  }
  const seen = [];
  for (let k = 0; k < n; k++) if (res[k] !== null) seen.push(k);
  if (seen.length < 2) return dirs;
  const out = dirs.slice();
  let j = 0;
  for (let k = 0; k < n; k++) {
    if (res[k] !== null && dirs[k]) { out[k] = dirs[k]; continue; }
    while (j + 1 < seen.length && seen[j + 1] < k) j++;
    const a = seen[j], b = seen[Math.min(seen.length - 1, j + 1)];
    let r, be;
    if (k <= seen[0]) { r = res[seen[0]]; be = beta[seen[0]]; }
    else if (k >= seen[seen.length - 1]) { r = res[seen[seen.length - 1]]; be = beta[seen[seen.length - 1]]; }
    else { const u = (k - a) / (b - a || 1); r = res[a] + (res[b] - res[a]) * u; be = beta[a] + (beta[b] - beta[a]) * u; }
    const phi = (tmpl(k) + r) / 180 * Math.PI;
    const inPlane = add(scl(b1, Math.cos(phi)), b2, Math.sin(phi));
    const h = add(scl(inPlane, Math.cos(be)), nn, Math.sin(be));
    out[k] = scl(norm(h), -1);
  }
  return out;
}

/** Arg-max of fn over the integer range [a, b], ignoring NaN. */
function argMax(a, b, fn) {
  let best = -Infinity, bk = Math.round((a + b) / 2);
  for (let k = Math.max(0, a); k <= b; k++) { const v = fn(k); if (isNum(v) && v > best) { best = v; bk = k; } }
  return bk;
}

/**
 * Shaft direction (unit, from the clubhead up to the grip) for every frame of one view, from its 2D club
 * track. Returns null where the view never saw the shaft.
 */
export function viewShaftDirs(v, kind, gap = 0.25) {
  const C = v.club;
  if (!C || !C.length) return null;
  const n = C.length;
  const isFo = v.view === 'fo';
  const d2 = C.map((c) => (c ? Math.hypot(c.grip[0] - c.head[0], c.grip[1] - c.head[1]) : NaN));
  const good = C.map((c, k) => !!c && c.conf >= gap && isNum(d2[k]) && d2[k] > 0.05);
  const pool = d2.filter((x, k) => good[k]).sort((a, b) => a - b);
  if (pool.length < 3) return null;
  // full shaft length in this view's units: the longest it appears when it lies across the image
  let Lref = pool[Math.floor(0.95 * (pool.length - 1))];
  const kA = Math.max(0, Math.min(n - 1, v.addrK || 0));
  // down the line, the address shaft lies square to the camera (leaning ~5° toward the target), so its
  // length is the full length. Longer-looking frames are nearer the lens (perspective), not longer clubs:
  // taking the longest as the reference would tip the address shaft tens of degrees out of the picture.
  if (!isFo && good[kA]) Lref = d2[kA] / Math.cos(5 * Math.PI / 180);
  const ratio = (k) => (good[k] ? Math.min(1, d2[k] / Lref) : NaN);

  // sign of the out-of-image component of (head − grip) along the swing
  const sign = new Array(n).fill(isFo ? 1 : -1);
  const ev = v.events;
  if (kind === 'swing' && ev?.P) {
    const P = (name) => ev.P[name]?.k;
    const at = (a, b) => (isNum(P(a)) && isNum(P(b)) && P(b) > P(a) ? argMax(P(a), P(b), ratio) : null);
    const flips = isFo
      ? [at('P1', 'P3'), at('P5', 'P7'), at('P7', 'P9')]
      : [at('P2', 'P4'), at('P4', 'P6'), at('P6', 'P8'), at('P8', 'P10')];
    let s = isFo ? 1 : -1, f = 0;
    const fl = flips.filter(isNum).sort((a, b) => a - b);
    for (let k = 0; k < n; k++) {
      while (f < fl.length && k > fl[f]) { s = -s; f++; }
      sign[k] = s;
    }
  } else if (kind === 'putt' && !isFo && ev?.phases?.impact) {
    // down the line: the head trails the hands going back and leads them through
    const kI = ev.phases.impact.k, kS = ev.phases.top?.k ?? kI;
    const flip = argMax(Math.max(0, kS), Math.min(n - 1, kI + 3), ratio);
    for (let k = 0; k < n; k++) sign[k] = k > flip ? 1 : -1;
  }

  const dirs = new Array(n).fill(null);
  for (let k = 0; k < n; k++) {
    if (!good[k]) continue;
    const r = ratio(k);
    const out = Math.sqrt(Math.max(0, 1 - r * r)) * -sign[k]; // shaft points grip-ward: opposite of head − grip
    const a = ((C[k].grip[0] - C[k].head[0]) / d2[k]) * r, z = ((C[k].grip[1] - C[k].head[1]) / d2[k]) * r;
    dirs[k] = isFo ? [a, out, z] : [out, a, z];
  }
  // at impact the shaft returns close to its address angle: use that when impact itself was not seen
  if (kind === 'swing' && ev?.P?.P7 && dirs[kA]) {
    const k7 = ev.P.P7.k;
    const seen = [k7 - 1, k7, k7 + 1].some((k) => dirs[k]);
    if (!seen && k7 >= 0 && k7 < n) dirs[k7] = dirs[kA];
  }
  let filled = dirs;
  if (kind === 'swing' && ev?.P) {
    const Pk = Object.fromEntries(Object.entries(ev.P).map(([name, x]) => [name, x?.k]));
    filled = planeFill(dirs, Pk, kA);
  }
  return { t: v.t, dirs: smoothDirs(fillGaps(filled), v.fs >= 100 ? 2 : 1), conf: C.map((c, k) => (good[k] ? c.conf : 0)) };
}

function interpDir(series, tv) {
  const ts = series.t;
  if (tv <= ts[0]) return series.dirs[0];
  if (tv >= ts[ts.length - 1]) return series.dirs[ts.length - 1];
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= tv) lo = m; else hi = m; }
  const u = (tv - ts[lo]) / (ts[hi] - ts[lo] || 1);
  const a = series.dirs[lo], b = series.dirs[hi];
  return a && b ? slerp(a, b, u) : a || b;
}

/** Point on the shaft between the hands (mid-palm), from the fused body. */
export function handsPoint(f, S) {
  const w = [(f[S.leadWr][0] + f[S.trailWr][0]) / 2, (f[S.leadWr][1] + f[S.trailWr][1]) / 2, (f[S.leadWr][2] + f[S.trailWr][2]) / 2];
  const ix = f[S.leadIndex] && f[S.trailIndex]
    ? [(f[S.leadIndex][0] + f[S.trailIndex][0]) / 2, (f[S.leadIndex][1] + f[S.trailIndex][1]) / 2, (f[S.leadIndex][2] + f[S.trailIndex][2]) / 2]
    : w;
  return [(w[0] + ix[0]) / 2, (w[1] + ix[1]) / 2, (w[2] + ix[2]) / 2];
}

const H0 = (fused, S) => (k) => handsPoint(fused.frames[k], S);

function rotAbout(v, ax, th) {
  const c = Math.cos(th), s = Math.sin(th), d = dot(ax, v), x = cross(ax, v);
  return [v[0] * c + x[0] * s + ax[0] * d * (1 - c), v[1] * c + x[1] * s + ax[1] * d * (1 - c), v[2] * c + x[2] * s + ax[2] * d * (1 - c)];
}

/** Turn the shaft around impact so the head passes through the address ball spot (see displayClub3D). */
export function anchorImpact(out, P, kA, hands, butOff, L) {
  const n = out.length;
  const k7 = P.P7?.k;
  if (!isNum(k7) || k7 <= kA || k7 >= n || !out[k7]) return;
  const ball = out[kA].head;
  const kL = isNum(P.P6?.k) && P.P6.k < k7 && P.P6.k > kA ? P.P6.k : Math.max(kA + 1, k7 - 3);
  const kR = isNum(P.P8?.k) && P.P8.k > k7 ? Math.min(n - 1, P.P8.k) : Math.min(n - 1, k7 + 3);
  // the turn that takes the impact shaft onto the line from the grip through the ball (twice: the grip
  // sits on the shaft, so it moves a little with it)
  let s = out[k7].axis, ax = null, th = 0;
  const H = hands(k7);
  for (let it = 0; it < 2; it++) {
    const grip = add(H, s, butOff);
    const want = norm(add(grip, ball, -1));
    const a = Math.acos(Math.max(-1, Math.min(1, dot(out[k7].axis, want))));
    if (a < 1e-4) return;
    ax = norm(cross(out[k7].axis, want)); th = a;
    s = want;
  }
  if (th > 0.7) return; // more than ~40°: the impact frame itself is wrong, leave it to the measured track
  // what is left is length: the 3D hands at impact (blurred in the video) can sit a few centimetres too
  // near or too far for the club to reach. Slide the club through the hands by that much, at most 8 cm.
  const g7 = add(H, s, butOff);
  const gap = Math.max(-0.08, Math.min(0.08, len3(add(ball, g7, -1)) - L));
  const ease = (u) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };
  for (let k = kL + 1; k < kR; k++) {
    if (!out[k]) continue;
    const w = k <= k7 ? ease((k - kL) / (k7 - kL || 1)) : ease((kR - k) / (kR - k7 || 1));
    if (w <= 0) continue;
    const axis = norm(rotAbout(out[k].axis, ax, th * w));
    const grip = add(hands(k), axis, butOff - gap * w);
    out[k] = { ...out[k], axis, grip, head: add(grip, axis, -L) };
  }
}

/**
 * The display club on the fused timeline. solved: where the middle of the clubhead is in 3D (clubdirs.js), when it was found.
 * Each frame: { grip (butt end), head (heel of the hosel), axis (unit, head → grip), toe and face (unit,
 * perpendicular to the axis: where the toe and the clubface point), conf, approx }.
 */
export function displayClub3D({ fused, V, hand, kind, clubKey, club3, P, phases, solved = null }) {
  if (!fused) return null;
  const S = sides(hand);
  const spec = clubSpec(clubKey, kind);
  const n = fused.t.length;
  let dirs, conf, approx;
  if (solved) { dirs = solved.d.map((d) => scl(d, -1)); conf = solved.conf; approx = !(V.fo && V.dtl); }
  if (!dirs && club3 && club3.some(Boolean)) {
    let raw = club3.map(c => {
      if (!c?.grip || !c.head || !(c.conf >= .15)) return null;
      const axis = add(c.grip, c.head, -1);
      return axis.every(Number.isFinite) && len3(axis) > 1e-6 ? norm(axis) : null;
    });
    const observed = raw.map(Boolean);
    if (raw.filter(Boolean).length >= 3) {
      if (kind === 'swing' && P) {
        const kA0 = P.P1?.k ?? 0;
        raw = planeFill(raw, Object.fromEntries(Object.entries(P).map(([name, x]) => [name, x?.k])), kA0);
      }
      dirs = smoothDirs(fillGaps(raw), 1);
      conf = club3.map((c,k) => observed[k] ? c.conf : 0);
      approx = false;
    }
  }
  if (!dirs) {
    const src = (kind === 'swing' ? [V.dtl, V.fo] : [V.fo, V.dtl]).find((v) => v && v.club);
    if (!src) return null;
    const series = viewShaftDirs(src, kind);
    if (!series) return null;
    const map = fused.base === src.view ? (t) => t : src.tmap || ((t) => t);
    dirs = fused.t.map((t) => interpDir(series, map(t)));
    conf = fused.t.map((t) => {
      const tv = map(t), ts = series.t;
      let lo = 0, hi = ts.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= tv) lo = m; else hi = m; }
      return Math.min(series.conf[lo] ?? 0, series.conf[hi] ?? 0);
    });
    approx = true;
  }

  // address frame on the fused timeline
  const kA = kind === 'swing' ? (P?.P1?.k ?? 0) : (phases?.address?.k ?? 0);
  // fit the club length to the body model's scale: the sole rests on the ground at address
  const fA = fused.frames[kA], sA = dirs[kA];
  let L = spec.len;
  const butOff = 0.09, hc = HEAD_CENTRE[spec.type], reach = (l) => Math.hypot(l - hc[1], hc[0], hc[2]);
  if (solved) L = spec.len * Math.max(0.94, Math.min(1.06, (solved.Lm + (solved.held || 0)) / reach(spec.len))); // (all of it: it is held a little below its top)
  else if (fA && sA && sA[2] > 0.3) {
    const H = handsPoint(fA, S);
    const buttZ = H[2] + sA[2] * butOff;
    const fit = (buttZ - 0.012) / sA[2];
    if (isNum(fit)) L = Math.max(spec.len * 0.85, Math.min(spec.len * 1.15, fit));
  }

  const out = new Array(n).fill(null);
  for (let k = 0; k < n; k++) {
    const s = dirs[k];
    if (!s) continue;
    // the head where it was found, the top of the grip a club's length from it
    if (solved) { const c = solved.head[k]; out[k] = { grip: add(c, s, reach(L)), head: add(c, s, reach(L) - L), axis: s, conf: conf[k] ?? 0, approx, len: L }; continue; }
    const H = handsPoint(fused.frames[k], S);
    const grip = add(H, s, butOff);
    const head = add(grip, s, -L);
    out[k] = { grip, head, axis: s, conf: conf[k] ?? 0, approx, len: L };
  }

  // ---- impact: the clubhead returns to the ball ----
  // The display club is the 3D hands plus a direction. Small errors in either (a shaft that looks short in a
  // blurred impact frame reads as pointing out of the picture) leave the head short of or past the ball,
  // which looks out of step with the video. The ball is where the head sat at address, so the shaft is
  // turned just enough around impact for the head to meet it, fading back to the measured direction by P6
  // and P8.
  if (!solved && kind === 'swing' && P && out[kA]) anchorImpact(out, P, kA, H0(fused, S), butOff, L);

  // ---- clubface orientation ----
  // Reference: at address the toe (taken perpendicular to the shaft) points along the normal of the
  // address shaft plane and the face looks down the target line. Through the swing the face turns about
  // the shaft: toe up near P2, P6 and P8, square again at impact. The face cannot be seen in the video,
  // so this is a model of a square face, not a measurement.
  const s0 = out[kA]?.axis || [0, -0.47, 0.88];
  const m = norm(cross([1, 0, 0], s0)); // address shaft-plane normal (points back and down)
  const refToe = scl(m, -1);
  const frameAt = (k, s = out[k].axis) => {
    let r1 = add(refToe, s, -dot(refToe, s));
    if (len3(r1) < 0.15) r1 = add([0, 0, 1], s, -s[2]);
    r1 = norm(r1);
    const r2 = cross(s, r1);
    return { r1, r2 };
  };
  const upAngle = (k) => { const { r1, r2 } = frameAt(k); return Math.atan2(r2[2], r1[2]); };
  const keys = [];
  if (kind === 'swing' && P) {
    const pk = (name) => (isNum(P[name]?.k) && out[P[name].k] ? P[name].k : null);
    const push = (k, phi) => { if (isNum(k)) keys.push([k, phi]); };
    push(pk('P1'), 0);
    if (pk('P2') !== null) push(pk('P2'), 0.75 * upAngle(pk('P2')));
    if (pk('P6') !== null) push(pk('P6'), 0.7 * upAngle(pk('P6')));
    push(pk('P7'), 0);
    if (pk('P8') !== null) push(pk('P8'), 0.75 * upAngle(pk('P8')));
  }
  keys.sort((a, b) => a[0] - b[0]);
  // unwrap so neighbouring keys differ by less than pi
  for (let i = 1; i < keys.length; i++) {
    while (keys[i][1] - keys[i - 1][1] > Math.PI) keys[i][1] -= 2 * Math.PI;
    while (keys[i][1] - keys[i - 1][1] < -Math.PI) keys[i][1] += 2 * Math.PI;
  }
  const phiAt = (k) => {
    if (!keys.length) return 0;
    if (k <= keys[0][0]) return keys[0][1];
    if (k >= keys[keys.length - 1][0]) return keys[keys.length - 1][1];
    for (let i = 1; i < keys.length; i++) {
      if (k <= keys[i][0]) {
        const [ka, pa] = keys[i - 1], [kb, pb] = keys[i];
        const u = (k - ka) / (kb - ka || 1);
        const e = u * u * (3 - 2 * u);
        return pa + (pb - pa) * e;
      }
    }
    return 0;
  };
  for (let k = 0; k < n; k++) {
    if (!out[k]) continue;
    const phi = phiAt(k), turned = (s) => { const { r1, r2 } = frameAt(k, s), toe = norm(add(scl(r1, Math.cos(phi)), r2, Math.sin(phi))); return { toe, face: cross(toe, s) }; };
    let q = turned(out[k].axis);
    if (solved) {
      // the shaft meets the head at its heel, not its middle: turned so that it is the middle that sits where the head was found
      const g = out[k].grip, c = solved.head[k], d = norm(add(c, g, -1)), R = reach(L); let s = out[k].axis;
      for (let it = 0; it < 3; it++) { s = norm(add(add(scl(q.toe, hc[0]), q.face, hc[2]), d, -R)); q = turned(s); }
      out[k].axis = s; out[k].head = add(add(add(c, q.toe, -hc[0]), s, -hc[1]), q.face, -hc[2]); out[k].grip = add(out[k].head, s, L);
    }
    Object.assign(out[k], q);
  }
  return out;
}
