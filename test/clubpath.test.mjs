// The clubhead drawn only where the club was tracked, and straight lines across the rest (Simon, 2026-12-17). `curve` bends them round
// the hands face on; it is off until he says so.
//   node test/clubpath.test.mjs
import { clubSeenPath } from '../src/engine/smooth.js';

let failed = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

// 13 frames: clear 0-3, a guessed stretch 4-7 that zigzags, clear 8-9, unclear 10, a lone clear frame at 11, unclear 12
const conf = [0.9, 0.9, 0.8, 0.7, 0.2, 0.1, 0.3, 0.0, 0.9, 0.8, 0.1, 0.9, 0.1];
const head = (k) => (k >= 4 && k <= 7 ? [k % 2 ? 500 : -500, 0] : [10 * k, 100 + k]);
const club = conf.map((c, k) => ({ grip: [0, 0], head: head(k), conf: c }));
const sp = clubSeenPath(club, null);

check([0, 1, 2, 3, 8, 9].every((k) => sp[k]?.seen && near(sp[k].head, head(k))), 'tracked frames keep their own clubhead');
check([4, 5, 6, 7].every((k) => sp[k] && !sp[k].seen), 'the untracked stretch is marked as not seen');
const A = head(3), B = head(8);
check([4, 5, 6, 7].every((k) => { const s = (k - 3) / 5; return near(sp[k].head, [A[0] + (B[0] - A[0]) * s, A[1] + (B[1] - A[1]) * s]); }), 'across it the head runs straight from the last tracked frame to the next, evenly');
check([10, 11, 12].every((k) => sp[k] === null), 'a lone clear frame is not trusted, and nothing is drawn after the last tracked frame');
check(clubSeenPath([{ grip: [0, 0], head: [1, 1], conf: 0.9, flip: true }, { grip: [0, 0], head: [1, 1], conf: 0.9, flip: true }], null).every((q) => q === null), 'a down-the-line flip (built through the hands) is not counted as seen');
const pinned = conf.map((c, k) => ({ grip: [0, 0], head: head(k), conf: k === 11 ? 1 : c, ...(k === 11 ? { pinned: true } : {}) }));
check(clubSeenPath(pinned, null)[11]?.seen === true, 'the top marked by hand counts on its own');
const disp = club.map((c, k) => ({ grip: [0, 0], head: [head(k)[0] + 1, head(k)[1]] }));
check(near(clubSeenPath(club, disp)[2].head, [21, 102]), 'the smoothed club is drawn where it has the frame');

// face on a fainter shaft counts, but frame 6 (0.3, between 0.1 and 0.0) is still a lone one
check(clubSeenPath(club, null, { view: 'fo' })[6]?.seen === false, 'a lone faint frame is still not trusted face on');
const faint = [0.9, 0.9, 0.35, 0.32, 0.9].map((c, k) => ({ grip: [0, 0], head: [10 * k, 0], conf: c }));
check(clubSeenPath(faint, null, { view: 'fo' })[2]?.seen && clubSeenPath(faint, null, { view: 'fo' })[3]?.seen, 'face on, a faint shaft (0.3 and up) next to others counts as seen');
check(!clubSeenPath(faint, null, { view: 'dtl' })[2]?.seen, 'down the line it does not');

// lost for a moment between two clear looks, as when it points at the phone in front of the hands: the tracker knows the way it can only have gone (`way`: clubhead.js), and the club is
// drawn on it, a shade paler. A stretch it could not bridge is still joined straight (30 December, 329 such stretches hidden in 81 real films: 0.07 clubs off at the most in nine of ten, straight 0.13)
{
  const arc = (k) => [100 * Math.cos(k / 4), 100 * Math.sin(k / 4)], on = (gap) => Array.from({ length: 12 }, (_, k) => ({ grip: [0, 0], head: arc(k), conf: k >= 4 && k <= 7 ? 0 : 0.9, seen: !(k >= 4 && k <= 7), ...(gap.includes(k) ? { way: true } : {}) }));
  const w = clubSeenPath(on([4, 5, 6, 7]), null, { view: 'dtl' });
  check([4, 5, 6, 7].every((k) => near(w[k].head, arc(k)) && !w[k].seen && w[k].way), 'lost for a moment between two clear looks, the club is drawn on the way it went, not straight across');
  const h = clubSeenPath(on([4, 5]), null, { view: 'dtl' }), A = arc(3), B = arc(8);
  check([4, 5, 6, 7].every((k) => { const s = (k - 3) / 5; return near(h[k].head, [A[0] + (B[0] - A[0]) * s, A[1] + (B[1] - A[1]) * s]) && !h[k].way; }), 'a stretch that is known only in part is joined straight');
}

