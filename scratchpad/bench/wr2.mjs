// raw (simulated body) vs final wrists, and the club's grip, per frame through the downswing
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const raw = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
const P = film.P; const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
console.log(JSON.stringify(P));
for (let k = P.P4 - 2; k <= P.P10; k++) { const t = film.frames[k].lm, l = keep.lm[k], r = raw.lm[k];
  const tm = mid(t[15], t[16]), lmid = mid(l[15], l[16]), rmid = mid(r[15], r[16]);
  const g = keep.disp[k]?.grip, c = keep.club[k];
  console.log(k, 'raw', d(rmid, tm).toFixed(0), 'final', d(lmid, tm).toFixed(0), '| grip', g ? d(g, film.frames[k].butt).toFixed(0) : '-', 'conf', c?.conf?.toFixed(2), '| hands move', k ? d(tm, mid(film.frames[k-1].lm[15], film.frames[k-1].lm[16])).toFixed(0) : '');
}
