// LiDAR test take reader and comparison, on a synthetic take written in the iPhone recorder's file layout.
//   node test/lidar.test.mjs
// The golfer is a stick body filmed in portrait from 3 m: hips turn 45° and shoulders 70° by the top, and the
// hips move 5 cm away from the camera. The "body model" sees the same body but only 60% of the turn, as a
// single camera tends to. The comparison must read the LiDAR's turn and movement back, and tell the two apart.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { readTake, displayToSensor } from '../tools/lidar/read.mjs';
import { compareTake, formatReport } from '../tools/lidar/compare.mjs';

let failed = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };

function toHalf(v) {
  const f = new Float32Array([v]), u = new Uint32Array(f.buffer)[0];
  const s = (u >> 16) & 0x8000, e = ((u >> 23) & 0xff) - 127 + 15, m = u & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7c00;
  return s | (e << 10) | Math.round(m / 8192);
}

const FPS = 60, N = 120, IW = 1920, IH = 1440, DW = 256, DH = 192, fx = 1500, cx = 960, cy = 720;
const DISP = { W: 720, H: 960 };
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
function pose(k, turnScale = 1) {
  const t = k / FPS;
  const up = ease(t / 1.0), down = ease((t - 1.0) / 0.5);
  const th = (45 * up - 75 * down) * turnScale * Math.PI / 180;   // hips: 45° at the top, -30° at impact
  const ts = (70 * up - 90 * down) * turnScale * Math.PI / 180;   // shoulders: 70° at the top, -20° at impact
  const sway = 0.05 * up - 0.08 * down;                          // hip centre along the camera axis (m)
  const hip = [0, 0.05, 3.0 + sway];
  const across = (w, a, y) => [[hip[0] - w * Math.cos(a), y, hip[2] + w * Math.sin(a)], [hip[0] + w * Math.cos(a), y, hip[2] - w * Math.sin(a)]];
  const [lhip, rhip] = across(0.17, th, 0.05), [lsh, rsh] = across(0.2, ts, -0.45);
  const [lkn, rkn] = across(0.13, th * 0.4, 0.5), [lan, ran] = across(0.15, 0, 0.92);
  const [lel, rel] = across(0.12, ts, -0.2), [lwr, rwr] = across(0.04, ts, 0.0);
  return { nose: [0, -0.7, 2.95 + sway * 0.5], lsh, rsh, lel, rel, lwr, rwr, lhip, rhip, lkn, rkn, lan, ran };
}
const IDX = { nose: 0, lsh: 11, rsh: 12, lel: 13, rel: 14, lwr: 15, rwr: 16, lhip: 23, rhip: 24, lkn: 25, rkn: 26, lan: 27, ran: 28 };

// upright-video axes (x right, y down) to the sensor's axes in portrait, then into the picture
const toSensor = ([X, Y, Z]) => [Y, -X, Z];
const project = (p) => { const [x, y, z] = toSensor(p); return [(fx * x) / z + cx, (fx * y) / z + cy]; };

