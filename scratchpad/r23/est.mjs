// candidate impact estimates from the hands (no club) on the scoreboard's simulated bodies and the intro clip
import fs from 'node:fs';
import { SCENARIOS } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
import { smoothTrack } from '../../src/engine/track.js';
import { calibrateView, canonSeries } from '../../src/engine/geometry.js';
import { detectSwingEvents } from '../../src/engine/events.js';
import { lowpass, fillGaps } from '../../src/util/math.js';
const M = JSON.parse(fs.readFileSync(new URL('../../assets/demo-swing.json', import.meta.url)));
function study(id, tr, fsr, addrK, truth, smooth = true) {
  if (smooth) smoothTrack(tr, fsr, 'swing');
  const cal = calibrateView(tr, addrK, { hand: 'right', heightM: 1.8 }), c = canonSeries(tr, cal);
  const N = NaN, P = tr.view === 'fo' ? (q) => [q[0], N, q[1], q[2]] : (q) => [N, q[0], q[1], q[2]];
  const t = c.map((_, i) => i / fsr);
  const ev = detectSwingEvents({ t, p: (k, j) => P(c[k][j]), club: () => null, spot: null }, 'right', addrK);
  const kTop = ev.P.P4.k, n = c.length;
  const H = c.map((f) => P([(f[15][0] + f[16][0]) / 2, (f[15][1] + f[16][1]) / 2, 0]));
  const hz = lowpass(fillGaps(H.map((h) => h[2])), 12, fsr);
  const win = Math.min(n - 1, kTop + Math.round(0.5 * fsr));
  let kLow = -1, zl = Infinity; for (let k = kTop + 1; k <= win; k++) if (hz[k] < zl) { zl = hz[k]; kLow = k; }
  const fit = (w) => { // least-squares parabola over kLow±w
    let S = [0, 0, 0, 0, 0], T = [0, 0, 0];
    for (let k = kLow - w; k <= kLow + w; k++) { if (k < 0 || k >= n) continue; const x = k - kLow, y = hz[k]; S[0]++; S[1] += x; S[2] += x * x; S[3] += x ** 3; S[4] += x ** 4; T[0] += y; T[1] += x * y; T[2] += x * x * y; }
    // solve [[S4 S3 S2][S3 S2 S1][S2 S1 S0]] [a b c] = [T2 T1 T0]
    const A = [[S[4], S[3], S[2]], [S[3], S[2], S[1]], [S[2], S[1], S[0]]], B = [T[2], T[1], T[0]];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(A), rep = (i) => A.map((r, ri) => r.map((v, ci) => (ci === i ? B[ri] : v)));
    const a = det(rep(0)) / D, b = det(rep(1)) / D;
    return a > 0 ? kLow - b / (2 * a) : kLow;
  };
  let kx = NaN;
  if (tr.view === 'fo') { const x0 = H[ev.P.P1.k][0]; for (let k = kTop + 1; k < win; k++) { const e0 = H[k][0] - (x0 + 0.05), e1 = H[k + 1][0] - (x0 + 0.05); if (e0 < 0 && e1 >= 0) { kx = k + -e0 / (e1 - e0); break; } } }
  const w = Math.max(1, Math.round(0.04 * fsr));
  const lowF = fit(w), lowF2 = fit(Math.max(2, Math.round(0.06 * fsr)));
  const comb = (a) => { const v = [a, kx].filter(Number.isFinite); return v.reduce((x, y) => x + y, 0) / v.length; };
  const r = { id, truth, cur: ev.P.P7.k, kLow, lowF, lowF2, kx, e2: comb(lowF), e3: comb(lowF2) };
  const f = (v) => (Number.isFinite(v) ? (v - truth).toFixed(2).padStart(6) : '    - ');
  console.log(id.padEnd(10), 'cur', f(r.cur), '| low', f(kLow), 'fit', f(lowF), 'fit6', f(lowF2), 'x+5', f(kx), '| E2', f(r.e2), 'rnd', f(Math.round(r.e2)), '| E3', f(r.e3), 'rnd', f(Math.round(r.e3)));
  return r;
}
const R = [];
for (const sc of SCENARIOS) {
  const film = filmed(sc.view, sc.fs, { extra: sc.extra });
  const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
  R.push(study(sc.id, { view: sc.view, W: 960, H: 720, lm: body.lm, world: body.world }, sc.fs, film.P.P1, (M.P.P7 / M.fps) * sc.fs));
}
{
  const j = JSON.parse(fs.readFileSync(new URL('./intro_fo_full.json', import.meta.url)));
  const T = JSON.parse(fs.readFileSync(new URL('../r20/fo60/truth.json', import.meta.url)));
  R.push(study('intro-fo', { view: 'fo', W: j.W, H: j.H, lm: j.lm, world: j.world }, 60, 0, (T.P.P7 - T.frames[0].f) / (T.frames[1].f - T.frames[0].f), false));
}
const ms = (k, r) => Math.abs(k - r.truth) / (r.id.includes('-30-') ? 30 : 60) * 1000;
for (const key of ['cur', 'e2', 'e3']) console.log(key, 'mean |err| ms (rounded frame)', (R.reduce((s, r) => s + ms(Math.round(r[key]), r), 0) / R.length).toFixed(1), ' sub-frame', (R.reduce((s, r) => s + ms(r[key], r), 0) / R.length).toFixed(1));
