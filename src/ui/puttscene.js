// The Putt button's scene on Home, straight from above and to one scale: the putter (putter.js), a ball with a line
// drawn on it, the start line and a real cup on the right, the size of the arrow the other buttons have. The ball
// and the hole keep their true sizes against each other (42.7 and 108 mm), and the balls move by cupsim.js: they skid,
// roll, slow down, drop over the lip, knock off the far wall, bounce on the floor and settle in the middle. Each putt is
// worked out before it is hit, so it comes to rest in one go. Putt after putt goes in until the cup is full, then a clean
// green and again.
import { attr } from './drawings.js';
import { s } from './dom.js';
import { reduced } from './sheet.js';
import { PUTTER, putterMarkup } from './putter.js';
import { BALL, HOLE, DEPTH, SOCKET, makeBall, advance, putt, pickPutt, inCup } from './cupsim.js';

const NB = 9;
const PACE = 0.6;     // the balls' time against the clock: true motion, slowed so the drop and the bounce can be seen
const EYE = 900;      // mm from the eye to the green. At the bottom of the cup a ball is 0.355 of the hole across, between Simon's
                      // two photos (0.34 and 0.375); on the green it is the true 0.395
const LEAN = 0.04;    // the eye is a touch on the near side, so the far wall shows
// how much smaller, and how far down the picture, something at height z is drawn (a ball lying on the green: 1 and 0)
const near = (z) => EYE / (EYE + Math.max(-20, BALL - z));
const drop = (z) => Math.max(0, BALL - z) * LEAN;

const pt = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;

/** The cup in millimetres round 0 0: the liner's wall, the floor with its eight openings, the flagstick's socket. */
function cup() {
  const k = near(-DEPTH), dy = drop(-DEPTH), F = HOLE * k;
  const vents = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + Math.PI / 2, w0 = 0.2, w1 = 0.17;
    return `M${pt(F * 0.44, a - w0)}L${pt(F * 0.86, a - w1)}A${F * 0.86} ${F * 0.86} 0 0 1 ${pt(F * 0.86, a + w1)}L${pt(F * 0.44, a + w0)}Z`;
  }).join('');
  const g = s('g', {});
  g.innerHTML = `<defs>
<linearGradient id="hgp-wall" x1="0.2" y1="0" x2="0.75" y2="1"><stop offset="0" stop-color="#6E6B68"/><stop offset="0.45" stop-color="#A8A5A0"/><stop offset="1" stop-color="#F4F2EC"/></linearGradient>
<linearGradient id="hgp-floor" x1="0.15" y1="0.05" x2="0.8" y2="0.95"><stop offset="0" stop-color="#7D7A75"/><stop offset="0.5" stop-color="#B5B1A8"/><stop offset="1" stop-color="#CFCBC1"/></linearGradient>
<radialGradient id="hgp-in" cx="0.56" cy="0.6" r="0.56"><stop offset="0.55" stop-color="#0B0B14" stop-opacity="0"/><stop offset="1" stop-color="#0B0B14" stop-opacity="0.42"/></radialGradient>
<radialGradient id="hgp-skin" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.55" stop-color="#F6F5F8"/><stop offset="1" stop-color="#C6C4D2"/></radialGradient>
<clipPath id="hgp-mouth"><circle r="${HOLE}"/></clipPath></defs>
<circle r="${HOLE + 1.2}" fill="#1B1A20" opacity="0.5"/><circle r="${HOLE}" fill="url(#hgp-wall)"/>
<g transform="translate(0 ${dy})"><circle r="${F}" fill="url(#hgp-floor)"/><path d="${vents}" fill="#15141A"/>
<circle r="${SOCKET * k + 2.4}" fill="#A19D94"/><circle r="${SOCKET * k}" fill="#0C0B10"/><circle r="${F}" fill="url(#hgp-in)"/><circle r="${F}" fill="none" stroke="#4A4846" stroke-width="1" opacity="0.6"/></g>
<circle r="${HOLE - 1}" fill="none" stroke="#FBFAF6" stroke-width="2.6"/>`;
  return g;
}

