// Test footage with exact truth: a skinned person (CC0 MakeHuman mesh) swinging a modelled club, filmed by a phone camera.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { decode, Poser, toG } from './pose.js';
import { buildClub } from '/home/claude/lowpoint/src/ui/clubmodel.js';
import { clubSpec } from '/home/claude/lowpoint/src/engine/club3d.js';
import { genSwing, genCfg } from './tour.js';
import { lambdaFor, whittaker } from '/home/claude/lowpoint/src/engine/smooth.js';

const g3 = (p) => new THREE.Vector3(p[0], p[2], p[1]);
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mid = (a, b) => lerp3(a, b, 0.5);
const DEG = 180 / Math.PI;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export function decodeSwing(d) {
  const bin = atob(d.data), n = bin.length >> 1, q = new Int16Array(n);
  for (let i = 0; i < n; i++) q[i] = ((bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16) >> 16;
  const st = d.stride, sc = d.scale, frames = [];
  const v3 = (o) => [q[o] * sc, q[o + 1] * sc, q[o + 2] * sc];
  for (let k = 0; k < d.frames; k++) {
    const o = k * st, lm = [];
    for (let j = 0; j < 33; j++) lm.push(v3(o + j * 3));
    frames.push({ lm, butt: v3(o + 99), head: v3(o + 102), toe: v3(o + 105), face: v3(o + 108) });
  }
  return { fps: d.fps, P: d.P, len: d.len, frames };
}

const UPPER = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
/** A different golfer's swing from the same capture: hips and chest turned more or less than captured (shares of
 *  their own turn since address), pelvis shifted along the target line and up or down through the downswing. */
export function vary(M, v = {}) {
  const { hip = 0, chest = 0, sway = 0, swayBack = 0, lift = 0, thrust = 0 } = v;
  if (!hip && !chest && !sway && !swayBack && !lift && !thrust) return M;
  const P = M.P, F0 = M.frames[P.P1];
  const yaw = (f, a, b) => Math.atan2(f.lm[a][1] - f.lm[b][1], f.lm[a][0] - f.lm[b][0]);
  const h0 = yaw(F0, 23, 24), c0 = yaw(F0, 11, 12);
  let ph = h0, pc = c0;
  const unw = (a, prev) => { while (a - prev > Math.PI) a -= 2 * Math.PI; while (a - prev < -Math.PI) a += 2 * Math.PI; return a; };
  const frames = M.frames.map((f, k) => {
    const h = (ph = unw(yaw(f, 23, 24), ph)), c = (pc = unw(yaw(f, 11, 12), pc));
    const dh = (h - h0) * hip, dc = (c - c0) * chest;
    const hm = mid(f.lm[23], f.lm[24]);
    // the pelvis's extra shift: back by the top, forward from the top to impact and held
    const w1 = ease((k - P.P1) / (P.P4 - P.P1)) * (1 - ease((k - P.P4) / (P.P7 - P.P4))), w2 = ease((k - P.P4) / (P.P7 - P.P4));
    const d = [-swayBack * w1 + sway * w2, thrust * w2, lift * w2];
    const rot = (p, o, a) => { const cs = Math.cos(a), sn = Math.sin(a); return [o[0] + (p[0] - o[0]) * cs - (p[1] - o[1]) * sn, o[1] + (p[0] - o[0]) * sn + (p[1] - o[1]) * cs, p[2]]; };
    const lm = f.lm.map((p, j) => {
      if (UPPER.has(j) && j <= 10) return add(p, d); // the head keeps looking at the ball
      if (UPPER.has(j)) return add(rot(p, hm, dc), d);
      if (j === 23 || j === 24) return add(rot(p, hm, dh), d);
      if (j === 25 || j === 26) return add(rot(p, hm, dh * 0.4), d, 0.5);
      return p;
    });
    const R = (p) => add(rot(p, hm, dc), d), Rv = (u) => rot(u, [0, 0, 0], dc);
    return { lm, butt: R(f.butt), head: R(f.head), toe: Rv(f.toe), face: Rv(f.face) };
  });
  return { ...M, frames };
}

/** The captured swing by a steadier golfer, for the sample in the app: the hips stay between the feet going back, the lead arm stays longer. */
function tidy(M, { hips = 0.11, arm = 0.55 } = {}) {
  const P = M.P, L = (a) => Math.hypot(...a);
  const frames = M.frames.map((f, k) => {
    const back = ease((k - P.P1) / (P.P4 - 12 - P.P1)), down = ease((k - P.P4 + 4) / (P.P7 - P.P4 - 2)), w = back * (1 - down), dx = [hips * w, 0, 0];
    const s = f.lm[11], el = f.lm[13], wr = f.lm[15], a = L(sub(el, s)), b = L(sub(wr, el)), v = sub(wr, s), r = L(v), c = (r * r - a * a - b * b) / (2 * a * b), th = Math.acos(Math.max(-1, Math.min(1, c))) * (1 - arm * w);
    const dh = v.map((q) => (q / r) * (Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(th)) - r));
    const lm = f.lm.map((p, j) => (j >= 15 && j <= 22 ? add(p, dh) : j === 13 || j === 14 ? add(p, dh, 0.5) : j === 23 || j === 24 ? add(p, dx) : j === 25 || j === 26 ? add(p, dx, 0.5) : p));
    return { ...f, lm, butt: add(f.butt, dh), head: add(f.head, dh) };
  });
  return { ...M, frames: settle(frames, P), curved: true };
}
/** The capture's club slides along the ground through the ball while the hands press forward. A golfer's clubhead waits behind the ball until the
 *  hands take it away: held at its address place up to the frame where the captured head comes back past it, then let into the captured path. */
function settle(F, P, len = 22) {
  const a = F[P.P1].head, d = (k) => (F[k].head[0] - a[0]) * Math.sign(F[P.P2].head[0] - a[0]); let k0 = P.P2; while (k0 > P.P1 && d(k0) > 0) k0--;
  return F.map((f, k) => {
    const w = ease((k - k0) / len); if (w >= 1) return f;
    const H = mid(f.lm[15], f.lm[16]), v = sub(f.head, H), T = add(a, sub(f.head, a), w), t = sub(T, H), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...norm(v)), new THREE.Vector3(...norm(t))), tu = (u) => new THREE.Vector3(...u).applyQuaternion(q).toArray();
    // the hands give the few millimetres that the club, being stiff, does not
    const s = Math.hypot(...t) - Math.hypot(...v), g = norm(t).map((x) => x * s), H1 = add(H, g);
    return { ...f, lm: f.lm.map((p, j) => (j >= 15 && j <= 22 ? add(p, g) : j === 13 || j === 14 ? add(p, g, 0.5) : p)), butt: add(H1, tu(sub(f.butt, H))), head: add(H1, tu(v)), toe: tu(f.toe), face: tu(f.face) };
  });
}

