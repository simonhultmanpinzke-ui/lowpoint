// Look at one scoreboard scenario: frames at the positions with the truth (green club, white dots) and the
// tracking (orange club, pink dots, the drawn path in yellow).  node bench/track/peek.mjs dtl-60-1 out.png
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { W, H, filmed, render, backdrop } from './scene.mjs';
import { SCENARIOS, runScenario } from './run.mjs';

const id = process.argv[2] || 'dtl-60-1', outFile = process.argv[3] || `peek-${id}.png`;
const sc = SCENARIOS.find((s) => s.id === id);
const keep = {};
const r = runScenario({ ...sc, keep });
const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const plate = backdrop(sc.seed);
const Ps = (process.argv[4] || 'P3,P4,P5,P6,P7,P10').split(',');
const S = 1, cols = Ps.length, rows = Math.ceil(Ps.length / cols), TW = W / S, TH = H / S;
const img = new Uint8Array(cols * TW * rows * TH * 3);
const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= cols * TW || y >= rows * TH) return; const i = (y * cols * TW + x) * 3; img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; };
const seg = (ox, oy, a, b, c, w = 1) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) / S; for (let t = 0; t <= L; t += 0.5) { const x = ox + (a[0] + (b[0] - a[0]) * t / (L || 1)) / S, y = oy + (a[1] + (b[1] - a[1]) * t / (L || 1)) / S; for (let dx = -w + 1; dx < w; dx++) for (let dy = -w + 1; dy < w; dy++) put(x + dx, y + dy, c); } };
const dot = (ox, oy, p, c, r = 2) => { for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (dx * dx + dy * dy <= r * r) put(ox + p[0] / S + dx, oy + p[1] / S + dy, c); };
Ps.forEach((P, i) => {
  const k = /^\d+$/.test(P) ? +P : film.P[P], ox = (i % cols) * TW, oy = Math.floor(i / cols) * TH;
  const g = render(film, k, plate, sc.seed);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const v = g[(y * S) * W + x * S]; put(ox + x, oy + y, [v, v, v]); }
  const f = film.frames[k];
  for (let j = film.P.P1; j < k; j++) if (keep.seen[j] && keep.seen[j + 1]) seg(ox, oy, keep.seen[j].head, keep.seen[j + 1].head, [255, 220, 0]);
  seg(ox, oy, f.butt, f.head, [40, 220, 60], 2);
  if (keep.disp[k]) seg(ox, oy, keep.disp[k].grip, keep.disp[k].head, [255, 110, 20], 1);
  for (const j of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { dot(ox, oy, f.lm[j], [255, 255, 255], 2); dot(ox, oy, keep.lm[k][j], [240, 80, 160], 1); }
});
// minimal PNG
const w = cols * TW, h = rows * TH, raw = Buffer.alloc((w * 3 + 1) * h);
for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(img.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); }
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(outFile, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(JSON.stringify(r.club), outFile);
