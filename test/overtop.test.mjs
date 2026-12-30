// "Over the top": the clubhead coming down outside its own way up. The number is read from the club in 3D, and the advice goes by it, not by where the shaft points at P5,
// which reads the same for tour players as for amateurs (23 and 28 real films from behind: it tells one from the other in 49 of 100 pairs, this number in 84).
import { build } from 'esbuild'; import { fileURLToPath } from 'node:url'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
const root = join(fileURLToPath(import.meta.url), '../..'), out = join(tmpdir(), `lp_ot_${process.pid}.mjs`);
await build({ stdin: { contents: "export { computeSwingMetrics } from './src/engine/metrics.js'; export { diagnose } from './src/engine/diagnose.js'; export { refFor } from './src/data/reference.js';", resolveDir: root, loader: 'js' }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
const { computeSwingMetrics, diagnose, refFor } = await import(out); let bad = 0; const ok = (n, c, more = '') => { console.log(c ? 'ok  ' : 'FAIL', n, more); if (!c) bad++; };
const IN = 0.0254, near = (n, a, b, tol) => ok(n, Math.abs(a - b) <= tol, `${a?.toFixed?.(2)} (want ${b})`);

// a golfer who stands still, and a clubhead that goes up along one line and comes down `d` inches beside it, seen `fs` times a second
const body = () => { const f = Array.from({ length: 33 }, () => [0, 0.1, 1, 1]), set = (j, x, y, z) => { f[j] = [x, y, z, 1]; }; set(23, 0.1, 0, 0.95); set(24, -0.1, 0, 0.95); set(11, 0.18, 0.25, 1.38); set(12, -0.18, 0.25, 1.38); set(13, 0.12, 0.3, 1.1); set(14, -0.12, 0.3, 1.1); set(15, 0.04, 0.4, 0.85); set(16, -0.04, 0.4, 0.8); set(25, 0.16, 0.1, 0.5); set(26, -0.16, 0.1, 0.5); set(27, 0.2, 0, 0.08); set(28, -0.2, 0, 0.08); set(29, 0.2, -0.05, 0.02); set(30, -0.2, -0.05, 0.02); set(31, 0.22, 0.15, 0.02); set(32, -0.22, 0.15, 0.02); return f; };
function swing(d, { fs = 60, opens = 0 } = {}) {
  const T0 = -1.15, n = Math.round(1.7 * fs) + 1, t = Array.from({ length: n }, (_, k) => T0 + k / fs), at = (s) => Math.round((s - T0) * fs);
  const P = Object.fromEntries([-1.1, -0.75, -0.6, -0.3, -0.17, -0.13, 0, 0.05, 0.1, 0.5].map((s, i) => ['P' + (i + 1), { k: at(s), t: t[at(s)], method: 'test' }])), rise = (u) => u * u * (3 - 2 * u);
  // its height: at rest, up to the top (1.9 m) by -0.3 s, down to the ball at 0; how far out over the ball it is goes with the height, and coming down it is d further out from the top on, back at the ball
  const z = (s) => (s < -1 ? 0.03 : s < -0.3 ? 0.03 + 1.87 * rise((s + 1) / 0.7) : s < 0 ? 0.03 + 1.87 * (1 - rise((s + 0.3) / 0.3)) : 0.03 + 1.6 * rise(Math.min(1, s / 0.4)));
  const y = (s, h) => 0.85 - 0.75 * (h - 0.03) + (s > -0.3 && s < 0 ? d * IN * Math.min(1, (1.9 - h) / 0.3, (h - 0.03) / 0.3) : 0), axis = [0.1, -0.5, 0.86].map((v) => v / Math.hypot(0.1, 0.5, 0.86));
  const club3d = t.map((s) => { const h = z(s), head = [s < -0.3 ? -0.9 * Math.sin((Math.PI * (h - 0.03)) / 1.87) : -0.8 * Math.sin((Math.PI * (h - 0.03)) / 1.87), y(s, h), h]; return { head, grip: head.map((v, i) => v + 0.9 * axis[i]), axis, conf: 1 }; });
  const frames = t.map(body), canon = frames.map((f) => f.map(([, Y, Z]) => [Y, Z, 1])), club = club3d.map((c) => ({ grip: [c.grip[1], c.grip[2]], head: [c.head[1], c.head[2]], conf: 1 })), cut = opens ? at(opens) : 0;
  const late = (a) => a.slice(cut), PP = Object.fromEntries(Object.entries(P).map(([p, e]) => [p, { ...e, k: Math.max(0, e.k - cut), t: Math.max(e.t, t[cut]) }]));
  return { t: late(t), frames: late(frames), mode: 'down-the-line only', P: PP, takeaway: { k: Math.max(0, at(-1) - cut), t: Math.max(-1, t[cut]) }, clubTop: null, fo: null, dtl: { t: late(t), canon: late(canon), club: late(club), tmap: null }, club3: null, hand: 'right', club: '7i', solved: true, club3d: late(club3d) };
}
const read = (d, o) => computeSwingMetrics(swing(d, o)).metrics.headPathP6?.values.P6;
for (const fs of [30, 60, 240]) for (const d of [0, 9, -6]) near(`${fs} pictures a second: comes down ${d} in outside its way up`, read(d, { fs })?.v, d, fs === 30 ? 1 : 0.5);
ok('one phone behind is enough to coach on it', read(9)?.conf >= 0.45, String(read(9)?.conf));
ok('a clip that opens after the takeaway does not show the way up: no number', read(9, { opens: -0.55 }) === undefined, JSON.stringify(read(9, { opens: -0.55 }) || null));

// the advice
const result = (vals) => { const metrics = {}; for (const [id, P, v, conf = 0.7] of vals) { metrics[id] ??= { id, label: id, unit: '', values: {} }; metrics[id].values[P] = { v, conf }; } return { kind: 'swing', hand: 'right', club: '7i', metrics, fused: { mode: 'down-the-line only' } }; };
const told = (vals, id = 'over-the-top') => { const D = diagnose(result(vals)); return D.findings.find((f) => f.id === id) || null; };
const am = [['headPathP6', 'P6', 12], ['handPathP5', 'P5', 5, 0.3], ['p6HeadVsHands', 'P6', 6], ['clubPath', 'P7', -4, 0.35], ['shaftPointsP5', 'P5', -2]];
const f = told(am); ok('a clubhead 12 in outside its way up is over the top, hidden wrists or not', !!f && f.evidence.some((e) => e.id === 'headPathP6'), f ? `score ${f.score.toFixed(2)}, sure ${f.confidence.toFixed(2)}` : 'not found');
ok('the lesson says so in inches', /12 in outside/.test(f?.what || ''), f?.what?.slice(0, 160));
ok('it is the number to beat', /clubhead/i.test(f?.retest || '') || /headPathP6/i.test(f?.retest || ''), f?.retest?.slice(0, 90));
ok('a tour swing whose shaft line reads far outside the ball is not', !told([['headPathP6', 'P6', -3], ['handPathP5', 'P5', -2], ['p6HeadVsHands', 'P6', -1], ['clubPath', 'P7', 5, 0.35], ['shaftPointsP5', 'P5', 22]]));
ok('nor one inside its way up whose path is not known', !told([['headPathP6', 'P6', -3], ['shaftPointsP5', 'P5', 22]]));
ok('a club taken away far inside and brought down behind the hands is not', !told([['headPathP6', 'P6', 9], ['handPathP5', 'P5', -2], ['p6HeadVsHands', 'P6', -6], ['clubPath', 'P7', 6, 0.35]]));
ok('the shaft line alone calls nobody stuck either', !told([['headPathP6', 'P6', 1], ['shaftPointsP5', 'P5', -20], ['clubPath', 'P7', 1, 0.35]], 'stuck-under'));
const r = refFor('headPathP6', 'P6', '7i')?.tour; ok('there is a tour range for it', !!r && r.lo < -5 && r.hi > 0 && r.hi < 5, JSON.stringify(r));
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
