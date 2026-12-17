// the drawn path's shape, not its timing: for each true clubhead point (P1..P10, in frame) the distance to the
// drawn polyline, and for each drawn segment point the distance to the true path (cm)
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed, W, H } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
const segD = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy; let t = L ? ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); };
const polyD = (p, pts) => { let m = Infinity; for (let i = 1; i < pts.length; i++) m = Math.min(m, segD(p, pts[i - 1], pts[i])); return m; };
const only = process.argv[2];
const tot = { t2d: [], d2t: [] };
for (const sc of SCENARIOS) {
  if (only && !sc.id.startsWith(only)) continue;
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs); const cm = 180 / body.hPx;
  const inF = (t) => t[0] >= 0 && t[0] < W && t[1] >= 0 && t[1] < H;
  const drawn = [], truth = [];
  for (let k = P.P1; k <= P.P10; k++) { if (keep.seen[k]) drawn.push(keep.seen[k].head); const t = film.frames[k].head; if (inF(t)) truth.push(t); }
  // truth path densified: every 1/8 frame along the true head
  const t2d = truth.map((t) => polyD(t, drawn) * cm);
  const dense = []; for (let i = 1; i < drawn.length; i++) for (let s = 0; s < 8; s++) { const a = drawn[i - 1], b = drawn[i]; dense.push([a[0] + (b[0] - a[0]) * s / 8, a[1] + (b[1] - a[1]) * s / 8]); }
  const d2t = dense.filter(inF).map((p) => polyD(p, truth) * cm);
  const m = (a) => a.reduce((x, y) => x + y, 0) / a.length, p90 = (a) => a.slice().sort((x, y) => x - y)[Math.floor(0.9 * (a.length - 1))];
  tot.t2d.push(m(t2d)); tot.d2t.push(m(d2t));
  console.log(sc.id.padEnd(9), 'truth->drawn', m(t2d).toFixed(1).padStart(6), 'p90', p90(t2d).toFixed(1).padStart(6), '| drawn->truth', m(d2t).toFixed(1).padStart(6), 'p90', p90(d2t).toFixed(1).padStart(6));
}
const m = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log('mean     truth->drawn', m(tot.t2d).toFixed(2), '| drawn->truth', m(tot.d2t).toFixed(2));
