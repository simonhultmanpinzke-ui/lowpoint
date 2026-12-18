// the intro figure's face-on clip: first and final impact from the app's own landmarks and drawn club
import fs from 'node:fs';
import { calibrateView, canonSeries, toCanon } from '../../src/engine/geometry.js';
import { detectSwingEvents } from '../../src/engine/events.js';
const j = JSON.parse(fs.readFileSync(new URL('./intro_fo_full.json', import.meta.url)));
const T = JSON.parse(fs.readFileSync(new URL('../r20/fo60/truth.json', import.meta.url)));
const fsr = 60, addrK = 0, truth = (T.P.P7 - T.frames[0].f) / (T.frames[1].f - T.frames[0].f);
const tr = { view: 'fo', W: j.W, H: j.H, lm: j.lm, world: j.world };
const cal = calibrateView(tr, addrK, { hand: 'right', heightM: 1.8 }), canon = canonSeries(tr, cal);
const N = NaN, P = (q) => [q[0], N, q[1], q[2]], C = (q) => [q[0], N, q[1]];
const t = tr.lm.map((_, i) => i / fsr);
const hands = (k) => { const a = j.lm[k][15], b = j.lm[k][16]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
const club = j.club.map((c, k) => ({ grip: toCanon(cal, ...hands(k)), head: toCanon(cal, c[0], c[1]), conf: c[2] }));
const s0 = { t, p: (k, j2) => P(canon[k][j2]), club: () => null, spot: null };
const s1 = { ...s0, club: (k) => ({ grip: C(club[k].grip), head: C(club[k].head), conf: club[k].conf }) };
const e0 = detectSwingEvents(s0, 'right', addrK), e1 = detectSwingEvents(s1, 'right', addrK);
console.log('truth', truth.toFixed(2), '| first', e0.P.P7.k, e0.P.P7.method, '| final', e1.P.P7.k, e1.P.P7.method, '| app said first', j.kImp, 'final', j.P.P7);
