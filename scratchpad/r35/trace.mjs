// Print a clip's motion per frame: time, energy, centre x, centre y (as the offline test measures them).
import { execFileSync } from 'node:child_process';
import { frameMotion } from '../../src/engine/swingdetect.js';
const [file, a = '0', z = '99'] = process.argv.slice(2);
const W = 72, H = 96, FPS = 30;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${FPS},scale=${W}:${H}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
let prev = null; const out = [];
for (let i = 0; i < raw.length / (W * H); i++) {
  const cur = raw.subarray(i * W * H, (i + 1) * W * H), m = frameMotion(cur, prev, W, H); prev = cur;
  const t = i / FPS; if (t >= +a && t <= +z && m.e > 0.004) out.push(`${t.toFixed(2)} ${m.e.toFixed(3)} ${m.cx.toFixed(2)} ${m.cy.toFixed(2)}`);
}
console.log(out.join('\n'));
