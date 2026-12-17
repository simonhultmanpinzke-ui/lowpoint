// how right is the solved club in frames below the seen bar? head error (px) by conf band, all scenarios
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const bands = [[0, 0.1], [0.1, 0.2], [0.2, 0.3], [0.3, 0.45], [0.45, 2]];
const acc = bands.map(() => []);
for (const sc of SCENARIOS) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  for (let k = P.P1; k <= P.P10; k++) { const c = keep.club[k], f = film.frames[k]; if (!c || !keep.disp[k]) continue;
    const t = f.head; if (t[0] < 0 || t[0] >= 480 || t[1] < 0 || t[1] >= 640) continue;
    const e = Math.hypot(c.head[0] - t[0], c.head[1] - t[1]);
    const bi = bands.findIndex(([a, b]) => c.conf >= a && c.conf < b); acc[bi].push([e, sc.view, c.flip ? 1 : 0]); }
}
for (let i = 0; i < bands.length; i++) { const v = acc[i];
  for (const view of ['dtl', 'fo']) { const e = v.filter((x) => x[1] === view).map((x) => x[0]).sort((a, b) => a - b);
    if (!e.length) continue; const m = (q) => e[Math.floor(q * (e.length - 1))].toFixed(0);
    console.log(bands[i].join('-'), view, 'n', e.length, 'median', m(0.5), 'p75', m(0.75), 'p90', m(0.9), 'under 30px', (e.filter((x) => x < 30).length / e.length).toFixed(2)); } }
