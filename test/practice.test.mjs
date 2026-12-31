// Practice mode: what one phone can tell, where it goes, three in a row, what is said, the slow rehearsal, which frames are looked at
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIXES, PICKS, item, angleFor, level, ladder, MAX } from '../src/practice/fixes.js';
import { createSession, sumUp, whatNext, aim, read } from '../src/practice/session.js';
import { stand, raised, createFeel } from '../src/practice/place.js';
import { spoken } from '../src/practice/voice.js';
import { quickLooks, stillBefore, comesDown, notWhole } from '../src/engine/quick.js';
import { SWING_METRICS } from '../src/engine/metrics.js';
import { openHome, withPractice, standard, remove, hit } from '../src/store/homelayout.js';
const CLUB_LIST = ['driver', '3w', '5w', 'hybrid', '4i', '5i', '6i', '7i', '8i', '9i', 'pw', 'gw', 'sw', 'lw'].map((c) => [c]);

let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} is not within ${e} of ${b}`);

// ---- the swing from motion capture that the app ships with, as a phone would see it: 33 points, 0..1 across the picture
const d = JSON.parse(readFileSync(new URL('../assets/demo-swing.json', import.meta.url))), buf = Buffer.from(d.data, 'base64'), q = new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const SW = Array.from({ length: d.frames }, (_, k) => Array.from({ length: 33 }, (_, j) => [0, 1, 2].map((c) => q[k * d.stride + j * 3 + c] * d.scale)));
const W = 1080, H = 1920, PX = 560; // pixels to a metre
const seen = (lm, view, { shift = [0, 0, 0], size = 1, left = false } = {}) => { const f = lm.map(([x, y, z]) => { const a = (view === 'fo' ? x : y) + shift[view === 'fo' ? 0 : 1], u = (left && view === 'fo' ? -a : a) * PX * size; return [0.5 + u / W, 0.78 - ((z + shift[2]) * PX * size) / H, 0, 0.99]; }); if (!left) return f; const m = [...f]; for (const [a, b] of [[7, 8], [11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28], [31, 32]]) { m[a] = f[b]; m[b] = f[a]; } return m; };
const P = d.P || d.p || {};

t('every fix has a number of the analysis, a range for every club, a side to stand on and three pictures', () => {
  for (const [id, F] of Object.entries(FIXES)) { assert.equal(F.cues.length, 3, id); assert.ok(F.views.every((v) => ['fo', 'dtl'].includes(v)), id); for (const [m] of F.at) assert.ok(SWING_METRICS[m] || /^(headPathP6|p6HeadVsHands|tempoRatio|transitionFO|handsHeelTop|trailElbowTop|topShaftAim|stanceRatio|spineDTL|armHang|leadElbow2D)$/.test(m), `${id}: ${m} is not measured`);
    for (const [club] of CLUB_LIST) { const it = item(id, { club }); assert.ok(it, `${id} with ${club}`); assert.ok(it.tour.lo < it.tour.hi, id); assert.ok(it.tol > 0, id); } }
  for (const [, set] of PICKS) for (const id of set) assert.ok(FIXES[id], id);
});
t('a fix of a lesson starts where the lesson found it; one that a phone cannot tell is left out', () => {
  const f = { id: 'early-extension', title: 'x', ev: [{ id: 'pelvisThrust', P: 'P7', v: 4.1, ref: { lo: -1.5, hi: 1.5 } }] }, it = item(f, { club: '7i' }); assert.equal(it.base, 4.1); assert.equal(it.tour.hi, 1.5);
  assert.equal(item({ id: 'nothing-like-it', ev: [] }), null); assert.equal(item({ id: 'setup', ev: [{ id: 'spineDTL', P: 'P1', v: 20 }] }).id, 'posture');
  assert.equal(item('over-the-top', { left: true }).cues[1], 'Swing out to left field');
});
t('the phone goes where the first fix shows, and what does not show from there waits', () => {
  const g = (...ids) => angleFor(ids.map((id) => item(id))); assert.equal(g('early-extension').view, 'dtl'); assert.equal(g('sway').view, 'fo');
  const a = g('early-extension', 'sway', 'loses-posture'); assert.equal(a.view, 'dtl'); assert.deepEqual(a.now.map((x) => x.id), ['early-extension', 'loses-posture']); assert.deepEqual(a.later.map((x) => x.id), ['sway']);
  assert.equal(g('sway', 'early-extension', 'reverse-pivot').view, 'fo'); assert.equal(angleFor([item('sway')], 'dtl').now.length, 0); assert.equal(angleFor([]).now.length, 0);
});
t('in, close and out', () => { const r = { lo: -1, hi: 2 }; assert.deepEqual([0, 2, 2.5, 2.76, -1.75, -1.76].map((v) => level(v, r, 1)), [0, 0, 1, 2, 1, 2]); assert.equal(level(NaN, r, 1), null); });
t('the way to the tour has a step to reach today when it is far', () => {
  const it = item('early-extension', { club: '7i' }), far = ladder(it, 9), close = ladder(it, it.tour.hi + it.tol * 0.6); assert.equal(far.length, 3); assert.ok(far[0].hi > far[1].hi && far[1].hi > far[2].hi); assert.ok(far[0].hi < 9); assert.equal(close.length, 1); assert.equal(ladder(it, 0).length, 1);
});

const two = (o = {}) => createSession({ items: [{ ...item('early-extension'), base: 2.2 }, { ...item('loses-posture'), base: null }], view: 'dtl', ...o });
const good = { 'early-extension': 0, 'loses-posture': -1 }, bad = { 'early-extension': 7, 'loses-posture': -1 };
t('three in a row lock a fix in and the next one leads; a close one neither counts nor breaks the row', () => {
  const S = two(), g = S.target(), close = { 'early-extension': g.hi + 0.3, 'loses-posture': -1 }; S.take({ vals: good }); assert.equal(S.lead.run, 1); let r = S.take({ vals: close }); assert.equal(r.rows[0].state, 'close'); assert.equal(S.lead.run, 1); S.take({ vals: good }); r = S.take({ vals: good });
  assert.ok(r.events.some((e) => e.kind === 'locked' && e.id === 'early-extension')); assert.match(r.say, /Three in a row/);
});
t('one that is out breaks the row', () => { const S = two(); S.take({ vals: good }); S.take({ vals: good }); S.take({ vals: bad }); assert.equal(S.lead.run, 0); S.take({ vals: good }); assert.equal(S.lead.locked, false); });
t('a locked fix that slips twice in a row leads again', () => {
  const S = createSession({ items: [{ ...item('early-extension'), base: 2.2 }, { ...item('restricted-turn'), base: 60 }], view: 'dtl' }), v = (a) => ({ 'early-extension': a, 'restricted-turn': 60 }); for (let i = 0; i < 3; i++) S.take({ vals: v(0) }); assert.equal(S.lead.it.id, 'restricted-turn');
  S.take({ vals: v(8) }); assert.equal(S.lead.it.id, 'restricted-turn'); const r = S.take({ vals: v(8) }); assert.equal(S.lead.it.id, 'early-extension'); assert.match(r.say, /slipped twice/);
});
t('a picture that has not worked three times makes way for another, and all of them get their turn', () => { const S = two(), c = [S.cue()]; for (let i = 0; i < 6; i++) { S.take({ vals: bad }); if (S.cue() !== c[c.length - 1]) c.push(S.cue()); } assert.deepEqual(c, FIXES['early-extension'].cues); });
t('a ball that could not be read changes nothing and says so', () => { const S = two(); S.take({ vals: good }); const r = S.take({ vals: {} }); assert.equal(r.short, 'Not seen'); assert.equal(S.lead.run, 1); assert.equal(S.sum().fixes[0].seen, 1); });
t('without a lesson the first ball is where it starts', () => { const S = createSession({ items: [item('early-extension')], view: 'dtl' }), r = S.take({ vals: { 'early-extension': 8 } }); assert.equal(r.short, 'Your start'); assert.equal(S.lead.start, 8); assert.ok(S.lead.steps.length > 1); assert.match(r.say, /You start at 8\.0 in toward the ball/); });
t('what was felt is held against what was', () => { const S = two(); assert.match(S.take({ vals: good, felt: true }).say, /You felt it right/); assert.match(S.take({ vals: bad, felt: true }).say, /It felt in, but it was not/); S.take({ vals: good, felt: false }); assert.deepEqual(S.sum().feel, { of: 3, right: 1 }); });
t('every state has its words, short enough to hear between two balls', () => {
  for (const id of Object.keys(FIXES)) for (const club of ['7i', 'driver']) { const S = createSession({ items: [item(id, { club })], view: FIXES[id].views[0] }), it = S.lead.it, m = (it.tour.lo + it.tour.hi) / 2, w = it.tour.hi - it.tour.lo; let seed = 11; for (let i = 0; i < 24; i++) { seed = (seed * 16807) % 2147483647; const r = S.take({ vals: { [id]: m + ((seed / 2147483647) * 2 - 1) * w * (i < 12 ? 2.4 : 0.4) } }); assert.ok(r.say.length > 2 && r.say.split(' ').length <= 26, r.say); assert.ok(!/NaN|undefined|null|\.\.| {2}/.test(r.say + r.short), r.say); } const s = S.sum(); assert.ok(!/NaN|undefined/.test(JSON.stringify([s.fixes.map((f) => f.words), whatNext(s)]))); }
});
t('a target reads the way the golfer comes from', () => { const it = item('early-extension'); assert.equal(aim(it, { lo: -2, hi: 2.5 }, 'hi'), 'under 2.5 in'); const p = item('pelvis-impact'); assert.match(aim(p, { lo: -45, hi: -30 }, 'hi'), /at least 30° open/); assert.equal(read(p, -38).side, 'open'); assert.equal(read(it, 0.1).n, '0 in'); });
t('the round-up holds the first balls and the last to the same target, and the ball only speaks when it is clear', () => {
  const S = createSession({ items: [{ ...item('early-extension'), base: 2.2 }], view: 'dtl' }), hits = [6, 5.6, 5.2, 5, 4.8, 0, 0.2, 0.1, 0.3, 0.2]; hits.forEach((v, i) => S.take({ vals: { 'early-extension': v }, shot: { carry: (v < 1 ? 150 : 138) + (i % 3) } })); const s = S.sum(), f = s.fixes[0]; assert.ok(f.first > 5 && f.last < 1 && f.closer > 2); assert.equal(f.in, 5); assert.equal(s.ball.k, 'carry'); assert.ok(s.ball.in > s.ball.out);
  const L = createSession({ items: [{ ...item('early-extension'), base: 2.2 }], view: 'dtl' }); hits.forEach((v, i) => L.take({ vals: { 'early-extension': v }, shot: { carry: 140 + ((i * 7) % 11) } })); assert.equal(L.sum().ball, null); assert.equal(sumUp(L).n, 10);
});
t('what comes next', () => { const S = two(), side = [item('sway')]; for (let i = 0; i < 3; i++) S.take({ vals: good }); while (!S.done()) S.take({ vals: good }); assert.equal(whatNext(S.sum(), { later: side }).do, 'side'); assert.equal(whatNext(S.sum()).do, 'lesson'); const B = two(); for (let i = 0; i < 6; i++) B.take({ vals: bad }); assert.equal(whatNext(B.sum()).do, 'slow'); });
t('numbers are spoken as words', () => { assert.equal(spoken('Out. 3.0 in toward the ball.'), 'Out. 3 inches toward the ball.'); assert.equal(spoken('Three in a row. Under 1 in.'), 'Three in a row. Under 1 inch.'); assert.equal(spoken('At least 82°.'), 'At least 82 degrees.'); assert.equal(spoken('2.6 to 3.4 : 1'), '2.6 to 3.4 to 1'); });

// ---- the phone
t('the phone is told right from wrong', () => {
  const A = SW[0], w = W, h = H, g = (v, o) => stand(seen(A, v, o), { view: v, w, h }); assert.equal(g('dtl').why, null); assert.equal(g('fo').why, null);
  assert.equal(stand(seen(A, 'fo'), { view: 'dtl', w, h }).why, 'side'); assert.equal(stand(seen(A, 'dtl'), { view: 'fo', w, h }).why, 'side'); assert.equal(g('dtl', { size: 0.4 }).why, 'far'); assert.equal(g('dtl', { size: 2.2 }).ok, false); assert.equal(stand(null, { view: 'fo', w, h }).why, 'nobody'); assert.equal(g('fo', { shift: [0, 0, -0.9] }).why, 'feet');
  const hid = (...no) => stand(seen(A, 'dtl').map((x, i) => (no.includes(i) ? [x[0], x[1], x[2], 0.1] : x)), { view: 'dtl', w, h }); assert.equal(hid(27).ok, true, 'one foot behind the other'); assert.equal(hid(27, 28).why, 'feet');
});
t('no moment of a swing is taken for a raised hand; a raised hand is', () => {
  for (const v of ['fo', 'dtl']) for (const f of SW) assert.equal(raised(seen(f, v)), null, v); const up = seen(SW[0], 'fo').map((p) => [...p]), sh = up[11][1]; up[16] = [up[12][0], up[0][1] - 0.06, 0, 0.99]; up[15][1] = Math.max(up[15][1], sh + 0.12); assert.equal(raised(up), 'right');
});
/** a slow swing: address held, then the way back and down over `T` seconds; push moves the body along as the club goes back */
function slow(spec, view, { push = 0, up = 0, T = 5, left = false } = {}) {
  const f = createFeel({ spec, left, heightM: 1.78, w: W, h: H }), out = { max: 0, ended: null, tones: 0 }, top = SW.reduce((b, l, i) => ((l[15][2] + l[16][2]) > (SW[b][15][2] + SW[b][16][2]) && i < SW.length * 0.6 ? i : b), 0); let low = top; while (low < SW.length - 1 && SW[low + 1][16][2] < SW[low][16][2]) low++;
  for (let s = 0; s < T + 1.4; s += 1 / 12) { const u = Math.max(0, Math.min(1, (s - 0.9) / T)), k = Math.round(u < 0.6 ? (u / 0.6) * top : top + ((u - 0.6) / 0.4) * (low - top)), on = Math.min(1, u / 0.45), sh = view === 'fo' ? [push * on, 0, up * on] : [0, push * on, up * on], r = f.feed(s, seen(SW[k], view, { shift: sh, left })); if (r.dev > 0.05) out.tones++; if (r.ended) { out.ended = r.ended; break; } }
  return out;
}
t('a slow swing is heard from address to the ball, whatever is listened to', () => { for (const [id, v] of [['early-extension', 'dtl'], ['head-depth', 'dtl'], ['sway', 'fo'], ['reverse-pivot', 'fo'], ['loses-posture', 'dtl']]) { const r = slow({ ...FIXES[id].feel }, v); assert.ok(r.ended, `${id}: never ended`); } });
t('hips that come to the ball are heard, by how far; the same for a left-hander', () => {
  const spec = FIXES['early-extension'].feel, a = slow(spec, 'dtl'), b = slow(spec, 'dtl', { push: 0.12 }), c = slow(spec, 'dtl', { push: 0.17 }); assert.ok(b.tones > a.tones, `${b.tones} against ${a.tones}`); assert.equal(b.ended.good, false); assert.ok(c.ended.worst > b.ended.worst); near(c.ended.worst - b.ended.worst, 0.05 * 39.37, 0.6, 'five centimetres more');
  // the golfer in the motion capture slides 19.6 cm away from the target: that is what is heard
  const s = FIXES.sway.feel, l = slow(s, 'fo'), m = slow(s, 'fo', { left: true }); assert.equal(l.ended.good, false); near(l.ended.worst - s.lo, 19.6 / 2.54, 0.35, 'the slide'); near(l.ended.worst, m.ended.worst, 0.05, 'left and right');
});

// ---- which frames are looked at
t('some sixty looks at a swing, densest at the ball, for any camera', () => {
  for (const fps of [30, 60, 120, 240]) { const times = Array.from({ length: Math.round(5 * fps) }, (_, i) => i / fps), L = quickLooks({ times, fps }, { start: 1.6, hit: 2.7 }), on = times.filter((_, i) => L.look(i)); assert.ok(L.n >= 40 && L.n <= 75, `${fps}: ${L.n}`); const gap = (a, b) => { const k = on.filter((x) => x >= a && x <= b); return Math.max(...k.slice(1).map((x, i) => x - k[i])); }; assert.ok(gap(2.4, 2.8) <= Math.max(1 / 60, 1 / fps) + 1e-6, `${fps}: ${gap(2.4, 2.8)}`); assert.ok(L.window.start >= 0 && L.window.end < times.length); }
});
t('a waggle, a walk to the next ball or the finish read as the top is not a swing, and gives no numbers', () => {
  // the body as a picture: shoulders at 300, hips at 500, hands h upper bodies above the hips
  const f = (h) => { const p = Array.from({ length: 33 }, () => [400, 500, 0, 1]); p[11] = [380, 300, 0, 1]; p[12] = [420, 300, 0, 1]; p[15] = p[16] = [400, 500 - 200 * h, 0, 1]; return p; };
  const R = (t1, t4, t7, h1, h4, h7, turn) => ({ P: { P1: { k: 0 }, P4: { k: 1 }, P7: { k: 2 } }, metrics: { thoraxRot: { values: { P4: { v: turn, conf: 0.5 } } } }, views: { dtl: { vs: { timeScale: 1 }, tr: { fileTimes: [t1, t4, t7], lm: [f(h1), f(h4), f(h7)] } } } });
  assert.equal(notWhole(R(1, 2, 2.3, -0.2, 1.4, -0.1, 90), 'dtl'), null); assert.equal(notWhole(R(1, 1.63, 1.86, -0.19, 0.81, 0, 77), 'dtl'), null, 'a half swing counts');
  assert.equal(notWhole(R(1, 1.37, 1.74, 0.09, 0.15, 0.07, 8), 'dtl'), 'hands', 'a waggle'); assert.equal(notWhole(R(1, 2.1, 2.37, -0.28, 1.72, 1.59, -116), 'dtl'), 'hands', 'the finish'); assert.equal(notWhole(R(1, 2, 2.7, -0.2, 1.2, 0.2, -110), 'dtl'), 'turn');
  assert.equal(notWhole(R(1, 1.03, 1.06, -0.2, -0.2, -0.2, 0), 'dtl'), 'time'); assert.equal(notWhole(R(1, 2.9, 4.74, -0.27, 1.21, 0.47, 90), 'dtl'), 'time'); const none = R(1, 2, 2.3, -0.2, 1.4, -0.1, 90); delete none.P.P4; assert.equal(notWhole(none, 'dtl'), 'moments');
});
t('a clip that begins late or ends early is read as far as it goes', () => { const times = Array.from({ length: 240 }, (_, i) => i / 120); for (const [start, hitAt] of [[0, 0.4], [1.2, 1.99], [0.1, 1.1]]) { const L = quickLooks({ times, fps: 120 }, { start, hit: hitAt }); assert.ok(L.window.start >= 0 && L.window.end <= 239 && L.n > 5); } });
t('the last still moment, and the last way down when there is a hitch in it', () => {
  const fs = 60, body = (y, x = 0) => Array.from({ length: 33 }, (_, j) => (j === 15 || j === 16 ? [500 + x, y] : j === 11 || j === 12 ? [500, 400] : j === 23 || j === 24 ? [500, 700] : [500, 600])), hands = (s) => (s < 1 ? 720 : s < 1.9 ? 720 - ((s - 1) / 0.9) * 420 : s < 2.05 ? 300 + (s - 1.9) * 500 : s < 2.15 ? 375 - (s - 2.05) * 700 : s < 2.4 ? 305 + ((s - 2.15) / 0.25) * 420 : 725 - (s - 2.4) * 900), lm = Array.from({ length: 180 }, (_, i) => body(hands(i / fs)));
  near(stillBefore(lm, 80, fs) / fs, 1, 0.09, 'still until'); const c = comesDown(lm, lm.map((_, i) => i), { from: 60, low: 146 }); assert.ok(c.top / fs > 2.1 && c.top / fs < 2.3, `${c.top / fs}`); assert.equal(c.told, true);
});

// ---- on Home
t('Home has Practice under Swing, also a Home kept from before, and once taken off it stays off', () => {
  const S = standard(), p = S.find((o) => o.t === 'train'), s = S.find((o) => o.t === 'swing'); assert.equal(p.y, s.y + s.h); const old = remove(S, 'train'), got = withPractice(old); assert.deepEqual(got.map((o) => [o.t, o.x, o.y]), S.map((o) => [o.t, o.x, o.y]));
  const mine = [{ id: 'self', t: 'self', s: '2x2', x: 0, y: 0, w: 2, h: 2 }, { id: 'i-film-1', t: 'i-film', s: '1x1', x: 3, y: 1, w: 1, h: 1 }], w = withPractice(mine); assert.equal(w.length, 3); for (const a of w) for (const b of w) assert.ok(a === b || !hit(a, b)); assert.equal(withPractice([]).length, 1);
  const box = {}; globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } }; const keepAs = (v, items) => { box['tourline:home'] = JSON.stringify({ v, items, style: {} }); }; keepAs(1, old); assert.ok(openHome().items.some((o) => o.t === 'train')); keepAs(2, old); assert.ok(!openHome().items.some((o) => o.t === 'train'));
});
assert.equal(MAX, 3); assert.ok(P);
console.log(`practice: ${n} passed`);
