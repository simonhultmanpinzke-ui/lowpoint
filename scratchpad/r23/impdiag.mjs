// where the hands' cues fall against the true impact: lowest point, crossing of the address line (+0.05 m),
// for the truth landmarks and the simulated body
import fs from 'node:fs';
import { SCENARIOS } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
import { smoothTrack } from '../../src/engine/track.js';
import { calibrateView, canonSeries } from '../../src/engine/geometry.js';
const M = JSON.parse(fs.readFileSync(new URL('../../assets/demo-swing.json', import.meta.url)));
function cues(lmArr, view, fsr, addrK, top, smooth, world) {
  const tr = { view, W: 960, H: 720, lm: lmArr.map((f) => f.map((p) => [p[0], p[1], p[2] ?? 0, p[3] ?? 1])), world: world || lmArr.map(() => null) };
  if (smooth) smoothTrack(tr, fsr, 'swing');
  const cal = calibrateView(tr, addrK, { hand: 'right', heightM: 1.8 }), c = canonSeries(tr, cal);
  const H = c.map((f) => [(f[15][0] + f[16][0]) / 2, 0, (f[15][1] + f[16][1]) / 2]);
  let kLow = -1, zl = Infinity; for (let k = Math.ceil(top) + 1; k < Math.min(c.length, top + 0.8 * fsr); k++) if (H[k][2] < zl) { zl = H[k][2]; kLow = k; }
  // sub-frame minimum by a parabola
  const a = H[kLow - 1][2], b = H[kLow][2], d = H[kLow + 1][2], sub = kLow + (a - d) / (2 * (a - 2 * b + d));
  const x0 = H[addrK][0]; let kx = NaN;
  for (let k = Math.ceil(top) + 1; k < c.length - 1; k++) { const e0 = H[k][0] - (x0 + 0.05), e1 = H[k + 1][0] - (x0 + 0.05); if (e0 < 0 && e1 >= 0) { kx = k + -e0 / (e1 - e0); break; } if (e0 > 0 && e1 <= 0 && false) break; }
  let kx0 = NaN;
  for (let k = Math.ceil(top) + 1; k < c.length - 1; k++) { const e0 = H[k][0] - x0, e1 = H[k + 1][0] - x0; if (e0 < 0 && e1 >= 0) { kx0 = k + -e0 / (e1 - e0); break; } }
  return { kLow, sub, kx, kx0, dir: cal.dir };
}
for (const sc of SCENARIOS) {
  const film = filmed(sc.view, sc.fs, { extra: sc.extra });
  const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
  const truth = (M.P.P7 / M.fps) * sc.fs, top = (M.P.P4 / M.fps) * sc.fs;
  const T = cues(film.frames.map((f) => f.lm), sc.view, sc.fs, film.P.P1, top, false);
  const S = cues(body.lm, sc.view, sc.fs, film.P.P1, top, true, body.world);
  const f = (v) => (Number.isFinite(v) ? (v - truth).toFixed(2) : '  -  ');
  console.log(sc.id.padEnd(9), 'P7', truth.toFixed(2), '| truth: low', f(T.kLow), 'sub', f(T.sub), 'x+5', f(T.kx), 'x0', f(T.kx0), '| sim: low', f(S.kLow), 'sub', f(S.sub), 'x+5', f(S.kx), 'x0', f(S.kx0), 'dir', S.dir);
}