export function poseAt(M, x) {
  const F = M.frames, n = F.length, k = Math.max(0, Math.min(n - 1, Math.floor(x))), k1 = Math.min(n - 1, k + 1), u = Math.max(0, Math.min(1, x - k));
  const A = F[k], B = F[k1], Z = F[Math.max(0, k - 1)], C = F[Math.min(n - 1, k1 + 1)];
  // the sample swing is filmed at twice the speed it was captured at: a curve through the captured places, not straight lines between them
  const at = M.curved ? (z, a, b, c) => a.map((v, i) => v + 0.5 * u * (b[i] - z[i] + u * (2 * z[i] - 5 * v + 4 * b[i] - c[i] + u * (3 * (v - b[i]) + c[i] - z[i])))) : (z, a, b) => lerp3(a, b, u);
  const lm = A.lm.map((p, j) => at(Z.lm[j], p, B.lm[j], C.lm[j]));
  const butt = at(Z.butt, A.butt, B.butt, C.butt), head = at(Z.head, A.head, B.head, C.head), axis = norm(sub(butt, head));
  let face = lerp3(A.face, B.face, u); face = norm(add(face, axis, -dot(face, axis)));
  return { lm, butt, head, axis, face, toe: cross(axis, face) };
}

const rngf = (seed) => { // (golfers from a million up: seeds side by side gave golfers side by side, every one of a batch with the same hips, so theirs are scrambled first)
  if (seed >= 1e6) { let a = Math.imul((seed ^ (seed >>> 15)) | 0, 0x2c1b3c6d) ^ 0x5bd1e995; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  let s = (seed * 2654435761) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

function grassTexture(rnd, tone, clean) {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d');
  x.fillStyle = tone; x.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 60000; i++) { const a = rnd() * 1024, b = rnd() * 1024, l = 3 + rnd() * 7, v = rnd(); x.strokeStyle = v < 0.5 ? `rgba(20,45,10,${0.10 + 0.2 * rnd()})` : `rgba(150,180,90,${0.06 + 0.16 * rnd()})`; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (rnd() - 0.5) * 3, b + l); x.stroke(); }
  for (let i = 0; i < (clean ? 0 : 60); i++) { x.fillStyle = `rgba(${90 + rnd() * 60},${80 + rnd() * 50},50,${0.05 + 0.1 * rnd()})`; x.beginPath(); x.ellipse(rnd() * 1024, rnd() * 1024, 20 + rnd() * 60, 10 + rnd() * 30, rnd() * 3, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function skyTexture(rnd, kind) {
  if (kind === 'range') { // for the sample swing: a soft tree line, a little out of focus as a phone draws it
    const W = 8192, H = 2048, m = H / 2, q = document.createElement('canvas'), o = q.getContext('2d'); q.width = W; q.height = H;
    const g = o.createLinearGradient(0, 0, 0, m); g.addColorStop(0, '#5b93cf'); g.addColorStop(0.72, '#bcd8ee'); g.addColorStop(1, '#e6f0f5'); o.fillStyle = g; o.fillRect(0, 0, W, m);
    for (let i = 0; i < 46; i++) { const cx = rnd() * W, cy = m * (0.25 + 0.6 * rnd()), w = 120 + rnd() * 420; for (let j = 0; j < 26; j++) { o.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.05})`; o.beginPath(); o.ellipse(cx + (rnd() - 0.5) * w, cy + (rnd() - 0.5) * w * 0.12, 30 + rnd() * w * 0.24, 8 + rnd() * w * 0.06, 0, 0, 7); o.fill(); } }
    // three rows of trees, the furthest palest: crowns side by side, each made of many small clumps lit from above
    for (let L = 0; L < 3; L++) {
      const top = [128, 96, 58][L], hue = [112, 101, 90][L], sat = [17, 24, 27][L], base = [38, 27, 21][L], N = [190, 230, 300][L], T = [];
      for (let i = 0; i < N; i++) { const x0 = ((i + rnd() * 0.9) / N) * W, hh = top * (0.62 + 0.2 * Math.sin(x0 * 0.0031 + L * 2) + 0.36 * rnd()), wd = hh * (0.34 + 0.3 * rnd()); T.push([x0, hh, wd, hue + (rnd() - 0.5) * 16, base + (rnd() - 0.5) * 5]); }
      for (const [x0, hh, wd, hu, li] of T) for (let j = 0; j < 150; j++) {
        const a = rnd() * 6.283, q = Math.sqrt(rnd()), up = Math.sin(a) * q, y = m - hh * 0.56 - up * hh * 0.44, x1 = x0 + Math.cos(a) * q * wd * (1 - 0.35 * Math.max(0, up)), r = 2 + rnd() * 5.5, l = li + 9 * up + 6 * (rnd() - 0.5);
        for (const X of [x1, x1 + W, x1 - W]) if (X > -20 && X < W + 20) { o.fillStyle = `hsl(${hu + (rnd() - 0.5) * 8},${sat + rnd() * 9}%,${l}%)`; o.beginPath(); o.ellipse(X, y, r * 1.2, r, rnd() * 3, 0, 7); o.fill(); }
      }
      o.fillStyle = `hsl(${hue},${sat}%,${base - 9}%)`; o.fillRect(0, m - top * 0.3, W, top * 0.3); // the dark under the crowns
    }
    o.fillStyle = '#5c7d3c'; o.fillRect(0, m - 6, W, m + 6);
    const b = document.createElement('canvas'); b.width = W; b.height = H; const z = b.getContext('2d'); z.filter = 'blur(1.7px)'; z.drawImage(q, 0, 0); const t = new THREE.CanvasTexture(b); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.anisotropy = 4; return t;
  }
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  if (kind === 'cloudy') { g.addColorStop(0, '#8f9aa6'); g.addColorStop(1, '#d9dfe4'); } else if (kind === 'blue') { g.addColorStop(0, '#3f7fc4'); g.addColorStop(1, '#cfe4f4'); } else if (kind === 'indoor') { const v = 40 + 150 * rnd() | 0; g.addColorStop(0, `rgb(${v},${v},${v + 6})`); g.addColorStop(1, `rgb(${v + 14},${v + 12},${v + 10})`); x.fillStyle = g; x.fillRect(0, 0, 2048, 1024); for (let i = 0; i < 14; i++) { x.strokeStyle = `rgba(0,0,0,${0.1 + 0.2 * rnd()})`; x.lineWidth = 1 + rnd() * 5; const a = rnd() * 2048; x.beginPath(); x.moveTo(a, 0); x.lineTo(a, 1024); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t; } else { g.addColorStop(0, '#b9a58c'); g.addColorStop(1, '#efe2c8'); }
  x.fillStyle = g; x.fillRect(0, 0, 2048, 512);
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.08})`; x.beginPath(); x.ellipse(rnd() * 2048, 60 + rnd() * 400, 60 + rnd() * 200, 14 + rnd() * 40, 0, 0, 7); x.fill(); }
  // trees round the horizon
  for (let i = 0; i < 420; i++) { const a = rnd() * 2048, h = 12 + rnd() * (30 + 45 * Math.abs(Math.sin(a * 0.006))), s = 18 + rnd() * 34; x.fillStyle = `rgb(${28 + rnd() * 40 | 0},${48 + rnd() * 45 | 0},${22 + rnd() * 26 | 0})`; x.beginPath(); x.ellipse(a, 512 - h * 0.5, s, h * 0.75, 0, 0, 7); x.fill(); }
  x.fillStyle = '#4f7033'; x.fillRect(0, 508, 2048, 516);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
}

/** Everything above the hips larger or smaller: the capture's golfer has longer legs for his trunk and arms than the mesh. */
function upperBy(D, f) {
  const up = D.bones.map((b) => /Spine|Neck|Head|Shoulder|Arm|Hand/.test(b.name)), hp = D.bones[0].head.clone(), at = (x, w) => { const k = 1 + (f - 1) * w; x.x *= k; x.y = hp.y + (x.y - hp.y) * k; x.z = hp.z + (x.z - hp.z) * k; };
  D.bones.forEach((b, i) => { if (up[i]) { at(b.head, 1); at(b.tail, 1); } });
  const x = new THREE.Vector3();
  for (let i = 0; i < D.n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (up[D.si[i * 4 + k]]) w += D.sw[i * 4 + k]; x.fromArray(D.pos, i * 3); if (D.si[i * 4] === 0) w = Math.max(w, ease((x.y - hp.y) / 0.12)); at(x, Math.min(1, w)); x.toArray(D.pos, i * 3); }
}

/** For the sample swing: a pair of plain shoes in place of the mesh's bare feet (swept as in tools/figure/prep.py), and sleeves that end in a straight hem. */
function neat(D) {
  const at = Object.fromEntries(D.bones.map((b, i) => [b.name, i])), H = (n) => D.bones[at[n]].head, pos = Array.from(D.pos), si = Array.from(D.si), sw = Array.from(D.sw), tag = new Array(D.n).fill(''), P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], main = (i) => D.bones[si[i * 4]].name, out = [];
  let tri = Array.from(D.idx), lo = 1e9; for (let i = 0; i < D.n; i++) lo = Math.min(lo, pos[i * 3 + 1]);
  const more = (p, s, w, t) => { pos.push(...p); si.push(...s); sw.push(...w); tag.push(t); return tag.length - 1; };
  // sleeves and collar: every triangle over the hem is cut along it, and the skin goes on a little way under the cloth. on: above 0 under the shirt
  const on = new Float64Array(D.n).fill(NaN), nk = H('Neck');
  for (const side of ['Left', 'Right']) { const a = H(side + 'Arm'), d = H(side + 'ForeArm').clone().sub(a), L2 = d.lengthSq(); for (let i = 0; i < D.n; i++) if (new RegExp(`^${side}(Arm|ForeArm)$`).test(main(i))) on[i] = 0.6 - ((pos[i * 3] - a.x) * d.x + (pos[i * 3 + 1] - a.y) * d.y + (pos[i * 3 + 2] - a.z) * d.z) / L2; }
  for (let i = 0; i < D.n; i++) if (/^(Neck|Head|Spine2|LeftShoulder|RightShoulder)$/.test(main(i)) && Math.abs(pos[i * 3]) < 0.11) on[i] = (nk.y + 0.022 - 0.42 * (pos[i * 3 + 2] - nk.z) - pos[i * 3 + 1]) / 0.25;
  for (let i = 0; i < D.n; i++) if (on[i] > -9) { if (on[i] > 0) tag[i] = 'shirt'; else if (!/Head/.test(main(i))) tag[i] = 'skin'; }
  const N0 = D.n, cutAt = (i, j, t) => { const u = on[i] / (on[i] - on[j]), a = P(i), b = P(j), W = new Map(); for (let k = 0; k < 4; k++) { W.set(si[i * 4 + k], (W.get(si[i * 4 + k]) || 0) + (1 - u) * sw[i * 4 + k]); W.set(si[j * 4 + k], (W.get(si[j * 4 + k]) || 0) + u * sw[j * 4 + k]); }
    const w = [...W].sort((x, y) => y[1] - x[1]).slice(0, 4); while (w.length < 4) w.push([0, 0]); const m = w.reduce((x, y) => x + y[1], 0); return more(a.map((x, k) => x + (b[k] - x) * u), w.map((x) => x[0]), w.map((x) => x[1] / m), t); };
  const memo = new Map(), cut = (i, j, t) => { const k = `${Math.min(i, j)},${Math.max(i, j)},${t}`; if (!memo.has(k)) memo.set(k, cutAt(Math.min(i, j), Math.max(i, j), t)); return memo.get(k); }, copy = new Map(), skin = (i) => { if (!copy.has(i)) copy.set(i, more(P(i), si.slice(i * 4, i * 4 + 4), sw.slice(i * 4, i * 4 + 4), 'skin')); return copy.get(i); };
  for (let q = 0; q < tri.length; q += 3) {
    const v = [tri[q], tri[q + 1], tri[q + 2]], in_ = v.map((i) => on[i] > 0); if (v.some((i) => !(on[i] > -9))) { out.push(...v); continue; }
    if (in_[0] === in_[1] && in_[1] === in_[2]) { out.push(...v); if (in_[0] && v.some((i) => on[i] < 0.22)) out.push(...v.map(skin)); continue; }
    const o = in_[0] === in_[1] ? 2 : in_[0] === in_[2] ? 1 : 0, a = v[o], b = v[(o + 1) % 3], c = v[(o + 2) % 3], ta = in_[o] ? 'shirt' : 'skin', tb = in_[o] ? 'skin' : 'shirt';
    out.push(a, cut(a, b, ta), cut(a, c, ta)); out.push(b, c, cut(a, b, tb)); out.push(c, cut(a, c, tb), cut(a, b, tb)); out.push(...v.map((i, k) => (in_[k] ? skin(i) : i)));
  }
  tri = out;
  // shoes
  const NT = 26, NA = 28, ez = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, drop = new Uint8Array(N0);
  for (const side of ['Left', 'Right']) {
    const an = H(side + 'Foot'), tb = H(side + 'ToeBase'), L0 = Math.hypot(tb.x - an.x, tb.z - an.z), ax = [(tb.x - an.x) / L0, (tb.z - an.z) / L0], sx = [ax[1], -ax[0]], f = [];
    for (let i = 0; i < N0; i++) if (new RegExp(`^${side}(Foot|Toe)`).test(main(i))) { f.push(i); if (pos[i * 3 + 1] < an.y - 0.004) drop[i] = 1; else tag[i] = 'pants'; }
    const al = f.map((i) => pos[i * 3] * ax[0] + pos[i * 3 + 2] * ax[1]), q = f.map((i) => pos[i * 3] * sx[0] + pos[i * 3 + 2] * sx[1]); let a0 = Math.min(...al), L = Math.max(...al) - a0;
    const mid = (t0, t1) => { const m = q.filter((_, k) => al[k] - a0 > t0 * L && al[k] - a0 < t1 * L); return (Math.max(...m) + Math.min(...m)) / 2; }, ch = mid(0.02, 0.25), cb = mid(0.6, 0.8); a0 -= 0.007; L += 0.016;
    const base = tag.length;
    for (let k = 0; k <= NT; k++) {
      const t = 0.5 - 0.5 * Math.cos((Math.PI * k) / NT), tc = Math.min(Math.max(t, 0.15), 0.8), e = ez((tc - 0.2) / 0.45), g = Math.max(0, Math.min(1, (tc - 0.66) / 0.34)), mc = ch + (cb - ch) * e, hw = 0.0345 + 0.0165 * e - 0.004 * g, tp = 0.098 - 0.034 * Math.max(0, Math.min(1, (tc - 0.22) / 0.5)) - 0.014 * g;
      const v = Math.abs(t - tc) / (t < 0.5 ? 0.15 : 0.2), w = Math.max(0, 1 - v ** 2.6) ** (1 / 2.6), up = tp * (t <= 0.8 ? 1 : 1 - 0.12 * v), yc = up * 0.4, wt = ez((t - 0.6) / 0.16);
      for (let j = 0; j < NA; j++) { const A = (j / NA) * 2 * Math.PI, C = Math.cos(A), S = Math.sin(A), x = hw * w * Math.sign(C) * Math.abs(C) ** (2 / 2.7), y = yc + (S > 0 ? up * 0.6 * w * Math.abs(S) ** (2 / 2.2) : -yc * Math.min(1, w * 1.25) * Math.abs(S) ** (2 / 4.5)), l = a0 + t * L; more([(mc + x) * sx[0] + l * ax[0], lo + Math.max(0, y), (mc + x) * sx[1] + l * ax[1]], [at[side + 'Foot'], at[side + 'ToeBase'], 0, 0], [1 - wt, wt, 0, 0], y < 0.016 ? 'sole' : 'shoe'); }
    }
    // each end closes in one point
    const id = (k, j) => base + k * NA + (k === 0 || k === NT ? 0 : j % NA); for (let k = 0; k < NT; k++) for (let j = 0; j < NA; j++) { const a = id(k, j), b = id(k, j + 1), c = id(k + 1, j), d = id(k + 1, j + 1); if (a !== b) tri.push(a, c, b); if (c !== d) tri.push(b, c, d); }
  }
  const keep = []; for (let q = 0; q < tri.length; q += 3) if (!(drop[tri[q]] && drop[tri[q + 1]] && drop[tri[q + 2]])) keep.push(tri[q], tri[q + 1], tri[q + 2]);
  D.n = tag.length; D.pos = Float32Array.from(pos); D.si = Uint8Array.from(si); D.sw = Float32Array.from(sw); D.idx = Uint32Array.from(keep); D.tag = tag; D.inShoe = drop;
}

export class Golfer {
  constructor(H, M, cfg) {
    this.cfg = cfg;
    if (cfg.gen) { this.gen = genSwing(M, cfg.seed, cfg.amt ?? (cfg.way ? 0.5 : 1), !!cfg.way); this.M = this.gen.M; } else this.M = cfg.tidy ? tidy(M, cfg.tidy === true ? {} : cfg.tidy) : vary(M, cfg.vary);
    const D = (this.D = decode(H));
    if (cfg.sx || cfg.sy) { // broader or narrower, longer or shorter in the trunk
      const hy = D.bones[0].head.y, sx = cfg.sx || 1, sy = cfg.sy || 1, Y = (y) => (y > hy ? hy + (y - hy) * sy : y);
      for (let i = 0; i < D.n; i++) { D.pos[i * 3] *= sx; D.pos[i * 3 + 1] = Y(D.pos[i * 3 + 1]); }
      for (const b of D.bones) for (const q of [b.head, b.tail]) { q.x *= sx; q.y = Y(q.y); }
    }
    if (cfg.up) upperBy(D, cfg.up);
    if (cfg.neat) neat(D);
    const f0 = this.M.frames[this.M.P.P1].lm, dl = (a, b) => Math.hypot(...sub(f0[a], f0[b]));
    const leg = (dl(23, 25) + dl(25, 27) + dl(24, 26) + dl(26, 28)) / 2;
    const tmp = new Poser(D, 1);
    this.scale = leg / tmp.legLen;
    this.poser = new Poser(D, this.scale);
    const yMin = (() => { let m = 1e9, x = -1e9; for (let i = 0; i < D.n; i++) { m = Math.min(m, D.pos[i * 3 + 1]); x = Math.max(x, D.pos[i * 3 + 1]); } return [m, x]; })();
    this.heightM = (yMin[1] - yMin[0]) * this.scale;
    const { W, H: HH } = cfg;
    const cv = (this.cv = document.createElement('canvas'));
    const r = (this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: !cfg.fast, preserveDrawingBuffer: true }));
    r.setPixelRatio(1); r.setSize(W, HH, false); r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = cfg.fast ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    const sc = (this.sc = new THREE.Scene()), rnd = rngf((cfg.seed || 1) + 17);
    sc.background = skyTexture(rnd, cfg.sky || 'blue');
    sc.backgroundRotation = new THREE.Euler(0, rnd() * 6, 0);
    const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    sc.add(new THREE.HemisphereLight(0xdfeaff, 0x53683a, cfg.sky === 'cloudy' ? 2.0 : 1.3));
    const sun = new THREE.DirectionalLight(0xfff3df, cfg.sky === 'cloudy' ? 1.1 : 3.2), az = cfg.sunAz != null ? (cfg.sunAz * Math.PI) / 180 : rnd() * 2 * Math.PI;
    sun.position.set(4 * Math.cos(az), 5, 4 * Math.sin(az)); sun.castShadow = true; sun.shadow.mapSize.set(cfg.fast ? 512 : 1024, cfg.fast ? 512 : 1024);
    Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 0.5, far: 14 }); sun.shadow.bias = -0.0006; if (cfg.neat) { sun.shadow.normalBias = 0.018; sun.shadow.mapSize.set(2048, 2048); } sc.add(sun);
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new (cfg.fast ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({ map: grassTexture(rnd, cfg.grass || '#5f8038', cfg.sky === 'range') }));
    gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; sc.add(gr);
    // things that are lines: an alignment stick and a rope on posts behind
    if (cfg.clutter !== false) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0xf2f2f2 })); st.rotation.z = Math.PI / 2; st.position.set(0.1, 0.005, 1.05); sc.add(st);
      for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); const a = i * 1.05 + rnd(); p.position.set(12 * Math.cos(a), 0.5, 12 * Math.sin(a)); sc.add(p); }
    }
    // body
    const geo = (this.geo = new THREE.BufferGeometry());
    this.vp = new Float32Array(D.n * 3); geo.setAttribute('position', new THREE.BufferAttribute(this.vp, 3)); geo.setIndex(new THREE.BufferAttribute(D.idx, 1));
    this.dress(cfg);
    const mat = cfg.fast ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    this.body = new THREE.Mesh(geo, mat); this.body.frustumCulled = false; this.body.castShadow = true; this.body.receiveShadow = true; sc.add(this.body);
    // cap brim
    const brim = new THREE.CylinderGeometry(0.085, 0.085, 0.006, 24, 1, false, -Math.PI / 2, Math.PI); brim.scale(0.85, 1, 1);
    this.brim = new THREE.Mesh(brim, new THREE.MeshStandardMaterial({ color: cfg.cap || '#20242c', roughness: 0.9, side: THREE.DoubleSide })); this.brim.castShadow = true; if (!cfg.noBrim) sc.add(this.brim);
    // club
    const spec = clubSpec(cfg.club || '7i', 'swing'), p1 = this.M.frames[this.M.P.P1];
    this.spec = spec;
    const capLen = Math.hypot(...sub(p1.butt, p1.head));
    // the capture was fitted to a 7 iron: a driver is longer, its head further out along the shaft
    this.dL = spec.len - clubSpec('7i', 'swing').len;
    this.L = capLen + 0.0104 + this.dL;
    const bc = buildClub(spec, this.L, env); this.club = bc.group; this.faceC = bc.faceCenter; bc.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); sc.add(bc.group);
    // the middle of the clubhead: of the head meshes' bounding box
    const box = new THREE.Box3(); let i = 0;
    for (const m of bc.group.children) { if (i++ >= (spec.type === 'putter' ? 4 : 3)) break; m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    this.headC = box.getCenter(new THREE.Vector3());
    if (spec.type === 'iron' || spec.type === 'wedge') this.headC = bc.faceCenter.clone();
    // the ground under a longer club: the golfer stands further from it, so the whole golfer is not moved; the head is
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.0213, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })); this.ball.castShadow = true; sc.add(this.ball);
    const cam = (this.cam = new THREE.PerspectiveCamera(cfg.fov || 40, W / HH, 0.05, 200));
    const yaw = ((cfg.yaw || 0) * Math.PI) / 180, d = cfg.dist || 4.2, h = cfg.camH || 1.15, ty = cfg.aimY ?? 1.05;
    const c0 = [0, 0.25]; // what the camera is centred on (golf x, y)
    if (cfg.view === 'fo') { cam.position.set(c0[0] + d * Math.sin(yaw), h, c0[1] + d * Math.cos(yaw)); cam.lookAt(c0[0], ty, c0[1]); } else { cam.position.set(-d * Math.cos(yaw), h, 0.45 + d * Math.sin(yaw)); cam.lookAt(0, ty, 0.45); }
    if (cfg.gen) {
      const ax = cfg.aimX || 0; if (cfg.view === 'fo') { cam.position.set(c0[0] + d * Math.sin(yaw), h, c0[1] + d * Math.cos(yaw)); cam.lookAt(c0[0] + ax, cfg.aimZ, c0[1]); } else { cam.position.set(-d * Math.cos(yaw), h, 0.35 + d * Math.sin(yaw)); cam.lookAt(0, cfg.aimZ, 0.35 + ax); }
      cam.rotateZ(((cfg.roll || 0) * Math.PI) / 180);
    }
    cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
    this.sub = document.createElement('canvas'); this.sub.width = W; this.sub.height = HH; this.sx = this.sub.getContext('2d', { willReadFrequently: true });
    if (this.dL) {
      const z0 = (() => { const q = poseAt(this.M, this.M.P.P1); return add(q.butt, q.axis, -(this.L - this.dL))[2]; })(), q = poseAt(this.M, this.M.P.P1);
      let lo = 0, hi = 0.6; for (let i = 0; i < 40; i++) { this.flat = (lo + hi) / 2; if (this.placeClub(q).o[2] < z0) lo = this.flat; else hi = this.flat; }
    }
    if (cfg.way) { this.rollWithHands(); for (let i = 0; i < 3; i++) this.reach(this.gen.lead); }
    if (cfg.gen && cfg.seat !== false) this.seatClub(bc.group.children.slice(0, 3));
    if (cfg.way) this.rollWithHands(); else if (cfg.hold) { this.rollWithHands(); this.reach(cfg.lead ?? 38); this.rollWithHands(); }
    // the ball: at the face centre at impact
    const fi = poseAt(this.M, this.M.P.P7); this.placeClub(fi, this.M.P.P7); const b = this.faceC.clone().applyMatrix4(this.club.matrix); this.ball0 = [b.x + 0.0213, 0.0213 + (cfg.club === 'driver' ? 0.03 : 0), b.z]; this.ball.position.set(...this.ball0);
  }
  dress(c) {
    const D = this.D, n = D.n, col = new Float32Array(n * 3), off = (this.off = new Float32Array(n)), B = D.bones.map((b) => b.name);
    const C = (h) => new THREE.Color(h), shirt = C(c.shirt || '#c23a34'), pants = C(c.pants || '#23262d'), skin = C(c.skin || '#c99b7c'), shoe = C(c.shoe || '#f2f2ee'), glove = C('#f6f6f6'), cap = C(c.cap || '#20242c'), hair = C(c.hair || '#2b1d14'), belt = C('#101010');
    const R = Object.fromEntries(D.bones.map((b) => [b.name, b.head]));
    const wristL = R.LeftHand, elbL = R.LeftForeArm, shL = R.LeftArm, ankY = R.LeftFoot.y, hipY = R.Hips.y, headY = R.Head.y;
    const short = !!c.shorts, kneeY = R.LeftLeg.y;
    for (let i = 0; i < n; i++) {
      const x = D.pos[i * 3], y = D.pos[i * 3 + 1], z = D.pos[i * 3 + 2], b = B[D.si[i * 4]];
      let k = skin, o = 0;
      if (/Hand/.test(b)) k = b.startsWith('Left') ? glove : skin;
      else if (/ForeArm/.test(b)) { k = c.long ? shirt : skin; o = c.long ? 0.01 : 0; }
      else if (/Left(Arm|Shoulder)|Right(Arm|Shoulder)/.test(b)) { const ax = Math.abs(x), t = (ax - shL.x) / (elbL.x - shL.x); if (t < 0.62 || c.long) { k = shirt; o = 0.012; } }
      else if (/Spine|Neck/.test(b)) { if (y < R.Neck.y + 0.012 + (z > R.Neck.z ? -0.02 : 0.02)) { k = shirt; o = 0.014; } }
      else if (/Hips|UpLeg/.test(b)) { k = pants; o = 0.012; if (y > hipY + 0.055) { k = y > hipY + 0.085 ? shirt : belt; o = 0.014; } }
      else if (/Leg/.test(b)) { if (!short || y > kneeY - 0.02) { k = pants; o = 0.016; } if (y < ankY + 0.02) { k = short ? C('#ffffff') : pants; } }
      else if (/Foot|Toe/.test(b)) { k = shoe; o = 0.007; }
      else if (/Head/.test(b)) { const yh = y - headY; if (yh > 0.118) { k = cap; o = 0.012; } else if (z < R.Head.z - 0.01 && yh > 0.03) { k = hair; o = 0.006; } }
      const g = D.tag && D.tag[i]; if (g === 'shirt') { k = shirt; o = 0.012; } else if (g === 'skin') { k = skin; o = 0; } else if (g === 'pants') { k = pants; o = 0.013; } else if (g === 'shoe') { k = shoe; o = 0; } else if (g === 'sole') { k = C('#aab0b6'); o = 0; }
      off[i] = o; col[i * 3] = k.r; col[i * 3 + 1] = k.g; col[i * 3 + 2] = k.b;
    }
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // rest normals, for the thickness of the clothes
    const tmp = new THREE.BufferGeometry(); tmp.setAttribute('position', new THREE.BufferAttribute(D.pos.slice(), 3)); tmp.setIndex(new THREE.BufferAttribute(D.idx, 1)); tmp.computeVertexNormals();
    const nn = tmp.attributes.normal.array; this.rest = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) this.rest[i * 3 + k] = (D.pos[i * 3 + k] + nn[i * 3 + k] * off[i]) * this.scale;
  }
  /**
   * A golfer made up at random does not hold the club to the ground nor hit the ball: at address the club is turned about the hands
   * until its sole rests on the grass, and through the downswing until the head comes back to that very place at impact.
   */
  seatClub(meshes) {
    const P = this.M.P, vs = []; for (const m of meshes) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 7) vs.push(new THREE.Vector3().fromBufferAttribute(a, i)); }
    const low = () => { let z = 1e9; for (const v of vs) z = Math.min(z, v.clone().applyMatrix4(this.club.matrix).y); return z; }, headAt = () => toG(this.headC.clone().applyMatrix4(this.club.matrix)), quat = (a, b) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...norm(a)), new THREE.Vector3(...norm(b)));
    const q1 = poseAt(this.M, P.P1), H1 = mid(q1.lm[15], q1.lm[16]), id = new THREE.Quaternion(); this.seat = { q1: id.clone(), q7: id.clone(), sl: 0 };
    for (let i = 0; i < 12; i++) { this.placeClub(q1, P.P1); const h = headAt(), v = sub(h, H1), dz = 0.003 - low(), L = Math.hypot(...v), t = [...v]; t[2] = Math.max(-0.995 * L, v[2] + dz); const r0 = Math.hypot(v[0], v[1]) || 1e-6, r1 = Math.sqrt(Math.max(0, L * L - t[2] * t[2])); t[0] = (v[0] * r1) / r0; t[1] = (v[1] * r1) / r0; this.seat.q1.premultiply(quat(v, t)); }
    this.placeClub(q1, P.P1); const spot = headAt(), q7 = poseAt(this.M, P.P7), H7 = mid(q7.lm[15], q7.lm[16]); this.seat.q7.copy(this.seat.q1);
    for (let i = 0; i < 6; i++) { this.placeClub(q7, P.P7); const v = sub(headAt(), H7), t = sub(spot, H7); this.seat.q7.premultiply(quat(v, t)); this.seat.sl += Math.hypot(...t) - Math.hypot(...v); this.seat.sl = Math.max(-0.15, Math.min(0.15, this.seat.sl)); }
    this.placeClub(q7, P.P7); this.miss = Math.hypot(...sub(headAt(), spot)); this.sole = (this.placeClub(q1, P.P1), low());
  }
  /** The hands moved out from the lead shoulder where that elbow would bend more than `most` degrees: over the top and through the ball. */
  reach(most) {
    const P = this.M.P, B = this.poser.B, R = this.poser.rest, a = R[B.LeftArm].distanceTo(R[B.LeftForeArm]), b = R[B.LeftForeArm].distanceTo(R[B.LeftHand]), n = this.M.frames.length, out = [], own = Array.isArray(most);
    const far = (R[B.RightArm].distanceTo(R[B.RightForeArm]) + R[B.RightForeArm].distanceTo(R[B.RightHand])) * 0.995, ks = ['P1', 'P4', 'P7', 'P10'].map((q) => P[q]), cap = (k) => { let o = most[0]; for (let i = 1; i < 4; i++) if (k > ks[i - 1]) o = most[i - 1] + (most[i] - most[i - 1]) * ease((k - ks[i - 1]) / (ks[i] - ks[i - 1])); return o; };
    for (let k = 0; k < n; k++) {
      const p = poseAt(this.M, k), c = this.placeClub(p, k), T = this.poser.pose(p.lm, { hold: { butt: g3(c.butt), dir: g3(c.axis).negate(), toe: g3(c.toe) } }), v = T.p[B.LeftHand].clone().sub(T.p[B.LeftArm]), r = v.length();
      const w = own ? 1 : ease((k - P.P1 - 10) / (P.P3 - P.P1 - 10)) * (1 - ease((k - P.P7 - 8) / (P.P9 + 14 - P.P7 - 8))), th = Math.acos(Math.max(-1, Math.min(1, (r * r - a * a - b * b) / (2 * a * b)))) * DEG, over = Math.max(0, th - (own ? cap(k) : most)), want = (th - w * over) / DEG;
      const R1 = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(want)), d = v.clone().multiplyScalar((R1 - r) / r);
      if (own) { // (the other arm has to reach as well: the hands go where both do, which at address and through the ball is further to the middle)
        const q = T.p[B.RightHand].clone().sub(T.p[B.RightArm]), most1 = Math.max(R1, 0), e = new THREE.Vector3(); d.set(0, 0, 0);
        for (let i = 0; i < 40; i++) { e.copy(v).add(d); d.addScaledVector(e, (most1 - e.length()) / e.length()); e.copy(q).add(d); const l = e.length(); if (l > far) d.addScaledVector(e, (far - l) / l); }
      }
      out.push(toG(d));
    }
    const one = new Float64Array(n).fill(1), lam = lambdaFor(this.M.fps, 8), S = [0, 1, 2].map((c) => whittaker(Float64Array.from(out, (d) => d[c]), one, lam));
    this.M = { ...this.M, frames: this.M.frames.map((f, k) => { const d = [S[0][k], S[1][k], S[2][k]]; return { ...f, lm: f.lm.map((q, j) => (j >= 15 && j <= 22 ? add(q, d) : j === 13 || j === 14 ? add(q, d, 0.5) : q)), butt: add(f.butt, d), head: add(f.head, d) }; }) };
  }
  /** How far the club is rolled about its shaft, in every frame, so that both hands can stay closed on it: from the forearms, and the face where it is known (as src/ui/figure.js). */
  rollWithHands() {
    const F = this.M.frames, P = this.M.P, n = F.length, ramp = (k, a, b) => ease((k - a) / (b - a || 1)), un = (a, d) => add(a, d, -dot(a, d)), rows = [], w = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const p = poseAt(this.M, k), d = p.axis.map((v) => -v), t = [0, 0, 0], key = 0.25 + 2.6 * Math.max(1 - ramp(k, P.P2, P.P3), ramp(k, P.P5, P.P6) * (1 - ramp(k, P.P8, P.P9)));
      for (const [el, wr, a] of [[13, 15, 1], [14, 16, 0.6]]) { const u = un(norm(sub(p.lm[wr], p.lm[el])), d); for (let c = 0; c < 3; c++) t[c] -= a * u[c]; }
      const m = un(sub(p.butt, mid(p.lm[15], p.lm[16])), d); for (let c = 0; c < 3; c++) t[c] += -6 * m[c] + key * p.toe[c];
      rows.push(t); w[k] = Math.min(1, Math.hypot(...t)) + 1e-4;
    }
    const lam = lambdaFor(this.M.fps, 5), S = [0, 1, 2].map((c) => whittaker(Float64Array.from(rows, (r) => r[c]), w, lam));
    this.M = { ...this.M, frames: F.map((f, k) => { const ax = poseAt(this.M, k).axis, toe = norm(un([S[0][k], S[1][k], S[2][k]], ax)); return { ...f, face: cross(toe, ax) }; }) };
  }
  placeClub(p0, x) {
    let p = p0; const S = this.seat;
    if (S && x !== undefined) {
      const P = this.M.P, e = (a, b) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); }, q = S.q1.clone().slerp(S.q7, e(P.P4, P.P7)), H0 = mid(p0.lm[15], p0.lm[16]), tu = (v) => new THREE.Vector3(...v).applyQuaternion(q).toArray(), sl = S.sl * e(P.P5 ?? (P.P4 + P.P7) / 2, P.P7) * (1 - e(P.P7, P.P9));
      const ax = tu(p0.axis); p = { ...p0, axis: ax, butt: add(add(H0, tu(sub(p0.butt, H0))), ax, -sl), toe: tu(p0.toe), face: tu(p0.face) };
    }
    // the capture's `head` is the face-centre point on the shaft line; the model's origin sits a little further down it.
    // A longer club lies flatter: turned about the target line through the hands (this.flat) so its sole meets the ground
    const f = this.flat || 0, H = mid(p.lm[15], p.lm[16]), cs = Math.cos(f), sn = Math.sin(f);
    const rv = (v) => [v[0], v[1] * cs - v[2] * sn, v[1] * sn + v[2] * cs];
    const a = rv(p.axis), butt = add(H, rv(sub(p.butt, H))), o = add(butt, a, -this.L), toe = rv(p.toe), face = rv(p.face);
    this.club.matrix.makeBasis(g3(toe), g3(a), g3(face)).setPosition(g3(o)); this.club.matrixWorldNeedsUpdate = true;
    return { o, butt, axis: a, toe, face };
  }
  /** set the scene at mocap frame x; returns the truth */
  set(x) {
    const p = poseAt(this.M, x), D = this.D, c0 = this.cfg.hold ? this.placeClub(p, x) : null, T = this.poser.pose(p.lm, c0 ? { hold: { butt: g3(c0.butt), dir: g3(c0.axis).negate(), toe: g3(c0.toe) } } : {}), n = D.n, m = D.bones.map((b, i) => new THREE.Matrix4().makeRotationFromQuaternion(T.q[i]).setPosition(T.p[i]).multiply(new THREE.Matrix4().makeTranslation(-this.poser.rest[i].x, -this.poser.rest[i].y, -this.poser.rest[i].z)).elements);
    const R = this.rest, V = this.vp;
    let yMin = 1e9;
    for (let i = 0; i < n; i++) {
      const X = R[i * 3], Y = R[i * 3 + 1], Z = R[i * 3 + 2]; let a = 0, b = 0, c = 0;
      for (let k = 0; k < 4; k++) { const w = D.sw[i * 4 + k]; if (!w) continue; const e = m[D.si[i * 4 + k]]; a += w * (e[0] * X + e[4] * Y + e[8] * Z + e[12]); b += w * (e[1] * X + e[5] * Y + e[9] * Z + e[13]); c += w * (e[2] * X + e[6] * Y + e[10] * Z + e[14]); }
      V[i * 3] = a; V[i * 3 + 1] = b; V[i * 3 + 2] = c; if (b < yMin) yMin = b;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
    this.yMin = yMin;
    const cl = this.placeClub(p, x);
    const hb = this.poser.B.Head, q = T.q[hb], f0 = this.poser.face0;
    const bp = f0.nose.clone().setX(0).add(new THREE.Vector3(0, 0.085, -0.03)).multiplyScalar(this.scale).sub(this.poser.rest[hb]).applyQuaternion(q).add(T.p[hb]);
    this.brim.position.copy(bp); this.brim.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.12));
    const b = this.poser.B, J = (nm) => toG(T.p[b[nm]]);
    const joints = { lsh: J('LeftArm'), rsh: J('RightArm'), lel: J('LeftForeArm'), rel: J('RightForeArm'), lwr: J('LeftHand'), rwr: J('RightHand'), lhip: J('LeftUpLeg'), rhip: J('RightUpLeg'), lknee: J('LeftLeg'), rknee: J('RightLeg'), lank: J('LeftFoot'), rank: J('RightFoot'), ltoe: J('LeftToeBase'), rtoe: J('RightToeBase'), neck: J('Neck'), head: J('Head') };
    const headC = toG(this.headC.clone().applyMatrix4(this.club.matrix)), hosel = add(cl.o, cl.axis, 0.03);
    return { joints, butt: cl.butt, headC, hosel, axis: cl.axis, toe: cl.toe, face: cl.face };
  }
  px(p) { const v = g3(p).project(this.cam); return [((v.x + 1) / 2) * this.cfg.W, ((1 - v.y) / 2) * this.cfg.H]; }
  /** one video frame: sub-frames over the shutter; x in mocap frames */
  frame(x, shutterFrames, subs) {
    const { W, H } = this.cfg, g = this.sx;
    for (let s = 0; s < subs; s++) {
      this.set(x + shutterFrames * ((s + 0.5) / subs - 0.5));
      const dt = (x - this.M.P.P7) / this.M.fps; if (dt > 0) { const d = 62 * dt; this.ball.position.set(this.ball0[0] + d * 0.97, this.ball0[1] + d * 0.24, this.ball0[2]); } else this.ball.position.set(...this.ball0);
      this.r.render(this.sc, this.cam);
      g.globalAlpha = 1 / (s + 1); g.drawImage(this.cv, 0, 0);
    }
    g.globalAlpha = 1;
    const t = this.set(x), px = {};
    for (const [k, v] of Object.entries(t.joints)) px[k] = this.px(v);
    return { t3: t, px, butt: this.px(t.butt), headC: this.px(t.headC), hosel: this.px(t.hosel) };
  }
}
window.__gen = async (seed, view, over = {}) => {
  const cfg = { ...genCfg(seed, view), gen: true, fast: true, ...over };
  const meta = await window.__mk(cfg), G = window.__g, P = meta.P, T = {}; for (const [k, v] of Object.entries(P)) T[k] = G.gen.tOf(v);
  // sample times (s): sparse going back, dense from the top to the follow-through
  const ts = []; let t = Math.max(0, T.P1 - 0.12); while (t < Math.min(G.gen.T, T.P10 + 0.15)) { ts.push(t); t += t < T.P4 - 0.12 ? 1 / 15 : t < T.P9 + 0.03 ? 1 / 50 : 1 / 20; }
  const V = G.cam, m = new THREE.Matrix4().copy(V.matrixWorldInverse).elements;
  return { cfg, P: T, ts, heightM: meta.heightM, cam: { view: Array.from(m), f: (cfg.H / 2) / Math.tan((V.fov * Math.PI) / 360), W: cfg.W, H: cfg.H } };
};
window.__prof = (t) => { const G = window.__g, x = G.gen.at(t), a = []; let n = performance.now(); const lap = (k) => { const m = performance.now(); a.push(k + ' ' + (m - n).toFixed(0)); n = m; }; G.set(x); lap('set'); G.r.render(G.sc, G.cam); const gl = G.r.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); lap('render'); const u = G.cv.toDataURL('image/jpeg', 0.9); lap('jpeg'); return a.join(', ') + ' len ' + u.length; };
window.__shot = (t) => { const G = window.__g, x = G.gen.at(t); const dt = t - G.gen.tOf(G.M.P.P7); if (dt > 0) G.ball.position.set(G.ball0[0] + 60 * dt, G.ball0[1] + 15 * dt, G.ball0[2]); const T = G.set(x); G.r.render(G.sc, G.cam); return { url: G.cv.toDataURL('image/jpeg', 0.9), t3: T }; };
window.__mk = async (cfg) => {
  const [H, S] = await Promise.all([fetch(`/human/${cfg.mesh || 'man'}.json`).then((r) => r.json()), fetch('/demo/swing.json').then((r) => r.json())]);
  const M = decodeSwing(S);
  window.__g = new Golfer(H, M, cfg);
  return { P: M.P, n: M.frames.length, fps: M.fps, heightM: window.__g.heightM, L: window.__g.L, yMin: 0 };
};
window.__speed = (x, sh) => { const g = window.__g, a = g.px(g.set(x - sh / 2).headC), b = g.px(g.set(x + sh / 2).headC); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
window.__frame = (x, sh, subs) => { const t = window.__g.frame(x, sh, subs); return { url: window.__g.sub.toDataURL('image/jpeg', 0.95), t }; };
