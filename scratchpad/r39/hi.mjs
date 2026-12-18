// the scoreboard's scenarios at another frame rate (default 240): node hi.mjs [fs] [view] [seed]
import { runScenario } from '../../bench/track/run.mjs';
const fs = +(process.argv[2] || 240), views = process.argv[3] ? [process.argv[3]] : ['fo', 'dtl'], seeds = process.argv[4] ? [+process.argv[4]] : [1];
for (const view of views) for (const seed of seeds) {
  const t0 = Date.now();
  const r = runScenario({ id: `${view}-${fs}-${seed}`, view, fs, seed, extra: 0 });
  const f = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-');
  console.log(r.id, 'body', f(r.body.all), 'wrDown', f(r.body.wristsDown), '| head', f(r.club.head), 'back', f(r.club.headBack), 'down', f(r.club.headDown), 'thru', f(r.club.headThrough), 'grip', f(r.club.grip), 'path', f(r.club.path), 'p90', f(r.club.pathP90), 'seen', (r.club.seen * 100).toFixed(0) + '%', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
