import { execFileSync } from 'node:child_process';
import { frameMotion } from '../../src/engine/swingdetect.js';
const W = 72, H = 96;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', process.argv[2], '-vf', `fps=30,scale=${W}:${H}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
let prev = null; const out = [];
for (let i = 0; i < raw.length / (W * H); i++) { const cur = raw.subarray(i * W * H, (i + 1) * W * H); const m = frameMotion(cur, prev, W, H); prev = cur; if (m.e > 0.006) out.push(`${(i / 30).toFixed(2)}:${m.e.toFixed(3)}/${m.cx.toFixed(2)},${m.cy.toFixed(2)}`); }
console.log(out.join('  '));
