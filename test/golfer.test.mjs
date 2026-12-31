// The golfer on the Swing button. The swing as written (tools/golfer/swing.js): a quiet head, a planted lead foot, hips that turn back before the
// chest does, a long lead arm, a full finish, and the end joining the start. The pictures made from it: every one unpacks to a whole golfer.
import assert from 'node:assert/strict';
import { writtenSwing } from '../tools/golfer/swing.js';
import { SHAPES as D } from '../src/ui/golfershapes.js';

const { frames: F, P, ball } = writtenSwing(60), sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), mid = (a, b) => a.map((v, i) => (v + b[i]) / 2), deg = 180 / Math.PI;
const open = (f, l, t) => Math.atan2(-(f.lm[l][1] - f.lm[t][1]), f.lm[l][0] - f.lm[t][0]) * deg, hips = (k) => open(F[k], 23, 24), chest = (k) => open(F[k], 11, 12), head = (k) => mid(F[k].lm[7], F[k].lm[8]);
const order = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'END'].map((p) => P[p]); assert.ok(order.every((k, i) => !i || k > order[i - 1]), 'the positions in order');
for (let k = P.P1; k <= P.P7; k++) assert.ok(len(sub(head(k), head(P.P1))) < 0.075, `the head stays over the ball at ${k}`);
for (const f of F) assert.ok(len(sub(f.lm[31], F[0].lm[31])) < 0.05, 'the lead foot stays where it is');
const back = (g) => { let b = P.P1; for (let k = P.P1; k < P.P7; k++) if (g(k) < g(b)) b = k; return b; }; assert.ok(back(hips) < back(chest) - 3, 'the hips turn round before the chest does');
assert.ok(chest(P.P4) < -85 && hips(P.P4) < -33, 'a full turn'); assert.ok(hips(P.P7) > 32 && hips(P.P7) > chest(P.P7) + 15, 'the hips are ahead at the ball');
for (let k = P.P3; k <= P.P7; k++) assert.ok(len(sub(F[k].lm[15], F[k].lm[11])) / 0.547 > 0.94, `the lead arm is long at ${k}`);
assert.ok(hips(P.P10) > 95 && F[P.P10].lm[28][2] > F[P.P1].lm[28][2] + 0.08, 'the finish faces the target, the trail heel up'); assert.ok(Math.min(...F.slice(P.P7 - 4, P.P7 + 5).map((f) => len(sub(f.head, ball)))) < 0.12, 'the club meets the ball');
assert.ok((P.P7 - P.P4) / 60 > 0.9 && (P.P4 - P.P1) / 60 > 1.6, 'slow motion'); assert.ok(F[0].lm.every((p, i) => len(sub(p, F.at(-1).lm[i])) < 0.02), 'the end joins the start');

const raw = Buffer.from(D.shapes, 'base64'); let o = 0;
const u = () => { let v = 0, sh = 0, b; do { b = raw[o++]; v |= (b & 127) << sh; sh += 7; } while (b & 128); return v; }, z = () => { const v = u(); return v & 1 ? -(v + 1) / 2 : v / 2; };
const loops = () => { const out = []; let x = 0, y = 0; for (let n = u(); n; n--) { const p = []; for (let m = u(); m; m--) { x += z(); y += z(); p.push([x, y]); } out.push(p); } return out; };
assert.equal(D.n, F.length - 1, 'made from the swing as it is written now'); assert.deepEqual(D.P, P); assert.equal(D.club.length, D.n + 1, 'a club for every picture and the side view'); assert.equal(D.body.length, D.fresh.length + 1);
assert.ok(D.fresh[0] === 0 && D.fresh.every((k, i) => !i || k > D.fresh[i - 1]), 'bodies in order');
D.body.forEach((n, i) => {
  const end = o + n, L = Object.fromEntries(D.layers.map((q) => [q, loops()])); assert.equal(o, end, `body ${i} ends where it should`);
  for (const q of ['shoe', 'pants', 'shirt', 'skin', 'cap']) assert.ok(L[q].length, `body ${i} has its ${q}`);
  const ys = D.layers.flatMap((q) => L[q].flat()).map((p) => p[1]); assert.ok(Math.max(...ys) - Math.min(...ys) > 600, `body ${i} is a whole golfer`); assert.ok(i === D.fresh.length || Math.min(...ys) >= 205, 'inside its window');
});
let was = null;
D.club.forEach((n, i) => {
  const end = o + n, [[butt, neck]] = loops(), seen = Array.from({ length: u() }, () => [u(), u()]); loops(); assert.equal(o, end, `club ${i} ends where it should`);
  assert.ok(Math.hypot(butt[0] - neck[0], butt[1] - neck[1]) > 25, 'a club'); assert.ok(seen.every(([a, b]) => a < b && b <= 200), 'parts of the shaft in order');
  if (was && i < D.n) assert.ok(Math.hypot(butt[0] - was[0], butt[1] - was[1]) < 30, `the hands move smoothly at picture ${i}`); was = butt;
});
assert.equal(o, raw.length, 'nothing left over'); assert.equal(D.head.length, 2 * D.n); assert.equal(D.half.length, 2 * D.n);
console.log('golfer.test: ok');
