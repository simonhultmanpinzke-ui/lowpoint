// Feed a video's motion (as the recorder measures it) to the swing detector and print what it reports.
// Usage: node offline.mjs <video> [sensitivity] [loops]
import { execFileSync } from 'node:child_process';
import { SwingDetector, frameMotion } from '../../src/engine/swingdetect.js';
const [file, sens = 'normal', loops = '1'] = process.argv.slice(2);
const W = 72, H = 96, FPS = 30;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${FPS},scale=${W}:${H}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const n = raw.length / (W * H);
const d = new SwingDetector({ sensitivity: sens });
let prev = null, t = 0;
const es = [];
for (let L = 0; L < +loops; L++) for (let i = 0; i < n; i++) {
  const cur = raw.subarray(i * W * H, (i + 1) * W * H);
  const m = frameMotion(cur, prev, W, H);
  prev = cur;
  const ev = d.feed(t, m.e, m.cx, m.cy);
  es.push(m.e);
  if (ev) console.log(t.toFixed(2), JSON.stringify(ev, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  if (d.lastReject) { console.log(t.toFixed(2), 'reject', JSON.stringify(d.lastReject, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)); d.lastReject = null; }
  t += 1 / FPS;
}
const row = (a, b) => es.slice(a, b).map((e) => e < 0.003 ? '.' : e < 0.01 ? ':' : e < 0.03 ? 'o' : e < 0.08 ? 'O' : '#').join('');
console.log('energy (1 char per frame):'); for (let i = 0; i < Math.min(es.length, n); i += 90) console.log(String(i).padStart(4), row(i, i + 90));
console.log('floor', d.floor.toFixed(4), 'on', d.on.toFixed(4));
