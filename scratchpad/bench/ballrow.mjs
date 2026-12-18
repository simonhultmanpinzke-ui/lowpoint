// per frame through the downswing: was it seen, drawn head, true head, error (px)
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const id = process.argv[2] || 'fo-60-1';
const sc = SCENARIOS.find((s) => s.id === id); const keep = {}; runScenario({ ...sc, keep });
const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
console.log(id, 'P4', P.P4, 'P5', P.P5, 'P6', P.P6, 'P7', P.P7, 'P8', P.P8, 'P9', P.P9);
for (let k = P.P4 - 2; k <= P.P9 + 2; k++) { const q = keep.seen[k], t = film.frames[k].head, c = keep.club[k];
  console.log(String(k).padStart(4), q ? (q.seen ? 'S' : '-') : ' ', 'conf', (c?.conf ?? 0).toFixed(2), 'drawn', q ? q.head.map((v) => v.toFixed(0)).join(',') : '      ', 'true', t.map((v) => v.toFixed(0)).join(','), q ? Math.hypot(q.head[0] - t[0], q.head[1] - t[1]).toFixed(0) : ''); }
