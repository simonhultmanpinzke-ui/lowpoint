// pre-pass impact frame (before the club is solved, as analysis.js does) against the truth, on the scoreboard's
// simulated bodies, the intro figure's face-on clip and the GolfDB fixture.  node scratchpad/r23/imp.mjs
import fs from 'node:fs';
import { SCENARIOS } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
import { smoothTrack } from '../../src/engine/track.js';
import { calibrateView, canonSeries } from '../../src/engine/geometry.js';
import { detectSwingEvents } from '../../src/engine/events.js';
const M = JSON.parse(fs.readFileSync(new URL('../../assets/demo-swing.json', import.meta.url)));
function series(view, canon, t) {
  const N = NaN, P = view === 'fo' ? (q) => [q[0], N, q[1], q[2]] : (q) => [N, q[0], q[1], q[2]];
  return { t, p: (k, j) => (canon[k] ? P(canon[k][j]) : [N, N, N, 0]), club: () => null, spot: null };
}
function pre(tr, fs, addrK) {
  smoothTrack(tr, fs, 'swing');
  const cal = calibrateView(tr, addrK, { hand: 'right', heightM: 1.8 });
  const canon = canonSeries(tr, cal), t = tr.lm.map((_, i) => i / fs);
  const ev = detectSwingEvents(series(tr.view, canon, t), 'right', addrK);
  return ev;
}
const rows = []; globalThis.__dbgImp = [];
for (const sc of SCENARIOS) {
  const film = filmed(sc.view, sc.fs, { extra: sc.extra });
  const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
  const tr = { view: sc.view, W: 960, H: 720, lm: body.lm, world: body.world };
  const ev = pre(tr, sc.fs, film.P.P1);
  const truth = (M.P.P7 / M.fps) * sc.fs, top = (M.P.P4 / M.fps) * sc.fs;
  const e = ev.P.P7.k - truth;
  rows.push([sc.id, e]); console.log('   dbg', JSON.stringify(globalThis.__dbgImp.pop()));
  console.log(sc.id.padEnd(9), 'P7 det', ev.P.P7.k, 'truth', truth.toFixed(2), 'err', e.toFixed(2), 'frames =', (e / sc.fs * 1000).toFixed(0), 'ms', ev.P.P7.method, '| P4 det', ev.P.P4.k, 'truth', top.toFixed(1));
}
// intro figure face on (60 fps), lm from the app's run
{
  const j = JSON.parse(fs.readFileSync(new URL('../r17/fo60_r22.json', import.meta.url)));
  const T = JSON.parse(fs.readFileSync(new URL('../r20/fo60/truth.json', import.meta.url)));
  const f0 = T.frames[0].f, df = T.frames[1].f - T.frames[0].f;
  const truth = (T.P.P7 - f0) / df;
  const tr = { view: 'fo', W: T.W, H: T.H, lm: j.lm.map((f) => f && f.map((p) => p.slice())), world: j.lm.map(() => null) };
  try { const ev = pre(tr, 60, 0); console.log('intro-fo60', 'P7 det', ev.P.P7.k, 'truth', truth.toFixed(2), 'err', (ev.P.P7.k - truth).toFixed(2), ev.P.P7.method); } catch (e) { console.log('intro-fo60 failed', e.message); }
}
