// The arms seen up close and the body model's dots, made into one way through the swing (src/engine/armeye.js).
import { ARMS, armsTogether, handsSeen, lookAtArms, PLACES } from '../src/engine/armeye.js';
import { steadyHands } from '../src/engine/hands.js';
import { sides } from '../src/engine/geometry.js';
import { loadArmNet, makeNet } from '../src/engine/clubnet.js';
import { readFileSync } from 'node:fs';

let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); if (!c) bad++; };
let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, nrm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
const JOINTS = PLACES.slice(0, 6), T0 = { ...ARMS, lean: null };
const S = 400, fs = 60, n = 90;
/** arms that go up and come down again */
const truth = (hand) => { const sd = sides(hand); return Array.from({ length: n }, (_, k) => { const u = k / fs, a = 1.6 * Math.sin(2.1 * u) ** 2, o = {}; JOINTS.forEach((j, i) => { const r = [0, 0, 0.17, 0.17, 0.33, 0.33][i] * S, x0 = 500 + (i % 2 ? -40 : 40) * (i < 4 ? 1 : 0.2); o[sd[j]] = [x0 - r * Math.sin(a), 300 + r * Math.cos(a)]; }); return o; }); };
const body = (T, off = () => [0, 0, 0.9]) => T.map((t, k) => Array.from({ length: 33 }, (_, j) => { const p = t[j] || (j > 16 && j < 23 ? t[15 + ((j + 1) % 2)] : [500, 300]), o = t[j] ? off(k, j) : [0, 0, 0.9]; return [p[0] + o[0], p[1] + o[1], 0, o[2]]; }));
const seen = (T, hand, f) => { const sd = sides(hand); return T.map((t, k) => PLACES.map((name) => (t[sd[name]] ? f(t[sd[name]], k, name) : []))); };
const worst = (at, T, js = Object.keys(T[0]).map(Number)) => Math.max(...T.map((t, k) => Math.max(...js.map((j) => Math.hypot(at[k][j][0] - t[j][0], at[k][j][1] - t[j][1])))));

