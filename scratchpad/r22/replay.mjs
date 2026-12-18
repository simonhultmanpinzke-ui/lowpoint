// Replay the shaft solver outside the browser from a saved dump (see the hook in solveClubTrack).
import fs from 'node:fs';
import { solveShaft, buildClub, BIN } from '../../src/engine/clubsolve.js';
const D = JSON.parse(fs.readFileSync(new URL('./solve_in.json', import.meta.url)));
const prof = D.prof.map((p) => p && { hands: p.hands, sc: Float32Array.from(p.sc), off: Float32Array.from(p.off.map((v) => v ?? NaN)), ext: Float32Array.from(p.ext.map((v) => v ?? NaN)) });
const lm = D.lm, S = D.hand === 'left' ? { lw: 16, rw: 15, le: 14, re: 13, ls: 12, rs: 11 } : { lw: 15, rw: 16, le: 13, re: 14, ls: 11, rs: 12 };
const xy = (f, j) => [f[j][0], f[j][1]], mid = (f, a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2];
const hp = (f) => { const a = f[15], b = f[16], wa = Math.max(0.05, a[3]), wb = Math.max(0.05, b[3]); return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)]; };
export function run() {
  const sol = solveShaft(prof, { theta0: D.shaft.theta0, seedK: D.seedK, kImp: D.kImp, impTol: D.impTol, fs: D.fs, view: D.view, L0: D.shaft.L0,
    arms: (k) => (lm[k] ? { leadFore: [xy(lm[k], S.le), xy(lm[k], S.lw)], trailFore: [xy(lm[k], S.re), xy(lm[k], S.rw)], leadArm: [xy(lm[k], S.ls), xy(lm[k], S.lw)], swing: [mid(lm[k], S.ls, S.rs), hp(lm[k])],
      legs: [[xy(lm[k], 23), xy(lm[k], 25)], [xy(lm[k], 25), xy(lm[k], 27)], [xy(lm[k], 24), xy(lm[k], 26)], [xy(lm[k], 26), xy(lm[k], 28)]] } : null) });
  return { sol, prof, D, BIN };
}
if (process.argv[1].endsWith('replay.mjs')) {
  const { sol } = run();
  const a = +process.argv[2] || 84, b = +process.argv[3] || 96;
  for (let k = a; k <= b; k++) {
    const p = prof[k], bi = sol.bin[k];
    const top = Array.from(p.sc).map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]).slice(0, 4).map(([v, i]) => `${i * BIN}°:${v.toFixed(3)}/off${p.off[i].toFixed(0)}`);
    const med = Array.from(p.sc).sort((x, y) => x - y)[p.sc.length >> 1];
    console.log(k, 'theta', sol.theta[k].toFixed(0), 'bin', bi * BIN, 'q', sol.q[k].toFixed(2), 'sc@bin', p.sc[bi].toFixed(3), 'off', p.off[bi].toFixed(0), 'med', med.toFixed(3), '| top', top.join('  '));
  }
}
