import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { BIN, NB } from '../../src/engine/clubsolve.js';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
const L = (f) => Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]);
const L0t = L(film.frames[P.P1]);
for (let k = P.P1; k <= P.P10; k += 2) { const th = keep.solve.theta[k], q = keep.solve.q[k]; const b = ((Math.round(th / BIN) % NB) + NB) % NB; const e = keep.prof[k]?.ext[b];
  console.log(k, 'q', q.toFixed(2), 'ext/L0', (e / keep.L0).toFixed(2), 'true', (L(film.frames[k]) / L0t).toFixed(2), 'drawn', keep.club[k].len.toFixed(2)); }
