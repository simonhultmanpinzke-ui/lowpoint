// The golfer on the Swing button: every picture unpacks to a whole figure, the swing runs from address to finish, and the clubhead's path has no jumps.
import assert from 'node:assert/strict';
import { SHAPES as D } from '../src/ui/golfershapes.js';

const raw = Buffer.from(D.shapes, 'base64'); let o = 0;
const u = () => { let v = 0, sh = 0, b; do { b = raw[o++]; v |= (b & 127) << sh; sh += 7; } while (b & 128); return v; }, z = () => { const v = u(); return v & 1 ? -(v + 1) / 2 : v / 2; };
const loops = () => { const out = []; let x = 0, y = 0; for (let n = u(); n; n--) { const p = []; for (let m = u(); m; m--) { x += z(); y += z(); p.push([x, y]); } out.push(p); } return out; };
assert.equal(D.len.length, D.swing.length + D.back + 1, 'a picture for every moment, the way back and the side view');
assert.equal(D.len.reduce((a, b) => a + b, 0), raw.length, 'nothing left over');
let was = null;
for (let i = 0; i < D.len.length; i++) {
  const end = o + D.len[i], L = Object.fromEntries(D.layers.map((n) => [n, loops()])), [[butt, neck]] = loops(), seen = Array.from({ length: u() }, () => [u(), u()]); loops();
  assert.equal(o, end, `picture ${i} ends where it should`);
  for (const n of ['shoe', 'pants', 'shirt', 'skin', 'cap']) assert.ok(L[n].length, `picture ${i} has its ${n}`);
  const ys = D.layers.flatMap((n) => L[n].flat()).map((p) => p[1]); assert.ok(Math.max(...ys) - Math.min(...ys) > 600, `picture ${i} is a whole golfer`);
  assert.ok(Math.hypot(butt[0] - neck[0], butt[1] - neck[1]) > 25, 'a club'); assert.ok(seen.every(([a, b]) => a < b && b <= 200), 'parts of the shaft in order');
  // from one picture to the next the hands never jump (the side view, last, is another angle)
  if (was && i < D.len.length - 1 && i !== D.swing.length) assert.ok(Math.hypot(butt[0] - was[0], butt[1] - was[1]) < 60, `the hands move smoothly at picture ${i}`); was = butt;
}
assert.ok(D.swing[0] === D.P.P1 && D.swing.every((k, i) => !i || k > D.swing[i - 1]) && D.swing.includes(D.P.P7), 'address first, in order, with the strike in it');
assert.equal(D.head.length, D.half.length);
console.log('golfer.test: ok');