// at impact the head is at the ball: through an untracked impact the path runs down to it and up again
{
  const cf = [0.9, 0.9, 0.9, 0.1, 0.1, 0.1, 0.1, 0.1, 0.9, 0.9], hd = (k) => [10 * k, 0];
  const cl = cf.map((c, k) => ({ grip: [0, 0], head: hd(k), conf: c }));
  const ballAt = [40, 200], sp2 = clubSeenPath(cl, null, { impact: { k: 4, head: ballAt } });
  check(near(sp2[4].head, ballAt), 'an untracked impact frame puts the head at the ball');
  check(near(sp2[3].head, [(20 + 40) / 2, 100]) && near(sp2[6].head, [40 + (80 - 40) / 2, 100]), 'the path runs straight down to the ball and straight up from it');
  const seenImp = cl.map((c, k) => (k === 4 ? { ...c, conf: 0.9 } : k === 5 ? { ...c, conf: 0.9 } : c));
  check(near(clubSeenPath(seenImp, null, { impact: { k: 4, head: ballAt } })[4].head, hd(4)), 'a tracked impact frame keeps its own reading');
}

// face on the club goes round the hands: between two sightings, in an even arc round them, whatever the tracker made up in between
{
  const D = Math.PI / 180, hands = (k) => [300 + 2 * k, 300 - k], on = (k, deg, r) => { const h = hands(k); return [h[0] + Math.cos(deg * D) * r, h[1] + Math.sin(deg * D) * r]; };
  // it turns 15 degrees a frame and shows 100 to 109 long; frames 3-7 are not seen, and there the tracker's own club wobbles
  const deg = (k) => 40 + 15 * k, long = (k) => 100 + k, un = (k) => k >= 3 && k <= 7, own = (k) => on(k, deg(k) + (un(k) ? [8, 25, 30, 22, 5][k - 3] : 0), un(k) ? 70 : long(k));
  const mk = (turn = own, hid = un) => Array.from({ length: 10 }, (_, k) => ({ grip: hands(k), hands: hands(k), head: turn(k), conf: hid(k) ? 0.1 : 0.9, seen: !hid(k) })), cl = mk();
  const fo = clubSeenPath(cl, cl, { view: 'fo', fs: 120, curve: true }), gap = [3, 4, 5, 6, 7];
  check(gap.every((k) => near(fo[k].head, on(k, deg(k), long(k)))), 'with the curve on, an unseen stretch face on is joined by an even arc round the hands');
  check(gap.every((k) => !fo[k].seen && fo[k].arc) && [2, 8].every((k) => fo[k].seen && !fo[k].arc), 'it is still marked as not seen');
  const chord = (p) => gap.every((k) => { const s = (k - 2) / 6, a = own(2), b = own(8); return near(p[k].head, [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]) && !p[k].arc; });
  check(chord(clubSeenPath(cl, cl, { view: 'fo', fs: 120 })), 'unless asked for a curve, it is joined by a straight line, as Simon said');
  check(chord(clubSeenPath(cl, cl, { view: 'dtl', fs: 120, curve: true })), 'from behind the swing is seen edge on: straight across');
  check(chord(clubSeenPath(cl, cl, { view: 'fo', fs: 20, curve: true })), 'out of sight for longer than a quarter of a second: straight across');
  check(chord(clubSeenPath(cl, cl.map((c) => ({ grip: c.grip, head: c.head })), { view: 'fo', fs: 120, curve: true })), 'and where the hands are not known (swings saved before)');
  // two frames: the tracker's own guess is not drawn there either
  const two = mk(own, (k) => k === 4 || k === 5), a = own(3), b = on(6, deg(6) + 22, 70);
  check(['fo', 'dtl'].every((view) => near(clubSeenPath(two, two, { view, fs: 120 })[4].head, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3])), 'a short stretch runs straight as well, from either side');
  // the way round is the way the club was going, the long way too: 190 degrees under the hands, not 170 over them
  const under = (k) => on(k, 20 + (190 * Math.max(0, Math.min(6, k - 2))) / 6, 100), cu = mk(under);
  check(gap.every((k) => near(clubSeenPath(cu, cu, { view: 'fo', fs: 120, curve: true })[k].head, under(k))), 'the curve goes round the way the club was turning');
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
