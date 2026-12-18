// the real down-the-line clip (GolfDB, 120 fps) through the solver and buildClub: the club after impact
import { run } from '../r22/replay.mjs';
import { buildClub } from '../../src/engine/clubsolve.js';
const { sol, prof, D } = run();
const lm = D.lm, hp = (f) => { const a = f[15], b = f[16], wa = Math.max(0.05, a[3]), wb = Math.max(0.05, b[3]); return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)]; };
const hands = (k) => (lm[k] ? hp(lm[k]) : null);
const { grip, L0, theta0 } = D.shaft, hs = hands(D.seedK) || grip, u0 = [Math.cos(theta0 * Math.PI / 180), Math.sin(theta0 * Math.PI / 180)];
const sH = Math.max(0, Math.min(0.35 * L0, (hs[0] - grip[0]) * u0[0] + (hs[1] - grip[1]) * u0[1]));
const club = buildClub(prof, sol, { L0, sH, fs: D.fs, mode: 'swing', hands, view: D.view, seedK: D.seedK, theta0, kImp: D.kImp, pin: null });
const a = +process.argv[2] || D.kImp, b = +process.argv[3] || club.length - 1;
for (let k = a; k <= b; k++) { const c = club[k]; console.log(k, 'head', c.head.map((v) => Math.round(v)).join(','), 'th', c.theta.toFixed(0), 'len', c.len.toFixed(2), 'conf', c.conf.toFixed(2), c.flip ? 'F' : ''); }
