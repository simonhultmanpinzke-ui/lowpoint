// Smoothing for the drawn paths (hand path, club path, the club on screen).
//
// A tracked point jitters a few pixels frame to frame and now and then jumps to the wrong thing (a blurred
// shaft traced along the forearm, a wrist swapped for an elbow). Drawn as a path, that jitter reads as
// wiggles the real motion never had. The fix is a Whittaker smoother: the smooth curve that stays closest to
// the tracked points while penalising sharp bends (second differences). It is zero-phase, so the curve does
// not lag the video. Each point is weighted by how clearly it was seen, and points far from the curve are
// down-weighted and refitted (Tukey biweight), so a wrong frame cannot pull the line off course.
//
// The smoothing is set as a cutoff frequency in hertz, so a 30 fps and a 240 fps clip of the same swing get
// the same curve.

/** Penalty weight for a cutoff `fc` (Hz) at `fs` frames per second: the response is one half at fc. */
export function lambdaFor(fs, fc) {
  const f = Math.min(fc, fs * 0.45);
  const s = 2 * Math.sin((Math.PI * f) / fs);
  return 1 / s ** 4;
}

/** Weighted Whittaker smoother of one series (second differences), solved as a banded system. lambda: one number, or one per frame. */
export function whittaker(y, w, lambda) {
  const n = y.length;
  if (n < 3) return Float64Array.from(y);
  const a0 = new Float64Array(n), a1 = new Float64Array(n), a2 = new Float64Array(n), b = new Float64Array(n);
  for (let i = 0; i < n; i++) { const wi = Math.max(1e-6, w[i] || 0); a0[i] = wi; b[i] = wi * (Number.isFinite(y[i]) ? y[i] : 0); }
  // lambda * D'D, D the second-difference operator: each row adds [1, -2, 1] (x) [1, -2, 1]
  const c = [1, -2, 1];
  const each = typeof lambda !== 'number';
  for (let r = 0; r < n - 2; r++) {
    const lam = each ? lambda[r + 1] : lambda;
    for (let p = 0; p < 3; p++) {
      for (let q = p; q < 3; q++) {
        const v = lam * c[p] * c[q], i = r + p, j = r + q;
        if (j === i) a0[i] += v; else if (j === i + 1) a1[i] += v; else a2[i] += v;
      }
    }
  }
  // LDL' of the symmetric pentadiagonal matrix
  const d = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let di = a0[i];
    if (i >= 1) di -= d[i - 1] * l1[i - 1] * l1[i - 1];
    if (i >= 2) di -= d[i - 2] * l2[i - 2] * l2[i - 2];
    d[i] = di;
    let e1 = a1[i];
    if (i >= 1) e1 -= d[i - 1] * l1[i - 1] * l2[i - 1];
    l1[i] = i < n - 1 ? e1 / di : 0;
    l2[i] = i < n - 2 ? a2[i] / di : 0;
  }
  const u = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = b[i];
    if (i >= 1) v -= l1[i - 1] * u[i - 1];
    if (i >= 2) v -= l2[i - 2] * u[i - 2];
    u[i] = v;
  }
  const z = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let v = u[i] / d[i];
    if (i + 1 < n) v -= l1[i] * z[i + 1];
    if (i + 2 < n) v -= l2[i] * z[i + 2];
    z[i] = v;
  }
  return z;
}

const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Robust smoothing of a series of points (each an array of `dims` numbers, or null where unseen).
 * conf: per-point weight 0..1 (unseen points weigh 0 and are filled by the curve).
 * anchors: indices the curve must pass through (address, impact).
 * slack: per point, how many times further off the curve than usual it may lie before it is taken for a wrong one.
 * Returns an array of points (arrays) of the same length.
 */
