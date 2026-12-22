// The packed analysis reads back as it was, to a few hundredths of a pixel.
import { pack, unpack } from '../src/util/pack.js';
let bad = 0; const ok = (name, c) => { console.log(c ? 'ok  ' : 'FAIL', name); if (!c) bad++; };
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const near = (a, b, e) => { if (a === b) return true; if (typeof a === 'number' && typeof b === 'number') return (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= e; if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => near(v, b[i], e)); if (a && b && typeof a === 'object') return Object.keys(a).every((k) => near(a[k] ?? null, b[k] ?? null, e)); return (a ?? null) === (b ?? null); };
const trip = (x) => unpack(JSON.parse(JSON.stringify(pack(x))));

const lm = Array.from({ length: 90 }, (_, k) => (k % 17 === 3 ? null : Array.from({ length: 33 }, () => [rnd() * 960, rnd() * 960, rnd() - 0.5, rnd()])));
const L2 = trip(lm); ok('landmarks: missing frames stay missing', lm.every((f, k) => (f === null) === (L2[k] === null)));
ok('landmarks: within 0.03 of a pixel', near(lm.map((f) => f && f.map((p) => p.slice(0, 2))), L2.map((f) => f && f.map((p) => p.slice(0, 2))), 0.03));
ok('landmarks: visibility keeps its own scale', lm.every((f, k) => !f || f.every((p, j) => Math.abs(p[3] - L2[k][j][3]) < 1e-4)));
const club = Array.from({ length: 60 }, (_, k) => (k % 9 === 0 ? null : { grip: [k, 2 * k], head: k % 5 ? [k + 0.5, k] : null, conf: rnd(), seen: k % 2 === 0, ...(k % 3 ? {} : { neck: [1, k] }) }));
const C2 = trip(club); ok('club: frames, flags and gaps', near(club, C2, 0.01) && C2[10].seen === true && C2[10].head === null && C2[0] === null && !C2[10].neck && !!C2[12].neck);
const idx = Array.from({ length: 400 }, (_, i) => i * 3 + 1); ok('frame numbers stay whole', trip(idx).every((v, i) => v === idx[i]));
ok('numbers that are not there', (() => { const a = Array.from({ length: 40 }, (_, i) => (i % 4 ? i / 7 : NaN)), b = trip(a); return a.every((v, i) => Number.isNaN(v) === Number.isNaN(b[i])); })());
ok('odd ones out', near(trip({ a: Infinity, b: [1, 'x', { c: null }], d: undefined, e: 'P4', f: [] }), { a: Infinity, b: [1, 'x', { c: null }], e: 'P4', f: [] }, 0));
const gappy = new Array(30); for (let i = 0; i < 30; i += 3) gappy[i] = [i, 2 * i]; ok('places never filled', (() => { const b = trip({ a: gappy, b: [gappy, gappy] }); return b.a.length === 30 && b.a[1] === null && b.a[3][1] === 6 && b.b[1][2] === null; })());
const big = JSON.stringify(lm).length, small = JSON.stringify(pack(lm)).length; ok(`smaller: ${(big / small).toFixed(0)} times`, big / small > 5);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
