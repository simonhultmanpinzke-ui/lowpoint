// intro figure's face-on clip (real MediaPipe + the app's solver): drawn-club head error by confidence
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('scratchpad/r20/fo60/truth.json')), D = JSON.parse(readFileSync(process.argv[2] || 'scratchpad/r37/fo60club_r10.json'));
const n = Math.min(T.frames.length, D.club.length);
// scale video px -> analysis px from the clear frames
let sn = 0, sd = 0; for (let k = 0; k < n; k++) { const c = D.club[k], t = T.frames[k]; if (!c || c[2] < 0.6) continue; sn += c[0] * t.head[0] + c[1] * t.head[1]; sd += t.head[0] ** 2 + t.head[1] ** 2; }
const s = sn / sd, L = Math.hypot(T.frames[0].head[0] - T.frames[0].butt[0], T.frames[0].head[1] - T.frames[0].butt[1]) * s;
console.log('scale', s.toFixed(4), 'club px', L.toFixed(0));
const bins = [0, 0.1, 0.2, 0.25, 0.3, 0.45, 2], acc = bins.slice(0, -1).map(() => []);
const k1 = Math.round(T.P.P1 / 2), k10 = Math.round(T.P.P10 / 2);
for (let k = k1; k <= Math.min(n - 1, k10); k++) { const c = D.club[k], t = T.frames[k]; if (!c) continue;
  const i = bins.findIndex((b, j) => c[2] >= b && c[2] < bins[j + 1]); acc[i].push([Math.hypot(c[0] - t.head[0] * s, c[1] - t.head[1] * s) / L, k]); }
const q = (a, p) => { const x = a.map((v) => v[0]).sort((u, v) => u - v); return x.length ? x[Math.floor(p * (x.length - 1))].toFixed(3) : '-'; };
acc.forEach((a, i) => console.log(`${bins[i]}-${bins[i + 1]} n ${a.length} med ${q(a, 0.5)} p90 ${q(a, 0.9)} frames ${a.map((v) => v[1]).join(',')}`));
