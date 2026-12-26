// The numbers of a solved swing come from the golfer and club in 3D, not from a picture taken a step to the side.
import { build } from 'esbuild'; import { fileURLToPath } from 'node:url'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
const root = join(fileURLToPath(import.meta.url), '../..'), out = join(tmpdir(), `lp_sm_${process.pid}.mjs`);
await build({ entryPoints: [join(root, 'src/engine/metrics.js')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
const { computeSwingMetrics } = await import(out); let bad = 0;
const ok = (name, a, b, tol) => { const pass = Math.abs(a - b) <= tol; if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}: ${a?.toFixed?.(2)} (want ${b})`); };
const n = 120, t = Array.from({ length: n }, (_, k) => (k - 90) / 60), D = Math.PI / 180, rad = 30 * D; // the spine leans 30 degrees over
const body = () => { const f = Array.from({ length: 33 }, () => [0, 0.1, 1, 1]), set = (j, x, y, z) => { f[j] = [x, y, z, 1]; }; set(23, 0.1, 0, 0.95); set(24, -0.1, 0, 0.95); const sy = 0.5 * Math.sin(rad), sz = 0.95 + 0.5 * Math.cos(rad); set(11, 0.18, sy, sz); set(12, -0.18, sy, sz); set(13, 0.12, 0.3, 1.1); set(14, -0.12, 0.3, 1.1); set(15, 0.04, 0.4, 0.85); set(16, -0.04, 0.4, 0.8); set(25, 0.16, 0.1, 0.5); set(26, -0.16, 0.1, 0.5); set(27, 0.2, 0, 0.08); set(28, -0.2, 0, 0.08); set(29, 0.2, -0.05, 0.02); set(30, -0.2, -0.05, 0.02); set(31, 0.22, 0.15, 0.02); set(32, -0.22, 0.15, 0.02); set(7, 0.05, 0.35, 1.55); set(8, -0.05, 0.35, 1.55); set(0, 0, 0.45, 1.5); return f; };
const frames = Array.from({ length: n }, body), lean = 6 * D, axis = [Math.sin(lean) * 0.85, -0.5, Math.cos(lean) * 0.85], l = Math.hypot(...axis), ax = axis.map((v) => v / l), head = [0.04, 0.85, 0.03];
const club3d = Array.from({ length: n }, () => ({ head, grip: head.map((v, i) => v + ax[i] * 0.9), axis: ax, conf: 1 }));
// the same golfer as a phone standing 15 degrees round to one side has it, the hips a little low
const yaw = 15 * D, pic = (view) => frames.map((f) => f.map(([x, y, z], j) => (view === 'fo' ? [x * Math.cos(yaw) - y * Math.sin(yaw), z, 1] : [y * Math.cos(yaw) + x * Math.sin(yaw), z - (j === 23 || j === 24 ? 0.05 : 0), 1]))), clubPic = (view) => club3d.map((c) => { const p = ([x, y, z]) => (view === 'fo' ? [x * Math.cos(yaw) - y * Math.sin(yaw), z] : [y * Math.cos(yaw) + x * Math.sin(yaw), z]); return { grip: p(c.grip), head: p(c.head), conf: 1 }; });
const P = Object.fromEntries([10, 25, 35, 60, 75, 82, 90, 97, 102, 115].map((k, i) => ['P' + (i + 1), { k, t: t[k], method: 'test' }]));
const ctx = { t, frames, mode: 'two-view', P, takeaway: { k: 15, t: t[15] }, clubTop: { k: 60, t: t[60], seen: true }, fo: { t, canon: pic('fo'), club: clubPic('fo'), tmap: null }, dtl: { t, canon: pic('dtl'), club: clubPic('dtl'), tmap: null }, club3: null, hand: 'right', club: '7i' };
const v = (r, id, p) => r.metrics[id]?.values?.[p]?.v, A = computeSwingMetrics({ ...ctx, solved: true, club3d }), B = computeSwingMetrics({ ...ctx, solved: false, club3d: null });
ok('shaft lean at address', v(A, 'shaftLean', 'P1'), 6, 0.1); ok('ball position (the ball, 3.7 cm in front of the middle of the clubhead)', v(A, 'ballPos', 'P1'), 69.3, 0.1); ok('spine angle from behind', v(A, 'spineDTL', 'P1'), 30, 0.1); ok('shaft at the top', v(A, 'topShaftElev', 'P4'), -(Math.asin(ax[2]) / D), 0.1);
if (!(Math.abs(v(B, 'ballPos', 'P1') - 69.3) > 20)) { bad++; console.log('FAIL the picture alone should be fooled here'); }
// a phone 6 degrees round to one side moves the ball by a sixth of the stance and nothing in the picture tells: it is shown, not judged
if (!(A.metrics.ballPos.values.P1.conf < 0.45 && B.metrics.ballPos.values.P1.conf < 0.45)) { bad++; console.log('FAIL the ball position is surer than a phone can be'); }
// two numbers the body points do not tell, with two phones either (75 made swings): the tilt of the hips came out the same whatever it was, the side bend at address nearly so. Shown, not judged
if (!(['P1', 'P4', 'P7', 'P8'].every((p) => A.metrics.pelvisTilt.values[p].conf < 0.45) && A.metrics.spineTilt.values.P1.conf < 0.45 && A.metrics.spineTilt.values.P7.conf > 0.8)) { bad++; console.log('FAIL pelvis tilt and the side bend at address are judged, though the app cannot read them'); }
// a clip that stops on the way through: nothing is measured at a finish it does not show, and all of it up to the ball stays
{
  const cut = { ...P, P9: { ...P.P9, estimated: true }, P10: { ...P.P10, estimated: true, method: 'the clip ends before the finish' } }, C = computeSwingMetrics({ ...ctx, P: cut, solved: true, club3d }).metrics, at = (p, M = C) => Object.values(M).filter((m) => m.values[p]).length;
  if (!(at('P10') === 0 && at('P9') === 0 && at('P8') === at('P8', A.metrics) && ['P1', 'P4', 'P7'].every((p) => at(p) === at(p, A.metrics)) && at('P10', A.metrics) > 5)) { bad++; console.log('FAIL a finish that is not in the clip is measured:', ['P1', 'P4', 'P7', 'P8', 'P9', 'P10'].map((p) => `${p} ${at(p)} of ${at(p, A.metrics)}`).join(', ')); }
}
// a clip that opens with the club already on its way: how long the backswing took is a guess, shown and not judged; the way down is timed as before
{
  const sure = (id, p, M) => M[id].values[p].conf, L = computeSwingMetrics({ ...ctx, solved: true, club3d, opensLate: true }).metrics;
  if (!(sure('tempoRatio', 'P7', A.metrics) > 0.8 && sure('tempoRatio', 'P7', L) < 0.45 && sure('backswingTime', 'P4', L) < 0.45 && sure('downswingTime', 'P7', L) > 0.8)) { bad++; console.log('FAIL the tempo of a clip that opens late is judged'); }
}
// a position is passed between two frames: the chest turning 2 degrees a frame and the club 10, read where they were at that moment
{
  const spin = (f, k) => f.map((q, j) => { if (j !== 11 && j !== 12) return q; const c = Math.cos(2 * k * D), z = Math.sin(2 * k * D), m = [0, 1].map((i) => (f[11][i] + f[12][i]) / 2), x = q[0] - m[0], y = q[1] - m[1]; return [m[0] + c * x - z * y, m[1] + z * x + c * y, q[2], q[3]]; });
  const F2 = frames.map((f, k) => spin(f, k - 35)), hands = [0, 1, 2].map((i) => (frames[0][15][i] + frames[0][16][i]) / 2);
  const C2 = club3d.map((_, k) => { const a = (k - 35) * 10 * D, u = [Math.sin(a), 0, Math.cos(a)]; return { grip: hands, head: hands.map((h, i) => h - 0.9 * u[i]), axis: u, conf: 1 }; });
  const at = (x) => computeSwingMetrics({ ...ctx, frames: F2, solved: true, club3d: C2, P: { ...P, P3: { k: Math.round(x), t: t[35] + (x - 35) / 60, method: 'test' } } });
  ok('chest turn between two frames', v(at(35.4), 'thoraxRot', 'P3') - v(at(35), 'thoraxRot', 'P3'), 0.8, 0.05);
  ok('arm to club between two frames', Math.abs(v(at(35.4), 'armShaft', 'P3') - v(at(35), 'armShaft', 'P3')), 4, 0.1);
}
if (bad) { console.log(bad + ' failed'); process.exit(1); } console.log('all passed');
