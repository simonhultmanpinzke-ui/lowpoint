// per-frame elbow and wrist errors (px), raw (simulated) vs final
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const raw = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
const P = film.P; const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
console.log(JSON.stringify(P));
const step = +(process.argv[3] || 1);
for (let k = P.P1; k <= P.P10; k += step) { const t = film.frames[k].lm, l = keep.lm[k], r = raw.lm[k];
  const f = (j) => `${d(r[j], t[j]).toFixed(0)}>${d(l[j], t[j]).toFixed(0)}`;
  console.log(k, 'el13', f(13), 'el14', f(14), 'wr15', f(15), 'wr16', f(16), 'sh11', f(11), 'sh12', f(12));
}
