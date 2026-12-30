// The 3D golfer and the club at a moment between two frames of the film (between.js): at 30 pictures a second a downswing is a handful of them.
import { bodyAt, clubAt } from '../src/engine/between.js';

let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const D = Math.PI / 180, len = (v) => Math.hypot(...v), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

// a club that turns about hands that move on an arc, faster and faster, on a plane that tilts as it goes: like a downswing (2,200 degrees a second at the end)
const turn = (t) => 500 * t ** 3 + 40 * t, club = (t) => {
  const g = [0.35 * Math.sin(1.6 * t), 0.5 + 0.1 * Math.cos(2 * t), 0.9 + 0.35 * Math.cos(1.6 * t)], a = turn(t) * D, tilt = (55 + 6 * Math.sin(3 * t)) * D;
  const axis = [Math.sin(a), -Math.cos(a) * Math.cos(tilt), Math.cos(a) * Math.sin(tilt)], toe = [Math.cos(a), Math.sin(a) * Math.cos(tilt), -Math.sin(a) * Math.sin(tilt)];
  return { grip: g, axis, toe, len: 1, head: g.map((v, i) => v - axis[i]), face: [0, 0, 1] };
};
const film = (fs) => Array.from({ length: Math.round(1.2 * fs) + 1 }, (_, k) => club(k / fs));

for (const fs of [30, 60]) {
  const C = film(fs), n = C.length - 1, e = 0.01; let kink = 0, off = 0, straight = 0, face = 0, same = 0;
  for (let k = 1; k < n; k++) { // the clubhead's way into a frame and out of it
    const h = (x) => clubAt(C, x).head, a = sub(h(k), h(k - e)), b = sub(h(k + e), h(k)); kink = Math.max(kink, Math.acos(Math.min(1, dot(a, b) / len(a) / len(b))) / D); same = Math.max(same, len(sub(h(k), C[k].head)));
  }
  for (let k = 1; k < n - 1; k++) for (const u of [0.25, 0.5, 0.75]) {
    const q = clubAt(C, k + u), t = club((k + u) / fs); off = Math.max(off, len(sub(q.head, t.head))); straight = Math.max(straight, len(sub(C[k].head.map((v, i) => v + (C[k + 1].head[i] - v) * u), t.head))); face = Math.max(face, Math.abs(dot(q.toe, q.axis)), Math.abs(len(q.toe) - 1), Math.abs(len(sub(q.head, q.grip)) - 1));
  }
  check(kink < 1, `${fs} a second: the clubhead's path has no corner at a frame (${kink.toFixed(1)} degrees at the most)`);
  check(same < 1e-9, `${fs} a second: in every frame the club is where it was found`);
  check(off < 0.012 && off < straight / 3, `${fs} a second: between two frames it is where the club was (${(100 * off).toFixed(1)} cm off at the most, a straight line ${(100 * straight).toFixed(1)})`);
  check(face < 1e-6, `${fs} a second: it keeps its length and its shape`);
}
{ // a frame without a club, and the ends of the film
  const C = film(30); C[10] = null; const q = clubAt(C, 9.4), r = clubAt(C, 10.8), ends = [clubAt(C, 0.5), clubAt(C, C.length - 1.5), clubAt(C, C.length + 5)];
  check(q === C[9] && r === C[11] && ends.every((c) => c && c.head.every(Number.isFinite)), 'beside a frame without a club it stays in the one that has it, and it runs to both ends of the film');
  check(clubAt(null, 3) === null, 'no club, nothing');
}
{ // the body goes straight from one frame to the next
  const F = [[[0, 0, 0, 1], [1, 2, 3, 1]], [[1, 0, 0, 1], [1, 4, 3, 1]]], b = bodyAt(F, 0.5); check(b[0][0] === 0.5 && b[1][1] === 3 && bodyAt(F, 7) === F[1] && bodyAt(F, -1) === F[0], 'the body stands half way between two frames, and never past the ends');
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
