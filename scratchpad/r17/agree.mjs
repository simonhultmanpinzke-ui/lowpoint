// is the frame's own strongest line the solved shaft? head error by conf band, split by agreement
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { BIN } from '../../src/engine/clubsolve.js';
const view = process.argv[2] || 'fo', tol = +(process.argv[3] || 6);
const bands = [[0, 0.1], [0.1, 0.2], [0.2, 0.3], [0.3, 0.45], [0.45, 9]];
const acc = bands.map(() => ({ y: [], n: [] }));
for (const sc of SCENARIOS.filter((s) => s.view === view)) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  for (let k = P.P1; k <= P.P10; k++) {
    const c = keep.club[k], d = keep.disp[k], f = film.frames[k], p = keep.prof[k]; if (!c || !d || !p) continue;
    let bi = 0; for (let i = 1; i < p.sc.length; i++) if (p.sc[i] > p.sc[bi]) bi = i;
    const th = keep.solve.theta[k], da = Math.abs(((bi * BIN - th) % 360 + 540) % 360 - 180);
    const e = Math.hypot(d.head[0] - f.head[0], d.head[1] - f.head[1]) / keep.L0;
    const b = bands.findIndex(([lo, hi]) => c.conf >= lo && c.conf < hi);
    (da <= tol ? acc[b].y : acc[b].n).push(e);
  }
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))].toFixed(3) : '  -  '; };
bands.forEach(([lo, hi], i) => console.log(`${lo}-${hi}`.padEnd(9), 'agree n', String(acc[i].y.length).padStart(3), 'med', q(acc[i].y, 0.5), 'p90', q(acc[i].y, 0.9), '| other n', String(acc[i].n.length).padStart(3), 'med', q(acc[i].n, 0.5), 'p90', q(acc[i].n, 0.9)));
