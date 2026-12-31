// The quick check of practice mode: one swing, judged on the few things the golfer is working on and nothing else.
//
// Nearly all the time of a full analysis goes to the body model, which is asked about every frame of the film twice over. The
// quick check asks about some fifty frames: every sixtieth of a second from the top to just past the ball, where all goes fast,
// and a few a second before that. What lies between is a smooth curve through them (track.js fillBetween). The club is looked for
// only when a fix is about the club. From there on it is the same analysis with the same numbers, tour ranges and rules, so
// "in range" here and in a lesson mean the same thing.

/**
 * Which frames to look at. start, hit: seconds in the film where the takeaway begins and where the motion is at its height,
 * as the swing finder says (swingdetect.js); hit comes within a tenth of a second of the ball.
 * @returns { every, window: { start, end }, address, look(frame), n, down: { from, low }: the hands come down somewhere in here } in frames of the film
 */
export function quickLooks({ times, fps }, { start, hit, after = 0.4 }) {
  // (a pause at the top splits the motion in two, and what is told as the start is then the way down)
  start = Math.min(start, hit - 0.95);
  const every = Math.max(1, Math.round(fps / 60)), N = times.length, at = (t) => { let a = 0, b = N - 1; while (a < b) { const m = (a + b + 1) >> 1; if (times[m] <= t) a = m; else b = m - 1; } return a; };
  // (the swing finder hears of a swing when the picture moves a good deal: the club has been on its way back for up to half a second by then)
  const s = at(Math.max(0, start - 1.05)), e = at(hit + after), on = new Set(); let last = -Infinity;
  for (let i = s; i <= e; i += every) {
    const t = times[i], gap = t < start - 0.6 ? 0.12 : t < start ? 0.075 : t < hit - 0.42 ? 0.048 : t < hit + 0.12 ? 0 : 0.03;
    if (t - last >= gap - 1e-3 || i + every > e) { on.add(i); last = t; }
  }
  return { every, window: { start: s, end: e }, address: at(Math.max(0, start - 0.05)), look: (i) => on.has(i), n: on.size, down: { from: at(Math.max(0, hit - 0.75)), low: at(hit + 0.05) } };
}

/**
 * The last frame in which the golfer stands still over the ball, going back from k: before it the hands move by less than a seventh of the
 * upper body in a second. lm: the body in pixels, frame by frame; fs: frames a second.
 */
export function stillBefore(lm, k, fs) {
  const mid = (f, a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2], ok = lm.map((f) => f && { h: mid(f, 15, 16), S: Math.hypot(mid(f, 11, 12)[0] - mid(f, 23, 24)[0], mid(f, 11, 12)[1] - mid(f, 23, 24)[1]) });
  const w = Math.max(1, Math.round(0.05 * fs)), slow = (i) => { const a = ok[Math.max(0, i - w)], b = ok[Math.min(lm.length - 1, i + w)]; return a && b && b.S > 0 ? (Math.hypot(b.h[0] - a.h[0], b.h[1] - a.h[1]) / b.S) * (fs / (Math.min(lm.length - 1, i + w) - Math.max(0, i - w) || 1)) < 0.15 : false; };
  let i = Math.min(lm.length - 1, Math.max(0, k)); while (i > 0 && !slow(i)) i--; return i > 0 ? Math.max(0, i - Math.round(0.02 * fs)) : Math.max(0, Math.min(k, Math.round(0.25 * fs)));
}

/** The frames between which the hands come down (events.js): from their highest place to where they are at the ball. idx: the frame of the film for each of lm */
export function comesDown(lm, idx, { from, low }) {
  const k = (f) => { let i = 0; while (i < idx.length - 1 && idx[i] < f) i++; return i; }, a = k(from), b = k(low), up = (f) => -(f[15][1] + f[16][1]); let top = a;
  for (let i = a; i <= b; i++) if (lm[i] && (!lm[top] || up(lm[i]) > up(lm[top]))) top = i; if (b <= top) return null;
  // with a hitch in it, it is the last way down that counts: from where the hands are three quarters of the way up for the last time
  const hi = up(lm[top]), lo = Math.min(...lm.slice(top, b + 1).filter(Boolean).map(up)); for (let i = b; i > top; i--) if (lm[i] && up(lm[i]) > lo + 0.75 * (hi - lo)) { top = i; break; }
  return { top, low: b, told: true };
}

/**
 * Was that a whole swing, read at the right moments? The swing finder also hears a waggle, a step to the next ball or a club put away, and then the numbers are
 * about nothing. A swing turns away from the target, has the hands up by the chest or higher at the top, brings them down again to the ball, and takes the time a swing
 * takes. (On 108 real films all 188 looks at the swing itself passed and 27 of 29 at something else did not; the two were a rehearsal and a swing of their own.)
 * @returns null when it was, or what was wrong with it: 'hands' when they never went up and down
 */
export function notWhole(R, view) {
  const V = R.views[view], tr = V?.tr, P = (n) => { const e = R.P[n], k = e && Math.round(e.k), f = tr?.lm[k]; return f && { t: tr.fileTimes[k] * (V.vs?.timeScale || 1), f }; }, a = P('P1'), b = P('P4'), c = P('P7'); if (!a || !b || !c) return 'moments';
  const mid = (f, i, j) => [(f[i][0] + f[j][0]) / 2, (f[i][1] + f[j][1]) / 2], sh = mid(a.f, 11, 12), hp = mid(a.f, 23, 24), S = Math.max(1, Math.hypot(sh[0] - hp[0], sh[1] - hp[1])), up = ({ f }) => (mid(f, 23, 24)[1] - mid(f, 15, 16)[1]) / S;
  const turn = R.metrics.thoraxRot?.values?.P4?.v, back = b.t - a.t, down = c.t - b.t;
  if (back < 0.35 || down < 0.1 || down > 0.85) return 'time'; if (up(b) < 0.6 || up(b) - up(c) < 0.4) return 'hands'; if (Number.isFinite(turn) && turn < 25) return 'turn'; return null;
}
