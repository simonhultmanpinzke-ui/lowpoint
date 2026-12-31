// The golfer on the Swing button and on Self analysis, drawn as flat shapes, picture by picture (golfershapes.js, made by tools/golfer from a swing
// written by hand after tour swings). It plays in slow motion, slowest through the strike: a look at the target, a small waggle, the swing, the ball
// leaves with a streak behind the clubhead, the finish is held, and he comes back down to the next ball.
import { s } from './dom.js';
import { attr } from './drawings.js';
import { reduced } from './sheet.js';
import { SHAPES as D } from './golfershapes.js';

const { P, n: N, fps: FPS } = D, LOOP = N / FPS, f1 = (v) => v.toFixed(1), clamp = (x) => Math.max(0, Math.min(1, x));

// ---- unpacking
let raw = null, bodyAt = null, clubAt = null; const owner = new Int16Array(N + 1); // owner: the body each picture shows
function open() {
  const t = atob(D.shapes); raw = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) raw[i] = t.charCodeAt(i);
  let o = 0; const sum = (a) => a.map((v) => (o += v) - v); bodyAt = sum(D.body); clubAt = sum(D.club);
  for (let k = 0, b = 0; k < N; k++) { if (D.fresh[b + 1] === k) b++; owner[k] = b; } owner[N] = D.fresh.length;
}
const reader = (o) => { const u = () => { let v = 0, sh = 0, b; do { b = raw[o++]; v |= (b & 127) << sh; sh += 7; } while (b & 128); return v; }, z = () => { const v = u(); return v & 1 ? -(v + 1) / 2 : v / 2; }; return { u, loops: () => { const out = []; let x = 0, y = 0; for (let n = u(); n; n--) { const p = []; for (let m = u(); m; m--) { x += z(); y += z(); p.push([x / D.q, y / D.q]); } out.push(p); } return out; } }; };
/** an outline as a path: the points are few, so where it only bends it is drawn as a curve and where it turns sharply the corner stays */
const NEAR = 13, SHARP = Math.cos(0.85), path = (L) => L.map((p) => {
  const n = p.length; let out = '';
  for (let i = 0; i < n; i++) {
    const [x, y] = p[i], a = p[(i + n - 1) % n], b = p[(i + 1) % n], ax = a[0] - x, ay = a[1] - y, bx = b[0] - x, by = b[1] - y, la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1, k = out ? 'L' : 'M';
    if (-(ax * bx + ay * by) / (la * lb) < SHARP) { out += `${k}${x} ${y}`; continue; }
    const u = Math.min(0.5, NEAR / la), v = Math.min(0.5, NEAR / lb); out += `${k}${f1(x + ax * u)} ${f1(y + ay * u)}Q${x} ${y} ${f1(x + bx * v)} ${f1(y + by * v)}`;
  }
  return out + 'Z';
}).join('');
/** body b: the path of every layer */
const bodyOf = (b) => { const r = reader(bodyAt[b]); return D.layers.map(() => path(r.loops())); };
/** the club of picture i: { ends of the shaft, seen: which parts of it show, head: a path } */
const clubOf = (i) => { const r = reader(clubAt[i]), ends = r.loops()[0], seen = Array.from({ length: r.u() }, () => [r.u() / 200, r.u() / 200]); return { ends, seen, head: path(r.loops()) }; };

/** the figure and its club as one group; pose(i) draws picture i */
function figure() {
  const parts = D.layers.map((n) => s('path', { class: 'gf-' + n })), shaft = s('path', { class: 'gf-shaft' }), grip = s('path', { class: 'gf-grip' }), head = s('path', { class: 'gf-head' });
  const el = s('g', { class: 'gf-body' }, ...parts, shaft, grip, head); let now = -1, was = -1;
  return {
    el,
    pose(i) {
      if (i === now) return; now = i; if (!raw) open();
      const p = clubOf(i), [[x0, y0], [x1, y1]] = p.ends, line = (a, b) => `M${f1(x0 + (x1 - x0) * a)} ${f1(y0 + (y1 - y0) * a)}L${f1(x0 + (x1 - x0) * b)} ${f1(y0 + (y1 - y0) * b)}`, G = 0.27;
      if (owner[i] !== was) { was = owner[i]; bodyOf(was).forEach((d, k) => attr(parts[k], 'd', d)); } attr(head, 'd', p.head);
      attr(shaft, 'd', p.seen.map(([a, b]) => line(a, b)).join('')); attr(grip, 'd', p.seen.filter(([a]) => a < G).map(([a, b]) => line(a, Math.min(b, G))).join(''));
    },
  };
}

// a point of the clubhead's path between two pictures (a smooth curve through them)
const on = (A, x) => { const k = Math.max(1, Math.min(A.length / 2 - 3, Math.floor(x))), u = x - k, q = (i, c) => A[2 * (k + i) + c]; return [0, 1].map((c) => { const a = q(-1, c), b = q(0, c), e = q(1, c), f = q(2, c); return b + 0.5 * u * (e - a + u * (2 * a - 5 * b + 4 * e - f + u * (3 * (b - e) + f - a))); }); };

