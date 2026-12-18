// the GolfDB clip (120 fps) taken every 4th frame as a 30 fps clip, through the solver and buildClub, with the
// committed buildClub (base) and the working one (new): drawn head per frame, written to golf30.json
import fs from 'node:fs';
import { solveShaft, buildClub } from '../../src/engine/clubsolve.js';
import { buildClub as buildBase } from '../../src/engine/_clubsolve_base.js';
const D = JSON.parse(fs.readFileSync(new URL('../r22/solve_in.json', import.meta.url)));
const step = 4, off = D.kImp % step, idx = [];
for (let k = off; k < D.lm.length; k += step) idx.push(k);
const prof = idx.map((k) => { const p = D.prof[k]; return p && { hands: p.hands, sc: Float32Array.from(p.sc), off: Float32Array.from(p.off.map((v) => v ?? NaN)), ext: Float32Array.from(p.ext.map((v) => v ?? NaN)) }; });
const lm = idx.map((k) => D.lm[k]), fs30 = D.fs / step, kImp = idx.indexOf(D.kImp), seedK = idx.findIndex((k) => k >= D.seedK);
const S = { lw: 15, rw: 16, le: 13, re: 14, ls: 11, rs: 12 };
const xy = (f, j) => [f[j][0], f[j][1]], mid = (f, a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2];
const hp = (f) => { const a = f[15], b = f[16], wa = Math.max(0.05, a[3]), wb = Math.max(0.05, b[3]); return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)]; };
const sol = solveShaft(prof, { theta0: D.shaft.theta0, seedK, kImp, impTol: D.impTol, fs: fs30, view: D.view, L0: D.shaft.L0,
  arms: (k) => (lm[k] ? { leadFore: [xy(lm[k], S.le), xy(lm[k], S.lw)], trailFore: [xy(lm[k], S.re), xy(lm[k], S.rw)], leadArm: [xy(lm[k], S.ls), xy(lm[k], S.lw)], swing: [mid(lm[k], S.ls, S.rs), hp(lm[k])],
    legs: [[xy(lm[k], 23), xy(lm[k], 25)], [xy(lm[k], 25), xy(lm[k], 27)], [xy(lm[k], 24), xy(lm[k], 26)], [xy(lm[k], 26), xy(lm[k], 28)]] } : null) });
const hands = (k) => (lm[k] ? hp(lm[k]) : null);
const { grip, L0, theta0 } = D.shaft, hs = hands(seedK) || grip, u0 = [Math.cos(theta0 * Math.PI / 180), Math.sin(theta0 * Math.PI / 180)];
const sH = Math.max(0, Math.min(0.35 * L0, (hs[0] - grip[0]) * u0[0] + (hs[1] - grip[1]) * u0[1]));
const o = { L0, sH, fs: fs30, mode: 'swing', hands, view: D.view, seedK, theta0, kImp, pin: null };
const A = buildBase(prof, sol, o), B = buildClub(prof, sol, o);
const out = [];
for (let k = 0; k < idx.length; k++) {
  const r = (c) => c.head.map((v) => Math.round(v));
  out.push({ k, f: idx[k], grip: B[k].grip.map(Math.round), base: r(A[k]), neu: r(B[k]), conf: +B[k].conf.toFixed(2), lenA: +A[k].len.toFixed(2), lenB: +B[k].len.toFixed(2) });
  if (k >= kImp - 9 && k <= kImp + 1) console.log(k, 'frame', idx[k], 'conf', B[k].conf.toFixed(2), '| base', r(A[k]).join(','), 'len', A[k].len.toFixed(2), A[k].flip ? 'F' : ' ', '| new', r(B[k]).join(','), 'len', B[k].len.toFixed(2), B[k].flip ? 'F' : '');
}
fs.writeFileSync(new URL('./golf30.json', import.meta.url), JSON.stringify({ kImp, seedK, out }));
