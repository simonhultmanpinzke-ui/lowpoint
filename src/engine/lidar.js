// True distances from an iPhone's LiDAR, for the golfer in three dimensions.
//
// One camera sees across and up, and how far from the lens a joint is has to be worked out from how lines narrow (body3d.js). The Pro
// iPhones measure it: some hundreds of laser dots a picture, up to five metres away, filled in to a map of distances by the phone. That is
// too coarse for the club and too slow for the downswing, but where the golfer hardly moves, at address, at the top and in the finish, it
// says how far the chest, the hips and the limbs are to a centimetre or two. What is measured is the skin and the clothes on the near side; the joints lie
// inside, and the far ones behind. So a small network reads the distances at some fifty places on the body, next to the golfer as solved
// without them, and says where the joints are. It learnt that from rendered golfers of many builds whose joints are known, seen through a
// made-up LiDAR as coarse and as unsure as the real one. Between the moments it was asked at, the correction goes over from one to the next.
import { LIDAR_NET } from './lidarnet.js';
import { LM } from './landmarks.js';

const med = (v) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/** What is straight up in the camera's own axes (x right, y up, z toward the golfer's back: as ARKit has them) -> that camera's level axes: right, away, up. */
export function levelAxes(up) { const u = unit(up), f = [0, 0, -1], k = dot(f, u), away = unit(f.map((x, i) => x - k * u[i])); return { right: cross(away, u), away, up: u }; }

const MID = [[LM.lsh, LM.lel], [LM.rsh, LM.rel], [LM.lel, LM.lwr], [LM.rel, LM.rwr], [LM.lhip, LM.lknee], [LM.rhip, LM.rknee], [LM.lknee, LM.lank], [LM.rknee, LM.rank]];
const ON = [LM.nose ?? 0, LM.lsh, LM.rsh, LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lhip, LM.rhip, LM.lknee, LM.rknee, LM.lank, LM.rank, LM.ltoe, LM.rtoe];
const UP = [-0.05, 0.2, 0.45, 0.7, 0.95, 1.1], ACROSS = [-0.11, -0.055, 0, 0.055, 0.11];
export const SPOTS = ON.length + MID.length + UP.length * ACROSS.length;

/**
 * The distances at the places that are looked at.
 * @param D { w, h, at(x, y): metres along the lens axis at that place of the map, 0 or NaN where it is unknown }: the map, upright as the video
 * @param cam { f: [fx, fy], c: [cx, cy] in pixels of the video, W, H, axes: levelAxes() }
 * @param f [33][x, y]: the dots in the video's pixels, H: the golfer's height in metres
 * @returns { p: [SPOTS][right, away, up] from the phone in metres or null, mid: the middle of the near side of the trunk } or null where the trunk is not seen
 */
export function spotsOf(D, cam, f, H) {
  const sx = D.w / cam.W, sy = D.h / cam.H, { right, away, up } = cam.axes, in3 = (x, y, z) => { const q = [((x - cam.c[0]) / cam.f[0]) * z, (-(y - cam.c[1]) / cam.f[1]) * z, -z]; return [dot(q, right), dot(q, away), dot(q, up)]; };
  const read = (x, y, r, q) => { // the near side of what lies within r pixels of the map: a limb before the trees, not the trees
    const u = x * sx, v = y * sy, a = []; if (!(u > -1 && v > -1 && u < D.w + 1 && v < D.h + 1)) return NaN;
    for (let j = Math.max(0, Math.round(v - r)); j <= Math.min(D.h - 1, Math.round(v + r)); j++) for (let i = Math.max(0, Math.round(u - r)); i <= Math.min(D.w - 1, Math.round(u + r)); i++) { const z = D.at(i, j); if (z > 0.3 && z < 8) a.push(z); }
    if (a.length < 2) return NaN; a.sort((p, s) => p - s); return a[Math.floor((a.length - 1) * q)];
  };
  const half = (a, b, k = 0.5) => [f[a][0] + (f[b][0] - f[a][0]) * k, f[a][1] + (f[b][1] - f[a][1]) * k]; if (![11, 12, 23, 24].every((j) => f?.[j])) return null;
  const S = half(11, 12), P = half(23, 24), on = (k) => [P[0] + (S[0] - P[0]) * k, P[1] + (S[1] - P[1]) * k], z0 = med([0.3, 0.5, 0.7].map((k) => read(...on(k), 2, 0.5))); if (!(z0 > 0.8)) return null;
  const m = cam.f[0] / z0, r = Math.max(1, 0.012 * H * m * sx), near = (x, y) => { const z = read(x, y, r, 0.35); return Math.abs(z - z0) < 0.75 ? in3(x, y, z) : null; };
  const p = []; for (const j of ON) p.push(f[j] ? near(f[j][0], f[j][1]) : null); for (const [a, b] of MID) p.push(f[a] && f[b] ? near(...half(a, b)) : null);
  const T = []; for (const u of UP) for (const a of ACROSS) { const c = on(u), q = near(c[0] + a * H * m, c[1]); T.push(q); p.push(q); }
  const ok = T.filter(Boolean); if (ok.length < 8) return null; return { p, seen: p.slice(0, ON.length + MID.length).filter(Boolean).length / (ON.length + MID.length), mid: [0, 1, 2].map((c) => med(ok.map((q) => q[c]))) };
}

