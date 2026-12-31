// How far a ball carries, from how it left the club (src/monitors/flight.js), against Trackman's tour averages:
// support.trackmangolf.com, "Tour averages" (PGA and LPGA Tour), read 31 Dec 2026. mph, degrees, rpm, yards.
import assert from 'node:assert/strict';
const { carryOf, flightOf } = await import('../src/monitors/flight.js'), { figures, launchOf, shotFrom } = await import('../src/monitors/shot.js'), { TRACKMAN_TOUR } = await import('../src/data/reference.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); }, MPH = 2.2369362921, YD = 1.0936132983;
const PGA = [[167, 10.9, 2686, 275], [158, 9.2, 3655, 243], [132, 12.1, 5361, 194], [127, 14.1, 6231, 183], [120, 16.3, 7097, 172], [115, 18.1, 7998, 160], [109, 20.4, 8647, 148], [102, 24.2, 9304, 136]];
const LPGA = [[140, 13.2, 2611, 218], [132, 11.2, 2704, 195], [112, 14.8, 5081, 161], [109, 17.1, 5943, 152], [104, 19, 6699, 141], [100, 20.8, 7494, 130], [93, 23.9, 7589, 119], [86, 25.7, 8403, 107]];
const yd = (b, launch, spin, more = {}) => carryOf({ ballSpeed: b / MPH, launch, spin, ...more }) * YD;
t('within 5% of what both tours carry, from the driver to the wedge', () => { for (const [b, l, s, want] of [...PGA, ...LPGA]) assert.ok(Math.abs(yd(b, l, s) / want - 1) < 0.05, `${b} mph: ${yd(b, l, s).toFixed(0)} is not ${want}`); });
t('a ball that curves carries less than a straight one', () => assert.ok(yd(150, 13, 2700, { axis: 20 }) < yd(150, 13, 2700) - 1));
t('along the ground there is no carry, and without the spin no guess', () => { assert.equal(carryOf({ ballSpeed: 5, launch: 0, spin: 100 }), null); assert.equal(carryOf({ ballSpeed: 60, launch: 12 }), null); assert.equal(carryOf({}), null); });
t('a carry the launch monitor told is told; one worked out here says so', () => {
  const own = figures({ ballSpeed: 60, launch: 14, spin: 3000, carry: 190 }).find((x) => x.k === 'carry'), ours = figures({ ballSpeed: 60, launch: 14, spin: 3000 }).find((x) => x.k === 'carry'); assert.equal(own.v, '208'); assert.equal(own.guess, false); assert.equal(ours.guess, true); assert.ok(+ours.v > 170 && +ours.v < 215, ours.v);
  assert.equal(launchOf({ ballSpeed: 60, launch: 14, spin: 3000 }).carry, undefined, 'the analysis gets what was measured');
});
t('the tour numbers of the 5 and 6 iron are Trackman’s', () => { const of = (c) => [TRACKMAN_TOUR[c].ballSpeed, TRACKMAN_TOUR[c].smash, TRACKMAN_TOUR[c].landing]; assert.deepEqual(of('5i'), [132, 1.41, 49]); assert.deepEqual(of('6i'), [127, 1.38, 50]); });
t('the line it flies: up and down again, starting where it was sent and bending the way it leans', () => {
  const f = flightOf({ ballSpeed: 60, launch: 14, spin: 3000, side: -2, axis: 12 }), top = Math.max(...f.path.map((p) => p[2])), [x, y] = f.path[8]; assert.ok(Math.abs(Math.atan2(y, x) * 180 / Math.PI + 2) < 0.5, 'starts 2° left'); assert.ok(f.off > 5, `ends right: ${f.off}`); assert.ok(top > 15 && top < 45, String(top)); assert.ok(Math.abs(f.path.at(-1)[2]) < 0.01); assert.equal(Math.round(f.carry), Math.round(f.path.at(-1)[0]));
  assert.ok(Math.abs(flightOf({ ballSpeed: 60, launch: 14, spin: 3000 }).off) < 0.01);
});
t('in metres for who measures in metres', () => { const c = figures({ carry: 150 }, { metres: true })[0]; assert.deepEqual([c.v, c.unit], ['150', 'm']); });
t('the numbers of an analysis, back as a shot', () => { const s = shotFrom({ clubSpeed: 87, ballSpeed: 120, carry: 165, spin: 6500, launch: 17, spinAxis: 3, clubPath: 2, faceAngle: 3 }), of = (k) => figures(s).find((x) => x.k === k)?.v; assert.deepEqual([of('ballSpeed'), of('carry'), of('smash'), of('axis'), of('path')], ['120', '165', '1.38', '3.0 R', '2.0 R']); assert.equal(figures(shotFrom({ clubPath: 2 }, { left: true })).find((x) => x.k === 'path').v, '2.0 L'); });
console.log(`${n} passed`);
