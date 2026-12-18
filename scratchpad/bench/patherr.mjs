// the drawn path's error (px), split into seen frames and straight-line gaps, per scenario
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed, W, H } from '../../bench/track/scene.mjs';
for (const sc of SCENARIOS) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  const s = [], g = [], ph = { back: [], down: [], thru: [] };
  for (let k = P.P1; k <= P.P10; k++) { const q = keep.seen[k], t = film.frames[k].head; if (!q || t[0] < 0 || t[0] >= W || t[1] < 0 || t[1] >= H) continue;
    const e = Math.hypot(q.head[0] - t[0], q.head[1] - t[1]); (q.seen ? s : g).push(e); (k < P.P4 ? ph.back : k < P.P7 ? ph.down : ph.thru).push(e); }
  const m = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(0) : '-');
  console.log(sc.id.padEnd(9), 'seen', String(s.length).padStart(3), m(s).padStart(4), '| gap', String(g.length).padStart(3), m(g).padStart(4), '| back', m(ph.back), 'down', m(ph.down), 'thru', m(ph.thru));
}
