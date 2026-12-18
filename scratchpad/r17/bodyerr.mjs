// body error by joint group and phase for one scenario (cm)
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
const id = process.argv[2] || 'fo-30-2'; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs); const cm = 180 / body.hPx;
const G = { sh: [11, 12], el: [13, 14], wr: [15, 16], hip: [23, 24] };
const ph = [['P1-P4', P.P1, P.P4], ['P4-P5', P.P4, P.P5], ['P5-P8', P.P5, P.P8], ['P8-P10', P.P8, P.P10]];
for (const [g, js] of Object.entries(G)) {
  const row = ph.map(([name, a, b]) => { const e = []; for (let k = a; k <= b; k++) for (const j of js) e.push(Math.hypot(keep.lm[k][j][0] - film.frames[k].lm[j][0], keep.lm[k][j][1] - film.frames[k].lm[j][1]) * cm); return `${name} ${(e.reduce((x, y) => x + y, 0) / e.length).toFixed(1)}`; });
  const raw = ph.map(([name, a, b]) => { const e = []; for (let k = a; k <= b; k++) for (const j of js) e.push(Math.hypot(body.lm[k][j][0] - film.frames[k].lm[j][0], body.lm[k][j][1] - film.frames[k].lm[j][1]) * cm); return (e.reduce((x, y) => x + y, 0) / e.length).toFixed(1); });
  console.log(g.padEnd(4), row.join('  '), '| raw model', raw.join(' '));
}
for (let k = P.P5 - 2; k <= P.P8 + 1; k++) console.log(k, [15, 16].map((j) => `${j}: t ${film.frames[k].lm[j].slice(0, 2).map(Math.round)} raw ${body.lm[k][j].slice(0, 2).map(Math.round)} out ${keep.lm[k][j].slice(0, 2).map(Math.round)}`).join(' | '));
