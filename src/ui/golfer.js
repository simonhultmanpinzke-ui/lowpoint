// The golfer on the Swing button and on Self analysis: a real swing (motion capture, on the app's own figure) drawn as flat shapes, picture by
// picture (golfershapes.js, made by tools/golfer). It plays at a real swing's tempo, slowed through the strike; behind the clubhead runs a streak
// as long as the club is fast; the ball leaves; the finish is held; then the arms come down in front and the club is back behind the next ball.
import { s } from './dom.js';
import { attr } from './drawings.js';
import { reduced } from './sheet.js';
import { SHAPES as D } from './golfershapes.js';

const FPS = 120, { P } = D, TOP = P.P4, HIT = P.P7, SW = D.swing, NS = SW.length, FIN = SW[NS - 1], TURN = 205; // TURN: the frame the way back leaves the swing at
const f1 = (v) => v.toFixed(1), clamp = (x) => Math.max(0, Math.min(1, x)), io = (u) => 0.5 - Math.cos(Math.PI * clamp(u)) / 2;

// ---- unpacking
let raw = null, from = null; const done = [];
function open() {
  const t = atob(D.shapes); raw = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) raw[i] = t.charCodeAt(i);
  from = [0]; for (const n of D.len) from.push(from.at(-1) + n);
}
/** picture i: { d: the path of every layer, club: the shaft's ends, seen: which parts of it show, head: a path } */
function picture(i) {
  if (done[i]) return done[i];
  if (!raw) open();
  let o = from[i]; const u = () => { let v = 0, sh = 0, b; do { b = raw[o++]; v |= (b & 127) << sh; sh += 7; } while (b & 128); return v; }, z = () => { const v = u(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  const loops = () => { const out = []; let x = 0, y = 0; for (let n = u(); n; n--) { const p = []; for (let m = u(); m; m--) { x += z(); y += z(); p.push([x / D.q, y / D.q]); } out.push(p); } return out; };
  const path = (L) => L.map((p) => 'M' + p.map((q) => q.join(' ')).join('L') + 'Z').join('');
  const d = D.layers.map(() => path(loops())), club = loops()[0], seen = Array.from({ length: u() }, () => [u() / 200, u() / 200]);
  return (done[i] = { d, club, seen, head: path(loops()) });
}

/** the figure and its club as one group; pose(i) draws picture i */
function figure() {
  const parts = D.layers.map((n) => s('path', { class: 'gf-' + n })), shaft = s('path', { class: 'gf-shaft' }), grip = s('path', { class: 'gf-grip' }), head = s('path', { class: 'gf-head' });
  const el = s('g', { class: 'gf-body' }, ...parts, shaft, grip, head); let now = -1;
  return {
    el,
    pose(i) {
      if (i === now) return; now = i;
      const p = picture(i), [[x0, y0], [x1, y1]] = p.club, line = (a, b) => `M${f1(x0 + (x1 - x0) * a)} ${f1(y0 + (y1 - y0) * a)}L${f1(x0 + (x1 - x0) * b)} ${f1(y0 + (y1 - y0) * b)}`, G = 0.27;
      p.d.forEach((d, k) => attr(parts[k], 'd', d)); attr(head, 'd', p.head);
      attr(shaft, 'd', p.seen.map(([a, b]) => line(a, b)).join('')); attr(grip, 'd', p.seen.filter(([a]) => a < G).map(([a, b]) => line(a, Math.min(b, G))).join(''));
    },
  };
}

// ---- the clock: when every frame of the capture is shown. Real time up to the top, two thirds of it through the strike, easing into the finish
const PACE = [[P.P1, 0.8], [P.P1 + 14, 1.05], [TOP - 16, 1], [TOP, 0.62], [TOP + 14, 0.62], [HIT, 0.6], [HIT + 14, 0.72], [HIT + 40, 0.95], [FIN - 40, 0.9], [FIN, 0.34]];
const when = new Float64Array(FIN - P.P1 + 1);
for (let k = P.P1 + 1, j = 1; k <= FIN; k++) { while (PACE[j][0] < k) j++; const [a, va] = PACE[j - 1], [b, vb] = PACE[j]; when[k - P.P1] = when[k - P.P1 - 1] + 1 / (FPS * (va + ((vb - va) * (k - a)) / (b - a))); }
const READY = 0.75, SWING = when.at(-1), HELD = 0.95, DOWN = 1.35, LOOP = READY + SWING + HELD + DOWN, STRUCK = READY + when[HIT - P.P1];
const frameAt = (t) => { let lo = 0, hi = when.length - 1; if (t <= 0) return P.P1; if (t >= SWING) return FIN; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (when[m] <= t) lo = m; else hi = m; } return P.P1 + lo + (t - when[lo]) / (when[hi] - when[lo]); };
const near = (k) => { let lo = 0, hi = NS - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (SW[m] <= k) lo = m; else hi = m; } return k - SW[lo] < SW[hi] - k ? lo : hi; };

// a point of the clubhead's path between two frames (a smooth curve through them)
const on = (A, x) => { const k = Math.max(1, Math.min(A.length / 2 - 3, Math.floor(x))), u = x - k, q = (i, c) => A[2 * (k + i) + c]; return [0, 1].map((c) => { const a = q(-1, c), b = q(0, c), e = q(1, c), f = q(2, c); return b + 0.5 * u * (e - a + u * (2 * a - 5 * b + 4 * e - f + u * (3 * (b - e) + f - a))); }); };

const VIEW = [440, 380, 400, 720], BALL = 13, TEE = [D.ball[0] + 10, D.ball[1]]; // the picture's window round the golfer (the club, the streak and the ball go outside it)

