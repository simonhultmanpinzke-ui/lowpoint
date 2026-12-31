// The Putt button's balls and cup: true sizes, a putt that drops, bounces and ends in the middle, a cup that fills.
import assert from 'node:assert/strict';
import { BALL, HOLE, DEPTH, makeBall, advance, putt, pickPutt, inCup } from '../src/ui/cupsim.js';

assert.ok(Math.abs((2 * BALL) / (2 * HOLE) - 42.67 / 108) < 1e-3, 'ball and hole keep their true sizes');
const D = 330;
const hitPutt = (end, off = 0) => { const b = makeBall(-D), v = putt(D - HOLE, end), a = Math.asin(off / D); b.vx = v * Math.cos(a); b.vy = v * Math.sin(a); return b; };

// it reaches the edge at the speed asked for, rolling (skin still against the green)
{
  const b = hitPutt(400);
  while (b.x < -HOLE - 1) advance([b], 1 / 1200);
  assert.ok(Math.abs(b.vx - 400) < 25, `speed at the hole ${b.vx}`);
  assert.ok(Math.abs(b.vx - b.wy * BALL) < 10, 'it rolls, not slides');
}
// it drops, bounces at least twice, each lower than the one before, and settles in the middle of the floor
for (const [end, off] of [[260, 0], [400, 9], [620, -15]]) {
  const b = hitPutt(end, off), tops = []; let up = false, top = -1e9, energy = Infinity;
  for (let i = 0; i < 6000 && b.still < 0.25; i++) {
    advance([b], 1 / 1200);
    const e = 0.5 * (b.vx ** 2 + b.vy ** 2 + b.vz ** 2) + 0.2 * BALL * BALL * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) + 9810 * b.z;
    assert.ok(e < energy + 6000, 'no contact adds energy'); energy = Math.min(energy, e);
    if (b.z < -30) { if (b.vz > 0) { up = true; top = Math.max(top, b.z); } else if (up) { tops.push(top + DEPTH - BALL); up = false; top = -1e9; } }
  }
  const real = tops.filter((t) => t > 1.5);
  assert.ok(real.length >= 2 && real[0] > 8 && real[0] < 45, `bounces ${real.map((t) => t.toFixed(1))}`);
  assert.ok(Math.hypot(b.x, b.y) < 4 && b.z < -DEPTH + BALL + 1, `ends in the middle: ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.z.toFixed(1)}`);
}
// far too fast, it runs over the hole
{ const b = hitPutt(2600); for (let i = 0; i < 100; i++) advance([b], 0.01); assert.ok(!inCup(b), 'a putt at 2.6 m/s does not drop'); }
// nine fit, none inside another, none jumps once the pile is at rest
for (let run = 0; run < 12; run++) {
  const bs = [];
  for (let i = 0; i < 9; i++) { bs.push(hitPutt(260 + ((run * 97 + i * 53) % 360), ((run * 31 + i * 17) % 30) - 15)); for (let k = 0; k < 220; k++) advance(bs, 0.01); }
  assert.ok(bs.every(inCup), 'all in');
  for (const a of bs) for (const b of bs) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 2 * BALL - 2, 'no ball inside another');
  for (let k = 0; k < 300; k++) advance(bs, 0.01);
  for (let k = 0; k < 60; k++) { const was = bs.map((b) => [b.x, b.y, b.z]); advance(bs, 0.01); bs.forEach((b, i) => assert.ok(Math.hypot(b.x - was[i][0], b.y - was[i][1], b.z - was[i][2]) < 1.5, 'the pile lies still')); }
}
// played on the button, no ball ever stops on its way to its resting place: from the hole's edge on something keeps moving until all lie still
{
  let sd = 11; const rnd = (a, b) => { sd = (sd * 1103515245 + 12345) % 2147483648; return a + ((b - a) * sd) / 2147483648; };
  for (let set = 0; set < 6; set++) {
    let rest = [];
    for (let i = 0; i < 9; i++) {
      const p = pickPutt(() => ({ balls: [...rest, hitPutt(rnd(260, 620), rnd(-15, 15))] }), 0.6); let turns = 0; while (!p.think(90)) turns++;
      const run = p.best(), seen = run.end.map((b) => ({ ...b, m: b.m.slice() })), P = [];
      for (let t = 0; t < run.T + 0.02; t += 1 / 60) { run.show(seen, t); P.push(seen.map((b) => [b.x, b.y, b.z])); }
      const far = (p, q) => Math.max(...p.map((a, j) => Math.hypot(a[0] - q[j][0], a[1] - q[j][1], a[2] - q[j][2]))), end = P.at(-1), from = P.findIndex((p) => Math.hypot(p[i][0], p[i][1]) < HOLE * 0.9);
      let slow = 0; for (let k = from; k < P.length - 1; k++) { slow = far(P[k], P[k + 1]) * 60 < 14 && far(P[k], end) > 2.5 ? slow + 1 : 0; assert.ok(slow < 5, `set ${set} putt ${i + 1}: a ball stands still ${far(P[k], end).toFixed(0)} mm before its place`); }
      assert.ok(run.end.every(inCup), 'all in'); assert.ok(run.T < 4 && turns < 120, `settles in ${run.T.toFixed(1)} s, found in ${turns} pictures`);
      rest = run.end;
    }
  }
}
console.log('cup.test: ok');
