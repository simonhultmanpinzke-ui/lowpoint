// intro clip: the drawn path (clubSeenPath) against the truth for a few face-on bars
import { readFileSync } from 'node:fs';
import { clubSeenPath } from '../../src/engine/smooth.js';
const T = JSON.parse(readFileSync('scratchpad/r20/fo60/truth.json')), D = JSON.parse(readFileSync(process.argv[2] || 'scratchpad/r37/fo60club_r10.json'));
const n = Math.min(T.frames.length, D.club.length);
let sn = 0, sd = 0; for (let k = 0; k < n; k++) { const c = D.club[k], t = T.frames[k]; if (!c || c[2] < 0.6) continue; sn += c[0] * t.head[0] + c[1] * t.head[1]; sd += t.head[0] ** 2 + t.head[1] ** 2; }
const s = sn / sd, L = Math.hypot(T.frames[0].head[0] - T.frames[0].butt[0], T.frames[0].head[1] - T.frames[0].butt[1]) * s;
const club = D.club.map((c) => c && { head: [c[0], c[1]], grip: [c[0], c[1]], conf: c[2], ...(c[3] ? { flip: true } : {}) });
const disp = D.clubDisp.map((c) => c && { head: c, grip: c });
const k1 = Math.round(T.P.P1 / 2), k10 = Math.min(n - 1, Math.round(T.P.P10 / 2)), kI = D.P.P7;
for (const minConf of [0.3, 0.25, 0.2]) {
  const sp = clubSeenPath(club, disp, { view: 'fo', minConf, impact: { k: kI, head: disp[k1]?.head } });
  const e = []; let seen = 0;
  for (let k = k1; k <= k10; k++) { if (!sp[k]) continue; if (sp[k].seen) seen++; e.push(Math.hypot(sp[k].head[0] - T.frames[k].head[0] * s, sp[k].head[1] - T.frames[k].head[1] * s) / L); }
  e.sort((a, b) => a - b);
  console.log(minConf, 'frames', e.length, 'seen', seen, 'mean', (e.reduce((a, b) => a + b, 0) / e.length).toFixed(3), 'p90', e[Math.floor(0.9 * (e.length - 1))].toFixed(3));
}