// VIEW: the picture's window round the golfer (the club, the streak and the ball go outside it)
const VIEW = [440, 224, 400, 886], BALL = 13, TEE = [D.ball[0], D.ball[1]];
// the strike: the first moment the clubhead has come down to the ball
const HIT = (() => { for (let k = P.P6; k < P.P8; k++) { const a = D.head[2 * k], b = D.head[2 * k + 2]; if (b >= TEE[0] - BALL) return k + clamp((TEE[0] - BALL - a) / (b - a)); } return P.P7; })(), STRUCK = HIT / FPS, DOWN = (N - 20) / FPS; // DOWN: the next ball is put down

/** The swing, over and over while it can be seen. */
export function swingIcon() {
  const G = figure(), ball = s('circle', { class: 'gf-ball', cx: TEE[0], cy: TEE[1], r: BALL });
  const streak = Array.from({ length: 24 }, () => s('path', { class: 'gf-streak' })), tail = Array.from({ length: 4 }, () => s('path', { class: 'gf-tail' }));
  const svg = s('svg', { class: 'golfer golfer-swing', viewBox: VIEW.join(' '), 'aria-hidden': 'true' }, s('g', {}, ...streak), G.el, s('g', {}, ...tail), ball);
  if (reduced()) { G.pose(P.P10); ball.style.opacity = 0; return svg; }
  G.pose(0);

  const LEN = 22; // the streak: this many pictures
  const sweep = (x) => {
    const [ax, ay] = on(D.head, x), [bx, by] = on(D.head, x - 1), v = clamp((Math.hypot(ax - bx, ay - by) - 24) / 26);
    streak.forEach((el, i) => {
      if (!v) { attr(el, 'd', ''); return; }
      const n = 3 + i, len = (LEN * (i + 1)) / streak.length, a = [], b = [];
      for (let j = 0; j <= n; j++) { const y = x - (len * j) / n, h = on(D.head, y), m = on(D.half, y), w = 0.62 * (1 - (x - y) / LEN) ** 0.8; a.push(h); b.unshift([h[0] + (m[0] - h[0]) * w, h[1] + (m[1] - h[1]) * w]); }
      attr(el, 'd', 'M' + [...a, ...b].map((p) => p.map(f1).join(' ')).join('L') + 'Z'); el.style.opacity = (0.043 * v).toFixed(3);
    });
  };
  // the ball: off the face, up and away to the right, with its line behind it
  const FLY = 0.46, way = (u) => [TEE[0] + 1000 * u, TEE[1] - 700 * u + 170 * u * u];
  const flight = (t) => {
    const u = (t - STRUCK) / FLY;
    if (u < 0 || t > DOWN) {
      const c = u < 0 ? 1 : (t - DOWN) / 0.3, r = c < 1 ? BALL * (1 - (1 - clamp(c)) ** 3 * Math.cos(clamp(c) * 7)) : BALL; // the next ball is put down
      attr(ball, 'cx', TEE[0]); attr(ball, 'cy', TEE[1]); attr(ball, 'r', f1(Math.max(0, r))); ball.style.opacity = 1; tail.forEach((el) => attr(el, 'd', '')); return;
    }
    if (u > 1.5) { ball.style.opacity = 0; tail.forEach((el) => attr(el, 'd', '')); return; }
    const [x, y] = way(u); attr(ball, 'cx', f1(x)); attr(ball, 'cy', f1(y)); attr(ball, 'r', f1(BALL * (1 - 0.35 * clamp(u)))); ball.style.opacity = (1 - clamp((u - 0.85) / 0.4)).toFixed(2);
    tail.forEach((el, i) => { const a = Math.max(0, u - 0.13 * (i + 1)), p = [0, 1, 2, 3].map((j) => way(a + ((u - a) * j) / 3)); attr(el, 'd', 'M' + p.map((q) => q.map(f1).join(' ')).join('L')); el.style.opacity = (0.3 * (1 - clamp((u - 0.7) / 0.5))).toFixed(2); });
  };
  const show = (t) => { const x = t * FPS; G.pose(Math.round(x) % N); sweep(x > P.P4 && x < P.F1 ? x : 1); flight(t); };
  // it runs only while it can be seen
  let t = P.P1 / FPS - 1.1, last = 0, raf = 0, seen = false; // the first swing starts soon
  const next = () => { if (seen && !document.hidden && !raf) raf = requestAnimationFrame(tick); };
  const tick = (now) => { raf = 0; if (!svg.isConnected) return; if (last) t = (t + Math.min(0.05, (now - last) / 1000)) % LOOP; last = now; show(t); next(); };
  const halt = () => { cancelAnimationFrame(raf); raf = last = 0; };
  new IntersectionObserver((es) => { seen = es.at(-1).isIntersecting; halt(); next(); }).observe(svg);
  const back = () => { if (!svg.isConnected) document.removeEventListener('visibilitychange', back); else { halt(); next(); } };
  document.addEventListener('visibilitychange', back);
  svg.__golfer = { LOOP, STRUCK, P, FPS, show: (v) => { seen = false; halt(); show((t = v)); } }; // for the look checks
  return svg;
}

/** The golfer at address from down the line, still: { el, ball, hands } in the figure's own measure. */
export function sideGolfer() {
  const G = figure(); G.pose(N);
  const [butt] = clubOf(N).ends, ball = D.side.ball;
  return { el: G.el, ball: s('circle', { class: 'gf-ball', cx: ball[0], cy: ball[1], r: BALL }), at: ball, hands: butt };
}
