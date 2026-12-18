// per-frame club at any fps: node club.mjs <view> <fs> <seed> [from] [to] [step]
import { runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const [view, fs, seed] = [process.argv[2], +process.argv[3], +process.argv[4]];
const keep = {}; runScenario({ id: 'x', view, fs, seed, extra: 0, keep }); const film = filmed(view, fs, {}); const P = film.P;
console.log(JSON.stringify(P));
const a = +(process.argv[5] ?? P.P1), b = +(process.argv[6] ?? P.P10), st = +(process.argv[7] ?? 1);
const r = (p) => (p ? p.map((v) => Math.round(v)).join(',') : '-');
for (let k = a; k <= b; k += st) { const f = film.frames[k], c = keep.club[k], s = keep.seen[k];
  const th = Math.atan2(f.head[1] - f.butt[1], f.head[0] - f.butt[0]) * 180 / Math.PI;
  const tl = Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]) / keep.L0;
  const pe = s ? Math.hypot(s.head[0] - f.head[0], s.head[1] - f.head[1]).toFixed(0) : '';
  console.log(k, 'tlen', tl.toFixed(2), 'truth', r(f.head), 'th', th.toFixed(0), '| solved', r(keep.disp[k]?.head), 'th', c?.theta?.toFixed(0), 'len', c?.len?.toFixed(2), 'conf', c?.conf?.toFixed(2), '| path', r(s?.head), s ? (s.seen ? 'S' : 'b') : '', pe);
}