export function robustSmooth(pts, conf, lambda, { anchors = [], iters = 3, floor = 0, slack = null } = {}) {
  const n = pts.length;
  const first = pts.find(Boolean);
  if (!first || n < 3) return pts.map((p) => (p ? p.slice() : null));
  const dims = first.length;
  const w0 = pts.map((p, i) => (p && p.every(Number.isFinite) ? Math.max(0, Math.min(1, conf ? conf[i] ?? 1 : 1)) : 0));
  const anch = new Set(anchors.filter((k) => k >= 0 && k < n && w0[k] > 0));
  const big = 400;
  let w = w0.map((x, i) => (anch.has(i) ? big : x));
  let out = null;
  for (let it = 0; it <= iters; it++) {
    const cols = [];
    for (let d = 0; d < dims; d++) cols.push(whittaker(pts.map((p) => (p ? p[d] : 0)), w, lambda));
    out = Array.from({ length: n }, (_, i) => cols.map((c) => c[i]));
    if (it === iters) break;
    const res = pts.map((p, i) => (w0[i] > 0 ? Math.hypot(...p.map((v, d) => v - out[i][d])) : NaN));
    const s = Math.max(floor, 1.4826 * median(res.filter(Number.isFinite)));
    if (!(s > 1e-9)) break;
    w = w0.map((x, i) => {
      if (anch.has(i)) return big;
      if (!(x > 0)) return 0;
      const u = res[i] / (4.685 * s * (slack ? slack[i] : 1));
      return u >= 1 ? 0 : x * (1 - u * u) ** 2;
    });
  }
  return out;
}

/**
 * The club and hands as drawn on one camera's video: grip, shaft angle and on-screen shaft length are
 * smoothed separately (the clubhead swings fast but its angle and the hands move smoothly), then the head
 * is rebuilt from them, so the arc through impact keeps its shape.
 * club: [{ grip:[x,y], head:[x,y], theta (deg, unwrapped), conf }] per frame; fs: frames per second;
 * anchors: frame indices where the club must stay exactly as tracked (address, impact).
 * The length is smoothed hardest in ordinary clips (3 Hz); slow motion (fs in frames per real second)
 * follows it faster, up to 10 Hz, since there the shaft really does go from end on to side on and back
 * within a few frames' worth of an ordinary clip.
 * Returns per frame { grip, head } (or null before the first tracked frame).
 */
