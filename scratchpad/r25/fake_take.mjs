// Builds a stand-in LiDAR take for a real dump: depth painted from the body model at the tracked joints,
// so compare.mjs can be smoke-tested on the shape of real tracking data.  node fake_take.mjs <dump.json> <out dir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
const [dumpPath, dir] = process.argv.slice(2);
const D = JSON.parse(readFileSync(dumpPath, 'utf8'));
mkdirSync(dir, { recursive: true });
const IW = D.W * 2, IH = D.H * 2, DW = 256, DH = Math.round(256 * D.H / D.W), f = IW * 0.8;
const toHalf = (v) => { const u = new Uint32Array(new Float32Array([v]).buffer)[0]; const s = (u >> 16) & 0x8000, e = ((u >> 23) & 0xff) - 112, m = u & 0x7fffff; return e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | Math.round(m / 8192); };
const out = [Buffer.from('LPLD', 'latin1'), Buffer.from(new Uint32Array([1, IW, IH]).buffer)];
for (let k = 0; k < D.t.length; k++) {
  const d = new Float32Array(DW * DH).fill(6), c = new Uint8Array(DW * DH).fill(2);
  const lm = D.lm[k], w = D.world[k];
  if (lm && w) {
    const hz = (w[23][2] + w[24][2]) / 2;
    for (let j = 0; j < 33; j++) {
      if (!lm[j] || !w[j]) continue;
      const z = 3 + (w[j][2] - hz) - 0.08, x0 = lm[j][0] / D.W * DW, y0 = lm[j][1] / D.H * DH, r = 4;
      for (let y = Math.floor(y0 - r); y <= y0 + r; y++) for (let x = Math.floor(x0 - r); x <= x0 + r; x++) {
        if (x >= 0 && y >= 0 && x < DW && y < DH && (x - x0) ** 2 + (y - y0) ** 2 <= r * r) d[y * DW + x] = Math.min(d[y * DW + x], z);
      }
    }
  }
  const raw = Buffer.alloc(DW * DH * 3);
  for (let i = 0; i < DW * DH; i++) raw.writeUInt16LE(toHalf(d[i]), 2 * i);
  Buffer.from(c).copy(raw, DW * DH * 2);
  const pay = deflateRawSync(raw), r = Buffer.alloc(120);
  r.writeDoubleLE(D.t[k], 0); r[8] = 3; r.writeUInt16LE(DW, 10); r.writeUInt16LE(DH, 12); r.writeUInt32LE(pay.length, 16);
  [f, 0, 0, 0, f, 0, IW / 2, IH / 2, 1].forEach((v, i) => r.writeFloatLE(v, 20 + i * 4));
  out.push(r, pay);
}
writeFileSync(join(dir, 'depth.lpd'), Buffer.concat(out));
const fps = Math.round(1 / (D.t[1] - D.t[0]));
writeFileSync(join(dir, 'meta.json'), JSON.stringify({ version: 1, device: 'stand-in', fps, orientation: 'landscapeRight', seconds: D.t[D.t.length - 1], frames: D.t.length, depthFrames: D.t.length }));
console.log('wrote', dir, D.t.length, 'frames at', fps, 'fps', IW + 'x' + IH, 'depth', DW + 'x' + DH);
