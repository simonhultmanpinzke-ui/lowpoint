// A finished analysis is kept on the phone and opens again as it was; and two swings run in step.
import { readFileSync } from 'node:fs';
import { pack, unpack } from '../src/util/pack.js';
import { toShelf, fromShelf, SHELF } from '../src/store/shelf.js';
import { inStep } from '../src/engine/instep.js';
import { diagnose } from '../src/engine/diagnose.js';
import { liveSeries } from '../src/engine/live.js';

let bad = 0; const ok = (name, c) => { console.log(c ? 'ok  ' : 'FAIL', name); if (!c) bad++; };
const isNum = Number.isFinite, sample = () => unpack(JSON.parse(readFileSync(new URL('../assets/sample/sample.json', import.meta.url), 'utf8')));
/** the sample as it stands in the app right after an analysis: open videos, a clock from one camera to the other, what only the solver reads */
const fresh = () => {
  const R = sample();
  for (const v of Object.values(R.views)) {
    const P = v.tmapPts; v.tmap = P ? (t) => { let i = 0; while (i < P.length - 2 && P[i + 1][0] < t) i++; return P[i][1] + ((t - P[i][0]) / (P[i + 1][0] - P[i][0])) * (P[i + 1][1] - P[i][1]); } : null; delete v.tmapPts;
    v.vs = { ...v.vsInfo, view: v.view, scan: { from: 0, address: 5, samples: [{ i: 0, lm: v.tr.lm[0] }] }, seed: null, timeReason: 'read off the swing', src: { video: {}, times: v.tr.fileTimes, self: null }, file: { name: 'swing.mov' } }; v.vs.src.self = v.vs.src; delete v.vsInfo; // (a loop, as a real video element has)
    v.tr.raw = { lm: v.tr.lm }; v.tr.heads = [1, 2, 3]; v.lift = v.tr.lm; v.world = v.tr.lm;
  }
  R.fused.read = R.fused.frames; return R;
};
const near = (a, b, e) => (a == null || b == null || (typeof a === 'number' && Number.isNaN(a)) ? (a ?? null) === (b ?? null) || (Number.isNaN(a) && (b == null || Number.isNaN(b))) : typeof a === 'number' ? Math.abs(a - b) <= e : Array.isArray(a) ? a.length === b.length && a.every((v, i) => near(v, b[i], e)) : typeof a === 'object' ? Object.keys(a).every((k) => typeof a[k] === 'function' || near(a[k], b[k], e)) : a === b);

{ // ---------- kept and opened again ----------
  const R = fresh(), D = diagnose(R, null), text = JSON.stringify(toShelf(R, D)), Q = fromShelf(JSON.parse(text)), S = Q.R;
  ok(`two cameras at 240 a second are kept in ${(text.length / 1e6).toFixed(1)} MB (at most 3)`, text.length < 3e6);
  ok('the open videos stay out of it, how they were read stays in', !/swing\.mov/.test(text) && !S.views.fo.vs && S.views.fo.how.addressFrame === R.views.fo.vs.addressFrame && S.views.fo.how.timeReason === 'read off the swing' && S.views.fo.how.scan.samples.length === 1);
  ok('what only the solver reads stays out of it', !S.fused.read && !S.views.fo.tr.raw && !S.views.fo.tr.heads && !S.views.fo.lift && !S.views.fo.world);
  ok('the golfer in 3D is where he was, to a tenth of a millimetre', near(R.fused.frames, S.fused.frames, 1e-4));
  ok('and the club', near(R.club3d.map((c) => c && [c.grip, c.head]), S.club3d.map((c) => c && [c.grip, c.head]), 1e-4));
  ok('the skeleton on the video too, to a twentieth of a pixel', near(R.views.dtl.tr.lm.map((f) => f?.map((p) => p.slice(0, 2))), S.views.dtl.tr.lm.map((f) => f?.map((p) => p.slice(0, 2))), 0.05));
  ok('the positions are the same moments', Object.entries(R.P).every(([p, e]) => S.P[p].k === e.k && Math.abs(S.P[p].t - e.t) < 1e-9));
  const other = Object.keys(R.views).find((k) => R.views[k].tmap), T = R.views[R.master].t;
  ok('one camera’s clock is still told from the other’s, to half a millisecond', !!other && T.every((t) => Math.abs(R.views[other].tmap(t) - S.views[other].tmap(t)) < 5e-4));
  const L = liveSeries(R), M = liveSeries(S); let most = 0; for (const id of Object.keys(L.m)) L.m[id]?.forEach((v, k) => { if (isNum(v)) most = Math.max(most, Math.abs(v - M.m[id][k])); });
  ok(`every number in every frame reads the same (${most.toFixed(3)} off at the most)`, most < 0.05);
  ok('the lesson says what it said', JSON.stringify(Q.D.focus.map((f) => [f.id, f.title, f.what, f.fix, f.drill, f.effort])) === JSON.stringify(D.focus.map((f) => [f.id, f.title, f.what, f.fix, f.drill, f.effort])) && Q.D.table.length === D.table.length && Q.D.strengths.length === D.strengths.length);
  ok('what another version wrote is not opened', fromShelf({ ...JSON.parse(text), v: SHELF + 1 }) === null && fromShelf(null) === null);
}

