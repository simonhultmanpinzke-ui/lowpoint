import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
for (const sc of SCENARIOS.filter((s) => s.view === 'dtl')) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  for (let k = P.P4; k <= P.P10; k++) { const c = keep.club[k], f = film.frames[k], d = keep.disp[k]; if (!c || c.conf < 0.45) continue;
    const tl = Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]) / keep.L0; if (tl < 0.5) continue;
    const r = c.len / tl; if (r > 1.15 || r < 0.85) console.log(sc.id, k, 'P7', P.P7, 'tlen', tl.toFixed(2), 'len', c.len.toFixed(2), 'disp len', (Math.hypot(d.head[0] - d.grip[0], d.head[1] - d.grip[1]) / keep.L0).toFixed(2), 'conf', c.conf.toFixed(2), 'err px', Math.hypot(d.head[0] - f.head[0], d.head[1] - f.head[1]).toFixed(0)); }
}
