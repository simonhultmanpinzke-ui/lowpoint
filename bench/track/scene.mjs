// The tracking scoreboard's ground truth: the motion-capture swing (assets/demo-swing.json, CMU subject 64,
// with its club), filmed by a face-on or down-the-line phone camera at a chosen frame rate, and drawn as grey
// video frames the club tracker can read. Everything is known exactly, so every dot can be scored.
import { readFileSync } from 'node:fs';

export const W = 480, H = 640;

/** A small seeded random source: rnd() uniform in [0, 1), gauss() standard normal. */
export function rng(seed) {
  let s = (seed * 2654435761) % 2147483647 || 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  return { rnd, gauss };
}

let mocap = null;
/** frames of { lm[33] (x toward the target, y toward the ball, z up, metres), butt, head } at 120 fps */
export function loadMocap() {
  if (mocap) return mocap;
  const D = JSON.parse(readFileSync(new URL('../../assets/demo-swing.json', import.meta.url)));
  const bin = Buffer.from(D.data, 'base64');
  const q = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
  const v3 = (o) => [q[o] * D.scale, q[o + 1] * D.scale, q[o + 2] * D.scale];
  const frames = [];
  for (let k = 0; k < D.frames; k++) {
    const o = k * D.stride, lm = [];
    for (let j = 0; j < 33; j++) lm.push(v3(o + j * 3));
    frames.push({ lm, butt: v3(o + 99), head: v3(o + 102) });
  }
  mocap = { fps: D.fps, P: D.P, frames, len: D.len };
  return mocap;
}

const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const UPPER = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

/** the swing at time t (s), optionally with the upper body (and club) turned further by `extra` of its own turn */
function poseAt(M, t, extra) {
  const x = Math.max(0, Math.min(M.frames.length - 1.001, t * M.fps)), k = Math.floor(x), u = x - k;
  const A = M.frames[k], B = M.frames[k + 1];
  const f = { lm: A.lm.map((p, j) => lerp3(p, B.lm[j], u)), butt: lerp3(A.butt, B.butt, u), head: lerp3(A.head, B.head, u) };
  if (!extra) return f;
  const turn = (g) => Math.atan2(g.lm[11][1] - g.lm[12][1], g.lm[11][0] - g.lm[12][0]);
  const a = (turn(f) - turn(M.frames[M.P.P1])) * extra, c = Math.cos(a), s = Math.sin(a);
  const m = [(f.lm[11][0] + f.lm[12][0]) / 2, (f.lm[11][1] + f.lm[12][1]) / 2];
  const rot = (p) => [m[0] + (p[0] - m[0]) * c - (p[1] - m[1]) * s, m[1] + (p[0] - m[0]) * s + (p[1] - m[1]) * c, p[2]];
  return { lm: f.lm.map((p, j) => (UPPER.includes(j) ? rot(p) : p)), butt: rot(f.butt), head: rot(f.head) };
}

/** a phone on a tripod: face on from the ball side, or down the line from behind the hands */
export function camera(view) {
  if (view === 'fo') {
    const C = { y: 4.1, z: 1.05, f: 800, cx: W / 2, cy: H * 0.55 };
    return { view, depth: (p) => C.y - p[1], px: (p) => { const d = C.y - p[1]; return [C.cx + C.f * p[0] / d, C.cy - C.f * (p[2] - C.z) / d]; }, pxPerM: C.f / C.y };
  }
  const C = { x: -4.4, yc: 0.32, z: 1.05, f: 860, cx: W * 0.5, cy: H * 0.55 };
  return { view, depth: (p) => p[0] - C.x, px: (p) => { const d = p[0] - C.x; return [C.cx + C.f * (p[1] - C.yc) / d, C.cy - C.f * (p[2] - C.z) / d]; }, pxPerM: C.f / -C.x };
}

/**
 * The swing as one camera films it: per frame the truth in pixels (33 landmarks, grip end, clubhead) and the
 * 3D pose, plus the positions P1..P10 as frame numbers. fs: frames a second.
 */
export function filmed(view, fs, { extra = 0 } = {}) {
  const M = loadMocap(), cam = camera(view);
  const T = (M.frames.length - 1) / M.fps, n = Math.floor(T * fs) + 1;
  const frames = [];
  for (let k = 0; k < n; k++) {
    const f = poseAt(M, k / fs, extra);
    frames.push({ t: k / fs, p3: f, lm: f.lm.map((p) => cam.px(p)), butt: cam.px(f.butt), head: cam.px(f.head) });
  }
  const P = Object.fromEntries(Object.entries(M.P).map(([k, v]) => [k, Math.min(n - 1, Math.round((v / M.fps) * fs))]));
  return { view, fs, n, cam, frames, P, poseAt: (t) => poseAt(M, t, extra) };
}

// ---------- drawing ----------

