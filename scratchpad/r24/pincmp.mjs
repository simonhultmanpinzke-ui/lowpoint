// The solver on a real clip's dump, with and without the club marked at the top.
import fs from 'node:fs';
import { solveShaft } from '../../src/engine/clubsolve.js';
const D = JSON.parse(fs.readFileSync(new URL('./solve_in_top.json', import.meta.url)));
const prof = D.prof.map((p) => p && { hands: p.hands, sc: Float32Array.from(p.sc), off: Float32Array.from(p.off.map((v) => v ?? NaN)), ext: Float32Array.from(p.ext.map((v) => v ?? NaN)) });
const lm = D.lm, S = { lw: 15, rw: 16, le: 13, re: 14, ls: 11, rs: 12 };
const xy = (f, j) => [f[j][0], f[j][1]], mid = (f, a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2];
const hp = (f) => [(f[15][0] + f[16][0]) / 2, (f[15][1] + f[16][1]) / 2];
const arms = (k) => (lm[k] ? { leadFore: [xy(lm[k], S.le), xy(lm[k], S.lw)], trailFore: [xy(lm[k], S.re), xy(lm[k], S.rw)], leadArm: [xy(lm[k], S.ls), xy(lm[k], S.lw)], swing: [mid(lm[k], S.ls, S.rs), hp(lm[k])] } : null);
const base = { theta0: D.shaft.theta0, seedK: D.seedK, kImp: D.kImp, impTol: D.impTol, fs: D.fs, view: D.view, L0: D.shaft.L0, arms };
const pin = { k: +process.argv[2], theta: +process.argv[3], len: 0.14 };
const a = solveShaft(prof, base), b = solveShaft(prof, { ...base, pin });
const w = (t) => ((t % 360) + 360) % 360;
for (let k = pin.k - 8; k <= pin.k + 8; k++) console.log(k, 'no mark', w(a.theta[k]).toFixed(0), a.q[k].toFixed(2), '| marked', w(b.theta[k]).toFixed(0), b.q[k].toFixed(2));
