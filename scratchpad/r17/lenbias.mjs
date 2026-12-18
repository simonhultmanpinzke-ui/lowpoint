// down the line: drawn length / true length in clearly seen frames, by phase
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const out = {};
for (const sc of SCENARIOS.filter((s) => s.view === 'dtl')) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  for (let k = P.P1; k <= P.P10; k++) { const c = keep.club[k], f = film.frames[k]; if (!c || c.conf < 0.45) continue;
    const tl = Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]) / keep.L0; if (tl < 0.5) continue;
    const ph = k <= P.P4 ? 'back' : k <= P.P7 ? 'down' : 'thru'; (out[ph] ||= []).push(c.len / tl); }
}
for (const [ph, a] of Object.entries(out)) { a.sort((x, y) => x - y); console.log(ph, 'n', a.length, 'median', a[a.length >> 1].toFixed(3), 'p10', a[Math.floor(0.1 * a.length)].toFixed(3), 'p90', a[Math.floor(0.9 * a.length)].toFixed(3)); }