function capsule(g, ax, ay, bx, by, r, v, a = 1) {
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + r + 1));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r - 1)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + r + 1));
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
    const ex = ax + dx * t - x, ey = ay + dy * t - y, d = Math.sqrt(ex * ex + ey * ey);
    const cov = Math.max(0, Math.min(1, r + 0.5 - d)) * a;
    if (cov > 0) g[y * W + x] += (v - g[y * W + x]) * cov;
  }
}
function quad(g, P, v) { // convex polygon fill
  const ys = P.map((p) => p[1]), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const xs = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    if (xs.length < 2) continue;
    const xa = Math.max(0, Math.ceil(Math.min(...xs))), xb = Math.min(W - 1, Math.floor(Math.max(...xs)));
    for (let x = xa; x <= xb; x++) g[y * W + x] = v;
  }
}

/** the background: sky, a tree line, grass, a pole and a net edge (lines the tracker must not take for the shaft) */
export function backdrop(seed) {
  const { rnd, gauss } = rng(seed + 991);
  const g = new Float32Array(W * H), hz = Math.round(H * (0.36 + 0.06 * rnd()));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (y < hz) g[i] = 222 - 18 * (y / hz);
    else g[i] = 92 + 5 * Math.sin(x * 0.013 + y * 0.004) + 6 * Math.sin(x * 0.021 - y * 0.017 + 1.3) + 6 * gauss();
  }
  for (let x = 0; x < W; x++) { const top = hz - 30 - 22 * Math.abs(Math.sin(x * 0.031 + rnd() * 0.02)); for (let y = Math.max(0, Math.round(top)); y < hz; y++) g[y * W + x] = 58 + 8 * Math.sin(x * 0.4); }
  const px = W * (0.8 + 0.12 * rnd());
  capsule(g, px, 0, px, hz + 40, 1.6, 52);                         // a pole
  capsule(g, 0, H * 0.18, W, H * (0.1 + 0.1 * rnd()), 1, 150);     // a net's edge across the sky
  return g;
}

/** one video frame: the backdrop, the golfer (far parts first) and the club with the blur of a 1/250 s shutter */
export function render(film, k, plate, seed, { shutter = 1 / 250 } = {}) {
  const { rnd, gauss } = rng(seed * 7919 + k);
  const g = plate.slice(), cam = film.cam, f = film.frames[k], s = cam.pxPerM;
  const L = f.lm, dep = (j) => cam.depth(f.p3.lm[j]);
  const parts = [];
  const limb = (a, b, r, v) => parts.push({ d: (dep(a) + dep(b)) / 2, draw: () => capsule(g, L[a][0], L[a][1], L[b][0], L[b][1], r * s, v) });
  parts.push({ d: (dep(11) + dep(12) + dep(23) + dep(24)) / 4, draw: () => quad(g, [L[11], L[12], L[24], L[23]], 74) });
  limb(23, 25, 0.075, 48); limb(25, 27, 0.06, 48); limb(24, 26, 0.075, 50); limb(26, 28, 0.06, 50);
  limb(11, 13, 0.05, 80); limb(13, 15, 0.04, 150); limb(12, 14, 0.05, 82); limb(14, 16, 0.04, 148);
  limb(11, 12, 0.06, 74); limb(23, 24, 0.08, 60);
  parts.push({ d: dep(0), draw: () => { const hx = (L[7][0] + L[8][0]) / 2, hy = (L[7][1] + L[8][1]) / 2; capsule(g, hx, hy, hx, hy, 0.11 * s, 70); capsule(g, L[0][0], L[0][1], L[0][0], L[0][1], 0.05 * s, 160); } });
  // the club: several instants across the shutter, each faint, so a fast club is a wide soft smear
  const pa = film.poseAt(f.t - shutter / 2), pb = film.poseAt(f.t + shutter / 2);
  const move = Math.hypot(...[0, 1].map((c) => cam.px(pa.head)[c] - cam.px(pb.head)[c]));
  const M = Math.max(3, Math.min(32, Math.ceil(move / 1.5))), sub = [];
  for (let i = 0; i < M; i++) {
    const t = f.t + shutter * ((i + 0.5) / M - 0.5), p = film.poseAt(t);
    sub.push({ b: cam.px(p.butt), h: cam.px(p.head) });
  }
  const cd = (cam.depth(f.p3.butt) + cam.depth(f.p3.head)) / 2;
  parts.push({ d: cd, draw: () => {
    for (const q of sub) {
      capsule(g, q.b[0], q.b[1], q.h[0], q.h[1], 0.007 * s, 150, Math.min(0.9, 2.2 / M));
      capsule(g, q.h[0], q.h[1], q.h[0], q.h[1], 0.03 * s, 35, Math.min(0.9, 2.2 / M));
    }
  } });
  parts.sort((a, b) => b.d - a.d).forEach((p) => p.draw());
  for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, g[i] + 3.5 * gauss()));
  void rnd;
  return g;
}
