// Self analysis: what a free stroke was meant to be, how a drawing kept to one moment fades, and the strike read from the ball that is suddenly gone.
import assert from 'node:assert/strict';
import { meant, shownAt, steep, angleAt, handlesOf, moveHandle } from '../src/ui/shapes.js';
import { findStrike } from '../src/ui/self/ball.js';
import { between, placesIn } from '../src/ui/self/body.js';
import { placing, swell } from '../src/ui/self/level.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ', name); }, okA = async (name, f) => { await f(); n++; console.log('ok  ', name); };
const jit = (k) => Math.sin(k * 12.9898) * 1.4; // the same small shake every time

ok('a shaky straight stroke is a line', () => { const r = meant(Array.from({ length: 40 }, (_, k) => [20 + 5 * k + jit(k), 300 - 4 * k + jit(k + 9)])); assert.equal(r?.tool, 'line'); });
ok('a round stroke is a circle, with its middle and its size', () => { const r = meant(Array.from({ length: 60 }, (_, k) => [150 + 50 * Math.cos(k / 9.4) + jit(k), 200 + 52 * Math.sin(k / 9.4) + jit(k + 5)])); assert.equal(r?.tool, 'circle'); assert.ok(Math.hypot(r.pts[0][0] - 150, r.pts[0][1] - 200) < 6); assert.ok(Math.abs(Math.hypot(r.pts[1][0] - r.pts[0][0], r.pts[1][1] - r.pts[0][1]) - 51) < 6); });
ok('a stroke round four corners is a box', () => { const c = [[50, 50], [170, 50], [170, 130], [50, 130], [50, 50]], p = []; for (let i = 1; i < 5; i++) for (let u = 0; u < 1; u += 0.06) p.push([c[i - 1][0] + (c[i][0] - c[i - 1][0]) * u + jit(p.length), c[i - 1][1] + (c[i][1] - c[i - 1][1]) * u + jit(p.length + 3)]); assert.equal(meant(p)?.tool, 'rect'); });
ok('a wave stays the wave it is', () => { assert.equal(meant(Array.from({ length: 60 }, (_, k) => [20 + 5 * k, 200 + 40 * Math.sin(k / 6)])), null); });
ok('a drawing of one moment shows there and nowhere else', () => { const q = { at: 1 }; assert.equal(shownAt(q, 1.02), 1); assert.equal(shownAt(q, 1.5), 0); const m = shownAt(q, 1.13); assert.ok(m > 0 && m < 1); assert.equal(shownAt({}, 9), 1); });
ok('steepness and angles', () => { assert.ok(Math.abs(steep([0, 0], [10, 10]) - 45) < 1e-9); assert.ok(Math.abs(angleAt([10, 0], [0, 0], [0, 10]) - 90) < 1e-9); });
ok('a box corner that is pulled leaves the opposite one where it is', () => { const q = { tool: 'rect', pts: [[0, 0], [1, 1]] }; moveHandle(q, 1, [2, -1]); assert.deepEqual(handlesOf(q)[3], [0, 1]); });
ok('a body between two frames it was found in', () => { const K = new Map([[0, [[0, 0]]], [10, [[1, 2]]]]); assert.deepEqual(between(K, 5), [[0.5, 1]]); assert.equal(between(K, 40), null); });
ok('a picture put straight: every point goes there and back, no corner of the frame stands empty', () => {
  const b = { x: 12, y: 40, w: 360, h: 640 }; for (const tilt of [0, 3, -7.5, 12]) for (const flip of [false, true]) { const { px, n } = placing(b, tilt, flip); for (const p of [[0.1, 0.9], [0.5, 0.5], [1, 0]]) n(px(p)).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 1e-9)); for (const c of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) n(c).forEach((v) => assert.ok(v > -1e-9 && v < 1 + 1e-9)); }
  const { px } = placing(b, 5); const a = px([0.2, 0.5]), z = px([0.8, 0.5]); assert.ok(Math.abs((Math.atan2(z[1] - a[1], z[0] - a[0]) * 180) / Math.PI - 5) < 1e-9); assert.equal(swell(0, 3, 4), 1);
});
ok('no swing in a still picture', () => { assert.deepEqual(placesIn(Array.from({ length: 40 }, (_, i) => ({ i, lm: Array.from({ length: 33 }, (_, j) => [0.5, 0.1 + 0.02 * j, 0, 1]), energy: 0 })), 30, 0.56), []); });

// a ground of uneven green, a white ball that goes at frame 41, a club that sweeps through, and a shoe that shines and moves a little later
const w = 160, h = 200, ball = [96, 170], film = (gone, { shine = false } = {}) => async (i) => {
  const px = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 70 + 12 * Math.sin(x * 0.7 + y * 1.3) + 3 * jit(i * 7 + x); if (Math.hypot(x - ball[0], y - ball[1]) < 3 && i <= gone) v = 235; const cx = 20 + (i - 32) * 7; if (i > 32 && Math.abs(x - cx) < 5 && Math.abs(y - 168) < 4) v = 30; if (shine && i < 46 && Math.hypot(x - 40, y - 160) < 3) v = 230; const k = (y * w + x) * 4; px[k] = px[k + 1] = px[k + 2] = v; } return px;
};
const o = { w, h, top: 20, hit: 39, last: 80, floor: 140 };
await okA('the strike is the last frame with the ball', async () => { const r = await findStrike(film(41), o); assert.equal(r?.i, 41); assert.ok(Math.abs(r.x * w - 96) < 3); });
await okA('a shoe that shines is not the ball', async () => { const r = await findStrike(film(41, { shine: true }), { ...o, legs: [[[40, 130], [40, 162]]], r: 12 }); assert.equal(r?.i, 41); });
await okA('no ball, no strike', async () => { assert.equal(await findStrike(film(-1), o), null); });
console.log(`${n} passed`);
