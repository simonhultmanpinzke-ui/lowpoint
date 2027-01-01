// The third look at the arms (src/engine/joints.js) and how three witnesses are made into one place (src/engine/armeye.js).
import { ARMS, armsTogether, handsSeen, PLACES } from '../src/engine/armeye.js';
import { jointsIn, lookAtJoints } from '../src/engine/joints.js';
import { ClubEye } from '../src/engine/clubeye.js';
import { sides } from '../src/engine/geometry.js';
import { loadJointNet, makeNet } from '../src/engine/clubnet.js';
import { readFileSync } from 'node:fs';

let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); if (!c) bad++; };
const S = 400, fs = 60, n = 60, JOINTS = PLACES.slice(0, 6), T0 = { ...ARMS, lean: null }, sd = sides('right'), OUT = [0.08 * S, 0];
const at = (i, k) => [400 + 30 * i, 300 + 0.5 * k], lm = (off) => Array.from({ length: n }, (_, k) => Array.from({ length: 33 }, (_, j) => { const i = JOINTS.findIndex((q) => sd[q] === j), p = i < 0 ? [500, 300] : at(i, k), o = i < 0 ? [0, 0] : off(i, k); return [p[0] + o[0], p[1] + o[1], 0, 0.9]; }));
const seen = (off, p = 0.8) => Array.from({ length: n }, (_, k) => PLACES.map((_, i) => (i < 6 ? [{ x: at(i, k)[0] + off(i, k)[0], y: at(i, k)[1] + off(i, k)[1], p }] : []))), third = (off, p = 0.7) => Array.from({ length: n }, (_, k) => JOINTS.map((_, i) => [at(i, k)[0] + off(i, k)[0], at(i, k)[1] + off(i, k)[1], p]));
const worst = (A) => Math.max(...A.map((f, k) => Math.max(...JOINTS.map((q, i) => Math.hypot(f[sd[q]][0] - at(i, k)[0], f[sd[q]][1] - at(i, k)[1])))));
const on = () => [0, 0], off = () => OUT, o = { fs, S, T: T0 };

{ // any one of the three may be a hand's width out
  for (const [name, a, b, c] of [['the close look', on, off, on], ['the body model', off, on, on], ['the third', on, on, off]]) { const e = worst(armsTogether(lm(a), seen(b), { ...o, third: third(c) })); ok(e < 0.02 * S, `where ${name} is out by ${(100 * OUT[0] / S).toFixed(0)} % of the height, the other two have it (${(100 * e / S).toFixed(1)} %)`); }
  const two = worst(armsTogether(lm(on), seen(off, 0.95), o)); ok(two > 0.05 * S, `with two of them the surer one had its way (${(100 * two / S).toFixed(1)} %)`);
}
{ // the hands the club is looked for from do not hear the third
  const A = seen(on); ok(JSON.stringify(handsSeen(lm(on), A, o)) === JSON.stringify(handsSeen(lm(on), A, { ...o })) && armsTogether(lm(on), A, { ...o, third: new Array(n).fill(null) })[5][11] !== undefined, 'pictures it did not see are decided by the other two');
}
{ // every second look, and what lies between goes evenly
  for (const hand of ['right', 'left']) {
    const s = sides(hand), did = [], eye = { S, seeJoints: (net, k) => { did.push(k); return Array.from({ length: 17 }, (_, j) => [10 * j + k, k, 0.5]); } }, E = new Array(n).fill([]); E[7] = null; const L = lm(on); L[4] = null;
    const t = await lookAtJoints(eye, {}, L, E, { hand, fs }); ok(did.length === Math.ceil((n - 2) / 2) && !did.includes(7) && !did.includes(4), `${hand}-handed: half of the pictures are looked at (${did.length} of ${n})`);
    ok(t[7] === null && t[21][0][0] === 10 * (s.leadSh - 6) + 21 && t[21][5][0] === 10 * (s.trailWr - 6) + 21, 'and the lead arm is the lead one');
  }
  const stop = new AbortController(); stop.abort(); let out = null; try { await lookAtJoints({ S, seeJoints: () => new Array(17).fill([0, 0, 0]) }, {}, lm(on), new Array(n).fill([]), { signal: stop.signal }); } catch (e) { out = e.name; } ok(out === 'AbortError', 'it can be stopped');
}
{ // the network that is shipped: four maps of 64, and somebody drawn in greys is found where they stand
  const net = await makeNet(readFileSync(new URL('../models/joints.wasm', import.meta.url))), R = net.run(); ok(net.n === 256 && R.length === 4 && R[1].c0 === 17 && R[0].h === 64, `it is shown ${net.n} by ${net.n} and knows ${R[1].c0} joints`);
  const w = 300, h = 300, G = new Uint8Array(w * h).fill(200), blob = (x, y, rx, ry, v) => { for (let j = Math.floor(y - ry); j <= y + ry; j++) for (let i = Math.floor(x - rx); i <= x + rx; i++) if (i >= 0 && j >= 0 && i < w && j < h && ((i - x) / rx) ** 2 + ((j - y) / ry) ** 2 <= 1) G[j * w + i] = v; };
  blob(150, 62, 13, 17, 120); blob(150, 125, 27, 47, 60); blob(117, 120, 8, 40, 60); blob(183, 120, 8, 40, 60); blob(117, 168, 6, 12, 120); blob(183, 168, 6, 12, 120); blob(138, 220, 12, 60, 40); blob(162, 220, 12, 60, 40);
  const f = Array.from({ length: 33 }, () => [0, 0, 0, 1]); f[11] = [180, 92]; f[12] = [120, 92]; f[15] = [183, 165]; f[16] = [117, 165]; const eye = { G: [G], w, h, q: 2, x0: 10, y0: 20 }, J = ClubEye.prototype.seeJoints.call(eye, net, 0, f.map((p) => [(p[0] + 10) * 2, (p[1] + 20) * 2, 0, 1]), 480), put = (x, y) => [(x + 10) * 2, (y + 20) * 2], e = (j, x, y) => Math.hypot(J[j][0] - put(x, y)[0], J[j][1] - put(x, y)[1]) / 480;
  ok([e(0, 150, 66), (e(5, 175, 90) + e(6, 125, 90)) / 2].every((v) => v < 0.06), `a figure of a few blobs: nose ${(100 * e(0, 150, 66)).toFixed(1)} %, shoulders ${(50 * (e(5, 175, 90) + e(6, 125, 90))).toFixed(1)} % of its height off`);
}
{ // where the file cannot be had, two decide
  const w = console.warn; let said = 0; console.warn = () => said++; const net = await loadJointNet(async () => { throw new Error('404'); }); console.warn = w; ok(net === null && said === 1, 'without its file there is no third look, and no stop either');
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