/** The swing, over and over while it can be seen. */
export function swingIcon() {
  const G = figure(), ball = s('circle', { class: 'gf-ball', cx: TEE[0], cy: TEE[1], r: BALL });
  const streak = Array.from({ length: 14 }, () => s('path', { class: 'gf-streak' })), tail = Array.from({ length: 4 }, () => s('path', { class: 'gf-tail' }));
  const svg = s('svg', { class: 'golfer golfer-swing', viewBox: VIEW.join(' '), 'aria-hidden': 'true' }, s('g', {}, ...streak), G.el, s('g', {}, ...tail), ball);
  if (reduced()) { G.pose(NS - 1); ball.style.opacity = 0; return svg; }
  G.pose(0);

  const LEN = 11; // the streak: this many frames of the capture
  const sweep = (x) => {
    const [ax, ay] = on(D.head, x), [bx, by] = on(D.head, x - 1), v = clamp((Math.hypot(ax - bx, ay - by) - 48) / 60);
    streak.forEach((el, i) => {
      if (!v) { attr(el, 'd', ''); return; }
      const n = 3 + i, len = (LEN * (i + 1)) / streak.length, a = [], b = [];
      for (let j = 0; j <= n; j++) { const y = x - (len * j) / n, h = on(D.head, y), m = on(D.half, y), w = 0.62 * (1 - (x - y) / LEN) ** 0.8; a.push(h); b.unshift([h[0] + (m[0] - h[0]) * w, h[1] + (m[1] - h[1]) * w]); }
      attr(el, 'd', 'M' + [...a, ...b].map((p) => p.map(f1).join(' ')).join('L') + 'Z'); el.style.opacity = (0.07 * v).toFixed(3);
    });
  };
  // the ball: off the face, up and away to the right, with its line behind it
  const FLY = 0.62, way = (u) => [TEE[0] + 1000 * u, TEE[1] - 700 * u + 170 * u * u];
  const flight = (t) => {
    const u = (t - STRUCK) / FLY;
    if (u < 0 || t > LOOP - 0.42) {
      const c = u < 0 ? 1 : (t - LOOP + 0.42) / 0.3, r = c < 1 ? BALL * (1 - (1 - clamp(c)) ** 3 * Math.cos(clamp(c) * 7)) : BALL; // the next ball is put down
      attr(ball, 'cx', TEE[0]); attr(ball, 'cy', TEE[1]); attr(ball, 'r', f1(Math.max(0, r))); ball.style.opacity = 1; tail.forEach((el) => attr(el, 'd', '')); return;
    }
    if (u > 1.5) { ball.style.opacity = 0; tail.forEach((el) => attr(el, 'd', '')); return; }
    const [x, y] = way(u); attr(ball, 'cx', f1(x)); attr(ball, 'cy', f1(y)); attr(ball, 'r', f1(BALL * (1 - 0.35 * clamp(u)))); ball.style.opacity = (1 - clamp((u - 0.85) / 0.4)).toFixed(2);
    tail.forEach((el, i) => { const a = Math.max(0, u - 0.13 * (i + 1)), p = [0, 1, 2, 3].map((j) => way(a + ((u - a) * j) / 3)); attr(el, 'd', 'M' + p.map((q) => q.map(f1).join(' ')).join('L')); el.style.opacity = (0.3 * (1 - clamp((u - 0.7) / 0.5))).toFixed(2); });
  };
  const show = (t) => {
    const x = frameAt(t - READY);
    if (t < READY + SWING + HELD) { G.pose(near(x)); sweep(t > READY && x < FIN - 60 ? x : P.P1 + 3); }
    else { // down in front of the body, back to where the way back leaves the swing, and on to the ball
      const w = io((t - READY - SWING - HELD) / DOWN) * (FIN - TURN + 2 * D.back), k = FIN - w; G.pose(k > TURN ? near(k) : NS + Math.min(D.back - 1, Math.round((TURN - k) / 2)));
      sweep(P.P1 + 3);
    }
    flight(t);
  };
  // it runs only while it can be seen, and takes no pictures while the golfer stands still
  let t = 0, last = 0, raf = 0, wait = 0, seen = false;
  const next = () => {
    if (!seen || document.hidden || raf || wait) return;
    const idle = t < READY - 0.02 ? READY - 0.02 - t : t > READY + SWING && t < READY + SWING + HELD - 0.02 ? READY + SWING + HELD - 0.02 - t : 0;
    if (idle > 0.03) { show(t); wait = setTimeout(() => { wait = 0; t += idle; last = 0; next(); }, idle * 1000); } else raf = requestAnimationFrame(tick);
  };
  const tick = (now) => { raf = 0; if (!svg.isConnected) return; if (last) t = (t + Math.min(0.05, (now - last) / 1000)) % LOOP; last = now; show(t); next(); };
  const halt = () => { cancelAnimationFrame(raf); clearTimeout(wait); raf = wait = last = 0; };
  new IntersectionObserver((es) => { seen = es.at(-1).isIntersecting; halt(); next(); }).observe(svg);
  const back = () => { if (!svg.isConnected) document.removeEventListener('visibilitychange', back); else { halt(); next(); } };
  document.addEventListener('visibilitychange', back);
  svg.__golfer = { LOOP, READY, STRUCK, show: (v) => { seen = false; halt(); show((t = v)); } }; // for the look checks
  return svg;
}

/** The golfer at address from down the line, still: { el, ball, hands } in the figure's own measure. */
export function sideGolfer() {
  const G = figure(), i = D.len.length - 1; G.pose(i);
  const [butt] = picture(i).club, ball = D.side.ball;
  return { el: G.el, ball: s('circle', { class: 'gf-ball', cx: ball[0], cy: ball[1], r: BALL }), at: ball, hands: butt };
}
