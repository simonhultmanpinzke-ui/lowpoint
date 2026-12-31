// Home's grid: moving, resizing, adding and removing never leaves two things on the same place, and does what the iPhone's Home Screen does
import assert from 'node:assert/strict';
import { standard, place, resize, remove, add, spread, sound, hit, bottom, dims, KINDS, COLS } from '../src/store/homelayout.js';

const at = (l, id) => { const o = l.find((q) => q.id === id); return o && [o.x, o.y, o.s].join(' '); };
const whole = (l, n, why) => {
  assert.equal(l.length, n, `${why}: something went missing`); assert.equal(new Set(l.map((o) => o.id)).size, n, why);
  for (const o of l) { assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= COLS && Number.isInteger(o.x) && Number.isInteger(o.y), `${why}: ${o.id} is off the grid`); assert.deepEqual([o.w, o.h], dims(o.s), why); }
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) assert.ok(!hit(l[i], l[j]), `${why}: ${l[i].id} is on ${l[j].id}`);
};
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const S = remove(standard(), 'train'); // (Practice came later: practice.test.mjs)

t('Home as it comes', () => { whole(standard(), 8, 'standard'); assert.equal(bottom(standard()), 20); whole(S, 7, 'without Practice'); assert.equal(bottom(S), 18); });
t('held where it was, nothing moves', () => { for (const o of S) assert.deepEqual(place(S, o.id, o.x + 0.2, o.y - 0.3), S); });
t('two of a size change places', () => { const l = place(S, 'putt', 1.8, 7.2); assert.equal(at(l, 'putt'), '2 7 2x2'); assert.equal(at(l, 'self'), '0 7 2x2'); assert.equal(at(l, 'next'), at(S, 'next')); whole(l, 7, 'swap'); });
t('a whole row goes in between two others, and its own row closes', () => { const l = place(S, 'score', 0, 4.2); assert.deepEqual(['greet', 'swing', 'score', 'putt', 'self', 'next'].map((i) => at(l, i)), ['0 0 4x2', '0 2 4x2', '0 4 4x3', '0 7 2x2', '2 7 2x2', '0 9 4x5']); whole(l, 7, 'row down');
  const u = place(S, 'swing', 0, 0.4); assert.deepEqual(['swing', 'greet', 'score', 'putt'].map((i) => at(u, i)), ['0 0 4x2', '0 2 4x2', '0 4 4x3', '0 7 2x2']); });
t('a small one opens the rows where it is put', () => { const l = place(S, 'self', 2, 5.3); assert.equal(at(l, 'self'), '2 5 2x2'); assert.equal(at(l, 'swing'), '0 7 4x2'); assert.equal(at(l, 'putt'), '0 9 2x2'); whole(l, 7, 'open'); });
t('an open place is simply taken, and the gap it leaves stays', () => { const l = place(S, 'self', 0, 18); assert.equal(at(l, 'self'), '0 18 2x2'); assert.equal(at(l, 'putt'), at(S, 'putt')); assert.equal(at(l, 'next'), at(S, 'next')); const b = place(l, 'self', 2.3, 7.1); assert.deepEqual(b, S); });
t('icons move along by one, as on the iPhone', () => {
  let l = []; for (const k of ['i-swing', 'i-putt', 'i-film', 'i-draw']) l = [...l, { id: k, t: k, s: '1x1', w: 1, h: 1, x: l.length, y: 0 }];
  const m = place(l, 'i-swing', 2.1, 0.1); assert.deepEqual(['i-putt', 'i-film', 'i-swing', 'i-draw'].map((i) => at(m, i)), ['0 0 1x1', '1 0 1x1', '2 0 1x1', '3 0 1x1']); });
t('bigger pushes down, smaller closes up', () => { const l = resize(S, 'putt', '4x2'); assert.equal(at(l, 'putt'), '0 7 4x2'); assert.equal(at(l, 'self'), '2 9 2x2'); whole(l, 7, 'bigger'); const m = resize(S, 'score', '4x2'); assert.equal(at(m, 'swing'), '0 4 4x2'); whole(m, 7, 'smaller'); const k = resize(S, 'self', '4x2'); assert.equal(at(k, 'self'), '0 9 4x2'.replace('9', '7')); assert.equal(at(k, 'putt'), '0 9 2x2'); whole(k, 7, 'from the right'); });
t('taken off, its rows close; one of a pair leaves its place open', () => { const l = remove(S, 'score'); assert.equal(at(l, 'swing'), '0 2 4x2'); whole(l, 6, 'remove'); const m = remove(S, 'putt'); assert.equal(at(m, 'self'), at(S, 'self')); assert.equal(at(m, 'next'), at(S, 'next')); });
t('one more: into the open place first, else the rows open', () => { const a = add(remove(S, 'putt'), 'streak', '2x2', 0, 10); assert.equal(at(a.items, a.id), '0 7 2x2'); const b = add(S, 'level', '4x2', 5, 8); assert.equal(at(b.items, b.id), '0 5 4x2'); assert.equal(at(b.items, 'swing'), '0 7 4x2'); whole(b.items, 8, 'add'); const c = add(b.items, 'level', '4x2', 5); assert.notEqual(c.id, b.id); const d = add([], 'swing', '4x2'); assert.equal(at(d.items, d.id), '0 0 4x2'); });
t('two columns on its side: nothing lost, nothing on top of another', () => { const { at: p, pages } = spread(S); assert.equal(Object.keys(p).length, 7); assert.equal(p.greet.side, 0); assert.equal(p.swing.side, 1); assert.equal(p.putt.y, 2); assert.deepEqual(pages, [[5, 4], [5, 4]]); assert.equal(p.next.page, 1); });
t('what is read back is put right', () => { assert.equal(sound('x'), null); const l = sound([{ id: 'a', t: 'swing', s: '9x9', x: -3, y: 'q' }, { id: 'b', t: 'putt', s: '2x2', x: 0, y: 0 }, { id: 'b', t: 'putt', s: '2x2', x: 0, y: 4 }, { id: 'c', t: 'nothing', s: '1x1', x: 0, y: 0 }, null]); whole(l, 2, 'sound'); assert.equal(at(l, 'a'), '0 2 4x2'); });
t('two thousand random moves', () => {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, kinds = Object.keys(KINDS); let l = S;
  for (let i = 0; i < 2000; i++) {
    const o = l[Math.floor(r() * l.length)], q = r(); let want = l.length;
    if (q < 0.6 && o) l = place(l, o.id, r() * 4 - 0.5, r() * (bottom(l) + 3) - 1); else if (q < 0.75 && o) l = resize(l, o.id, KINDS[o.t].sizes[Math.floor(r() * KINDS[o.t].sizes.length)]);
    else if (q < 0.87 && l.length < 14) { const k = kinds[Math.floor(r() * kinds.length)]; l = add(l, k, KINDS[k].sizes[0], Math.floor(r() * 10)).items; want++; } else if (l.length > 3) { l = remove(l, o.id); want--; }
    whole(l, want, `move ${i}`); const sp = spread(l); assert.equal(Object.keys(sp.at).length, l.length, `spread ${i}`);
    const L = l.map((e) => ({ ...e, x: sp.at[e.id].x + 4 * sp.at[e.id].side, y: sp.at[e.id].y + 100 * sp.at[e.id].page })); for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) assert.ok(!hit(L[a], L[b]), `spread ${i}`);
  } });
console.log(`${n} passed`);