export function smoothClub2D(club, fs, { anchors = [], fcGrip = 10, fcAngle = 14, fcLen = Math.max(3, Math.min(10, fs / 48)) } = {}) {
  const n = club.length;
  anchors = anchors.concat(club.flatMap((c, k) => c?.pinned ? [k] : []));
  const conf = club.map((c) => (c ? Math.max(0.05, Math.min(1, c.conf ?? 0.5)) : 0));
  // the shaft is held in the hands, which the body model gives in every frame whether or not the shaft
  // shows: they are smoothed on their own (not weighted by how clearly the shaft was seen) and the drawn
  // shaft turns about them, so a faint frame swings the club in the hands instead of pulling it off them
  const fin = (p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const pivots = club.map((c) => (!c ? null : fin(c.hands) ? c.hands.slice(0, 2) : fin(c.grip) ? c.grip.slice(0, 2) : null));
  // how far the top of the grip sits past the hands along the shaft (signed: face on it is read off the
  // hand dots, and can sit a touch on the clubhead side of the point between them)
  const sH = club.map((c) => {
    if (!c || !fin(c.hands) || !fin(c.grip)) return 0;
    const dx = c.head[0] - c.grip[0], dy = c.head[1] - c.grip[1], L = Math.hypot(dx, dy);
    if (!(L > 1)) return Math.hypot(c.hands[0] - c.grip[0], c.hands[1] - c.grip[1]);
    return ((c.hands[0] - c.grip[0]) * dx + (c.hands[1] - c.grip[1]) * dy) / L;
  });
  const piv = robustSmooth(pivots, pivots.map((p) => (p ? 1 : 0)), lambdaFor(fs, fcGrip), { anchors, floor: 1 });
  // angle and length: smoothed over each stretch between flips on its own. A flip (down the line, the
  // shaft passing the camera's line of sight) turns the drawn angle half way round in a few frames while
  // the shaft shrinks to a stub, and buildClub has already drawn it coming through the hands there:
  // smoothed across, the turn would be spread over a long stretch either side as a full-length club
  // sweeping round through the air. In a flip the club is kept as built.
  const th = new Array(n).fill(null), len = new Array(n).fill(null);
  const isFlip = (c) => !!(c && c.flip);
  for (let a = 0; a < n;) {
    if (isFlip(club[a])) {
      const c = club[a];
      th[a] = [Number.isFinite(c.theta) ? c.theta : Math.atan2(c.head[1] - c.grip[1], c.head[0] - c.grip[0]) * 180 / Math.PI];
      len[a] = [Math.hypot(c.head[0] - c.grip[0], c.head[1] - c.grip[1])];
      a++; continue;
    }
    let b = a;
    while (b + 1 < n && !isFlip(club[b + 1])) b++;
    const part = club.slice(a, b + 1), pc = conf.slice(a, b + 1);
    const pa = anchors.filter((k) => k >= a && k <= b).map((k) => k - a);
    // from the track's unwrapped theta where it has one, else from the points, unwrapped here
    let prev = null;
    const ang = part.map((c) => {
      if (!c) return null;
      let v = Number.isFinite(c.theta) ? c.theta : Math.atan2(c.head[1] - c.grip[1], c.head[0] - c.grip[0]) * 180 / Math.PI;
      if (prev !== null && !Number.isFinite(c.theta)) v += 360 * Math.round((prev - v) / 360);
      prev = v;
      return [v];
    });
    const ts = robustSmooth(ang, pc, lambdaFor(fs, fcAngle), { anchors: pa, floor: 1.5 });
    // the length is not weighted by how clearly the shaft showed: it already comes filled and smoothed from
    // the track, and at the top down the line the shaft is both faint and at its shortest (it points at the
    // target), so weighting by clarity let the long, clear frames either side stretch it to twice its length
    // there, out past the clubhead. Nor is it smoothed slower than 5 Hz, for the same reason
    // Smooth the original shaft length. Restore the grip-only offset
    // afterwards so that correcting the butt never drags the hosel.
    const ls = robustSmooth(part.map((c) => (c ? [Math.hypot(c.head[0] - c.grip[0], c.head[1] - c.grip[1]) - (c.buttExtension || 0)] : null)), pc.map((v) => (v > 0 ? 1 : 0)), lambdaFor(fs, Math.max(5, fcLen)), { anchors: pa, floor: 1 });
    for (let i = 0; i < part.length; i++) { th[a + i] = ts[i]; len[a + i] = ls[i]; }
    a = b + 1;
  }
  const k0 = club.findIndex(Boolean);
  const out = new Array(n).fill(null);
  for (let k = Math.max(0, k0); k < n; k++) {
    if (club[k]?.pinned) {
      out[k] = { grip: club[k].grip.slice(), head: club[k].head.slice() };
      continue;
    }
    if (!th[k] || !len[k]) continue;
    const t = (th[k][0] * Math.PI) / 180, L = Math.max(club[k]?.minRun || 0, len[k][0]) + (club[k]?.buttExtension || 0), u = [Math.cos(t), Math.sin(t)];
    const h = club[k] && fin(club[k].hands) && fin(club[k].grip) ? sH[k] : sH[k0] || 0;
    const grip = [piv[k][0] - u[0] * h, piv[k][1] - u[1] * h];
    out[k] = { grip, head: [grip[0] + u[0] * L, grip[1] + u[1] * L] };
  }
  // At the first visible frame beside a shaft flip, a one-sided filter
  // can stretch a short club past the observed head. Retain the solved
  // endpoint only when it also reduces the jump from neighbouring frames.
  const source = out.slice();
  for (let k=1; k+1<n; k++) {
    const c=club[k];
    if (!c || c.flip || c.pinned || anchors.includes(k) || !(c.conf >= .6) ||
        !(isFlip(club[k-1]) || isFlip(club[k+1]))) continue;
    const a=source[k-1]?.head, b=source[k+1]?.head, frame=source[k];
    if (!fin(a) || !fin(b) || !frame || !fin(c.head)) continue;
    const length=(g,h)=>Math.hypot(h[0]-g[0],h[1]-g[1]);
    const L=length(c.grip,c.head);
    if (!(L>2 && length(frame.grip,frame.head)>1.1*L)) continue;
    const residual=h=>Math.hypot(2*h[0]-a[0]-b[0],2*h[1]-a[1]-b[1]);
    if (residual(c.head)<.75*residual(frame.head))
      out[k]={grip:frame.grip,head:c.head.slice(0,2)};
  }
  return out;
}

// The clubhead only where the shaft was really seen. Simon (2026-12-17): where the club is not tracked, do not
// make up what it did, just connect the last points where it was. So a frame counts as seen when the tracker
// found the shaft clearly (conf at least CLUB_SEEN, and not a down-the-line flip, which is built through the
// hands, not seen); a lone clear frame among unclear ones is a stray line and counts as unseen, unless it is
// the top the golfer marked. Across a stretch of unseen frames the head runs in a straight line, evenly in time,
// from the last seen frame to the next one, however short the stretch.
// `curve` joins the two sightings by an even arc round the hands instead, face on, where the club was out of sight
// for no more than ARC seconds. It is off (CURVE): a straight line is what Simon asked for, and whether to bend it is
// his to say. (2026-12-22, 231 such stretches in 52 films of the computer-made golfer, on average off the true curve
// face on: straight 22 cm, the tracker's own guess 9, the arc 6; from behind, where the swing is seen edge on:
// straight 5, own guess 6, arc 10. Nearly all of it is the club out of the picture past the ball: on the frames
// where the head is in the picture the two are alike.)
// Lost for no more than a quarter of a second between two clear looks, the clubhead finder knows the way the club can only have gone (`way`: clubhead.js `through`). There the club is drawn on it:
// 30 December, 329 such stretches hidden in 81 real films: 0.07 clubs off at the most in nine of ten, the straight line 0.13; with a wrong place named in between 0.09 and 0.52. Anything longer is still joined straight.
// Before the first seen frame and after the last there is no clubhead at all: no guessed follow-through.
// Returns per frame null or { head, seen, arc, way } (head from `disp`, the smoothed club, where it has the frame; arc: joined by one; way: on the way the finder has).
// Face on, a fainter shaft counts too (CLUB_SEEN_FO): seen side on, its whole length gives the direction even when
// the blur of the downswing thins it, and frames down to 0.3 put the clubhead as near as the clear ones (2026-12-17:
// a median 12 px off on the scoreboard, under 3% of the club on the intro figure's clip). Down the line the shaft
// foreshortens and turns end on, and the fainter frames are off by 16-55 px, so 0.45 holds there.
// 2026-12-18: face on, down to 0.25. After impact the club sweeps fast and blurs, and its frames read 0.25-0.3
// while the solved shaft lies within a few degrees of the real one: the clubhead there is as near as in the
// 0.3-0.45 frames (scoreboard: a median 9% of the club, p90 16%, against 8% and 15%; the intro figure's clip: 5%),
// so they count, and the drawn follow-through runs through them instead of straight from the ball to the finish.
// Below 0.25 the clubhead is a median 11-12% off on both, and the angle can be 12 degrees out: still unseen.
export const CLUB_SEEN = 0.45, CLUB_SEEN_FO = 0.25;
// One point is known without being seen: at impact the clubhead is at the ball, where the golfer marked it at
// address (`impact`: { k, head }). Through impact the shaft is a blur the tracker rarely reads, and the straight
// line from the top to the finish ran over the golfer's head; Simon chose (2026-12-17) to have the path run down
// to the ball and up again instead. Where the impact frame was seen, its own reading stands.
export const CURVE = false;
const ARC = 0.25, ROUND = (200 * Math.PI) / 180; // seconds, and how far round at most
export function clubSeenPath(club, disp, { view = null, minConf = view === 'fo' ? CLUB_SEEN_FO : CLUB_SEEN, impact = null, fs = 60, curve = CURVE } = {}) {
  const n = club?.length || 0;
  const fin2 = (p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  // from A in frame a to B in frame b round the hands, as (frame) => point, or null where it is to be straight. The way round is
  // the way the club was turning; how far out the head is goes evenly from the one to the other
  const arcOf = (a, b, A, B) => {
    if (!curve || view !== 'fo' || !disp || (b - a) / fs > ARC) return null;
    for (let j = a; j <= b; j++) if (!fin2(disp[j]?.hands) || !fin2(disp[j].head)) return null;
    const polar = (p, j) => { const h = disp[j].hands, x = p[0] - h[0], y = p[1] - h[1]; return [Math.atan2(y, x), Math.hypot(x, y)]; }, [t0, r0] = polar(A, a), [t1, r1] = polar(B, b);
    let turn = 0; for (let j = a + 1, last = t0; j <= b; j++) { const t = j === b ? t1 : polar(disp[j].head, j)[0], d = t - last; turn += d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); last = t; }
    if (Math.abs(turn) > ROUND) return null;
    return (j) => { const s = (j - a) / (b - a), t = t0 + turn * s, r = r0 + (r1 - r0) * s, h = disp[j].hands; return [h[0] + Math.cos(t) * r, h[1] + Math.sin(t) * r]; };
  };
  const ki = impact && Number.isInteger(impact.k) && impact.k >= 0 && impact.k < n && fin2(impact.head) ? impact.k : -1;
  const headOf = (k) => (fin2(disp?.[k]?.head) ? disp[k].head : club[k]?.head);
  // (lost: nobody can tell where it is: clublost.js. seen: the head, or its shaft, which says where it goes: clubhead.js, clubeye.js layOn)
  const shaft = (k) => !!(club[k].ray || disp?.[k]?.laid), clear = club ? club.map((c, k) => !!c && !c.flip && !c.lost && ((c.seen ?? (c.conf ?? 0) >= minConf) || shaft(k)) && fin2(headOf(k))) : [];
  // (the top the golfer marked by hand counts even on its own, and so does a clubhead found as such: clubhead.js)
  const good = clear.map((g, k) => g && (clear[k - 1] || clear[k + 1] || !!club[k].pinned || club[k].seen === true || shaft(k)));
  const ball = ki >= 0 && !good[ki];
  if (ball) good[ki] = true;
  const out = new Array(n).fill(null);
  let a = -1;
  for (let k = 0; k < n; k++) {
    if (!good[k]) continue;
    const h = ball && k === ki ? impact.head : headOf(k);
    out[k] = { head: [h[0], h[1]], seen: true };
    if (a >= 0 && k - a > 1) {
      const A = out[a].head, arc = arcOf(a, k, A, h); let way = true; for (let j = a + 1; j < k; j++) way = way && !!club[j]?.way && fin2(headOf(j));
      for (let j = a + 1; j < k; j++) {
        if (way) { const [x, y] = headOf(j); out[j] = { head: [x, y], seen: false, way: true }; continue; }
        const s = (j - a) / (k - a);
        out[j] = arc ? { head: arc(j), seen: false, arc: true } : { head: [A[0] + (h[0] - A[0]) * s, A[1] + (h[1] - A[1]) * s], seen: false };
      }
    }
    a = k;
  }
  return out;
}

/** The frame the clubhead turns at the top, on its path P (a point a frame, or null): where it moves least near the top of the swing. */
export function turnFrame(P, kTop, fs) {
  if (!P || !(kTop > 0)) return Infinity;
  const r = Math.max(2, Math.round(0.1 * fs)), w = Math.max(1, Math.round(0.012 * fs)); let at = Math.round(kTop), least = Infinity;
  for (let k = at - r, z = at + r, c = at; k <= z; k++) {
    const a = P[k - w], b = P[k + w]; if (!a || !b) continue;
    const v = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)) * (1 + (0.6 * Math.abs(k - c)) / r); if (v < least) { least = v; at = k; }
  }
  return at;
}
