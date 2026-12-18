// per-frame club: truth head, solved head, conf, seen path   node scratchpad/bench/club.mjs fo-60-1 [from] [to]
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id); const keep = {};
runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
console.log(JSON.stringify(P));
const a = +(process.argv[3] ?? P.P1), b = +(process.argv[4] ?? P.P10);
const r = (p) => (p ? p.map((v) => Math.round(v)).join(',') : '-');
for (let k = a; k <= b; k++) { const f = film.frames[k], c = keep.club[k], s = keep.seen[k];
  const th = Math.atan2(f.head[1] - f.butt[1], f.head[0] - f.butt[0]) * 180 / Math.PI;
  const tl = Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]) / keep.L0; console.log(k, 'grip', r(f.butt), r(keep.disp[k]?.grip), 'tlen', tl.toFixed(2), 'truth', r(f.head), 'th', th.toFixed(0), '| solved', r(keep.disp[k]?.head), 'th', c?.theta?.toFixed(0), 'len', c?.len?.toFixed(2), 'conf', c?.conf?.toFixed(2), '| path', r(s?.head), s ? (s.seen ? 'S' : 'b') : '');
}
