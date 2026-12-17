// The clubhead drawn only where the club was tracked, straight lines across the rest (Simon, 2026-12-17).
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
check(clubSeenPath(conf.map((c, k) => ({ grip: [0, 0], head: head(k), conf: k === 2 ? 0.5 : c, ...(k === 2 ? { followed: true, bridged: true } : {}) })), null)[2]?.seen === false, 'a short gap the head follower bridged with nothing found counts as not seen');
const pinned = conf.map((c, k) => ({ grip: [0, 0], head: head(k), conf: k === 11 ? 1 : c, ...(k === 11 ? { pinned: true } : {}) }));
check(clubSeenPath(pinned, null)[11]?.seen === true, 'the top marked by hand counts on its own');
const disp = club.map((c, k) => ({ grip: [0, 0], head: [head(k)[0] + 1, head(k)[1]] }));
check(near(clubSeenPath(club, disp)[2].head, [21, 102]), 'the smoothed club is drawn where it has the frame');

// face on a fainter shaft counts, but frame 6 (0.3, between 0.1 and 0.0) is still a lone one
check(clubSeenPath(club, null, { view: 'fo' })[6]?.seen === false, 'a lone faint frame is still not trusted face on');
const faint = [0.9, 0.9, 0.35, 0.32, 0.9].map((c, k) => ({ grip: [0, 0], head: [10 * k, 0], conf: c }));
check(clubSeenPath(faint, null, { view: 'fo' })[2]?.seen && clubSeenPath(faint, null, { view: 'fo' })[3]?.seen, 'face on, a faint shaft (0.3 and up) next to others counts as seen');
check(!clubSeenPath(faint, null, { view: 'dtl' })[2]?.seen, 'down the line it does not');

// face on the follower's evidence-free fill near impact gets 0.3, which the face-on bar would let through
const fill = [0.9, 0.9, 0.3, 0.3, 0.9, 0.9].map((c, k) => ({ grip: [0, 0], head: [10 * k, 0], conf: c, ...(c === 0.3 ? { followed: true, bridged: true } : {}) }));
check([2, 3].every((k) => clubSeenPath(fill, null, { view: 'fo' })[k]?.seen === false), 'face on too, a gap the head follower bridged with nothing found is not seen');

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

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