/** The golf frame's two level axes as the phone at `round` (radians, fitCamera in onpicture.js) sees them: golf -> [right, away, up] */
export const toPhone = (view, round) => { const c = Math.cos(round), s = Math.sin(round); return view === 'fo' ? (p) => [p[0] * c + p[1] * s, p[0] * s - p[1] * c, p[2]] : (p) => [p[1] * c - p[0] * s, p[1] * s + p[0] * c, p[2]]; };

/** the golfer as solved, as the network reads it: the joints of both sides and the middle between the ears */
export const BODY = [LM.lsh, LM.rsh, LM.lel, LM.rel, LM.lwr, LM.rwr, LM.lhip, LM.rhip, LM.lknee, LM.rknee, LM.lank, LM.rank, LM.ltoe, LM.rtoe];
/** and what it says, in this order */
export const SAYS = ['lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'ltoe', 'rtoe', 'neck', 'head', 'ears'];

/**
 * What the network reads at one moment: where the spots are from the middle of the trunk, and the golfer as solved without the LiDAR, in the golfer's heights.
 * @param S spotsOf(), F [33][x, y, z]: the solved golfer in the golf frame, turned: toPhone()
 */
export function readingOf(S, F, H, turned) {
  const J = BODY.map((j) => turned(F[j])); J.push(turned([0, 1, 2].map((c) => (F[LM.lear][c] + F[LM.rear][c]) / 2)));
  const x = new Float32Array(SPOTS * 4 + J.length * 3), o = SPOTS * 4, h = [0, 1, 2].map((c) => (J[6][c] + J[7][c]) / 2);
  S.p.forEach((q, i) => { if (q) x.set([(4 * (q[0] - S.mid[0])) / H, (8 * (q[1] - S.mid[1])) / H, (4 * (q[2] - S.mid[2])) / H, 1], 4 * i); });
  J.forEach((q, j) => x.set([(4 * (q[0] - h[0])) / H, (4 * (q[1] - h[1])) / H, (4 * (q[2] - h[2])) / H], o + 3 * j)); return x;
}

// ---------- the network ----------

const cache = {};
function nets(view) {
  if (cache[view] || !LIDAR_NET[view]) return cache[view] || null;
  const un = (m) => { const bin = typeof atob === 'function' ? atob(m.d) : Buffer.from(m.d, 'base64').toString('binary'), [r, c] = m.s, W = new Float32Array(r * c); for (let i = 0; i < r * c; i++) W[i] = (((bin.charCodeAt(i) + 128) & 255) - 128) * m.k[i % c]; return { r, c, W }; };
  return (cache[view] = LIDAR_NET[view].map((N) => ({ ...N, A: un(N.A), B: un(N.B), C: un(N.C) })));
}
const layer = (x, M, bias, leak) => { const { r, c, W } = M, y = Float32Array.from(bias); for (let i = 0; i < r; i++) { const v = x[i]; if (v) for (let j = 0, o = i * c; j < c; j++) y[j] += v * W[o + j]; } if (leak) for (let j = 0; j < c; j++) if (y[j] < 0) y[j] *= 0.01; return y; };
/** the joints (SAYS) from the middle of the trunk's near side, in heights, as readingOf() had them turned */
function says(view, x) {
  const NN = nets(view), n = SAYS.length * 3, o = SPOTS * 4, y = new Float32Array(n);
  // it says how far each joint is from where the golfer solved without the LiDAR has it, from that golfer's hips
  const from = (j) => (j < 14 ? [0, 1, 2].map((c) => x[o + 3 * j + c] / 4) : j === 14 ? [0, 1, 2].map((c) => (x[o + c] + x[o + 3 + c]) / 8) : [0, 1, 2].map((c) => x[o + 42 + c] / 4));
  for (const N of NN) { const z = x.map((v, i) => (v - (i < o ? 0 : N.xm[i - o])) / N.xs[i]), q = layer(layer(layer(z, N.A, N.a, true), N.B, N.b, true), N.C, N.c, false); for (let i = 0; i < n; i++) y[i] += (q[i] * N.sd[i] + N.mu[i]) / NN.length; }
  return SAYS.map((_, j) => from(j).map((v, c) => v + y[3 * j + c]));
}

// ---------- over the swing ----------

const OTHER = Array.from({ length: 33 }, (_, j) => { const P = [[1, 4], [2, 5], [3, 6]].find((p) => p.includes(j)); return P ? P[0] + P[1] - j : j < 7 ? j : j % 2 ? j + 1 : j - 1; }); // the same joint on the other side

/** how fast a joint may go, metres a second, for the distances still to be of where it is: at twice this they count a fifth */
const STILL = 0.55;

/**
 * Where the LiDAR has the golfer, at the moments it can be asked.
 * @param take { f: [fx, fy], c: [cx, cy], W, H: of the video, up: straight up in the camera's axes, frames: [{ t: on the film's clock, map() -> { w, h, at(x, y) } | null, or a promise of it }] }
 * @param v a view as in analysis.js, F: the golfer solved from that view alone [k][33], in the golf frame
 * @returns [{ t, k, w, J: [SAYS][3] }] in the golf frame, or null where there is nothing to go by
 */
export async function lidarBody(take, v, F, { heightM = 1.78, hand = 'right', fit = fits } = {}) {
  if (!take?.frames?.length || !nets(v.view) || !v.lift || !F) return null;
  const tr = v.tr, t0 = tr.fileTimes?.[0] ?? 0, n = v.t.length, lm = tr.raw?.lm || tr.lm, q = tr.W / take.W, c = take.c.map((x) => x * q);
  // a left-handed golfer is read as a right-handed one in a mirror: the picture, the distances and which side is which
  const left = hand === 'left', round = left ? -v.lift.phone.round : v.lift.phone.round, sides = (f) => (left ? f.map((_, j) => f[OTHER[j]]) : f), lmAt = (k) => (left ? sides(lm[k]).map((p) => p && [tr.W - p[0], p[1]]) : lm[k]), mirrored = (D) => (left ? { w: D.w, h: D.h, at: (x, y) => D.at(D.w - 1 - x, y) } : D), body = (k) => sides(F[k]);
  const cam = { f: take.f.map((x) => x * q), c: left ? [tr.W - c[0], c[1]] : c, W: tr.W, H: tr.H, axes: levelAxes(left ? [-take.up[0], take.up[1], take.up[2]] : take.up) }, turned = toPhone(v.view, round);
  const C = [LM.lsh, LM.rsh, LM.lhip, LM.rhip, LM.lel, LM.rel], fs = v.fs || 60, d = Math.max(1, Math.round(0.025 * fs)), speed = (k) => { const a = F[Math.max(0, k - d)], b = F[Math.min(n - 1, k + d)], s = C.map((j) => Math.hypot(b[j][0] - a[j][0], b[j][1] - a[j][1], b[j][2] - a[j][2]) / ((Math.min(n - 1, k + d) - Math.max(0, k - d)) / fs)); return Math.max(...s); };
  const got = []; let i = 0, last = -1; // (the view counts its time from impact, the take from when it began: both have the first frame that is looked at)
  for (const f of take.frames) {
    const t = f.t - t0 + v.t[0]; if (t < v.t[0] - 0.5 / fs || t > v.t[n - 1] + 0.5 / fs) continue; while (i < n - 1 && Math.abs(v.t[i + 1] - t) <= Math.abs(v.t[i] - t)) i++; if (i === last || !lm[i]) continue; last = i;
    const w = 1 / (1 + (speed(i) / STILL) ** 2); if (w < 0.04) continue; const D = await f.map(); if (!D) continue;
    const S = spotsOf(mirrored(D), cam, lmAt(i), heightM); if (!S) continue; const J = says(v.view, readingOf(S, body(i), heightM, turned));
    got.push({ t, k: i, w, seen: S.seen, J: J.map((p) => [p[0] * heightM + S.mid[0], p[1] * heightM + S.mid[1], p[2] * heightM + S.mid[2]]) });
  }
  if (!got.length) return null; const G = ontoGolf(got, v, body, round); return fit(G.off, G.seen) ? G : null;
}

/**
 * Is it this golfer the distances are of? A map that lies turned or moved on the picture, or a golfer at the end of its reach, would put the joints wrong: then it is left out.
 * (Measured on 18 rendered swings as they are: off 2 to 4.3 cm, 70 to 100 % seen; with the map put on its head or left for right: 4.7 to 7.5 cm, 43 to 87 % seen)
 */
export const fits = (off, seen) => off < 0.12 && seen >= 0.5 && (off < 0.045 || seen >= 0.9);

/** From the phone's level axes to the golf frame: turned and moved so that the golfer at address stands where the one solved without the LiDAR does, which knows where the golfer aims as well as the LiDAR. */
function ontoGolf(got, v, body, r) {
  const tA = v.t[v.addrK || 0], near = got.filter((g) => Math.abs(g.t - tA) < 0.35), use = near.length ? near : got, B = BODY, turned = toPhone(v.view, r);
  let cs = 0, sn = 0, W = 0; const a = [0, 0, 0], b = [0, 0, 0]; for (const g of use) B.forEach((j, i) => { const p = turned(body(g.k)[j]), q = g.J[i]; W += g.w; for (let c = 0; c < 3; c++) { a[c] += g.w * q[c]; b[c] += g.w * p[c]; } });
  for (let c = 0; c < 3; c++) { a[c] /= W; b[c] /= W; }
  for (const g of use) B.forEach((j, i) => { const p = turned(body(g.k)[j]), q = g.J[i], [x, y, X, Y] = [q[0] - a[0], q[1] - a[1], p[0] - b[0], p[1] - b[1]]; cs += g.w * (x * X + y * Y); sn += g.w * (x * Y - y * X); });
  const l = Math.hypot(cs, sn) || 1, c = cs / l, s = sn / l, cr = Math.cos(r), sr = Math.sin(r);
  const back = v.view === 'fo' ? (p) => [p[0] * cr + p[1] * sr, p[0] * sr - p[1] * cr, p[2]] : (p) => [-p[0] * sr + p[1] * cr, p[0] * cr + p[1] * sr, p[2]];
  const golf = (p) => { const x = p[0] - a[0], y = p[1] - a[1]; return back([x * c - y * s + b[0], x * s + y * c + b[1], p[2] - a[2] + b[2]]); }, out = got.map((g) => ({ ...g, J: g.J.map(golf) })); out.phone = golf([0, 0, 0]); // (the phone is where its axes start)
  // how far its joints are from the golfer solved without it, half of them nearer: some 3 cm where the map lies on the picture as it should
  out.off = med(out.map((g) => med(B.map((j, i) => Math.hypot(...g.J[i].map((x, c) => x - body(g.k)[j][c])))))); out.seen = med(out.map((g) => g.seen)); return out;
}

/**
 * How far each joint is to be moved in every frame for the golfer to be as far from the phone as the LiDAR had it: nearer or further along the line of sight only,
 * for across and up the picture is surer than any distance. All the way where the golfer was still, and less and less away from there: the downswing is left as it was solved.
 * @param G lidarBody(), at(k, j): where the golfer as solved has joint SAYS[j] in frame k  @returns [k][SAYS][3] in metres
 */
export function lidarMoves(G, at, n, smooth) {
  const out = Array.from({ length: n }, () => SAYS.map(() => [0, 0, 0])), w = new Float64Array(n); G.forEach((g) => { w[g.k] = g.w; });
  SAYS.forEach((_, j) => { for (let c = 0; c < 3; c++) { const y = new Float64Array(n); G.forEach((g) => { y[g.k] = g.J[j][c] - at(g.k, j)[c]; }); const s = smooth(y, w); for (let k = 0; k < n; k++) out[k][j][c] = s[k]; }
    for (let k = 0; k < n; k++) { const u = unit(at(k, j).map((x, c) => x - G.phone[c])), m = dot(out[k][j], u); out[k][j] = u.map((x) => x * m); } }); return out;
}
