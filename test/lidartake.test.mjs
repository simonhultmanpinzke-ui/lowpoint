// A LiDAR take read as the analysis reads it: node test/lidartake.test.mjs
// A wall with a box before it, filmed upright and turned each way: the same place of the upright picture has to read the same distance, and a point
// put through the camera's numbers has to land where the map has it. Then the network's sums: what is straight up, and the golf frame there and back.
import { deflateRawSync, deflateSync } from 'node:zlib';
import { readLidarTake, upright } from '../src/native/lidartake.js';
import { levelAxes, lidarBody, lidarMoves, SAYS, spotsOf, toPhone, SPOTS } from '../src/engine/lidar.js';
import { lambdaFor, whittaker } from '../src/engine/smooth.js';

let failed = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; }, near = (a, b, e) => Math.abs(a - b) <= e;
const toHalf = (v) => { const u = new Uint32Array(new Float32Array([v]).buffer)[0], e = ((u >> 23) & 255) - 112; return e <= 0 ? 0 : (e << 10) | Math.round((u & 0x7fffff) / 8192); };
const W = 1920, H = 1440, w = 64, h = 48, fx = 1500, fy = 1490, cx = 970, cy = 700, TILT = 0.12;
// a point in the upright view (right, down, away from the phone, metres) -> the sensor's own right, down, away
const SENSOR = { portrait: ([x, y, z]) => [y, -x, z], portraitUpsideDown: ([x, y, z]) => [-y, x, z], landscapeLeft: ([x, y, z]) => [-x, -y, z], landscapeRight: (p) => p };
const BOX = { x: 0.3, y: 0.5, r: 0.28, z: 2.5 };
function file(o, pack = deflateRawSync) {
  const d = new Float32Array(w * h), c = new Uint8Array(w * h).fill(2), b = SENSOR[o]([BOX.x, BOX.y, BOX.z]), bx = ((fx * b[0]) / b[2] + cx) * (w / W), by = ((fy * b[1]) / b[2] + cy) * (h / H), r = (fx * BOX.r) / BOX.z * (w / W);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = Math.hypot(x + 0.5 - bx, y + 0.5 - by) < r ? BOX.z : 4; c[0] = 0;
  const raw = Buffer.alloc(w * h * 3); d.forEach((v, i) => raw.writeUInt16LE(toHalf(v), 2 * i)); Buffer.from(c).copy(raw, w * h * 2); const z = pack(raw), head = Buffer.alloc(16), out = [head]; head.write('LPLD', 0, 'latin1'); head.writeUInt32LE(1, 4); head.writeUInt32LE(W, 8); head.writeUInt32LE(H, 12);
  // the phone leans back by TILT: the world's up in the upright view's axes (x right, y up, z back), and from there in the sensor's
  const up = SENSOR[o]([0, -Math.cos(TILT), Math.sin(TILT)]), u = [up[0], -up[1], -up[2]], T = [0, u[0], 0, 0, 0, u[1], 0, 0, 0, u[2], 0, 0, 0, 0, 0, 1];
  for (let k = 0; k < 3; k++) { const r = Buffer.alloc(120), map = k !== 1; r.writeDoubleLE(k / 60, 0); r[8] = map ? 3 : 1; r.writeUInt16LE(w, 10); r.writeUInt16LE(h, 12); r.writeUInt32LE(map ? z.length : 0, 16); [fx, 0, 0, 0, fy, 0, cx, cy, 1].forEach((v, i) => r.writeFloatLE(v, 20 + 4 * i)); T.forEach((v, i) => r.writeFloatLE(v, 56 + 4 * i)); out.push(r); if (map) out.push(z); }
  const all = Buffer.concat(out); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
for (const o of Object.keys(SENSOR)) {
  const t = readLidarTake(file(o), o), m = await t.frames[0].map(), tall = o.startsWith('portrait');
  check(t.frames.length === 2 && near(t.frames[1].t, 2 / 60, 1e-9) && t.W === (tall ? H : W) && m.w === (tall ? h : w), `${o}: two of three pictures have distances, and the map stands as the video does`);
  const x = (t.f[0] * BOX.x) / BOX.z + t.c[0], y = (t.f[1] * BOX.y) / BOX.z + t.c[1], at = (X, Y) => m.at(Math.floor((X * m.w) / t.W), Math.floor((Y * m.h) / t.H)), r = (t.f[0] * BOX.r) / BOX.z;
  check(near(at(x, y), BOX.z, 0.01) && near(at(x + 0.8 * r, y), BOX.z, 0.01) && near(at(x - 0.8 * r, y), BOX.z, 0.01) && near(at(x, y + 0.8 * r), BOX.z, 0.01) && near(at(x + 1.3 * r, y), 4, 0.01) && near(at(x, y - 1.3 * r), 4, 0.01), `${o}: the box is where the camera's numbers put it`);
  check(near(t.up[0], 0, 1e-6) && near(t.up[1], Math.cos(TILT), 1e-6) && near(t.up[2], -Math.sin(TILT), 1e-6), `${o}: straight up is read upright (${t.up.map((v) => v.toFixed(2))})`);
}
{ const t = readLidarTake(file('landscapeRight'), 'landscapeRight'), m = await t.frames[0].map(); check(m.at(0, 0) === 0 && m.at(1, 0) > 3, 'where the LiDAR is not sure there is no distance'); }
check(!!(await readLidarTake(file('portrait', deflateSync), 'portrait').frames[0].map()), 'a map packed with a zlib header is read too');
{ const b = file('portrait'); check(readLidarTake(b.slice(0, b.byteLength - 5), 'portrait').frames.length === 1, 'a take cut short keeps the pictures that are whole'); check(readLidarTake(new ArrayBuffer(300)) === null && readLidarTake(new ArrayBuffer(3)) === null, 'another file is not taken for one'); }

// level axes: a phone that leans back still has the golfer's height straight up
{ const A = levelAxes([0, Math.cos(TILT), -Math.sin(TILT)]), d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; check(near(A.right[0], 1, 1e-9) && near(d(A.away, A.up), 0, 1e-9) && A.away[2] < -0.9, 'right, away and up stand square to each other'); }
// a body of two thicknesses before trees: the spots lie on it, the trees are left out
{ const f = Array.from({ length: 33 }, () => [0, 0]), set = (j, x, y) => { f[j] = [x, y]; }; set(0, 360, 250); set(11, 420, 380); set(12, 300, 380); set(13, 430, 480); set(14, 290, 480); set(15, 380, 580); set(16, 340, 580); set(23, 400, 620); set(24, 320, 620); set(25, 405, 800); set(26, 315, 800); set(27, 410, 980); set(28, 310, 980); set(31, 430, 1000); set(32, 290, 1000);
  const map = { w: 90, h: 160, at: (x, y) => (Math.abs(x - 45) < 12 && y > 25 ? 3 : 7) }, S = spotsOf(map, { f: [900, 900], c: [360, 640], W: 720, H: 1280, axes: levelAxes([0, 1, 0]) }, f, 1.8);
  check(S && S.p.length === SPOTS && near(S.mid[1], 3, 1e-6) && near(S.mid[0], 0, 0.02) && S.p.filter(Boolean).every((p) => near(p[1], 3, 1e-6)), `${S?.p.filter(Boolean).length} of ${SPOTS} spots on the golfer, none in the trees`);
  check(spotsOf({ w: 90, h: 160, at: () => 0 }, { f: [900, 900], c: [360, 640], W: 720, H: 1280, axes: levelAxes([0, 1, 0]) }, f, 1.8) === null, 'no distances, no spots'); }
check([['fo', 0], ['dtl', 0]].every(([v, r]) => { const p = toPhone(v, r)([1, 2, 3]); return v === 'fo' ? p[0] === 1 && p[1] === -2 && p[2] === 3 : p[0] === 2 && p[1] === 1 && p[2] === 3; }), 'face on the target is to the right and the ball nearer; from behind the ball is to the right and the target further');
check(upright([1, 0, 0, 0, 2, 0, 3, 4, 1], Array(16).fill(0), 10, 20, 'portrait').f[0] === 2, 'turned upright, across and down change places');
// over a swing: a golfer of cardboard three metres away who stands still, moves, and stands still again. The view counts its time from impact, the take from its first picture
{ const fs = 60, n = 120, H = 1.8, from = 30, tImp = 1.1, xy = (p, d = 3) => [360 + (900 * p[0]) / d, 640 - (900 * (p[2] - 0.9)) / d];
  const P = { 0: [0, 0, 1.65], 7: [0.05, 0.05, 1.68], 8: [-0.05, 0.05, 1.68], 11: [0.18, 0, 1.45], 12: [-0.18, 0, 1.45], 13: [0.2, 0.1, 1.2], 14: [-0.2, 0.1, 1.2], 15: [0.05, 0.3, 0.95], 16: [-0.05, 0.3, 0.95], 23: [0.12, 0, 0.95], 24: [-0.12, 0, 0.95], 25: [0.15, 0.05, 0.5], 26: [-0.15, 0.05, 0.5], 27: [0.2, 0, 0.08], 28: [-0.2, 0, 0.08], 31: [0.22, 0.15, 0.02], 32: [-0.22, 0.15, 0.02] };
  const at = (k) => 0.45 * Math.min(1, Math.max(0, (k - 50) / 6)), F = Array.from({ length: n }, (_, k) => Array.from({ length: 33 }, (_, j) => { const p = P[j] || P[0]; return [p[0] + at(k), p[1], p[2], 1]; })), lm = F.map((f) => f.map((p) => xy(p)));
  const v = { view: 'fo', fs, addrK: 5, t: F.map((_, k) => k / fs - tImp), cal: { dir: 1 }, lift: { phone: { round: 0 } }, tr: { W: 720, H: 1280, lm, fileTimes: F.map((_, k) => (k + from) / fs) } };
  const asked = [], take = { W: 1440, H: 2560, f: [1800, 1800], c: [720, 1280], up: [0, 1, 0], frames: Array.from({ length: 100 }, (_, i) => ({ t: (2 * i) / fs, map: async () => { asked.push(2 * i); return { w: 90, h: 160, at: () => 3 }; } })) };
  const G = await lidarBody(take, v, F, { heightM: H }); check(G && G.every((g) => near(v.t[g.k] + tImp + from / fs, g.t + tImp + from / fs, 1e-6)) && Math.min(...asked) === from && Math.max(...asked) === from + n - 2, `the distances are of the picture they were filmed with (pictures ${Math.min(...asked)} to ${Math.max(...asked)})`);
  check(G.some((g) => g.k < 46) && G.some((g) => g.k > 62) && !G.some((g) => g.k > 51 && g.k < 55) , 'asked where the golfer is still, left out where they move fast');
  check(G.phone && near(Math.hypot(G.phone[0], G.phone[1] - 3), 0, 0.5), `the phone is about three metres off, on the ball's side (${G.phone.map((x) => x.toFixed(2))})`);
  // told twenty centimetres further back and ten to the side, with nothing known after frame 40: only what lies along the line of sight is taken, and the rest of the swing is left alone
  const say = G.filter((g) => g.k < 40).map((g) => ({ ...g, w: 1, J: SAYS.map(() => [0.1, -0.2, 1]) })), pos = () => [0, 0, 1]; say.phone = [0, 3, 1]; const M = lidarMoves(say, pos, n, (y, w) => whittaker(y, w.map((x) => x + 0.03), lambdaFor(fs, 5)));
  check(near(M[20][0][1], -0.2, 0.01) && Math.abs(M[20][0][0]) < 1e-9 && Math.abs(M[20][0][2]) < 1e-9, `moved along the line of sight and not across it (${M[20][0].map((x) => x.toFixed(3))})`); check(Math.abs(M[70][0][1]) < 0.02, `half a second later nothing is moved (${M[70][0][1].toFixed(3)})`);
  // the same golfer in a mirror, playing left-handed: the lead and the trail side are where they were, toward the target and toward the ball
  { const pair = (j) => (j === 0 ? 0 : j === 7 || (j > 10 && j % 2) ? j + 1 : j === 8 || j > 11 ? j - 1 : j), lop = (x, y) => 3 + 0.2 * Math.sin(x / 9 + y / 31), turn = 0.15, tk = (f) => ({ ...take, c: [700, 1280], up: [0.03, 1, 0.02], frames: take.frames.map((q) => ({ ...q, map: async () => ({ w: 90, h: 160, at: f }) })) });
    for (const view of ['fo', 'dtl']) { const R = await lidarBody(tk(lop), { ...v, view, lift: { phone: { round: turn } } }, F, { heightM: H, fit: () => true }), mirror = (f) => f.map((_, j) => f[pair(j)]), vl = { ...v, view, lift: { phone: { round: -turn } }, tr: { ...v.tr, lm: lm.map((f) => mirror(f).map((p) => [720 - p[0], p[1]])) } }, tl = { ...tk((x, y) => lop(89 - x, y)), c: [740, 1280], up: [-0.03, 1, 0.02] };
      const L = await lidarBody(tl, vl, F.map(mirror), { heightM: H, hand: 'left', fit: () => true }); const off = Math.max(...R.flatMap((g, i) => g.J.flatMap((p, j) => p.map((x, c) => Math.abs(x - L[i].J[j][c]))))); check(L.length === R.length && off < 1e-4, `${view}: a left-handed golfer is read as the right-handed one in the mirror (${(off * 1000).toFixed(3)} mm)`); } }
  check((await lidarBody({ ...take, frames: take.frames.map((f) => ({ ...f, map: async () => ({ w: 90, h: 160, at: (x) => (x < 45 ? 3 : 7) }) })) }, v, F)) === null, 'a map that lies beside the golfer is left out');
  check((await lidarBody(null, v, F)) === null && (await lidarBody({ ...take, frames: [] }, v, F)) === null && (await lidarBody({ ...take, frames: take.frames.map((f) => ({ ...f, map: async () => null })) }, v, F)) === null, 'no LiDAR, no change'); }
console.log(failed ? `${failed} check(s) failed` : 'all ok'); process.exit(failed ? 1 : 0);
