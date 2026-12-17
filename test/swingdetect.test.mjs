// Hands-free capture: the swing detector on made-up motion, frame by frame as the recorder feeds it.
//   node test/swingdetect.test.mjs
// No video here: each case is a list of frames (time, energy, centre of the motion), shaped like what the
// camera gives for a swing, a walk, a waggle and so on.
import { SwingDetector } from '../src/engine/swingdetect.js';

let failed = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
const FPS = 30;
const lerp = (a, b, x) => a + (b - a) * Math.max(0, Math.min(1, x));

// pieces of a clip: [seconds, (x 0..1) => { e, cx, cy }]
const still = (s) => [s, () => ({ e: 0.001, cx: 0.5, cy: 0.5 })];
// address, takeaway and backswing (slow, rising), the top, the downswing (fast), the follow-through (high)
const swing = (k = 1) => [
  [0.9, (x) => ({ e: k * lerp(0.008, 0.03, x), cx: lerp(0.55, 0.62, x), cy: lerp(0.6, 0.3, x) })],
  [0.1, () => ({ e: k * 0.012, cx: 0.6, cy: 0.28 })],
  [0.3, () => ({ e: k * 0.08, cx: 0.5, cy: 0.5 })],
  [0.5, (x) => ({ e: k * lerp(0.05, 0.008, x), cx: lerp(0.45, 0.4, x), cy: lerp(0.4, 0.3, x) })],
];

function run(pieces, { sens = 'normal', stallAt = null, poses = null } = {}) {
  const d = new SwingDetector({ sensitivity: sens });
  const out = [], rejects = [];
  let t = 0, skipTo = -1;
  for (const [s, f] of pieces) {
    const n = Math.round(s * FPS);
    for (let i = 0; i < n; i++, t += 1 / FPS) {
      if (stallAt != null && t >= stallAt && t < stallAt + 0.7) { skipTo = stallAt + 0.7; continue; } // the thread froze
      let { e, cx, cy } = f(i / n);
      if (skipTo > 0) { e = Math.max(e, 0.2) * Math.sqrt(0.05 / 0.7); skipTo = -1; } // the jump after a freeze, as the recorder scales it
      if (poses) { const q = poses(t); if (q) d.feedPose(t, q); }
      const ev = d.feed(t, e, cx, cy);
      if (ev?.type === 'swing') out.push(ev);
      if (d.lastReject) { rejects.push(d.lastReject.why); d.lastReject = null; }
    }
  }
  return { swings: out, rejects };
}

{
  const r = run([still(2), ...swing(), still(2)]);
  check(r.swings.length === 1, `one swing is one clip (got ${r.swings.length})`);
  const sw = r.swings[0];
  check(sw && sw.start >= 1.9 && sw.start <= 2.3, `it starts at the takeaway (${sw?.start.toFixed(2)})`);
  check(sw && sw.end >= 3.5 && sw.end <= 3.9, `it ends at the finish (${sw?.end.toFixed(2)})`);
}
{
  const r = run([still(2), ...swing(), still(5), ...swing(), still(2)]);
  check(r.swings.length === 2, `two swings five seconds apart are two clips (got ${r.swings.length})`);
}
{
  const r = run([still(2), ...swing(), still(2)], { stallAt: 2.4 });
  check(r.swings.length === 1, `a swing is kept when the phone freezes for 0.7 s in the backswing (got ${r.swings.length})`);
}
{
  const r = run([still(2), [2.5, (x) => ({ e: 0.04, cx: x, cy: 0.55 })], still(2)]);
  check(r.swings.length === 0 && r.rejects.includes('moved across'), `someone walking across is not a swing (${r.rejects})`);
}
{
  const r = run([still(2), [2, (x) => ({ e: lerp(0.01, 0.06, x), cx: lerp(0.02, 0.45, x), cy: 0.45 })], still(2)]);
  check(r.swings.length === 0 && r.rejects.includes('walked in'), `the golfer walking into the box is not a swing (${r.rejects})`);
}
{
  const r = run([still(2), [0.5, (x) => ({ e: 0.02 + 0.01 * Math.sin(x * 12), cx: 0.55, cy: 0.7 })], still(2)]);
  check(r.swings.length === 0, `a waggle is not a swing (${r.rejects})`);
}
{
  const r = run([still(2), [1.5, () => ({ e: 0.05, cx: 0.5, cy: 0.8 })], still(2)]);
  check(r.swings.length === 0 && r.rejects.includes('stayed low'), `motion low in the box (teeing a ball) is not a swing (${r.rejects})`);
}
{
  const half = [still(2), ...swing(0.3), still(2)];
  const relaxed = run(half, { sens: 'relaxed' }), normal = run(half, { sens: 'normal' });
  check(relaxed.swings.length === 1 && normal.swings.length === 0, `a soft half swing: Relaxed keeps it, Normal does not (${relaxed.swings.length}, ${normal.swings.length})`);
}
{
  // the body model, when the phone runs it: hands up at the top for a swing, never up for a bend
  const body = (handsUp) => (t) => (Math.round(t * FPS) % 6 === 0 ? { handY: handsUp && t > 2.7 && t < 3.0 ? 0.2 : 0.6, shY: 0.3, hipX: 0.5, hipY: 0.6, torso: 0.3 } : null);
  const yes = run([still(2), ...swing(), still(2)], { poses: body(true) });
  const no = run([still(2), ...swing(), still(2)], { poses: body(false) });
  check(yes.swings.length === 1, 'with the body model: hands above the shoulders at the top, kept');
  check(no.swings.length === 0 && no.rejects.includes('hands stayed low'), `with the body model: hands never up (bending to tee a ball), dropped (${no.rejects})`);
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
