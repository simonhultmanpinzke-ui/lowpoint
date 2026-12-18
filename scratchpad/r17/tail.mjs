import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
for (const sc of SCENARIOS.filter((s) => s.view === 'dtl')) {
  const keep = {}; runScenario({ ...sc, keep });
  const q = keep.solve.q; const n = q.length; let a = n - 1; while (a >= 0 && !(q[a] >= 0.22)) a--;
  console.log(sc.id, 'n', n, 'lastSeen', a, 'q', Array.from(q.slice(a - 6, a + 3), (v) => v.toFixed(2)).join(' '), 'len', keep.club.slice(a - 6, a + 1).map((c) => c.len.toFixed(2)).join(' '));
}
