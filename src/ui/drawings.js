// The app's own drawings: the arc and its low point, and the pen on a still of the golfer.
import { gsap } from 'gsap';
import { h, s } from './dom.js';
import { reduced } from './sheet.js';
import { sideGolfer } from './golfer.js';

// an attribute is written only when it changes: a drawing that stands still costs nothing
const had = new WeakMap();
export function attr(el, k, v) { let q = had.get(el); if (!q) had.set(el, (q = {})); v = String(v); if (q[k] !== v) { q[k] = v; el.setAttribute(k, v); } }

/** Before the first swing: what the app is named after, as a drawing only (the app does not measure it). The clubhead
 *  comes down, takes the ball, and bottoms out a little ahead of it. The ball and the gap (4 in, inside the tour's 2 to 5) are drawn to one scale; the arc is
 *  steeper than a real one, which would lie nearly flat across a phone. Returns its entrance, or null. */
export function lowPointArt(svg, W, H, words, animate) {
  const small = H < 132, foot = small ? 6 : 14, G = H - foot, r = small ? 7 : 11;
  const bx = W * (small ? 0.4 : 0.39), lx = bx + (4 / 0.84) * r;
  // the arc: an ellipse whose lowest point is the low point, a hair under the ground
  const ry = Math.max(G * 1.15, 90), rx = Math.max(W * 0.62, 230), cy = G + 3 - ry;
  const at = (a, k = 1) => [lx + rx * k * Math.sin(a), cy + ry * k * Math.cos(a)];
  const path = (a0, a1) => Array.from({ length: 49 }, (_, i) => at(a0 + ((a1 - a0) * i) / 48).map((v) => v.toFixed(1)).join(' ')).join(' L');
  const A0 = -1.12, A1 = 1.0, id = 'flp' + Math.random().toString(36).slice(2, 7);
  const stop = (o, a) => s('stop', { offset: o, 'stop-color': 'var(--accent)', 'stop-opacity': a });
  svg.append(s('defs', {}, s('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: at(A0)[0], x2: at(A1)[0], y1: 0, y2: 0 }, stop(0, 0), stop(0.42, 1), stop(0.62, 1), stop(1, 0.12))));
  svg.append(s('rect', { class: 'flp-turf', x: 0, y: G, width: W, height: H - G }));
  // the shaft, caught at even moments on the way through, like a strobe picture
  const shafts = [-0.86, -0.66, -0.47, -0.29, -0.12, 0.05, 0.22, 0.4, 0.6].map((a) => {
    let k = 0.52; // cut short of the words above it
    while (words && k < 0.92 && at(a, k)[0] < words.x && at(a, k)[1] < words.y) k += 0.04;
    const [x1, y1] = at(a), [x2, y2] = at(a, k);
    return s('line', { class: 'flp-shaft', x1, y1, x2, y2, opacity: (0.42 - Math.abs(a) * 0.36).toFixed(2) });
  });
  const arc = s('path', { class: 'flp-arc', d: 'M' + path(A0, A1), stroke: `url(#${id})` });
  const ball = s('circle', { class: 'flp-ball', cx: bx, cy: G - r, r });
  const mark = s('g', { class: 'flp-low' }, s('circle', { class: 'ht-halo', cx: lx, cy: G + 1, r: 13 }), s('circle', { class: 'ht-dot last', cx: lx, cy: G + 1, r: small ? 5 : 6.5 }));
  svg.append(...shafts, arc, s('line', { class: 'flp-ground', x1: 0, x2: W, y1: G, y2: G }), ball, mark);
  if (!animate) return null;
  const len = arc.getTotalLength();
  return gsap.timeline()
    .fromTo(arc, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.9, ease: 'power2.in', clearProps: 'strokeDasharray,strokeDashoffset' }, 0.6)
    .from(shafts, { opacity: 0, duration: 0.25, stagger: 0.075, ease: 'none' }, 0.72)
    .from(mark, { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.2)' }, 1.3);
}

/** The same drawing along the foot of a card, as wide as the card is. */
export function lowPointFoot() {
  const svg = s('svg', { class: 'ht-plot', 'aria-hidden': 'true' }), box = h('div', { class: 'low-foot' }, svg);
  let was = 0, tl = null;
  new ResizeObserver(() => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || W === was) return;
    attr(svg, 'viewBox', `0 0 ${W} ${H}`); svg.replaceChildren(); if (tl) tl.kill();
    tl = lowPointArt(svg, W, H, null, !was && !reduced()); was = W;
  }).observe(box);
  return box;
}

// The self analysis button's drawing: the golfer at address (golfer.js), down the line, and a pen drawing the shaft
// plane on it from the ball up through the hands, an editable line with a handle at each end as on the self analysis
// screen. Then it clears and draws again.
export function drawIcon() {
  const G = sideGolfer(), Q = 0.062, [bx, by] = G.at.map((v) => v * Q), [hx, hy] = G.hands.map((v) => v * Q);
  const still = s('g', { class: 'hgi-still', transform: `scale(${Q})` }, G.ball, G.el);
  // the drawn line, from the ball up past the hands
  const x0 = bx, y0 = by, x1 = x0 + (hx - bx) * 1.62, y1 = y0 + (hy - by) * 1.62, LEN = Math.hypot(x1 - x0, y1 - y0);
  const line = s('line', { class: 'hgi-dline', x1: x0, y1: y0, x2: x1, y2: y1, 'stroke-dasharray': LEN.toFixed(2) });
  const h0 = s('circle', { class: 'hgi-handle', cx: x0, cy: y0, r: 2.1 }), h1 = s('circle', { class: 'hgi-handle', cx: x1, cy: y1, r: 2.1 });
  // a pen, its nib on the end of the line: the body runs up and to the right of the nib
  const dx = 0.62, dy = -0.78, nx = 0.78, ny = 0.62, P = (a, w) => `${(a * dx + w * nx).toFixed(2)} ${(a * dy + w * ny).toFixed(2)}`;
  const pen = s('g', { class: 'hgi-pen' },
    s('path', { class: 'hgi-pbody', d: `M${P(3.6, -1.75)}L${P(14, -1.75)}L${P(14, 1.75)}L${P(3.6, 1.75)}Z` }),
    s('path', { class: 'hgi-pnib', d: `M0 0L${P(3.6, -1.75)}L${P(3.6, 1.75)}Z` }));
  const svg = s('svg', { class: 'hg-ic hg-ic-lib hg-ic-draw', viewBox: '27 22 30 47', 'aria-hidden': 'true' }, still, line, h0, h1, pen);
  const at = (u, op = 1) => {
    attr(line, 'stroke-dashoffset', (LEN * (1 - u)).toFixed(2));
    const px = x0 + (x1 - x0) * u, py = y0 + (y1 - y0) * u;
    attr(pen, 'transform', `translate(${px.toFixed(2)} ${(py - 0.4).toFixed(2)})`);
    h0.style.opacity = op; line.style.opacity = op;
    h1.style.opacity = u >= 1 ? op : 0;
  };
  if (reduced()) { at(1); pen.style.opacity = 0; return svg; }
  // the pen comes in, draws the line, lifts away; the line holds, then clears for the next one
  const IN = 0.35, DRAW = 1.0, HOLD = 1.9, OUT = 0.35, L = IN + DRAW + HOLD + OUT + 0.3;
  const io = (u) => 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, u))) / 2;
  let t0 = null, seen = false;
  const tick = (now) => {
    if (!svg.isConnected) { if (seen) return; requestAnimationFrame(tick); return; }
    seen = true;
    t0 ??= now;
    const t = ((now - t0) / 1000) % L;
    if (t < IN) { at(0, t < 0.1 ? 0 : 1); pen.style.opacity = io(t / IN); }
    else if (t < IN + DRAW) { at(io((t - IN) / DRAW)); pen.style.opacity = 1; }
    else if (t < IN + DRAW + HOLD) { at(1); pen.style.opacity = 1 - io((t - IN - DRAW) / 0.35); }
    else { at(1, 1 - io((t - IN - DRAW - HOLD) / OUT)); pen.style.opacity = 0; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return svg;
}
