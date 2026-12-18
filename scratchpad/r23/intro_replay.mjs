// the intro figure's face-on clip: replay the solver from the app's dump and score buildClub's head against the
// truth, with and without an env-gated change (toggled through process.env in turn)  node intro_replay.mjs FLAG
import fs from 'node:fs';
import { solveShaft, buildClub } from '../../src/engine/clubsolve.js';
const D = JSON.parse(fs.readFileSync(new URL('./intro_r27_solve.json', import.meta.url)));
const T = JSON.parse(fs.readFileSync(new URL('../r20/fo60/truth.json', import.meta.url)));
const flag = process.argv[2] || 'HINGE';
const prof = D.prof.map((p) => p && { hands: p.hands, sc: Float32Array.from(p.sc), off: Float32Array.from(p.off.map((v) => v ?? NaN)), ext: Float32Array.from(p.ext.map((v) => v ?? NaN)) });
const lm = D.lm, S = { lw: 15, rw: 16, le: 13, re: 14, ls: 11, rs: 12 };
const xy = (f, j) => [f[j][0], f[j][1]], mid = (f, a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2];
const hp = (f) => { const a = f[15], b = f[16], wa = Math.max(0.05, a[3]), wb = Math.max(0.05, b[3]); return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)]; };
const sol = solveShaft(prof, { theta0: D.shaft.theta0, seedK: D.seedK, kImp: D.kImp, impTol: D.impTol, fs: D.fs, view: D.view, L0: D.shaft.L0,
  arms: (k) => (lm[k] ? { leadFore: [xy(lm[k], S.le), xy(lm[k], S.lw)], trailFore: [xy(lm[k], S.re), xy(lm[k], S.rw)], leadArm: [xy(lm[k], S.ls), xy(lm[k], S.lw)], swing: [mid(lm[k], S.ls, S.rs), hp(lm[k])],
    legs: [[xy(lm[k], 23), xy(lm[k], 25)], [xy(lm[k], 25), xy(lm[k], 27)], [xy(lm[k], 24), xy(lm[k], 26)], [xy(lm[k], 26), xy(lm[k], 28)]] } : null) });
const hands = (k) => (lm[k] ? hp(lm[k]) : null);
const { grip, L0, theta0 } = D.shaft, hs = hands(D.seedK) || grip, u0 = [Math.cos(theta0 * Math.PI / 180), Math.sin(theta0 * Math.PI / 180)];
const sH = Math.max(0, Math.min(0.35 * L0, (hs[0] - grip[0]) * u0[0] + (hs[1] - grip[1]) * u0[1]));
const o = { L0, sH, fs: D.fs, mode: 'swing', hands, view: D.view, seedK: D.seedK, theta0, kImp: D.kImp, ball: D.shaft.head, pin: null };
delete process.env[flag]; const A = buildClub(prof, sol, o);
process.env[flag] = '1'; const B = buildClub(prof, sol, o); delete process.env[flag];
const P = { P4: 79, P7: 95, P10: 114 };
const e = (c, k) => Math.hypot(c.head[0] - T.frames[k].head[0], c.head[1] - T.frames[k].head[1]) / L0;
const ph = { back: [0, P.P4], down: [P.P4, P.P7], thru: [P.P7, P.P10] };
for (const [name, [a, b]] of Object.entries(ph)) {
  let sa = 0, sb = 0, nn = 0; for (let k = a; k <= b; k++) { sa += e(A[k], k); sb += e(B[k], k); nn++; }
  console.log(name.padEnd(5), 'off', (sa / nn).toFixed(3), 'on', (sb / nn).toFixed(3), 'club lengths');
}
const show = (process.argv[3] || '').split('-').map(Number);
if (show.length === 2) for (let k = show[0]; k <= show[1]; k++) console.log(k, 'truth', T.frames[k].head.map(Math.round).join(','), '| off', A[k].head.map(Math.round).join(','), e(A[k], k).toFixed(2), '| on', B[k].head.map(Math.round).join(','), e(B[k], k).toFixed(2), 'conf', A[k].conf.toFixed(2));
if (process.env.DBGH) { globalThis.__dbgH = []; process.env[flag] = '1'; buildClub(prof, sol, o); delete process.env[flag]; for (const r of globalThis.__dbgH) console.log('gap', r.map((v) => Math.round(v)).join(' ')); }
