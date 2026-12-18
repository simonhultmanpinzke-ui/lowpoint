import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const id = process.argv[2], a = +process.argv[3], b = +process.argv[4];
const sc = SCENARIOS.find((s) => s.id === id); globalThis.__dbgLn = [];
const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra });
for (let k = a; k <= b; k++) { const f = film.frames[k]; const tl = Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]) / keep.L0;
  console.log(k, 'truth', tl.toFixed(2), 'raw', (globalThis.__dbgLn[k] ?? NaN).toFixed?.(2), 'lF', keep.club[k].len.toFixed(2), 'q', keep.solve.q[k].toFixed(2)); }
