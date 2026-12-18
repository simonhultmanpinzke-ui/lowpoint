import { filmed } from '../../bench/track/scene.mjs';
import { faceOnLength } from '../../src/engine/clubsolve.js';
const film = filmed('fo', 60); const P = film.P;
const L = (f) => Math.hypot(f.head[0] - f.butt[0], f.head[1] - f.butt[1]);
const th = (f) => Math.atan2(f.head[1] - f.butt[1], f.head[0] - f.butt[0]) * 180 / Math.PI;
const f0 = film.frames[P.P1], L0 = L(f0), ref = faceOnLength(th(f0));
for (const k of [P.P1, P.P2, P.P3, 64, 70, P.P4, 85, P.P5, P.P6, P.P7, P.P8, 110, P.P10]) { const f = film.frames[k]; console.log(k, 'th', th(f).toFixed(0), 'true len', (L(f) / L0).toFixed(2), 'model', (faceOnLength(th(f)) / ref).toFixed(2)); }
