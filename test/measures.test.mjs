// The numbers kept of every analysis, and one of them followed from swing to swing on Home
import assert from 'node:assert/strict';
const box = new Map(); globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
const M = await import('../src/store/measures.js'), W = await import('../src/store/wallet.js'), H = await import('../src/store/homelayout.js');
const { SWING_METRICS } = await import('../src/engine/metrics.js'), { PUTT_METRICS } = await import('../src/engine/putting.js'), { LIVE } = await import('../src/engine/live.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); };

t('every number the analysis has can be chosen', () => {
  for (const id of Object.keys(SWING_METRICS)) assert.ok(M.CATALOGUE.swing[id], id); for (const id of Object.keys(PUTT_METRICS)) assert.ok(M.CATALOGUE.putt[id], id);
  for (const [id, d] of Object.entries(LIVE)) assert.ok(M.CATALOGUE.swing[d.ref] || M.CATALOGUE.swing[id] || M.CATALOGUE.putt[id], `the viewer's ${id}`);
  for (const kind of ['swing', 'putt']) for (const [id, d] of Object.entries(M.CATALOGUE[kind])) { assert.ok(d.label && d.group && d.def, `${kind} ${id} says what it is`); assert.ok(M.GROUPS[kind].includes(d.group), `${id}: group ${d.group}`); }
});
const row = (id, P, v, lo, hi, level, conf = 0.8) => ({ id, P, v, conf, level, ref: lo == null ? null : { tour: { lo, hi } } });
const add = (id, at, club, views, rows, tier = 'indepth', score = 80) => { const l = W.addLesson({ id, at, kind: 'swing', club, views, tier, score, scoreV: 2, inRange: 30, measured: 40 }); M.keepNumbers(l, { kind: 'swing', views: {} }, { table: rows }); return l; };
add('a', '2026-01-01T10:00:00Z', '7i', ['fo', 'dtl'], [row('thoraxRot', 'P4', 70, 82, 102, 2), row('clubSpeed', 'P7', 78, 85, 92, 1), row('leadHeelTop', 'P4', 1, null, null, -1)]);
add('b', '2026-01-02T10:00:00Z', 'driver', ['fo', 'dtl'], [row('thoraxRot', 'P4', 79, 82, 102, 1), row('clubSpeed', 'P7', 100, 105, 120, 1)]);
add('c', '2026-01-03T10:00:00Z', '7i', ['fo'], [row('thoraxRot', 'P4', 60, 82, 102, 2, 0.3), row('clubSpeed', 'P7', 80, 85, 92, 1)]);
add('d', '2026-01-04T10:00:00Z', '7i', ['dtl', 'fo'], [row('thoraxRot', 'P4', 90, 82, 102, 0), row('clubSpeed', 'P7', 88, 85, 92, 0)]);
const vals = (m) => { const f = M.follow(M.parse(m)); return [f.all.map((x) => x.v), f.line.map((x) => x.v), f.how]; };
t('a body turn is compared over clubs, not over other cameras', () => assert.deepEqual(vals('swing|thoraxRot|P4'), [[70, 79, 60, 90], [70, 79, 90], 'in']));
t('club speed is compared with the same club only', () => { const [all, line] = vals('swing|clubSpeed|P7'); assert.equal(all.length, 4); assert.deepEqual(line, [78, 80, 88]); });
t('a number without a tour range has no verdict', () => { const f = M.follow(M.parse('swing|leadHeelTop|P4')); assert.equal(f.last.level, null); assert.equal(f.last.ref, null); assert.equal(f.how, null); });
t('nothing measured, nothing said', () => { assert.equal(M.follow(M.parse('swing|com|P7')).last, null); assert.equal(M.parse('swing|nonsense|P4'), null); assert.equal(M.parse('swing|com|P77'), null); });
t('a lesson that was not opened keeps its numbers to itself', () => { add('e', '2026-01-05T10:00:00Z', '7i', ['fo', 'dtl'], [row('thoraxRot', 'P4', 95, 82, 102, 0), row('pelvisRot', 'P4', 45, 38, 55, 0)], 'snapshot'); const f = M.follow(M.parse('swing|thoraxRot|P4')); assert.equal(f.last.v, 90); assert.equal(f.locked, true); assert.equal(M.follow(M.parse('swing|pelvisRot|P4')).last.v, 45); });
t('the list has the newest value, and what was not measured too', () => { const g = M.choices('swing').flatMap((x) => x.list), f = (id) => g.find((x) => x.id === id); assert.equal(f('clubSpeed').at[0].v, 88); assert.ok(Number.isNaN(f('com').at[0].v)); assert.equal(new Set(g.map((x) => x.id)).size, g.length); });
t('with the lessons gone the numbers go', () => { W.clearHistory(); M.clearNumbers(); assert.equal(M.follow(M.parse('swing|thoraxRot|P4')).last, null); assert.equal(box.get('tourline:measures'), undefined); });
t('Home keeps which number it is', () => {
  const r = H.add(H.standard(), 'number', '2x2', 0, 8, 'swing|com|P7'); H.keepHome({ items: r.items, style: H.plainStyle() }); const o = H.openHome().items.find((x) => x.t === 'number'); assert.equal(o.m, 'swing|com|P7');
  assert.equal(H.resize(r.items, o.id, '4x2').find((x) => x.id === o.id).m, 'swing|com|P7'); assert.equal(H.swap(r.items, o.id, 'putt|faceImpact|impact').find((x) => x.id === o.id).m, 'putt|faceImpact|impact'); assert.equal(H.sound([{ id: 'x', t: 'number', s: '2x2', x: 0, y: 0 }]).length, 0);
});
t('a putt gives the body numbers of the viewer at each phase, beside its own', () => {
  const F = Array.from({ length: 41 }, (_, k) => Array.from({ length: 33 }, (_, j) => [((j % 2) - 0.5) * 0.4 + k * 0.001, 0.2 - (j < 25 ? 0.1 : 0), 1.6 - j * 0.04 + (j % 2 ? k * 0.001 : 0), 1])), at = (k) => ({ k, t: k / 40 });
  const R = { kind: 'putt', hand: 'R', views: { fo: {} }, fused: { frames: F, t: F.map((_, k) => k / 40), mode: 'fo' }, phases: { address: at(0), top: at(20), impact: at(30), finish: at(40) } };
  const o = M.numbersOf(R, { table: [row('faceImpact', 'impact', 1.4, -1, 1, 1)] }, { score: 71, inRange: 9, measured: 12 });
  assert.deepEqual(o['faceImpact|impact'], [1.4, 0.8, 1, -1, 1]); assert.deepEqual(o['score|all'], [71, 1, null]); assert.equal(o['inRange|all'][0], 75); for (const id of ['shTilt', 'headSway']) for (const P of ['address', 'top', 'impact', 'finish']) assert.ok(Number.isFinite(o[`${id}|${P}`]?.[0]), `${id} ${P}`);
});
console.log(`${n} passed`);
