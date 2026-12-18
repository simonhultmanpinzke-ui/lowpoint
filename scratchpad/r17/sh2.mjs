import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
const id = process.argv[2] || 'fo-60-2'; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs); const cm = 180 / body.hPx;
console.log(JSON.stringify(P), 'relab', JSON.stringify(keep.relab)?.slice(0, 200));
const r = (p) => p.slice(0, 2).map(Math.round).join(',');
for (let k = P.P1; k <= P.P5; k += 4) console.log(k, 'truth', r(film.frames[k].lm[11]), r(film.frames[k].lm[12]), '| raw', r(body.lm[k][11]), r(body.lm[k][12]), '| out', r(keep.lm[k][11]), r(keep.lm[k][12]), '| err', [11, 12].map((j) => (Math.hypot(keep.lm[k][j][0] - film.frames[k].lm[j][0], keep.lm[k][j][1] - film.frames[k].lm[j][1]) * cm).toFixed(1)).join(' '));