const dir = mkdtempSync(join(tmpdir(), 'lidar-take-'));
try {
  const recs = [];
  const head = Buffer.alloc(16); head.write('LPLD', 0, 'latin1'); head.writeUInt32LE(1, 4); head.writeUInt32LE(IW, 8); head.writeUInt32LE(IH, 12);
  recs.push(head);
  const lm = [], world = [], t = [];
  for (let k = 0; k < N; k++) {
    const P = pose(k);
    // depth map: wall at 6 m, each joint a disc 9 cm across its surface, 8 cm in front of the joint centre
    const d = new Float32Array(DW * DH).fill(6), c = new Uint8Array(DW * DH).fill(2);
    for (const p of Object.values(P)) {
      const [px, py] = project(p), z = p[2] - 0.08, r = (0.09 * fx) / p[2] * (DW / IW);
      const x0 = px * DW / IW, y0 = py * DH / IH;
      for (let y = Math.floor(y0 - r); y <= Math.ceil(y0 + r); y++) for (let x = Math.floor(x0 - r); x <= Math.ceil(x0 + r); x++) {
        if (x < 0 || y < 0 || x >= DW || y >= DH || (x + 0.5 - x0) ** 2 + (y + 0.5 - y0) ** 2 > r * r) continue;
        d[y * DW + x] = Math.min(d[y * DW + x], z);
      }
    }
    const raw = Buffer.alloc(DW * DH * 3);
    for (let i = 0; i < DW * DH; i++) raw.writeUInt16LE(toHalf(d[i]), 2 * i);
    Buffer.from(c).copy(raw, DW * DH * 2);
    const payload = deflateRawSync(raw);
    const r = Buffer.alloc(120);
    r.writeDoubleLE(k / FPS, 0); r[8] = 3; r.writeUInt16LE(DW, 10); r.writeUInt16LE(DH, 12); r.writeUInt32LE(payload.length, 16);
    [fx, 0, 0, 0, fx, 0, cx, cy, 1].forEach((v, i) => r.writeFloatLE(v, 20 + i * 4));
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1].forEach((v, i) => r.writeFloatLE(v, 56 + i * 4));
    recs.push(r, payload);

    // what the app's tracking would hand over: joints in the upright video, and the body model's 3D
    const row = new Array(33).fill(null), wrow = new Array(33).fill(null);
    const M = pose(k, 0.6), hipM = [(M.lhip[0] + M.rhip[0]) / 2, (M.lhip[1] + M.rhip[1]) / 2, (M.lhip[2] + M.rhip[2]) / 2];
    for (const [name, p] of Object.entries(P)) {
      const [px, py] = project(p);
      const su = px / IW, sv = py / IH;
      row[IDX[name]] = [(1 - sv) * DISP.W, su * DISP.H, 0, 0.9]; // portrait: u = 1 - sv, v = su
      wrow[IDX[name]] = M[name].map((v, i) => v - hipM[i]);
    }
    lm.push(row); world.push(wrow); t.push(k / FPS);
  }
  writeFileSync(join(dir, 'depth.lpd'), Buffer.concat(recs));
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ version: 1, device: 'iPhone-test', fps: FPS, orientation: 'portrait', seconds: (N - 1) / FPS, frames: N, depthFrames: N }));

  const take = readTake(dir);
  check(take.frames.length === N && !take.cut && take.imageW === IW, `reads ${take.frames.length} frames back`);
  const f0 = take.frames[0], D = f0.depth();
  check(D.d.length === DW * DH && Math.abs(D.d[0] - 6) < 0.01 && D.c[0] === 2, 'depth and confidence decode (f16, DEFLATE)');
  const [su, sv] = displayToSensor(0.25, 0.75, 'portrait');
  check(Math.abs(su - 0.75) < 1e-9 && Math.abs(sv - 0.75) < 1e-9, 'portrait display point maps onto the sensor');

  const R = compareTake(take, { W: DISP.W, H: DISP.H, t, lm, world, P: { address: { k: 0 }, top: { k: 60 }, impact: { k: 90 } }, heightM: 1.8 });
  console.log(formatReport(R).replace(/^/gm, '    '));
  check(R.take.orientationCheck.best === 'portrait', 'orientation check finds portrait');
  check(R.depth.withDepth === N && R.depth.newMapsPerSecond > 54, `depth on every frame, ${R.depth.newMapsPerSecond} new maps a second in the downswing (60 fps take)`);
  const top = R.phases.top, imp = R.phases.impact;
  check(Math.abs(Math.abs(top.hipTurnLidar) - 45) <= 4, `hip turn at the top read from depth: ${top.hipTurnLidar}° (true 45°)`);
  check(Math.abs(Math.abs(top.shoulderTurnLidar) - 70) <= 6, `shoulder turn at the top read from depth: ${top.shoulderTurnLidar}° (true 70°)`);
  check(Math.abs(Math.abs(top.hipTurnModel) - 27) <= 3, `model's turn kept apart: ${top.hipTurnModel}° (60% of 45°)`);
  check(Math.abs(top.hipCentreAlongCameraCm - 5) <= 1.5, `hips moved ${top.hipCentreAlongCameraCm} cm along the camera axis at the top (true 5)`);
  check(Math.abs(imp.hipCentreAlongCameraCm + 3) <= 1.5, `hips at impact ${imp.hipCentreAlongCameraCm} cm (true -3)`);
  check(Math.abs(R.scale.golferDistanceM - 2.92) <= 0.05, `golfer distance ${R.scale.golferDistanceM} m (surface at 2.92)`);
  check(R.jointsRelativeToHips.lsh.corr > 0.9 && R.jointsRelativeToHips.lsh.seen > 0.9, 'shoulder depth follows the model in step');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