for (const hand of ['right', 'left']) {
  const T = truth(hand), lm = body(T, () => [0.06 * S, -0.05 * S, 0.8]), A = seen(T, hand, (p) => [{ x: p[0] + nrm(), y: p[1] + nrm(), p: 0.9 }]);
  const was = worst(lm, T), kept = JSON.stringify(lm), c = armsTogether(lm, A, { fs, S, hand, T: { ...T0, same: 0.02 } }), now = worst(c, T);
  ok(now < 0.012 * S && was > 0.05 * S, `${hand}-handed: dots off by ${(was / S * 100).toFixed(1)} % of the height, the arms go where they were seen (${(now / S * 100).toFixed(1)} %)`);
  ok(c.every((o) => Object.values(o).every((v) => v[2] > 0.8)), 'and it says how sure it is of them'); ok(JSON.stringify(lm) === kept, 'the dots themselves stay as they are');
}
{ // where both mean the same place, a bit of each; and what each is off by on average is taken out, the other way round for a left-hander
  for (const hand of ['right', 'left']) {
    const T = truth(hand), z = hand === 'left' ? -1 : 1, lm = body(T, () => [z * 0.03 * S, 0, 0.9]), A = seen(T, hand, (p) => [{ x: p[0] - z * 0.02 * S, y: p[1], p: 0.95 }]), all = (x) => JOINTS.map(() => [x, 0].map((v) => [v, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    const c = armsTogether(lm, A, { fs, S, hand, T: { ...ARMS, lean: { fo: { lo: [0, 0, 0], hi: [0, 0, 0], seen: all(0.02), dots: all(-0.03) } } } }), e = worst(c, T); ok(e < 0.006 * S, `${hand}-handed: what each is off by on average is taken out (${(e / S * 100).toFixed(1)} %)`);
  }
}
for (const view of ['fo', 'dtl']) { // what each is off by goes with the pose (armlean.js): the same for both hands, and no jump when the hands leave the poses it was fitted to
  const T = truth('right'), a = armsTogether(body(T), seen(T, 'right', (p) => [{ x: p[0], y: p[1], p: 0.9 }]), { fs, S, view, hand: 'right' }), R = sides('right'), Z = sides('left');
  const b = armsTogether(body(T).map((f) => { const g = f.map((p) => [1000 - p[0], ...p.slice(1)]); for (const j of [...JOINTS, 'leadHip', 'trailHip']) g[Z[j]] = [1000 - f[R[j]][0], ...f[R[j]].slice(1)]; return g; }), seen(T, 'right', (p) => [{ x: 1000 - p[0], y: p[1], p: 0.9 }]), { fs, S, view, hand: 'left' });
  const e = Math.max(...a.map((o, k) => Math.max(...JOINTS.map((j) => Math.hypot(o[R[j]][0] - (1000 - b[k][Z[j]][0]), o[R[j]][1] - b[k][Z[j]][1]))))); ok(e < 1e-6 * S, `${view}: what goes with the pose goes the other way round for a left-hander (${(e / S * 100).toFixed(2)} %)`);
  const step = Math.max(...a.slice(1).map((o, k) => Math.max(...JOINTS.map((j) => Math.hypot(o[R[j]][0] - a[k][R[j]][0], o[R[j]][1] - a[k][R[j]][1]))))), was = Math.max(...T.slice(1).map((o, k) => Math.max(...JOINTS.map((j) => Math.hypot(o[R[j]][0] - T[k][R[j]][0], o[R[j]][1] - T[k][R[j]][1]))))); ok(step < 1.6 * was + 0.004 * S, `and it does not jump (${(step / S * 100).toFixed(1)} % a frame, the arms themselves ${(was / S * 100).toFixed(1)} %)`);
}
{ // for a tenth of a second it takes the one wrist for the other
  const T = truth('right'), sd = sides('right'), lm = body(T), A = seen(T, 'right', (p, k, name) => (name === 'leadWr' && k > 40 && k < 47 ? [{ x: p[0] + 0.3 * S, y: p[1], p: 0.6 }, { x: p[0], y: p[1], p: 0.3 }] : [{ x: p[0], y: p[1], p: 0.9 }]));
  const e = worst(armsTogether(lm, A, { fs, S, hand: 'right', T: T0 }), T, [sd.leadWr]); ok(e < 0.02 * S, `a likelier place that no hand can get to and back from is not gone to (${(e / S * 100).toFixed(1)} %)`);
}
{ // where the hands are, by all who see them: the body model lost both, the club's end is named on the hip, seen up close they are on the grip
  const T = truth('right'), sd = sides('right'), way = T.map((f) => [(f[sd.leadWr][0] + f[sd.trailWr][0]) / 2, (f[sd.leadWr][1] + f[sd.trailWr][1]) / 2]), gone = (k) => k > 60 && k < 72, off = (H) => Math.max(...H.map((h, k) => Math.hypot(h.p[0] - way[k][0], h.p[1] - way[k][1]))) / S;
  const lm = body(T, (k, j) => (gone(k) && (j === sd.leadWr || j === sd.trailWr) ? [0.14 * S, 0.1 * S, 0.3] : [0, 0, 0.9])), A = seen(T, 'right', (p) => [{ x: p[0], y: p[1], p: 0.9 }]), arms = handsSeen(lm, A, { fs, S, hand: 'right', T: T0 }), more = way.map((p, k) => (gone(k) ? [[p[0] - 0.12 * S, p[1] + 0.12 * S, 0.4]] : [[p[0], p[1], 0.9]]));
  const a = off(steadyHands(lm, fs, { S, more })), b = off(steadyHands(lm, fs, { S, more, arms })); ok(b < 0.05 && b < 0.5 * a, `the hands stay where they are seen up close, against a body model that lost them and a doubtful end of the club (${(100 * a).toFixed(1)} -> ${(100 * b).toFixed(1)} % of the height)`);
  const c = off(steadyHands(lm, fs, { S, more: way.map((p) => [[p[0], p[1], 0.95]]), arms: arms.map((x) => x && [x[0] + 0.15 * S, x[1], 0.2]) })); ok(c < 0.05, `and where that look is unsure the club's own end has it (${(100 * c).toFixed(1)} %)`);
}
{ const T = truth('right'), lm = body(T); ok(armsTogether(lm, T.map(() => null), { fs, S }) === null, 'where nothing was looked at there is nothing to say'); }
{ // slow motion: some frames are not looked at
  const T = truth('right'), lm = body(T, () => [0.05 * S, 0, 0.8]), A = seen(T, 'right', (p) => [{ x: p[0], y: p[1], p: 0.9 }]).map((a, k) => (k % 4 ? null : a)), e = worst(armsTogether(lm, A, { fs, S, T: { ...T0, same: 0.01 } }), T);
  ok(e < 0.02 * S, `frames that were not looked at lie on the way between those that were (${(e / S * 100).toFixed(1)} %)`);
}
{ // which frames it looks at
  const T = truth('right'), lm = body(T); lm[3] = null; const at = [], eye = { G: new Array(n).fill(0), S, seeArms: (net, k, c, f, z, flip) => { at.push([k, flip]); return []; } };
  const a = await lookAtArms(eye, {}, lm, { hand: 'left', fs: 240 }); ok(a[3] === null && !at.some(([k]) => k === 3), 'a frame without a golfer is not looked at'); ok(at.every(([, f]) => f), 'a left-handed golfer is looked at in a mirror'); ok(at.length < n, `in slow motion not every frame is (${at.length} of ${n})`);
}
{ // the network that is shipped: it was taught on a square of 0.95 of the golfer's height, and shown another it reads arms half as well
  const net = await makeNet(readFileSync(new URL('../models/arms.wasm', import.meta.url))), [heat, none] = net.run(); ok(net.side === 0.95 && heat.c0 === 4 * PLACES.length && none.c0 === PLACES.length, `the arm net looks at ${net.side} of the golfer's height and knows ${none.c0} places`);
}
{ // where the file cannot be had, the arms stay with the body model
  const w = console.warn; let said = 0; console.warn = () => said++; const net = await loadArmNet(async () => { throw new Error('404'); }); console.warn = w; ok(net === null && said === 1, 'without its file there is no arm net, and no stop either');
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
