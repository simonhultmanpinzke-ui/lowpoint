// face on: per-frame shoulder errors (px), lm and display (shDisp), and whether the labels are crossed
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
const tr0 = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const P = film.P; const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
console.log(JSON.stringify(P), 'relabelled', JSON.stringify(keep.relab));
const step = +(process.argv[3] || 2);
for (let k = P.P1; k <= P.P10; k += step) { const t = film.frames[k].lm, l = keep.lm[k], s = keep.shDisp?.[k];
  const e11 = d(l[11], t[11]), e12 = d(l[12], t[12]), x = d(l[11], t[12]) + d(l[12], t[11]);
  const r = (p) => p.slice(0, 2).map(Math.round).join(',');
  console.log(k, 'truth', r(t[11]), r(t[12]), '| lm', r(l[11]), r(l[12]), 'err', e11.toFixed(0), e12.toFixed(0), 'crossedErr', (x / 2).toFixed(0), s ? '| disp ' + r(s[11]) + ' ' + r(s[12]) + ' err ' + d(s[11], t[11]).toFixed(0) + ' ' + d(s[12], t[12]).toFixed(0) : '');
}
