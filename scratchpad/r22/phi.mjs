import { run } from './replay.mjs';
const { sol, D } = run(); const lm = D.lm;
const A = lm.map((f) => { const m = [(f[11][0] + f[12][0]) / 2, (f[11][1] + f[12][1]) / 2], a = f[15], b = f[16], h = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return Math.atan2(h[1] - m[1], h[0] - m[0]) * 180 / Math.PI; });
const ad = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
console.log('kImp', D.kImp, 'seedK', D.seedK, 'theta0', D.shaft.theta0, 'A0', A[D.seedK].toFixed(0));
const phiAddr = ad(D.shaft.theta0, A[D.seedK]);
for (let k = 60; k <= 104; k += (k >= 84 ? 1 : 4)) console.log(k, 'A', A[k].toFixed(0), 'solved', sol.theta[k].toFixed(0), 'phi(solved)', ad(sol.theta[k] - A[k], phiAddr).toFixed(0), 'phi(230)', ad(230 - A[k], phiAddr).toFixed(0), 'q', sol.q[k].toFixed(2));
