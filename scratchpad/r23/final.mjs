// the final impact frame (after the club is solved, as analysis.js finds it) against the truth on the
// scoreboard swings; KDET=1 solves the club with the app's own first impact (as the app does)
import fs from 'node:fs';
import { SCENARIOS, runScenario } from './run_off.mjs';
import { calibrateView, canonSeries, toCanon } from '../../src/engine/geometry.js';
import { detectSwingEvents } from '../../src/engine/events.js';
const M = JSON.parse(fs.readFileSync(new URL('../../assets/demo-swing.json', import.meta.url)));
const only = process.argv[2];
let sum = 0, cnt = 0;
for (const sc of SCENARIOS) {
  if (only && !sc.id.startsWith(only)) continue;
  const keep = {}; runScenario({ ...sc, keep });
  const tr = keep.tr, fsr = sc.fs, addrK = tr.seedK;
  const cal = calibrateView(tr, addrK, { hand: 'right', heightM: 1.8 }), canon = canonSeries(tr, cal);
  const club = tr.club.map((c) => ({ grip: toCanon(cal, c.grip[0], c.grip[1]), head: toCanon(cal, c.head[0], c.head[1]), conf: c.conf }));
  const N = NaN, P = sc.view === 'fo' ? (q) => [q[0], N, q[1], q[2]] : (q) => [N, q[0], q[1], q[2]];
  const C = sc.view === 'fo' ? (q) => [q[0], N, q[1]] : (q) => [N, q[0], q[1]];
  const t = tr.lm.map((_, i) => i / fsr);
  const ev = detectSwingEvents({ t, p: (k, j) => P(canon[k][j]), club: (k) => ({ grip: C(club[k].grip), head: C(club[k].head), conf: club[k].conf }), spot: null }, 'right', addrK);
  const truth = (M.P.P7 / M.fps) * fsr, e = ev.P.P7.k - truth;
  sum += Math.abs(e) / fsr * 1000; cnt++;
  console.log(sc.id.padEnd(9), 'first', keep.KI, 'final', ev.P.P7.k, 'truth', truth.toFixed(2), 'err', e.toFixed(2), `(${(e / fsr * 1000).toFixed(0)} ms)`, ev.P.P7.method, '| conf near', [-2, -1, 0, 1, 2].map((d) => club[Math.round(truth) + d]?.conf?.toFixed(2)).join(' '));
}
console.log('mean |err| ms', (sum / cnt).toFixed(1));
