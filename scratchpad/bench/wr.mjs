import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const P = film.P; const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
console.log(JSON.stringify(P));
for (let k = P.P4 - 2; k <= P.P8 + 2; k++) { const t = film.frames[k].lm, l = keep.lm[k];
  const e15 = d(l[15], t[15]), e16 = d(l[16], t[16]), x15 = d(l[15], t[16]), x16 = d(l[16], t[15]);
  const e13 = d(l[13], t[13]), x13 = d(l[13], t[14]);
  console.log(k, 'wr', e15.toFixed(0), e16.toFixed(0), 'crossed', x15.toFixed(0), x16.toFixed(0), 'el', e13.toFixed(0), x13.toFixed(0), 'vis', l[15][3].toFixed(2)); }