{ // ---------- one swing in step with another ----------
  const A = sample(), B = sample(), slow = (t) => 0.4 + 1.3 * t + 0.05 * Math.sin(3 * t); // the same swing, slower and by another clock
  for (const e of Object.values(B.P)) e.t = slow(e.t);
  const s = inStep(A, B), t0 = A.views[A.master].t[0], t1 = A.views[A.master].t.at(-1), N = 400, Ts = Array.from({ length: N }, (_, i) => t0 + ((t1 - t0) * i) / (N - 1));
  ok('at every position both are at that position', ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].every((p) => Math.abs(s.at(A.P[p].t) - B.P[p].t) < 1e-9));
  ok('it never runs backward', Ts.every((t, i) => !i || s.at(t) > s.at(Ts[i - 1])));
  const jump = Math.max(...Ts.slice(2).map((t, i) => { const a = (s.at(Ts[i + 1]) - s.at(Ts[i])) / (Ts[i + 1] - Ts[i]), b = (s.at(t) - s.at(Ts[i + 1])) / (t - Ts[i + 1]); return Math.abs(b / a - 1); }));
  ok(`nor does its speed jump from one moment to the next (by ${(100 * jump).toFixed(0)} % at the most)`, jump < 0.12);
  ok('before address and after the finish it goes at its own speed', Math.abs(s.at(t0 - 1) - s.at(t0 - 2) - 1) < 1e-9 && Math.abs(s.at(t1 + 2) - s.at(t1 + 1) - 1) < 1e-9);
  const C = sample(); for (const p of ['P8', 'P9', 'P10']) C.P[p].estimated = true; C.P.P9.t = 99;
  const c = inStep(A, C); ok('a position that one of them does not show is left out', !c.shared.includes('P9') && !c.shared.includes('P10') && c.shared.includes('P7') && Math.abs(c.at(A.P.P7.t) - C.P.P7.t) < 1e-9);
  const X = sample(); X.P.P5.t = X.P.P4.t; ok('two positions on the same moment do not stop the clock', Ts.every((t, i) => !i || inStep(A, X).at(t) > inStep(A, X).at(Ts[i - 1])));
  const putt = (k) => ({ kind: 'putt', phases: { address: { t: 0 }, top: { t: 0.7 * k }, impact: { t: k }, finish: { t: 1.6 * k } } });
  ok('strokes by their phases', Math.abs(inStep(putt(1), putt(1.5)).at(1) - 1.5) < 1e-9 && Math.abs(inStep(putt(1), putt(1.5)).at(0.7) - 1.05) < 1e-9);
  ok('a stroke and a swing have nothing in step', inStep(A, putt(1)) === null);
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