/** The hole and `n` balls round 0 0, in millimetres; put(art, ball, opacity) draws one where the physics has it. */
function table(n) {
  const under = s('g', { 'clip-path': 'url(#hgp-mouth)' }), over = s('g', {}), stack = s('g', {});
  const world = s('g', {}, cup(), over, under, stack);
  const art = Array.from({ length: n }, () => {
    const cast = s('circle', { class: 'hgp-shadow' }), skin = s('circle', { class: 'hgp-ball', fill: 'url(#hgp-skin)' }), line = s('path', { class: 'hgp-line' }), shade = s('circle', { class: 'hgp-shade' });
    const g = s('g', {}, skin, line, shade);
    stack.append(g); over.append(cast);
    return { g, cast, skin, line, shade };
  });
  // one ball where it is, turned as it is; op fades it
  const put = (a, b, op) => {
    a.g.style.opacity = op;
    if (!op) { a.cast.style.opacity = 0; return; }
    const k = near(b.z), x = b.x * k, y = b.y * k + drop(b.z), r = BALL * k, rho = Math.hypot(b.x, b.y);
    for (const el of [a.skin, a.shade]) { attr(el, 'cx', x.toFixed(2)); attr(el, 'cy', y.toFixed(2)); attr(el, 'r', r.toFixed(2)); }
    a.shade.style.opacity = (0.22 * Math.min(1, Math.max(0, (BALL * 0.5 - b.z) / DEPTH))).toFixed(3);
    // the line is painted on the ball: a third of the way round it, over the top at address; only the side facing up shows
    let d = '', pen = false;
    for (let i = -8; i <= 8; i++) {
      const t = (i / 8) * 1.15, sx = Math.sin(t), cz = Math.cos(t), m = b.m;
      if (m[6] * sx + m[8] * cz < 0.05) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${(x + r * 0.9 * (m[0] * sx + m[2] * cz)).toFixed(2)} ${(y + r * 0.9 * (m[3] * sx + m[5] * cz)).toFixed(2)}`; pen = true;
    }
    attr(a.line, 'd', d || 'M0 0');
    // its shadow lies on what is under it, and draws away from it as it leaves the ground: that is what shows a bounce
    const deep = rho < HOLE && b.z < BALL * 0.9, up = deep ? Math.max(0, b.z - BALL + DEPTH) : Math.max(0, b.z - BALL), kf = deep ? near(-DEPTH) : 1;
    const host = deep ? under : over;
    if (a.cast.parentNode !== host) host.append(a.cast);
    attr(a.cast, 'cx', (b.x * kf + 3 + up * 0.34).toFixed(2)); attr(a.cast, 'cy', (b.y * kf + (deep ? drop(-DEPTH) : 0) + 5 + up * 0.42).toFixed(2)); attr(a.cast, 'r', (BALL * kf * 1.04).toFixed(2));
    a.cast.style.opacity = (op * (deep ? 0.62 - 0.45 * Math.min(1, up / 70) : 0.36)).toFixed(3);
  };
  return { world, stack, art, put };
}

/** The progress of an analysis as one putt, with the same cup, ball and physics: set(0..1) rolls it towards the hole,
 *  hole(done) lets it go the rest of the way and calls back when it is in. */
export function progressPutt() {
  const svg = s('svg', { class: 'gp-scene', 'aria-hidden': 'true' }), aim = s('line', { class: 'hgp-aim' });
  const { world, art, put } = table(1), b = makeBall(0);
  svg.append(aim, world);
  let q = 0, x0 = 0, p = 0, at = 0, free = false, called = false, onIn = null, last = 0, live = false, run = null, rt = 0;
  const X = (f) => x0 + (-HOLE - BALL * 1.4 - x0) * f; // at 1 it waits a little short of the lip
  const layout = () => {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const R = H * 0.29; q = R / HOLE; const hx = W - R - H * 0.24; x0 = (H * 0.32 - hx) / q;
    attr(svg, 'viewBox', `0 0 ${W} ${H}`); attr(world, 'transform', `translate(${hx} ${H / 2}) scale(${q})`);
    attr(aim, 'x1', H * 0.32); attr(aim, 'x2', hx - R - 4); attr(aim, 'y1', H / 2); attr(aim, 'y2', H / 2);
    art[0].skin.style.strokeWidth = 1 / q; art[0].line.style.strokeWidth = 1.8 / q; draw();
  };
  const draw = () => {
    if (!q) return;
    if (!free) { b.x = X(at); const a = (b.x - x0) / BALL, c = Math.cos(a), n = Math.sin(a); b.m = [c, 0, n, 0, 1, 0, -n, 0, c]; } // it rolls: turned by how far it has come
    put(art[0], b, 1);
  };
  const landed = () => { if (!called && inCup(b)) { called = true; onIn?.(); } };
  const tick = (now) => {
    live = false; if (!svg.isConnected || !q) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
    if (free) { rt += dt; run.show([b], rt); landed(); } else at += (p - at) * (1 - Math.exp(-dt * 2.6));
    draw();
    if (free ? rt < run.T : Math.abs(p - at) > 0.0005) wake(); else last = 0;
  };
  const wake = () => { if (!live) { live = true; requestAnimationFrame(tick); } };
  new ResizeObserver(layout).observe(svg);
  return {
    el: svg,
    set(f) { if (free) return; p = f; if (reduced()) { at = f; draw(); } else wake(); },
    hole(done) {
      if (free) return; onIn = done; free = true;
      if (reduced() || !q) { b.x = 0; b.z = BALL - DEPTH; called = true; draw(); done?.(); return; }
      const ends = [330, 360, 300, 400];
      run = pickPutt(() => ({ balls: [Object.assign(makeBall(b.x), { vx: putt(Math.max(1, -b.x - HOLE), ends.shift()), m: b.m.slice() })] }), PACE, ends.length); while (!run.think()); run = run.best(); wake();
    },
  };
}

export function puttScene() {
  const svg = s('svg', { class: 'hg-scene hg-scene-putt', 'aria-hidden': 'true' });
  const aim = s('line', { class: 'hgp-aim' });
  const club = s('g', {}); club.innerHTML = putterMarkup();
  const putter = s('g', { class: 'hgp-putter' }, club);
  const { world, stack, art, put } = table(NB);
  svg.append(aim, world, putter);

  let G = null;
  const layout = () => {
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    attr(svg, 'viewBox', `0 0 ${W} ${H}`);
    const R = Math.max(19, Math.min(25, H * 0.29)), q = R / HOLE, r = BALL * q, cy = H / 2, hx = W - R;
    // the head at its true size beside the ball (a little under three balls long), as long as the button lets it
    // room behind it for the backswing, clear of the words; a narrow button gives that room to the green
    const bx = Math.max(-7, Math.min(14, (W - 78) * 0.117)), L = Math.min(H - 8, r * 5.8), kp = L / (PUTTER.bottom - PUTTER.top), F = bx + (PUTTER.right - PUTTER.left) * kp;
    const x0 = F + 0.5 + r;
    const start = (x0 - hx) / q, [v0, v1, v2] = [260, 440, 620].map((e) => putt(-start - HOLE, e));
    // the speed off the putter for a speed at the hole: worked out for three, the rest lie on the curve through them
    G = { W, q, r, start, speed: (e) => { const x = (e - 260) / 180; return (v0 * (x - 1) * (x - 2)) / 2 - v1 * x * (x - 2) + (v2 * x * (x - 1)) / 2; } };
    attr(aim, 'x1', x0 + r + 4); attr(aim, 'x2', hx - R - 4); attr(aim, 'y1', cy); attr(aim, 'y2', cy);
    attr(world, 'transform', `translate(${hx} ${cy}) scale(${q})`);
    for (const a of art) { a.skin.style.strokeWidth = 1.2 / q; a.line.style.strokeWidth = 2.1 / q; }
    // half a turn: the photo's face is on its left and the golfer below it, here the hole is on the right
    attr(club, 'transform', `translate(${F + PUTTER.left * kp} ${cy + PUTTER.sightY * kp}) scale(${-kp})`);
  };

  // the higher ball is drawn over the lower one
  let order = '';
  const sort = (list) => {
    const o = list.map((b, i) => [b ? b.z : 1e3, i]).sort((p, n) => p[0] - n[0] || p[1] - n[1]).map((v) => v[1]), key = o.join();
    if (key !== order) { order = key; for (const i of o) stack.append(art[i].g); }
  };

  const span = (a, b) => a + (b - a) * Math.random();
  let S = null;
  // the next putt: firm enough to reach the hole with a little left, and never quite dead centre
  const plan = (rest) => pickPutt(() => {
    const b = makeBall(G.start), yaw = span(-0.05, 0.05), c = Math.cos(yaw), n = Math.sin(yaw), v = G.speed(span(260, 620)), a = Math.asin(span(-15, 15) / -G.start);
    b.m = [c, -n, 0, n, c, 0, 0, 0, 1]; b.vx = v * Math.cos(a); b.vy = v * Math.sin(a);
    return { balls: [...rest, b], v };
  }, PACE);
  const reset = () => { S = { t: 0, balls: [], next: 0.7, tp: -1, struck: false, end: -1, putt: null, run: null, rt: 0, plan: plan([]) }; };
  const tee = () => {
    const run = S.plan.best(), b = makeBall(G.start);
    b.m = run.balls.at(-1).m.slice(); S.balls.push(b);
    S.putt = { b, run, back: (run.v * PACE * THRU) / (SMASH * SPEED) };
    S.plan = S.balls.length < NB ? plan(run.end) : null;
    S.tp = 0; S.struck = false;
  };
  // the stroke keeps its tempo, two to one, and a longer putt takes a longer stroke. The face is back where the ball
  // lies at HIT of the way through, and the ball leaves 1.7 times as fast as the head is moving there
  const THRU = 0.36, BACK = 0.74, HOLD = 0.45, HOME = 0.7, SMASH = 1.7, HIT = 0.584, SPEED = 1.6 * 6 * HIT * (1 - HIT);
  const io = (u) => 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, u))) / 2;
  const headAt = (t) => {
    if (t < 0 || !S.putt) return 0;
    const A = S.putt.back;
    if (t < BACK) return -A * io(t / BACK);
    if (t < BACK + THRU) { const u = (t - BACK) / THRU; return -A + 1.6 * A * u * u * (3 - 2 * u); }
    if (t < BACK + THRU + HOLD) return 0.6 * A;
    return 0.6 * A * (1 - io((t - BACK - THRU - HOLD) / HOME));
  };
  const draw = (fade = 1) => {
    attr(putter, 'transform', `translate(${(headAt(S.tp) * G.q).toFixed(2)} 0)`);
    sort(S.balls.concat(Array(NB - S.balls.length).fill(null)));
    art.forEach((a, i) => { const b = S.balls[i]; put(a, b || makeBall(0), !b ? 0 : (b === S.putt?.b && !S.struck ? Math.min(1, S.tp / 0.3) : 1) * fade); });
  };

  if (reduced()) {
    // a still: two in the cup and one at the putter
    const still = () => {
      layout();
      if (!G) return;
      reset();
      for (const y of [4, -9]) {
        const b = makeBall(-HOLE - 40, y);
        b.vx = 420; S.balls.push(b);
        for (let i = 0; i < 300 && b.still < 0.25; i++) advance(S.balls, 0.01);
      }
      S.balls.push(makeBall(G.start)); S.struck = true;
      draw();
    };
    new ResizeObserver(still).observe(svg);
    return svg;
  }

  new ResizeObserver(() => { const was = G?.start; layout(); if (S && G && was !== G.start) reset(); }).observe(svg);
  let last = null, seen = false;
  const tick = (now) => {
    if (!svg.isConnected) { if (seen) return; requestAnimationFrame(tick); return; }
    seen = true;
    if (!G) { layout(); if (!G) { requestAnimationFrame(tick); return; } }
    if (!S) reset();
    last ??= now;
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    S.t += dt;
    if (S.tp < 0 && S.end < 0 && S.balls.length < NB && S.t >= S.next) tee();
    if (S.tp >= 0) {
      const t0 = S.tp, hit = BACK + THRU * HIT;
      S.tp += dt;
      if (!S.struck && S.tp >= hit) {
        S.struck = true; S.run = S.putt.run; S.rt = 0; dt = S.tp - Math.max(hit, t0);
      }
      if (S.tp >= BACK + THRU + HOLD + HOME) S.tp = -2;
    }
    if (S.run && S.rt < S.run.T) { S.rt += dt; S.run.show(S.balls, S.rt); }
    S.plan?.think(90); // work on the putt after this one, a little in every picture
    // the next putt waits until the last ball is at rest and the putter is home
    if (S.tp === -2 && S.rt >= S.run.T) { S.tp = -1; S.next = S.t + 0.35; if (S.balls.length >= NB) S.end = S.t; }
    // the cup is full: a look at it, then a clean green
    let fade = 1;
    if (S.end >= 0) { const u = (S.t - S.end - 2.2) / 0.7; fade = Math.min(1, Math.max(0, 1 - u)); if (u > 1.6) { reset(); fade = 1; } }
    draw(fade);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  svg.__putt = () => S; // for the look checks
  return svg;
}
