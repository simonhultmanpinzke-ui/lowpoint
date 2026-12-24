// The opening screen (every launch) and the first-run intro (six tap-through scenes and a name step).
// Loud on purpose: colour blocks, a shot tracer, giant numerals. See DESIGN.md, "Sunday broadcast".
// Everything here is illustration; the only real numbers are the tour references in scene 4.
import { units, shown } from './units.js';
import { gsap } from 'gsap';
import { h, s } from './dom.js';
import { poseSVG, playSwing, POSE_IDS, POSE_INFO } from './poses.js';
import { mountDemoSwing, loadDemoSwing } from './demo3d.js';
import { reshapeSwing, measure } from './reshape.js';
import { reduced, check } from './sheet.js';
import { phoneSim } from '../util/device.js';
import { haptic } from './sound.js';
import { SWING_REF } from '../data/reference.js';
import { LEVELS } from '../store/rewards.js';

const KEY = 'tourline:intro';
export const introSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } };

// ------------------------------------------------------------------------------------------------
// small kit

/** the wordmark: Low in Bricolage Grotesque, point in Fraunces italic */
export function wordmark(cls = '') {
  return h('span', { class: 'wm ' + cls, role: 'img', 'aria-label': 'Lowpoint' },
    h('span', { class: 'wm-low', 'aria-hidden': 'true' }, 'Low'),
    h('span', { class: 'wm-pt', 'aria-hidden': 'true' }, 'point'));
}

/** wrap each word (and each inline element) in a mask so it can rise into place */
export function splitWords(el) {
  const out = [];
  for (const node of [...el.childNodes]) {
    if (node.nodeType === 3) {
      const parts = node.textContent.split(/(\s+)/);
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.append(document.createTextNode(part)); continue; }
        const inner = h('span', { class: 'wi' }, part);
        frag.append(h('span', { class: 'w' }, inner));
        out.push(inner);
      }
      node.replaceWith(frag);
    } else if (node.nodeType === 1) {
      const wrap = h('span', { class: 'w' });
      node.replaceWith(wrap);
      const inner = h('span', { class: 'wi' });
      inner.append(node);
      wrap.append(inner);
      out.push(inner);
    }
  }
  return out;
}

/** a gold marker stroke behind a word, drawn left to right */
const hl = (...kids) => h('mark', { class: 'hl' }, ...kids);
const em = (t) => h('em', {}, t);

/** a shot tracer on an SVG path: a hot line with a glowing head */
export function tracer(svg, d, { cls = '', w = 2 } = {}) {
  const g = s('g', { class: 'tr ' + cls });
  const glow = s('path', { d, class: 'tr-glow', 'stroke-width': w * 3.2 });
  const line = s('path', { d, class: 'tr-line', 'stroke-width': w });
  const head = s('circle', { r: w * 1.5, class: 'tr-head' });
  g.append(glow, line, head);
  svg.append(g);
  let L = 0;
  const set = (p) => {
    if (!L) L = line.getTotalLength() || 1;
    const off = L * (1 - p);
    line.style.strokeDasharray = glow.style.strokeDasharray = `${L} ${L}`;
    line.style.strokeDashoffset = glow.style.strokeDashoffset = off;
    const pt = line.getPointAtLength(L * p);
    head.setAttribute('cx', pt.x); head.setAttribute('cy', pt.y);
    head.style.opacity = p > 0 && p < 1 ? 1 : 0;
  };
  set(0);
  return {
    g, set,
    /** add the draw to a timeline */
    draw(tl, at, dur = 0.9, ease = 'power2.inOut') {
      const o = { p: 0 };
      tl.to(o, { p: 1, duration: dur, ease, onUpdate: () => set(o.p) }, at);
    },
  };
}

/** rise words into place on a timeline */
export function riseWords(tl, el, at, { stagger = 0.06, dur = 0.8 } = {}) {
  const ws = splitWords(el);
  tl.fromTo(ws, { yPercent: 165, rotate: 3 }, { yPercent: 0, rotate: 0, duration: dur, ease: 'expo.out', stagger }, at);
  const marks = el.querySelectorAll('.hl');
  if (marks.length) tl.fromTo(marks, { '--hl': 0 }, { '--hl': 1, duration: 0.55, ease: 'power3.out' }, `>-0.2`);
  return ws;
}

function scramble(el, to, { dur = 0.9, digits = '0123456789' } = {}) {
  const o = { p: 0 };
  return gsap.to(o, {
    p: 1, duration: dur, ease: 'none',
    onUpdate: () => {
      const keep = Math.floor(o.p * to.length);
      let txt = to.slice(0, keep);
      for (let i = keep; i < to.length; i++) txt += /[0-9]/.test(to[i]) ? digits[(Math.random() * digits.length) | 0] : to[i];
      el.textContent = txt;
    },
    onComplete: () => { el.textContent = to; },
  });
}

// ------------------------------------------------------------------------------------------------
// the opening screen

export function splash(root, { onDone }) {
  // The opening, a broadcast-style replay in three beats.
  // 1. The golfer swings back at an even pace and tracking dots lock on to every joint.
  // 2. At the top the replay drops into slow motion and zooms in. A scan line takes the clothes off down
  //    to the skeleton, the picture falls away and the measurements come up beside the body, live.
  // 3. The replay speeds up again before impact, the camera pulls out and turns round the dots, club
  //    speed counts up to impact, the clubhead path marks its low point, and the golfer fades as the name
  //    comes up in the middle.
  // The motion is real motion capture (see demo3d.js), re-shaped in reshape.js; every number shown is
  // read from the frame being drawn (reshape.js measure). The scene around it is drawn, not filmed.
  const cv = h('canvas', { class: 'sp-cv', 'aria-hidden': 'true' });
  const chip = h('span', { class: 'sp-chip' }, h('i'), 'REPLAY');
  const pos = h('span', { class: 'sp-pos' }, 'P1  ADDRESS');
  const speed = h('span', { class: 'sp-speed' }, 'SLOW MOTION');
  const hud = h('div', { class: 'sp-hud', 'aria-hidden': 'true' }, chip, pos, speed);
  const mark = wordmark('wm-xl');
  const tag = h('p', { class: 'sp-tag' }, 'Your swing, read frame by frame.');
  const sub = h('p', { class: 'sp-sub' }, 'SWING  ·  PUTT  ·  P1–P10  ·  3D');
  const lock = h('div', { class: 'sp-lock' }, mark, tag, sub);
  const el = h('div', { class: 'splash', role: 'img', 'aria-label': 'Lowpoint' }, cv, hud, lock);
  root.append(el);
  gsap.set(speed, { opacity: 0 });
  // the name waits for its moment (the swing data loads first)
  const letters = [mark.querySelector('.wm-low'), mark.querySelector('.wm-pt')];
  gsap.set(letters, { yPercent: 112 });
  gsap.set([tag, sub], { opacity: 0, y: 10 });
  const showName = () => { gsap.set(letters, { yPercent: 0 }); gsap.set([tag, sub], { opacity: 1, y: 0 }); };

  let finished = false, tl = null, D = null, bgCache = null, grain = null;
  const finish = () => {
    if (finished) return;
    finished = true;
    tl?.kill();
    window.removeEventListener('resize', onResize);
    onDone && onDone();
    // a beat before the wipe, so the home screen's first paint under the curtain doesn't stall it
    gsap.fromTo(el, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: reduced() ? 0.2 : 0.65, delay: 0.15, ease: 'expo.inOut', onComplete: () => { gsap.ticker.remove(render); el.remove(); } });
  };
  el.addEventListener('pointerdown', finish, { once: true });

  // ---- scene state, driven by the timeline
  // bg: the broadcast picture; scan: how far down the body the clothes are off; zoom: 0 wide, 1 close;
  // fade: the whole subject, for the end
  const S = { f: 0, bg: 1, scan: 0, dots: 0, bones: 0, grid: 0, yaw: 0, pitch: 0.07, zoom: 0, trail: 0, low: 0, ballGone: 0, plumb: 0, speedo: 0, fade: 1 };
  const NAMES = ['ADDRESS', 'TAKEAWAY', 'LEAD ARM PARALLEL', 'TOP', 'LEAD ARM PARALLEL', 'SHAFT PARALLEL', 'IMPACT', 'CLUB PARALLEL', 'TRAIL ARM PARALLEL', 'FINISH'];
  const LEAD = [[11, 13], [13, 15], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31]];
  const TRAIL = [[12, 14], [14, 16], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32]];
  const MID = [[11, 12], [23, 24], [11, 23], [12, 24]];
  const DOTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];
  const isLead = (j) => [11, 13, 15, 23, 25, 27, 29, 31].includes(j);
  const pop = DOTS.map(() => ({ s: 0 }));

  const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm3 = (a) => mul3(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1)), dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const frameAt = (x) => {
    const F = D.frames, k = Math.max(0, Math.min(F.length - 2, Math.floor(x))), u = Math.max(0, Math.min(1, x - k));
    const A = F[k], B = F[k + 1];
    return { lm: A.lm.map((p, j) => lerp3(p, B.lm[j], u)), butt: lerp3(A.butt, B.butt, u), head: lerp3(A.head, B.head, u) };
  };

  // the measurements beside the body: name, side of the screen (0 left, 1 right), anchor joint, format
  const fmtSway = (x, v = shown(x)) => (Math.abs(v) < 0.05 ? '0.0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1));
  const CALLOUTS = [
    { key: 'chest', label: 'CHEST TURN', side: 0, unit: '°', at: (pr) => mid2(pr[11], pr[12]) },
    { key: 'pelvis', label: 'PELVIS TURN', side: 0, unit: '°', at: (pr) => mid2(pr[23], pr[24]) },
    { key: 'sway', label: 'PELVIS SWAY', side: 0, unit: units() === 'cm' ? ' cm' : ' in', at: (pr) => mid2(pr[23], pr[24]), fmt: fmtSway },
    { key: 'xFactor', label: 'X-FACTOR', side: 1, unit: '°', at: (pr) => lerp3(mid2(pr[11], pr[12]), mid2(pr[23], pr[24]), 0.45) },
    { key: 'armShaft', label: 'ARM–SHAFT', side: 1, unit: '°', at: (pr) => pr[15] },
  ].map((c) => ({ ...c, s: 0, n: 0 }));

  // ---- drawing
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const size = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    bgCache = null;
  };
  size();
  const onResize = () => size();
  window.addEventListener('resize', onResize);

  // a camera orbiting the golfer: yaw 0 is face on, pitch tilts it down
  let target = [0, 0, 0.95];
  const camAt = (yaw, pitch) => {
    const f = Math.min(W * 2.3, H * 1.75), dist = 6.2;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), spp = Math.sin(pitch);
    const R = [cy, -sy, 0], Fw = [-sy * cp, -cy * cp, -spp], U = [-sy * spp, -cy * spp, cp];
    const C = [target[0] - Fw[0] * dist, target[1] - Fw[1] * dist, target[2] - Fw[2] * dist];
    const cx0 = W / 2, cy0 = H * (W < H ? 0.46 : 0.5);
    return {
      f, cx0, cy0, eye: C,
      p(q) {
        const v = [q[0] - C[0], q[1] - C[1], q[2] - C[2]];
        const z = v[0] * Fw[0] + v[1] * Fw[1] + v[2] * Fw[2];
        const x = v[0] * R[0] + v[1] * R[1] + v[2] * R[2];
        const y = v[0] * U[0] + v[1] * U[1] + v[2] * U[2];
        return [cx0 + (f * x) / z, cy0 - (f * y) / z, z];
      },
      horizon: cy0 - f * Math.tan(pitch),
    };
  };
  const PITCH0 = S.pitch, cam = () => camAt(S.yaw, S.pitch);
  // the lens: a zoom toward the chest (which the frame follows as it closes in), applied on screen so the
  // broadcast picture zooms with the golfer while it is still there
  const view = (fr) => {
    const C = cam();
    const c = C.p(lerp3(mid2(fr.lm[11], fr.lm[12]), mid2(fr.lm[23], fr.lm[24]), 0.3));
    const want = Math.min(H * 0.46, W * 0.6), base = C.f / c[2];
    const Z = 1 + (Math.max(1.25, Math.min(2.6, want / base)) - 1) * S.zoom;
    const tx = c[0] + (W / 2 - c[0]) * S.zoom, ty = c[1] + (H * 0.44 - c[1]) * S.zoom;
    return {
      ...C, Z, tx, ty, c,
      p(q) { const r = C.p(q); return [tx + (r[0] - c[0]) * Z, ty + (r[1] - c[1]) * Z, r[2]]; },
      px: (z) => (C.f * Z) / z, // pixels per metre at depth z
    };
  };

  // The broadcast backdrop, painted once per size from the camera as it stands before it turns (camAt):
  // evening haze and a tree line; a gallery on a grass bank behind the ropes, painted at half size and
  // scaled up so it sits softly out of focus; and the raised tee the golfer stands on, mown in stripes,
  // with a pair of tee markers. Everything is placed in metres round the golfer and projected, so it lines
  // up with the swing and zooms with it.
  const SKIN = ['#f2c9a8', '#e3b08a', '#cf9a72', '#b57d56', '#94603f', '#6e4430', '#4f2f21'];
  const HAIR = ['#20170f', '#3b281a', '#5e4128', '#8c6a43', '#b9a27c', '#8d8d8d', '#d8d3c8', '#141414'];
  const SHIRT = ['#f5f2ea', '#ebe7de', '#9fc4e6', '#2c3d63', '#f1b0bf', '#a9d4a4', '#f2d57c', '#c8cbd0', '#202327', '#7fb0d6', '#bda4d8', '#e9874f', '#1f4a3a', '#ffffff', '#d9cfb8'];
  const TROUSERS = ['#c2ad86', '#2b3651', '#e6e2d8', '#6c6e72', '#1e1f23', '#a68f68', '#3d4b3c'];
  const HATS = ['#F2F3F6', '#1f2a44', '#2b2d31', '#c9b68c', '#6f90b5', '#ffffff', '#38563a', '#e5ded0'];
  const rrectOn = (g, x, y, w, hh, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, hh, r); else g.rect(x, y, w, hh); };
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), c = (v) => Math.round(v * k); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; };
  const paintBg = (Cm) => {
    const horizon = Cm.horizon, P3 = (x, y, z) => Cm.p([x, y, z]);
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    const g = c.getContext('2d'); g.scale(dpr, dpr);
    let sd = 9; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    // sky and trees
    let gr = g.createLinearGradient(0, 0, 0, horizon);
    gr.addColorStop(0, '#5E9BE0'); gr.addColorStop(0.7, '#B4D3F0'); gr.addColorStop(1, '#E2EDF6');
    g.fillStyle = gr; g.fillRect(0, 0, W, horizon + 2);
    const blob = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(0.72, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    for (let x = -40; x < W + 40; x += 18) blob(x, horizon - 40 - rnd() * 44, 34 + rnd() * 34, 'rgba(70,96,74,0.9)');
    for (let x = -40; x < W + 40; x += 24) blob(x, horizon - 18 - rnd() * 24, 26 + rnd() * 26, 'rgba(38,66,46,0.95)');
    // the ground round the tee: rough, a little below the tee's surface
    const BASE = -0.4, ROPE = -9.2, TEE = -3.4;
    gr = g.createLinearGradient(0, horizon, 0, H);
    gr.addColorStop(0, '#638f4c'); gr.addColorStop(1, '#40693a');
    g.fillStyle = gr; g.fillRect(0, horizon - 2, W, H - horizon + 2);
    // the gallery, on its own layer at 0.4 of the screen's size, so it comes out soft
    const k = 0.4, Lc = document.createElement('canvas');
    Lc.width = Math.ceil(W * k); Lc.height = Math.ceil(H * k);
    const q = Lc.getContext('2d'); q.scale(k, k);
    const ROWS = 8, rowY = (r) => ROPE - 0.75 - r * 0.7, rowZ = (r) => BASE + 0.05 + Math.min(r, 4) * 0.32 + Math.max(0, r - 4) * 0.5; // a bank, then terraces
    const bankTop = P3(0, rowY(ROWS - 1) - 0.6, rowZ(ROWS - 1))[1], bankFoot = P3(0, ROPE + 0.3, BASE)[1];
    gr = q.createLinearGradient(0, bankTop, 0, bankFoot);
    gr.addColorStop(0, '#4f7a3d'); gr.addColorStop(1, '#5d8848');
    q.fillStyle = gr; q.fillRect(0, bankTop, W, bankFoot - bankTop);
    const fans = [];
    for (let r = 0; r < ROWS; r++) {
      const depth = Cm.eye[1] - rowY(r), hw = ((W / 2) / Cm.f) * depth + 1;
      for (let x = Cm.eye[0] - hw - rnd() * 0.5; x < Cm.eye[0] + hw; x += 0.48 + rnd() * 0.3) {
        if (r < ROWS - 1 && rnd() < 0.07) { x += 0.4; continue; } // a gap
        fans.push({ x: x + (rnd() - 0.5) * 0.14, y: rowY(r) + (rnd() - 0.5) * 0.36, z: rowZ(r) });
      }
    }
    fans.sort((a, b) => a.y - b.y);
    for (const m of fans) {
      const f = P3(m.x, m.y, m.z), s = Cm.f / f[2], x = f[0], y = f[1];
      const kid = rnd() < 0.06, ht = (kid ? 1.2 + rnd() * 0.2 : 1.58 + rnd() * 0.34) * s, b = (kid ? 0.75 : 0.9 + rnd() * 0.24) * s;
      const skin = pick(SKIN), shirt = pick(SHIRT), legs = pick(TROUSERS);
      const hipY = y - 0.5 * ht, shY = y - 0.81 * ht, hy = y - ht + 0.11 * s, rx = 0.08 * s, ry = 0.108 * s;
      // legs and shoes (only the front row's show over the rope, the rest are hidden by the row in front)
      q.fillStyle = legs; q.fillRect(x - 0.17 * b, hipY, 0.15 * b, y - hipY); q.fillRect(x + 0.02 * b, hipY, 0.15 * b, y - hipY);
      q.fillStyle = rnd() < 0.5 ? '#f1eee6' : '#2a2724'; q.fillRect(x - 0.19 * b, y - 0.05 * s, 0.17 * b, 0.05 * s); q.fillRect(x + 0.02 * b, y - 0.05 * s, 0.17 * b, 0.05 * s);
      // torso, lit from the left
      q.beginPath();
      q.moveTo(x - 0.17 * b, hipY + 0.04 * s); q.lineTo(x - 0.2 * b, shY + 0.06 * s);
      q.quadraticCurveTo(x - 0.22 * b, shY, x - 0.14 * b, shY - 0.01 * s); q.lineTo(x + 0.14 * b, shY - 0.01 * s);
      q.quadraticCurveTo(x + 0.22 * b, shY, x + 0.2 * b, shY + 0.06 * s); q.lineTo(x + 0.17 * b, hipY + 0.04 * s); q.closePath();
      q.fillStyle = shirt; q.fill();
      q.save(); q.clip(); q.fillStyle = 'rgba(0,0,0,0.14)'; q.fillRect(x + 0.04 * b, shY - 0.05 * s, 0.3 * b, hipY - shY + 0.12 * s); q.restore();
      // arms: at their sides, or folded
      const sleeve = rnd() < 0.7 ? shirt : skin, elbow = shY + (hipY - shY) * 0.58;
      q.fillStyle = sleeve; q.fillRect(x - 0.26 * b, shY + 0.03 * s, 0.075 * b, elbow - shY); q.fillRect(x + 0.185 * b, shY + 0.03 * s, 0.075 * b, elbow - shY);
      q.fillStyle = skin;
      if (rnd() < 0.3) q.fillRect(x - 0.22 * b, elbow - 0.01 * s, 0.44 * b, 0.075 * s);
      else { q.fillRect(x - 0.255 * b, elbow, 0.065 * b, hipY - elbow + 0.07 * s); q.fillRect(x + 0.19 * b, elbow, 0.065 * b, hipY - elbow + 0.07 * s); }
      // neck and head
      q.fillRect(x - 0.035 * s, shY - 0.06 * s, 0.07 * s, 0.07 * s);
      q.beginPath(); q.ellipse(x, hy, rx, ry, 0, 0, 7); q.fill();
      const hat = rnd(), hc = pick(HATS);
      if (hat < 0.42) {
        // a cap, peak toward the tee (the camera sees its underside)
        q.fillStyle = hc; q.beginPath(); q.ellipse(x, hy - 0.025 * s, rx * 1.08, ry * 0.82, 0, Math.PI, 2 * Math.PI); q.fill();
        q.fillStyle = shade(hc, 0.6); q.beginPath(); q.ellipse(x, hy - 0.03 * s, rx * 1.15, 0.032 * s, 0, 0, 7); q.fill();
      } else if (hat < 0.52) {
        // a wide-brimmed hat
        const straw = rnd() < 0.5 ? '#dccca2' : hc;
        q.fillStyle = straw; q.beginPath(); q.ellipse(x, hy - 0.05 * s, rx * 0.95, ry * 0.75, 0, Math.PI, 2 * Math.PI); q.fill();
        q.fillStyle = shade(straw === '#dccca2' ? straw : hc, 0.75); q.beginPath(); q.ellipse(x, hy - 0.045 * s, rx * 1.75, 0.04 * s, 0, 0, 7); q.fill();
      } else {
        q.fillStyle = pick(HAIR); q.beginPath(); q.ellipse(x, hy - 0.02 * s, rx * 1.04, ry * 0.78, 0, Math.PI, 2 * Math.PI); q.fill();
        if (hat < 0.6) { q.fillStyle = shade(hc, 0.6); q.beginPath(); q.ellipse(x, hy - 0.035 * s, rx * 1.15, 0.03 * s, 0, 0, 7); q.fill(); } // a visor
      }
      if (rnd() < 0.25) { q.fillStyle = '#17181b'; q.fillRect(x - rx * 0.75, hy + 0.0 * s, rx * 1.5, 0.03 * s); } // sunglasses
    }
    // the ropes on their stakes
    const rs = Cm.f / (Cm.eye[1] - ROPE);
    const xs = []; for (let x = Math.floor((Cm.eye[0] - 12) / 2.6) * 2.6; x < Cm.eye[0] + 12; x += 2.6) xs.push(x);
    q.strokeStyle = '#f4f0e6'; q.lineCap = 'round';
    for (const x of xs) { const a = P3(x, ROPE, BASE), t = P3(x, ROPE, BASE + 0.85); q.lineWidth = Math.max(1, 0.04 * rs); q.beginPath(); q.moveTo(a[0], a[1]); q.lineTo(t[0], t[1]); q.stroke(); }
    q.lineWidth = Math.max(0.8, 0.02 * rs); q.beginPath();
    xs.forEach((x, i) => { const a = P3(x, ROPE, BASE + 0.8); if (!i) q.moveTo(a[0], a[1]); else { const p = P3(x - 1.3, ROPE, BASE + 0.72); q.quadraticCurveTo(p[0], p[1], a[0], a[1]); } });
    q.stroke();
    // evening light over the gallery: a little shade, then haze that thickens up the terraces
    q.globalCompositeOperation = 'source-atop';
    q.fillStyle = 'rgba(14, 20, 44,0.14)'; q.fillRect(0, 0, W, H);
    gr = q.createLinearGradient(0, bankTop - 0.1 * H, 0, bankFoot);
    gr.addColorStop(0, 'rgba(222,210,178,0.55)'); gr.addColorStop(1, 'rgba(222,210,178,0.16)');
    q.fillStyle = gr; q.fillRect(0, 0, W, H);
    q.globalCompositeOperation = 'source-over';
    g.drawImage(Lc, 0, 0, W, H);
    // the tee: its back edge, mown stripes along the line of play, a lip of light on the edge
    const yEdge = P3(0, TEE, 0)[1];
    gr = g.createLinearGradient(0, yEdge - 6, 0, yEdge); gr.addColorStop(0, 'rgba(20,40,16,0)'); gr.addColorStop(1, 'rgba(20,40,16,0.25)');
    g.fillStyle = gr; g.fillRect(0, yEdge - 6, W, 6);
    gr = g.createLinearGradient(0, yEdge, 0, H); gr.addColorStop(0, '#86b064'); gr.addColorStop(1, '#4d7d3b');
    g.fillStyle = gr; g.fillRect(0, yEdge, W, H - yEdge);
    for (let y = TEE, i = 0; y < Cm.eye[1] - 0.6; y += 1.1, i++) {
      if (i % 2) continue;
      const a = P3(0, y, 0)[1], bb = P3(0, Math.min(y + 1.1, Cm.eye[1] - 0.6), 0)[1];
      g.fillStyle = 'rgba(255,255,236,0.07)'; g.fillRect(0, a, W, Math.min(H, bb) - a);
    }
    g.fillStyle = 'rgba(255,248,214,0.35)'; g.fillRect(0, yEdge, W, 1);
    // a few old divots, filled with sand, clear of the stance
    for (let i = 0; i < 9; i++) {
      const X = Cm.eye[0] + (rnd() - 0.5) * 6, Y = TEE + 0.5 + rnd() * 5.5;
      if (Math.abs(X) < 1.1 && Y > -1.3 && Y < 1.5) continue;
      const p = P3(X, Y, 0), s = Cm.f / p[2], fl = Math.max(0.08, (Cm.eye[2] / (Cm.eye[1] - Y)));
      g.fillStyle = 'rgba(198,172,116,0.5)'; g.beginPath(); g.ellipse(p[0], p[1], 0.07 * s, 0.07 * s * fl, 0, 0, 7); g.fill();
    }
    // the tee markers, a stride ahead of the ball on the near and far side: squat navy blocks, gold on top
    for (const Y of [-2.3, 1.9]) {
      const X = 0.7, s = Cm.f / (Cm.eye[1] - Y), w = 0.13 * s, hh = 0.075 * s, foot = P3(X, Y, 0), fl = Cm.eye[2] / (Cm.eye[1] - Y);
      const topY = P3(X, Y, 0.075)[1];
      g.fillStyle = 'rgba(16,34,12,0.4)'; g.beginPath(); g.ellipse(foot[0] + w * 0.15, foot[1], w * 0.75, w * 0.75 * fl, 0, 0, 7); g.fill();
      const mg = g.createLinearGradient(foot[0] - w / 2, 0, foot[0] + w / 2, 0);
      mg.addColorStop(0, '#34497a'); mg.addColorStop(1, '#16213d');
      g.fillStyle = mg; rrectOn(g, foot[0] - w / 2, topY, w, foot[1] - topY, 0.012 * s); g.fill();
      g.fillStyle = '#e8bd52'; g.beginPath(); g.ellipse(foot[0], topY, w / 2, Math.max(1, (w / 2) * fl), 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(foot[0] - w * 0.38, topY + hh * 0.25, w * 0.08, hh * 0.6);
    }
    // a soft vignette, as through a long lens
    gr = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.3, W / 2, H * 0.5, Math.max(W, H) * 0.8);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    return c;
  };
  const makeGrain = () => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), im = g.createImageData(128, 128);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 18; }
    g.putImageData(im, 0, 0);
    return c;
  };

  // the outline of points on screen (Andrew's monotone chain), for shapes that are convex in 3D
  const hull2 = (pts) => {
    const P = pts.map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  // the golfer as the camera sees them: white polo, stone trousers, white cap, glove and shoes. Every limb is
  // a tapered solid lit from the upper left (a gradient across it), so the body has volume instead of
  // reading as flat strokes; widths are body proportions in metres, scaled by depth.
  const drawGolfer = (fr, pr, butt, head, V) => {
    const px = V.px;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const C3 = {
      shirt: ['#f6f5f1', '#bdbcb5'], shirtFar: ['#dedcd5', '#a3a29b'],
      pants: ['#d3c8aa', '#968a6b'], pantsFar: ['#bfb394', '#83785b'],
      skin: ['#dcab84', '#a8754f'], skinFar: ['#c3936c', '#8f6141'],
    };
    const lit = (nx, ny) => nx * -0.7 + ny * -0.7 > 0; // is the +normal side toward the light?
    const limb = (a, b, wa, wb, col) => {
      const ra = Math.max(1, (wa * px(a[2])) / 2), rb = Math.max(1, (wb * px(b[2])) / 2);
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-6, nx = -dy / L, ny = dx / L;
      const sgn = lit(nx, ny) ? 1 : -1, r = (ra + rb) / 2, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const g = ctx.createLinearGradient(m[0] + nx * r * sgn, m[1] + ny * r * sgn, m[0] - nx * r * sgn, m[1] - ny * r * sgn);
      g.addColorStop(0, col[0]); g.addColorStop(0.55, col[0]); g.addColorStop(1, col[1]);
      const ang = Math.atan2(ny, nx);
      ctx.fillStyle = g; ctx.beginPath();
      ctx.moveTo(a[0] + nx * ra, a[1] + ny * ra); ctx.lineTo(b[0] + nx * rb, b[1] + ny * rb);
      ctx.arc(b[0], b[1], rb, ang, ang - Math.PI, true);
      ctx.lineTo(a[0] - nx * ra, a[1] - ny * ra);
      ctx.arc(a[0], a[1], ra, ang + Math.PI, ang, true);
      ctx.closePath(); ctx.fill();
    };
    const blob = (q, r, col) => {
      const R = Math.max(1.5, r * px(q[2]));
      const g = ctx.createRadialGradient(q[0] - R * 0.35, q[1] - R * 0.4, R * 0.1, q[0], q[1], R);
      g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q[0], q[1], R, 0, 7); ctx.fill();
    };
    const sh = mid2(pr[11], pr[12]), hp = mid2(pr[23], pr[24]);
    // the head sits between the ears and the nose, so the nose dot lands on the face
    const ear3 = lerp3(fr.lm[7], fr.lm[8], 0.5), hc3 = lerp3(ear3, fr.lm[0], 0.4), hd = V.p(hc3);
    const far = pr[11][2] > pr[12][2] ? 'lead' : 'trail';
    const legs = (side, f) => {
      const [h1, k1, a1, t1] = side === 'lead' ? [23, 25, 27, 31] : [24, 26, 28, 32];
      const P = f ? C3.pantsFar : C3.pants;
      limb(pr[h1], pr[k1], 0.19, 0.13, P); limb(pr[k1], pr[a1], 0.13, 0.1, P);
      // the shoe
      limb(pr[a1], pr[t1], 0.1, 0.085, f ? ['#e4e2dc', '#b9b7b0'] : ['#fbfaf7', '#cfcdc6']);
    };
    const arm = (side, f) => {
      const [s1, e1, w1, i1] = side === 'lead' ? [11, 13, 15, 19] : [12, 14, 16, 20];
      limb(pr[s1], lerp3(pr[s1], pr[e1], 0.55), 0.115, 0.1, f ? C3.shirtFar : C3.shirt); // the sleeve
      limb(lerp3(pr[s1], pr[e1], 0.5), pr[e1], 0.085, 0.075, f ? C3.skinFar : C3.skin);
      limb(pr[e1], pr[w1], 0.075, 0.058, f ? C3.skinFar : C3.skin);
      // a white glove on the lead hand, a bare trail hand
      blob(mid2(pr[w1], pr[i1]), 0.046, side === 'lead' ? ['#ffffff', '#cfcfca'] : (f ? C3.skinFar : C3.skin));
    };
    legs(far, 1); arm(far, 1);
    // the torso: a solid from the shoulders down to the belt, built from rings round the body in 3D (wide
    // across, shallower front to back) and filled as its outline on screen, so it keeps its shape from every
    // side, also at the top, where the shoulders have turned side on to the camera
    const L3 = fr.lm, sh3 = mid2(L3[11], L3[12]), hp3 = mid2(L3[23], L3[24]);
    const upT = norm3(sub3(sh3, hp3));
    const flat = (v) => sub3(v, mul3(upT, dot3(v, upT)));
    const xS = norm3(flat(sub3(L3[11], L3[12]))), xH = norm3(flat(sub3(L3[23], L3[24])));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const wS = dist3(L3[11], L3[12]) / 2, wH = dist3(L3[23], L3[24]) / 2;
    // u: 0 at the shoulders, 1 at the hips; w: half width, d: half depth (metres)
    const RINGS = [
      { u: -0.03, w: wS * 0.82, d: 0.075 }, { u: 0.05, w: wS * 1.04, d: 0.1 }, { u: 0.3, w: wS * 0.98, d: 0.125 },
      { u: 0.62, w: Math.max(wH * 1.5, wS * 0.78), d: 0.115 }, { u: 0.95, w: Math.max(wH * 1.7, wS * 0.82), d: 0.11 },
    ];
    const tPts = [];
    let chestN = null, chest3 = null;
    for (const R of RINGS) {
      const c = lerp3(sh3, hp3, R.u), x = norm3(lerp3(xS, xH, Math.max(0, Math.min(1, R.u)))), f = norm3(cross(upT, x));
      if (R.u === 0.3) { chest3 = c; chestN = f; }
      for (let i = 0; i < 18; i++) { const a = (i / 18) * 2 * Math.PI; tPts.push(V.p(add3(c, add3(mul3(x, R.w * Math.cos(a)), mul3(f, R.d * Math.sin(a)))))); }
    }
    // which way the chest faces: towards the nose
    if (dot3(chestN, sub3(L3[0], ear3)) < 0) chestN = mul3(chestN, -1);
    const chestSeen = dot3(chestN, sub3(V.eye, chest3)) > 0;
    {
      const T = hull2(tPts);
      let x0 = Infinity, x1 = -Infinity;
      for (const q of T) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); }
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, C3.shirt[0]); g.addColorStop(0.6, C3.shirt[0]); g.addColorStop(1, C3.shirt[1]);
      ctx.fillStyle = g; ctx.beginPath(); T.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill();
      // shoulders rounded off
      blob(pr[11], 0.07, far === 'lead' ? C3.shirtFar : C3.shirt); blob(pr[12], 0.07, far === 'trail' ? C3.shirtFar : C3.shirt);
      // the placket and collar, when the chest is toward the camera
      if (chestSeen) {
        const nk = lerp3(sh, hd, 0.18), pl = lerp3(sh, hp, 0.22);
        ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = Math.max(0.8, 0.008 * px(sh[2]));
        ctx.beginPath(); ctx.moveTo(nk[0], nk[1]); ctx.lineTo(pl[0], pl[1]); ctx.stroke();
      }
    }
    // trousers at the hips and a belt
    limb(pr[23], pr[24], 0.2, 0.2, C3.pants);
    limb(hp, lerp3(hp, mid2(pr[25], pr[26]), 0.16), 0.24, 0.17, C3.pants);
    limb(lerp3(pr[23], pr[11], 0.06), lerp3(pr[24], pr[12], 0.06), 0.045, 0.045, ['#3a2a20', '#1d140f']);
    // neck and head
    limb(sh, hd, 0.1, 0.085, C3.skin);
    legs(far === 'lead' ? 'trail' : 'lead', 0);
    blob(hd, 0.112, C3.skin);
    // an ear on the side the camera sees
    const earN = V.p(pr[7][2] < pr[8][2] ? fr.lm[7] : fr.lm[8]);
    blob([earN[0] * 0.6 + hd[0] * 0.4, earN[1] * 0.6 + hd[1] * 0.4, earN[2]], 0.026, C3.skinFar);
    // the cap: a structured golf cap built from points round the head, so it turns with it. The crown is a
    // dome a little taller than the head, its lower edge dipping to the forehead at the front, with panel
    // seams and a button on top; the peak curves down at the sides. The peak is drawn in front of the crown
    // when the face is toward the camera and behind it otherwise, and shows its green underside when the
    // camera is below it.
    const up3 = norm3(sub3(ear3, lerp3(fr.lm[11], fr.lm[12], 0.5)));
    let fw3 = sub3(fr.lm[0], ear3); fw3 = norm3(sub3(fw3, mul3(up3, dot3(fw3, up3))));
    const sd3 = [up3[1] * fw3[2] - up3[2] * fw3[1], up3[2] * fw3[0] - up3[0] * fw3[2], up3[0] * fw3[1] - up3[1] * fw3[0]];
    const RC = 0.126, eye = V.eye;
    const dirAt = (t) => add3(mul3(fw3, Math.cos(t)), mul3(sd3, Math.sin(t)));
    const bandAt = (t) => Math.asin((0.034 * (0.5 + 0.5 * Math.cos(t)) - 0.004) / RC); // elevation of the lower edge
    const dome = (t, el) => add3(hc3, add3(mul3(up3, RC * 1.07 * Math.sin(el)), mul3(dirAt(t), RC * Math.cos(el))));
    const facing = (q3, n3) => dot3(n3, sub3(eye, q3)) > 0;
    const crown = () => {
      const pts = [];
      for (let i = 0; i < 28; i++) { const t = (i / 28) * 2 * Math.PI, e0 = bandAt(t); for (let j = 0; j <= 5; j++) pts.push(V.p(dome(t, e0 + ((Math.PI / 2 - e0) * j) / 5))); }
      const hull = hull2(pts), top = V.p(dome(0, Math.PI / 2)), low = V.p(dome(0, bandAt(0)));
      const cg = ctx.createLinearGradient(top[0], top[1], low[0], low[1]);
      cg.addColorStop(0, '#fbfbf9'); cg.addColorStop(1, '#c7c8c3');
      ctx.fillStyle = cg; ctx.beginPath(); hull.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill();
      // the seams between the panels, where they face the camera, and the button
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = Math.max(0.6, 0.004 * px(hd[2]));
      for (const t of [Math.PI / 3, -Math.PI / 3, (2 * Math.PI) / 3, (-2 * Math.PI) / 3, Math.PI]) {
        const e0 = bandAt(t), m3 = dome(t, (e0 + Math.PI / 2) / 2);
        if (!facing(m3, sub3(m3, hc3))) continue;
        ctx.beginPath();
        for (let j = 0; j <= 6; j++) { const p = V.p(dome(t, e0 + ((Math.PI / 2 - e0) * j) / 6)); if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
      }
      ctx.fillStyle = '#d6d6d1'; ctx.beginPath(); ctx.arc(top[0], top[1], Math.max(1, 0.012 * px(top[2])), 0, 7); ctx.fill();
    };
    const peak = () => {
      const inner = [], outer = [];
      for (let i = 0; i <= 16; i++) {
        const t = -1.45 + (2.9 * i) / 16, b3 = dome(t, bandAt(t)), L = 0.078 * Math.pow(Math.max(0, Math.cos(t)), 0.55);
        inner.push(V.p(b3));
        outer.push(V.p(add3(add3(b3, mul3(fw3, L)), mul3(up3, -0.006 - 0.03 * Math.sin(t) ** 2 - 0.012 * Math.cos(t)))));
      }
      const mid3 = add3(dome(0, bandAt(0)), mul3(fw3, 0.04)), nTop = norm3(add3(up3, mul3(fw3, 0.18)));
      const lw = Math.max(0.7, 0.005 * px(hd[2]));
      ctx.fillStyle = facing(mid3, nTop) ? '#efefec' : '#3d4249';
      ctx.beginPath(); inner.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      for (let i = outer.length - 1; i >= 0; i--) ctx.lineTo(outer[i][0], outer[i][1]);
      ctx.closePath(); ctx.fill();
      // the stitched edge catches the light; a shadow where the peak meets the crown
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = lw;
      ctx.beginPath(); outer.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = lw * 1.6;
      ctx.beginPath(); inner.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
    };
    if (facing(hc3, fw3)) { crown(); peak(); } else { peak(); crown(); }
    // the club: a black grip, a steel shaft and a dark clubhead
    limb(head, butt, 0.011, 0.013, ['#e2e5e8', '#8d9398']);
    limb(lerp3(butt, head, 0.27), butt, 0.02, 0.022, ['#3a3b3f', '#161719']);
    {
      const dir = norm3(sub3(head, butt)), toe = [head[0] + dir[0] * 0.035 * px(head[2]) + 0.04 * px(head[2]), head[1] + dir[1] * 0.035 * px(head[2]), head[2]];
      limb(head, toe, 0.05, 0.06, ['#5b6168', '#22262b']);
    }
    arm(far === 'lead' ? 'trail' : 'lead', 0);
  };

  const rrect = (x, y, w, hh, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, hh, r); else ctx.rect(x, y, w, hh); };
  const MONO = '"Martian Mono", ui-monospace, Menlo, monospace', SHOUT = '"Bricolage Grotesque", "Arial Narrow", sans-serif';
  const spaced = (v) => { if ('letterSpacing' in ctx) ctx.letterSpacing = v; };

  const trailPts = [];
  let kLow = -1, lastPos = -1, hip0 = null, impactMph = 0, mTop = null;
  function render() {
    if (!D) return;
    const fr = frameAt(S.f), V = view(fr), A = S.fade;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    spaced('0px');
    // night underneath, the picture on top of it until it falls away
    let gr = ctx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.45, Math.max(W, H) * 0.75);
    gr.addColorStop(0, '#1F1F23'); gr.addColorStop(1, '#0B0B0C');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    if (S.bg > 0.002) {
      bgCache ||= paintBg(camAt(0, PITCH0));
      ctx.globalAlpha = S.bg;
      ctx.setTransform(dpr * V.Z, 0, 0, dpr * V.Z, dpr * (V.tx - V.c[0] * V.Z), dpr * (V.ty - V.c[1] * V.Z));
      ctx.drawImage(bgCache, 0, 0, W, H);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      grain ||= makeGrain();
      ctx.fillStyle = ctx.createPattern(grain, 'repeat');
      ctx.translate((Math.random() * 128) | 0, (Math.random() * 128) | 0);
      ctx.fillRect(-128, -128, W + 128, H + 128);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
    }
    const pr = fr.lm.map((q) => V.p(q));
    const butt = V.p(fr.butt), head = V.p(fr.head);
    const grow = 1 + (V.Z - 1) * 0.6; // marks grow a little as the lens closes in
    // ground grid that shows the turn in 3D
    if (S.grid * A > 0.002) {
      ctx.globalAlpha = S.grid * 0.5 * A; ctx.strokeStyle = 'rgba(242, 243, 246,0.35)'; ctx.lineWidth = 1;
      for (let i = -4; i <= 4; i++) {
        const a = V.p([i * 0.3, -1.2, 0]), b = V.p([i * 0.3, 1.2, 0]), c = V.p([-1.2, i * 0.3, 0]), d = V.p([1.2, i * 0.3, 0]);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // the golfer's shadow on the tee, with the picture
    if (S.bg * A > 0.002) {
      const ft = mid2(fr.lm[27], fr.lm[28]), sp = V.p([ft[0], ft[1] + 0.06, 0]), rx = 0.55 * V.px(sp[2]);
      ctx.save(); ctx.globalAlpha = S.bg * A; ctx.translate(sp[0], sp[1]); ctx.scale(1, 0.2);
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      sg.addColorStop(0, 'rgba(14,30,10,0.45)'); sg.addColorStop(1, 'rgba(14,30,10,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 7); ctx.fill(); ctx.restore();
    }
    // the ball
    const bp = V.p([D.ball[0] + S.ballGone * 3, D.ball[1], D.ball[2] + S.ballGone * 0.9]);
    if (S.ballGone < 1 && A > 0.002) { ctx.globalAlpha = (1 - S.ballGone) * A; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bp[0], bp[1], Math.max(2.5, 0.0213 * V.px(bp[2])), 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    // the address line: where the pelvis centre was at address, so you can see it stay put
    if (S.plumb * A > 0.002 && hip0) {
      const a = V.p([hip0[0], hip0[1], 0]), b = V.p([hip0[0], hip0[1], 1.2]);
      ctx.globalAlpha = S.plumb * A; ctx.strokeStyle = 'rgba(255, 90, 46,0.9)'; ctx.lineWidth = 1.2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    // where the scan line is: from just above the head to below the feet
    let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const q of [...pr, butt, head]) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; }
    const top = y0 - 0.2 * V.px(pr[0][2]), scanY = top + (y1 + 16 - top) * S.scan;
    // the golfer, clothed below the scan line
    if (S.scan < 1 && A > 0.002) {
      ctx.save();
      if (S.scan > 0) { ctx.beginPath(); ctx.rect(0, scanY, W, H); ctx.clip(); }
      ctx.globalAlpha = A;
      drawGolfer(fr, pr, butt, head, V);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // the clubhead's path from the top, in 3D
    if (S.trail * A > 0.002 && trailPts.length > 1) {
      const pts = trailPts.map((q) => V.p(q));
      ctx.save(); ctx.globalAlpha = S.trail * A; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255, 74, 31,0.25)'; ctx.lineWidth = 9; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      ctx.strokeStyle = '#FF4A1F'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.restore();
    }
    // the skeleton, above the scan line
    if (S.bones * A > 0.002) {
      ctx.save();
      if (S.scan < 1) { ctx.beginPath(); ctx.rect(0, 0, W, scanY); ctx.clip(); }
      ctx.globalAlpha = S.bones * A; ctx.lineCap = 'round';
      const line = (a, b, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w * grow; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
      MID.forEach(([a, b]) => line(pr[a], pr[b], 'rgba(242, 243, 246,0.7)', 2));
      LEAD.forEach(([a, b]) => line(pr[a], pr[b], '#338ced', 2.6));
      TRAIL.forEach(([a, b]) => line(pr[a], pr[b], '#e24d8b', 2.6));
      line(mid2(pr[11], pr[12]), pr[0], 'rgba(242, 243, 246,0.7)', 2);
      line(butt, head, '#F2F3F6', 1.8);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // the scan line itself
    if (S.scan > 0 && S.scan < 1 && A > 0.002) {
      const xa = x0 - 36, xb = x1 + 36;
      const band = ctx.createLinearGradient(0, scanY - 46, 0, scanY);
      band.addColorStop(0, 'rgba(255, 90, 46,0)'); band.addColorStop(1, 'rgba(255, 90, 46,0.2)');
      ctx.globalAlpha = A; ctx.fillStyle = band; ctx.fillRect(xa, scanY - 46, xb - xa, 46);
      ctx.save(); ctx.shadowColor = '#FF5A2E'; ctx.shadowBlur = 12; ctx.strokeStyle = '#FF5A2E'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(xa, scanY); ctx.lineTo(xb, scanY); ctx.stroke(); ctx.restore();
      ctx.globalAlpha = 1;
    }
    // the dots, far ones first, sized by depth
    if (S.dots * A > 0.002) {
      const order = DOTS.map((j, i) => [j, i]).sort((a, b) => pr[b[0]][2] - pr[a[0]][2]);
      const zRef = 6.2;
      for (const [j, i] of order) {
        const q = pr[j], sc = pop[i].s;
        if (sc <= 0) continue;
        const r = 3.6 * (zRef / q[2]) * sc * Math.min(1.3, Math.max(0.8, W / 420)) * grow;
        ctx.globalAlpha = S.dots * A;
        ctx.fillStyle = '#0B0B0C'; ctx.beginPath(); ctx.arc(q[0], q[1], r + 1.4, 0, 7); ctx.fill();
        ctx.fillStyle = j === 0 ? '#F2F3F6' : isLead(j) ? '#8cc4ff' : '#ffb3d0';
        ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#F2F3F6'; ctx.beginPath(); ctx.arc(head[0], head[1], 3.2 * grow, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // the low point of the arc: where the clubhead bottoms out, with a drop to the ground
    if (S.low * A > 0.002 && kLow >= 0) {
      const L = D.frames[kLow].head, q = V.p(L), g0 = V.p([L[0], L[1], 0]);
      ctx.globalAlpha = S.low * A;
      ctx.strokeStyle = 'rgba(255, 90, 46,0.8)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(g0[0], g0[1] + 14); ctx.stroke(); ctx.setLineDash([]);
      const pulse = 1 + 0.6 * (1 - S.low);
      ctx.strokeStyle = '#FF5A2E'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 9 * pulse, 0, 7); ctx.stroke();
      ctx.fillStyle = '#FF5A2E'; ctx.beginPath(); ctx.arc(q[0], q[1], 4.5, 0, 7); ctx.fill();
      ctx.font = `600 11px ${MONO}`; ctx.fillStyle = '#FF5A2E';
      ctx.textAlign = 'left'; ctx.fillText('LOW POINT', g0[0] + 10, g0[1] + 18);
      ctx.globalAlpha = 1;
    }
    // the measurements at the top (P4, where the tour references are taken), counted up as each comes in,
    // in two columns beside the body with a leader line to the joint each one reads
    if (A > 0.002 && mTop && CALLOUTS.some((c) => c.s > 0.002)) {
      const small = W < 520, cw = small ? 104 : 140, ch = small ? 42 : 52, pad = small ? 12 : 28;
      let bx0 = Infinity, bx1 = -Infinity;
      for (const j of DOTS) { bx0 = Math.min(bx0, pr[j][0]); bx1 = Math.max(bx1, pr[j][0]); }
      const colX = [Math.max(pad, Math.min(W / 2 - cw - 20, bx0 - 48 - cw)), Math.min(W - pad - cw, Math.max(W / 2 + 20, bx1 + 48))];
      for (const side of [0, 1]) {
        const col = CALLOUTS.filter((c) => c.side === side && c.s > 0.002).map((c) => ({ c, a: c.at(pr) })).sort((p, q) => p.a[1] - q.a[1]);
        let next = H * 0.13;
        for (const { c, a } of col) {
          const x = colX[side];
          const y = Math.min(H * 0.8 - ch, Math.max(next, a[1] - ch / 2));
          next = y + ch + 8;
          const k = c.s;
          ctx.globalAlpha = k * A;
          // leader and a ring on the joint
          const ex = side === 0 ? x + cw : x, ey = y + ch / 2;
          ctx.strokeStyle = 'rgba(255, 90, 46,0.85)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + (a[0] - ex) * k, ey + (a[1] - ey) * k); ctx.stroke();
          ctx.beginPath(); ctx.arc(a[0], a[1], 5 * grow * k, 0, 7); ctx.stroke();
          // the chip
          const yy = y + (1 - k) * 8;
          rrect(x, yy, cw, ch, 7); ctx.fillStyle = 'rgba(11, 11, 12,0.72)'; ctx.fill();
          ctx.strokeStyle = 'rgba(242, 243, 246,0.16)'; ctx.stroke();
          ctx.fillStyle = '#FF5A2E'; ctx.fillRect(x, yy + 8, 2, ch - 16);
          ctx.textAlign = 'left';
          ctx.font = `600 ${small ? 8.5 : 10}px ${MONO}`; ctx.fillStyle = 'rgba(242, 243, 246,0.62)'; spaced('1.2px');
          ctx.fillText(c.label, x + 10, yy + (small ? 14 : 17)); spaced('0px');
          const v = mTop[c.key] * c.n, txt = c.fmt ? c.fmt(v) : String(Math.round(v));
          ctx.font = `700 ${small ? 19 : 24}px ${SHOUT}`; ctx.fillStyle = '#F2F3F6';
          ctx.fillText(txt, x + 10, yy + ch - (small ? 9 : 11));
          const tw = ctx.measureText(txt).width;
          ctx.font = `600 ${small ? 10 : 12}px ${MONO}`; ctx.fillStyle = '#FF5A2E';
          ctx.fillText(c.unit.trim(), x + 10 + tw + (c.unit.startsWith(' ') ? 4 : 1), yy + ch - (small ? 9 : 11));
        }
      }
      ctx.globalAlpha = 1;
    }
    // club speed, live up to impact and then held there
    if (S.speedo * A > 0.002) {
      const P = D.P, at = Math.min(S.f, P.P7 - 0.5);
      // counts up to the speed at impact (what a launch monitor reports) and holds it; the clubhead's peak a
      // frame or two earlier is a little higher, so the count is capped at the impact reading
      const mph = S.f >= P.P7 - 0.5 ? impactMph : Math.min(impactMph, (dist3(frameAt(at + 0.5).head, frameAt(at - 0.5).head) * D.fps) / 0.44704);
      const small = W < 520, y = H - Math.max(small ? 112 : 120, H * 0.13);
      ctx.globalAlpha = S.speedo * A; ctx.textAlign = 'center';
      ctx.font = `600 ${small ? 9 : 11}px ${MONO}`; ctx.fillStyle = 'rgba(242, 243, 246,0.62)'; spaced('2px');
      ctx.fillText('CLUB SPEED', W / 2, y - (small ? 44 : 60)); spaced('0px');
      const txt = String(Math.round(mph));
      ctx.font = `800 ${small ? 46 : 64}px ${SHOUT}`; ctx.fillStyle = '#F2F3F6'; spaced('0px');
      ctx.fillText(txt, W / 2 - (small ? 14 : 20), y);
      const tw = ctx.measureText(txt).width; spaced('0px');
      ctx.font = `600 ${small ? 11 : 13}px ${MONO}`; ctx.fillStyle = '#FF5A2E'; ctx.textAlign = 'left';
      ctx.fillText('MPH', W / 2 - (small ? 14 : 20) + tw / 2 + 6, y);
      ctx.globalAlpha = 1;
    }
  }

  const start = (data) => {
    if (finished) return;
    // no sway, wider hands at the top and through, a fuller wrap at the finish (reshape.js); P10 is that finish
    D = reshapeSwing(data);
    const P = D.P, F = D.frames;
    kLow = D.low;
    hip0 = mid2(F[P.P1].lm[23], F[P.P1].lm[24]);
    impactMph = (dist3(F[P.P7].head, F[P.P7 - 1].head) * D.fps) / 0.44704;
    // the numbers at the top; X-factor shown as the difference of the two rounded turns, so they add up
    mTop = measure(F[P.P4], F[P.P1]);
    mTop.chest = Math.round(mTop.chest); mTop.pelvis = Math.round(mTop.pelvis); mTop.xFactor = mTop.chest - mTop.pelvis; mTop.armShaft = Math.round(mTop.armShaft);
    target = lerp3(lerp3(F[P.P1].lm[23], F[P.P1].lm[24], 0.5), lerp3(F[P.P1].lm[11], F[P.P1].lm[12], 0.5), 0.15);
    target[2] = 0.88;
    gsap.ticker.add(render);
    if (reduced()) {
      // the name, still, on night
      Object.assign(S, { f: P.P10, bg: 0, scan: 1, fade: 0 });
      hud.style.opacity = 0;
      showName();
      tl = gsap.timeline({ onComplete: finish }).from(el, { opacity: 0, duration: 0.4 }).to({}, { duration: 1.6 });
      return;
    }
    S.f = P.P1;
    // Tempo, as one clock mapped to a frame:
    // - the backswing is slow and even: the clubhead and hands move along their path on a sine-shaped
    //   speed curve (out of address gently, easing into the top), which also smooths over the capture's
    //   quick spot just after the takeaway;
    // - from the top, slow motion (1/12) while the lens closes in and the measurements come up;
    // - before impact the replay speeds up again: the playback rate climbs steadily to near real speed
    //   (1/1.3) by the frame before impact, through the ball and on to P8;
    // - from P8 it eases off into the finish, starting at that same speed, so there's no jolt.
    const BACK = 1.75, SLOW = 12, FAST = 1.3;
    const r1 = D.fps / SLOW, r2 = D.fps / FAST;
    const Pa = P.P5 - 4, Pc = P.P7 - 1;
    const cum = [0];
    for (let k = P.P1 + 1; k <= P.P4; k++) {
      const A = F[k - 1], B = F[k];
      cum.push(cum[cum.length - 1] + dist3(A.head, B.head) + 2 * dist3(lerp3(A.lm[15], A.lm[16], 0.5), lerp3(B.lm[15], B.lm[16], 0.5)));
    }
    const total = cum[cum.length - 1];
    const backFrame = (u) => {
      const want = (total * (1 - Math.cos(Math.PI * u))) / 2;
      let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= want) lo = m; else hi = m; }
      return P.P1 + lo + Math.min(1, (want - cum[lo]) / (cum[hi] - cum[lo] || 1));
    };
    const tA = 0.45, tTop = tA + BACK, tB = tTop + (Pa - P.P4) / r1;
    const Tr = (2 * (Pc - Pa)) / (r1 + r2), tC = tB + Tr, t8 = tC + (P.P8 - Pc) / r2;
    const Dd = (2 * (P.P10 - P.P8)) / r2, tFin = t8 + Dd; // power2.out leaves at twice its average speed
    const frameOf = (t) => {
      if (t <= tA) return P.P1;
      if (t <= tTop) return backFrame((t - tA) / BACK);
      if (t <= tB) return P.P4 + r1 * (t - tTop);
      if (t <= tC) { const u = t - tB; return Pa + r1 * u + ((r2 - r1) * u * u) / (2 * Tr); }
      if (t <= t8) return Pc + r2 * (t - tC);
      if (t <= tFin) { const u = (t - t8) / Dd; return P.P8 + (P.P10 - P.P8) * (1 - (1 - u) * (1 - u)); }
      return P.P10;
    };
    let ballOut = false, lowShown = false, tf = P.P4;
    const clock = { t: 0 };
    const label = () => {
      S.f = frameOf(clock.t);
      let i = 0;
      for (let n = 0; n < 10; n++) if (S.f >= P['P' + (n + 1)] - 3) i = n;
      if (i !== lastPos) { lastPos = i; pos.textContent = `P${i + 1}  ${NAMES[i]}`; if (i === 6) { haptic('light'); } }
      if (!ballOut && S.f >= P.P7) { ballOut = true; gsap.to(S, { ballGone: 1, duration: 0.35, ease: 'power2.out' }); }
      if (!lowShown && S.f >= kLow) { lowShown = true; gsap.to(S, { low: 1, duration: 0.5, ease: 'power2.out' }); }
      // the clubhead path from the top on, sampled every quarter frame so the fast part stays a smooth curve
      while (tf + 0.25 <= Math.min(S.f, P.P9)) {
        tf += 0.25;
        const q = frameAt(tf).head, last = trailPts[trailPts.length - 1];
        if (!last || dist3(q, last) > 0.008) trailPts.push(q);
      }
    };
    tl = gsap.timeline({ onComplete: finish, onUpdate: label });
    tl.to(clock, { t: tFin, duration: tFin, ease: 'none' }, 0)
      .from(hud, { opacity: 0, y: -6, duration: 0.4 }, 0.05)
      // 1. tracking locks on during the takeaway
      .to(pop, { s: 1, duration: 0.32, stagger: 0.03, ease: 'back.out(3)' }, 0.6)
      .to(S, { dots: 1, duration: 0.2 }, 0.6)
      // 2. the top: slow motion, the lens closes in, the clothes come off, the picture falls away
      .to(speed, { opacity: 1, duration: 0.25 }, tTop - 0.05)
      .to(S, { zoom: 1, duration: 0.95, ease: 'power3.inOut' }, tTop - 0.1)
      .set(S, { bones: 1 }, tTop + 0.15)
      .to(S, { scan: 1, duration: 0.8, ease: 'power1.inOut' }, tTop + 0.15)
      .to(S, { bg: 0, duration: 0.75, ease: 'power2.inOut' }, tTop + 0.25)
      .to(S, { trail: 1, duration: 0.1 }, tTop)
      .to(S, { grid: 1, duration: 0.5 }, tTop + 0.9)
      .to(S, { plumb: 1, duration: 0.35 }, tTop + 0.55)
      .to(CALLOUTS, { s: 1, duration: 0.45, stagger: 0.08, ease: 'power3.out' }, tTop + 0.5)
      .to(CALLOUTS, { n: 1, duration: 0.7, stagger: 0.08, ease: 'power2.out' }, tTop + 0.5)
      // the camera starts round the dots once the picture has gone
      .to(S, { yaw: -0.95, pitch: 0.3, duration: tFin - (tTop + 1.0), ease: 'power1.inOut' }, tTop + 1.0)
      // 3. speeding up before impact: the lens pulls back, club speed takes over from the measurements
      .to(CALLOUTS, { s: 0, duration: 0.25, ease: 'power2.in' }, tB - 0.15)
      .to(S, { plumb: 0, duration: 0.25 }, tB - 0.15)
      .to(speed, { opacity: 0, duration: 0.2 }, tB)
      .to(S, { zoom: 0, duration: 0.55, ease: 'power2.inOut' }, tB - 0.1)
      .to(S, { speedo: 1, duration: 0.2 }, tB - 0.05)
      // the end: the golfer fades and the name comes up in the middle
      .to(hud, { opacity: 0, duration: 0.3 }, tFin - 0.1)
      .to(S, { fade: 0, duration: 0.75, ease: 'power2.inOut' }, tFin + 0.1)
      .to(letters, { yPercent: 0, duration: 0.75, stagger: 0.1, ease: 'expo.out' }, tFin + 0.3)
      .to([tag, sub], { opacity: 1, y: 0, duration: 0.5, stagger: 0.08, ease: 'power2.out' }, tFin + 0.6)
      .to({}, { duration: 0.8 });
  };
  loadDemoSwing().then(start).catch(() => {
    // no motion data: the name alone
    if (finished) return;
    hud.style.opacity = 0;
    showName();
    tl = gsap.timeline({ onComplete: finish }).from(lock, { opacity: 0, duration: 0.5 }).to({}, { duration: 1.2 });
  });
  return { skip: finish };
}

// ------------------------------------------------------------------------------------------------
// the intro scenes. Each returns { el, theme, enter(tl), stop }

function frame(theme, art, copy) {
  return h('section', { class: `scene scene-${theme}` }, h('div', { class: 'scene-art' }, art), h('div', { class: 'scene-copy' }, copy));
}

function copyBlock({ kicker, shout, voice, detail }) {
  const k = h('p', { class: 'kicker' }, ...[].concat(kicker));
  const sh = h('h2', { class: 'shout' }, shout);
  const v = h('p', { class: 'voice' }, ...voice);
  const d = detail ? h('p', { class: 'detail' }, detail) : null;
  return { nodes: [k, sh, v, d].filter(Boolean), k, sh, v, d };
}

function animateCopy(tl, c, at) {
  tl.from(c.k, { opacity: 0, x: -12, duration: 0.5, ease: 'power2.out' }, at);
  riseWords(tl, c.sh, at + 0.08, { stagger: 0.07, dur: 0.85 });
  riseWords(tl, c.v, at + 0.32, { stagger: 0.05, dur: 0.8 });
  if (c.d) tl.from(c.d, { opacity: 0, y: 14, duration: 0.6, ease: 'power2.out' }, at + 0.75);
}

/** the real 3D swing over a drawn figure: the figure plays until the 3D's first frame, then fades out */
function live3d(host, { onPos, onFirst } = {}) {
  const box = h('div', { class: 'demo3d-box intro3d', 'aria-hidden': 'true' });
  host.append(box);
  let d = null, dead = false;
  mountDemoSwing(box, { onPos, onFirstFrame: () => { if (dead) return; host.classList.add('has3d'); onFirst?.(); } })
    .then((x) => { if (dead) x.stop(); else d = x; }).catch(() => {});
  return () => { dead = true; d?.stop(); box.remove(); };
}

// 1. the idea: a golfer swings and the tracer flies
function sceneIdea() {
  const fig = poseSVG('P1', { cls: 'live big' });
  fig.setAttribute('overflow', 'visible');
  const tr = tracer(fig, 'M64 147C96 58 132 -6 200 -40', { cls: 'tr-fig', w: 1.6 });
  const c = copyBlock({
    kicker: [h('span', { class: 'rec' }, '●'), ' REC · LOWPOINT'],
    shout: 'Your swing.',
    voice: ['Measured like a ', hl(em('tour pro’s')), '.'],
    detail: 'Film it on your phone. Lowpoint reads every frame.',
  });
  const art = h('div', { class: 'art-fig' }, fig);
  const el = frame('cobalt', art, c.nodes);
  let stop = () => {}, stop3d = () => {};
  return {
    el, theme: 'dark',
    enter(tl) {
      tl.from(fig, { opacity: 0, scale: 0.92, transformOrigin: '50% 100%', duration: 0.8, ease: 'expo.out' }, 0);
      animateCopy(tl, c, 0.15);
      if (reduced()) { tr.set(1); return; }
      stop3d = live3d(art, { onFirst: () => stop() });
      stop = playSwing(fig, {
        trail: true,
        onPos: (i) => {
          if (i === 6) { // impact: the ball leaves on its tracer
            const t2 = gsap.timeline();
            tr.draw(t2, 0, 0.55, 'power2.out');
            t2.to(tr.g, { opacity: 0, duration: 0.4 }, 1.1).set(tr.g, { opacity: 1 }).add(() => tr.set(0));
          }
        },
      });
    },
    stop: () => { stop(); stop3d(); },
  };
}

// 2. film it: 240 counts up, two cameras find their spots
function sceneFilm() {
  const num = h('span', { class: 'mega num' }, '30');
  const unit = h('span', { class: 'mega-unit' }, 'FPS');
  const map = s('svg', { viewBox: '0 0 300 220', class: 'cam-map', 'aria-hidden': 'true' });
  // top-down: the golfer, the ball, the target line, two phones and their sight lines
  map.append(
    s('path', { d: 'M20 150H290', class: 'cm-target' }),
    s('text', { x: 286, y: 142, class: 'cm-lbl', 'text-anchor': 'end' }, 'TARGET'),
    s('ellipse', { cx: 150, cy: 112, rx: 22, ry: 13, class: 'cm-body' }),
    s('circle', { cx: 150, cy: 112, r: 8, class: 'cm-head' }),
    s('circle', { cx: 150, cy: 150, r: 4.5, class: 'cm-ball' }),
  );
  const sight1 = s('path', { d: 'M150 40V96', class: 'cm-sight' });
  const sight2 = s('path', { d: 'M32 150H128', class: 'cm-sight' });
  const phone = (x, y, rot, label, lx, ly, anchor) => {
    const g = s('g', { class: 'cm-phone', transform: `translate(${x} ${y}) rotate(${rot})` },
      s('rect', { x: -9, y: -15, width: 18, height: 30, rx: 4 }),
      s('circle', { cx: 0, cy: -9, r: 2.4, class: 'cm-rec' }));
    const t = s('text', { x: lx, y: ly, class: 'cm-lbl', 'text-anchor': anchor }, label);
    return [g, t];
  };
  const [p1, l1] = phone(150, 24, 180, 'FACE ON', 172, 28, 'start');
  const [p2, l2] = phone(18, 150, 90, 'DOWN THE LINE', 10, 182, 'start');
  map.append(sight1, sight2, p1, l1, p2, l2);
  const c = copyBlock({ kicker: '1  ·  FILM IT', shout: 'Shoot slow-mo.', voice: ['Face on and ', em('down the line'), '.'], detail: '240 fps keeps the club sharp through impact. Every iPhone since the iPhone 6 films it.' });
  const el = frame('sulfur', h('div', { class: 'art-film' }, h('div', { class: 'mega-wrap' }, num, unit), map), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      const o = { v: 30 };
      tl.from(num, { yPercent: 40, opacity: 0, duration: 0.6, ease: 'expo.out' }, 0)
        .to(o, { v: 240, duration: 1.3, ease: 'power3.out', onUpdate: () => { num.textContent = String(Math.round(o.v)); } }, 0.1)
        .from(unit, { opacity: 0, x: -10, duration: 0.5 }, 0.5)
        .from([p1, p2], { opacity: 0, scale: 0.4, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.5)', stagger: 0.15 }, 0.5)
        .from([l1, l2], { opacity: 0, duration: 0.4, stagger: 0.15 }, 0.8)
        .fromTo([sight1, sight2], { strokeDashoffset: 120 }, { strokeDashoffset: 0, duration: 0.8, ease: 'power2.out', stagger: 0.15 }, 0.7);
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 3. see it in 3D: the figure swings with its plane, the P-number flips
function sceneSee() {
  const fig = poseSVG('P1', { cls: 'live big' });
  const pBig = h('span', { class: 'p-big num' }, 'P1');
  const pName = h('span', { class: 'p-name' }, POSE_INFO.P1[0]);
  const plane = h('div', { class: 'plane-band', 'aria-hidden': 'true' });
  const c = copyBlock({ kicker: '2  ·  SEE IT', shout: 'P1 → P10.', voice: ['Ten positions, ', em('address'), ' to finish.'], detail: 'Body and club rebuilt in 3D, with your swing plane and hand path.' });
  const art = h('div', { class: 'art-see' }, h('div', { class: 'p-stack' }, pBig, pName), plane, fig);
  const el = frame('ink', art, c.nodes);
  let stop = () => {}, stop3d = () => {};
  const showP = (id) => {
    pBig.textContent = id; pName.textContent = POSE_INFO[id][0];
    gsap.fromTo(pBig, { yPercent: 30, opacity: 0.2 }, { yPercent: 0, opacity: 1, duration: 0.25, ease: 'power2.out' });
  };
  return {
    el, theme: 'dark',
    enter(tl) {
      tl.from(plane, { scaleX: 0, transformOrigin: '0% 50%', duration: 0.9, ease: 'expo.out' }, 0)
        .from(fig, { opacity: 0, x: 30, duration: 0.8, ease: 'expo.out' }, 0.1)
        .from([pBig, pName], { opacity: 0, y: 30, duration: 0.7, ease: 'expo.out', stagger: 0.08 }, 0.2);
      animateCopy(tl, c, 0.25);
      if (reduced()) return;
      let svgOn = true;
      stop3d = live3d(art, { onFirst: () => { svgOn = false; stop(); }, onPos: showP });
      stop = playSwing(fig, { trail: true, onPos: (i) => { if (svgOn) showP(POSE_IDS[i]); } });
    },
    stop: () => { stop(); stop3d(); },
  };
}

// 4. against the best: a leaderboard, with you still to post a number
function sceneBest() {
  const ref = SWING_REF.thoraxRot;
  const rows = [
    { pos: '1', name: 'POWER', val: `≈${ref.power.P4.mean}°` },
    { pos: '2', name: 'CLASSIC', val: `≈${ref.classic.P4.mean}°` },
    { pos: '–', name: 'TOUR RANGE', val: `${ref.byP.P4.lo}–${ref.byP.P4.hi}°` },
    { pos: '?', name: 'YOU', val: '???', you: true },
  ];
  const vals = [];
  const rowEls = rows.map((r) => {
    const v = h('span', { class: 'lb-val num' }, r.you ? '???' : '');
    if (!r.you) vals.push([v, r.val]);
    return h('div', { class: 'lb-row' + (r.you ? ' you' : '') }, h('span', { class: 'lb-pos num' }, r.pos), h('span', { class: 'lb-name' }, r.name), v);
  });
  const board = h('div', { class: 'board', role: 'table', 'aria-label': 'Chest turn at the top: power model about ' + ref.power.P4.mean + ' degrees, classic model about ' + ref.classic.P4.mean + ', tour range ' + ref.byP.P4.lo + ' to ' + ref.byP.P4.hi + ', you to be measured' },
    h('div', { class: 'lb-head' }, h('span', {}, 'P4 · TOP'), h('span', {}, 'CHEST TURN')),
    ...rowEls,
    h('div', { class: 'lb-foot' }, 'Model values are estimates from tour swing footage.'));
  const c = copyBlock({ kicker: '3  ·  MEASURE UP', shout: 'You vs. the tour.', voice: ['Every number next to ', em('the best'), '.'], detail: 'The tour range and two model swings, at every position.' });
  const el = frame('gold', h('div', { class: 'art-best' }, board), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      tl.from(board, { y: 40, rotate: -3, opacity: 0, duration: 0.8, ease: 'expo.out' }, 0)
        .from(rowEls, { x: -30, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.09 }, 0.25);
      vals.forEach(([v, to], i) => tl.add(scramble(v, to, { dur: 0.7 }), 0.45 + i * 0.12));
      tl.fromTo(rowEls[3], { backgroundColor: 'rgba(255, 74, 31,0)' }, { backgroundColor: 'rgba(255, 74, 31,1)', duration: 0.3, repeat: 3, yoyo: true }, 1.2)
        .set(rowEls[3], { clearProps: 'backgroundColor' });
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 5. fix it: the score, then the first fix as the lesson shows it: the number slides into the tour range
function sceneFix() {
  const R = 54, C = 2 * Math.PI * R, ref = SWING_REF.leadElbow.byP.P4, bent = 41, better = Math.round(ref.mean) + 4, top = 50;
  const arc = s('circle', { cx: 70, cy: 70, r: R, class: 'ring-arc', 'stroke-dasharray': `${C} ${C}`, 'stroke-dashoffset': C, transform: 'rotate(-90 70 70)' });
  const ring = s('svg', { viewBox: '0 0 140 140', 'aria-hidden': 'true' }, s('circle', { cx: 70, cy: 70, r: R, class: 'ring-track' }), arc);
  const score = h('b', { class: 'if-score' }, '0');
  const val = h('b', { class: 'if-v' }, `${bent}°`), dot = h('i', { class: 'if-dot' }), done = h('span', { class: 'if-in' }, 'In the tour range');
  const at = (v) => `${(v / top) * 100}%`;
  const line = h('div', { class: 'if-line' }, h('i', { class: 'if-tour', style: { left: at(ref.lo), width: at(ref.hi - ref.lo) } }), dot, h('span', { class: 'if-tl', style: { left: at((ref.lo + ref.hi) / 2) } }, 'Tour'));
  dot.style.left = at(bent);
  const first = h('div', { class: 'if-card if-first' },
    h('div', { class: 'if-hd' }, h('div', {}, h('span', { class: 'if-k' }, 'Your first fix'), h('b', { class: 'if-t' }, 'Lead arm bends at the top')), h('div', { class: 'if-ring' }, ring, score)),
    h('div', { class: 'if-nums' }, val, done), line,
    h('p', { class: 'if-drill' }, h('b', {}, 'Drill '), 'Half swings, a towel under the lead arm.'));
  const second = h('div', { class: 'if-card if-next' }, h('span', { class: 'if-n' }, '2'), h('b', {}, 'Tempo'), h('span', {}, 'Count 1-2-3, then hit'));
  const c = copyBlock({ kicker: '4  ·  FIX IT', shout: '1 to 3 fixes.', voice: ['The ones that matter most, ', em('a drill'), ' for each.'], detail: 'One at a time, then a 2-week plan of short daily sessions.' });
  const el = frame('sulfur', h('div', { class: 'art-lesson', 'aria-hidden': 'true' }, first, second), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      const o = { v: 0 }, m = { v: bent };
      tl.from(first, { y: 46, opacity: 0, duration: 0.7, ease: 'expo.out' }, 0)
        .from(second, { y: 46, opacity: 0, duration: 0.7, ease: 'expo.out' }, 0.14)
        .to(o, { v: 78, duration: 1.2, ease: 'power3.out', onUpdate: () => { score.textContent = String(Math.round(o.v)); arc.setAttribute('stroke-dashoffset', C * (1 - o.v / 100)); } }, 0.2)
        .to(m, { v: better, duration: 1.1, ease: 'power2.inOut', onUpdate: () => { val.textContent = `${Math.round(m.v)}°`; dot.style.left = at(m.v); first.classList.toggle('in', m.v <= ref.hi); } }, 1.5)
        .from(done, { opacity: 0, x: -8, duration: 0.4, ease: 'power2.out' }, 2.4);
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 6. keep at it: seven days tick off, the streak counts with them, and the level climbs
function sceneStreak() {
  const flameSvg = s('svg', { viewBox: '0 0 120 150', class: 'is-flame', 'aria-hidden': 'true' },
    s('path', { class: 'fl-outer', d: 'M62 6c6 30 50 46 50 92a52 52 0 0 1-104 0c0-22 12-38 24-46 2 16 10 26 19 30-6-34 3-58 11-76z' }),
    s('path', { class: 'fl-inner', d: 'M60 62c4 16 26 26 26 50a26 26 0 0 1-52 0c0-12 6-20 12-24 1 8 5 13 10 15-3-17 1-30 4-41z' }));
  const days = h('b', { class: 'is-n' }, '0');
  const week = h('div', { class: 'is-week' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => h('span', {}, h('i', {}, check()), d)));
  const ticks = [...week.querySelectorAll('i')], AT = 2, step = 100 / (LEVELS.length - 1);
  const fill = h('i', { class: 'is-fill' }), xp = h('span', { class: 'is-xp' }, '+100 XP');
  const stops = LEVELS.map((_, i) => h('i', { class: 'is-stop' + (i <= AT ? ' on' : ''), style: { left: `${i * step}%` } }));
  const climb = h('div', { class: 'is-climb' }, h('div', { class: 'is-now' }, h('b', {}, LEVELS[AT][0]), xp), h('div', { class: 'is-track' }, fill, ...stops), h('div', { class: 'is-ends' }, h('span', {}, LEVELS[0][0]), h('span', {}, LEVELS[LEVELS.length - 1][0])));
  fill.style.width = `${AT * step}%`;
  const c = copyBlock({ kicker: '5  ·  KEEP AT IT', shout: 'Streaks and levels.', voice: ['Film again and see ', em('what changed'), '.'], detail: `Tick off drills, keep the streak, climb from ${LEVELS[0][0]} to ${LEVELS[LEVELS.length - 1][0]}.` });
  const el = frame('paper', h('div', { class: 'art-climb', 'aria-hidden': 'true' }, h('div', { class: 'is-top' }, flameSvg, days, h('span', { class: 'is-lbl' }, 'day', h('br'), 'streak')), week, climb), c.nodes);
  return {
    el, theme: 'light',
    enter(tl) {
      tl.from(flameSvg, { scale: 0.2, opacity: 0, transformOrigin: '50% 100%', duration: 0.7, ease: 'back.out(2)' }, 0)
        .to(flameSvg.querySelector('.fl-inner'), { scaleY: 1.12, transformOrigin: '50% 100%', duration: 0.35, repeat: 7, yoyo: true, ease: 'sine.inOut' }, 0.5);
      ticks.forEach((k, i) => tl.from(k.firstChild, { scale: 0, opacity: 0, duration: 0.35, ease: 'back.out(2.6)' }, 0.35 + i * 0.15)
        .fromTo(k, { backgroundColor: 'rgba(11, 11, 12, 0.08)' }, { backgroundColor: '#EE6A3C', duration: 0.18 }, 0.35 + i * 0.15)
        .add(() => { days.textContent = String(i + 1); }, 0.4 + i * 0.15));
      tl.from(climb, { opacity: 0, y: 14, duration: 0.5, ease: 'power2.out' }, 0.7)
        .from(fill, { width: 0, duration: 0.9, ease: 'power2.inOut' }, 1.3)
        .from(xp, { opacity: 0, y: 12, scale: 0.7, duration: 0.45, ease: 'back.out(2.4)' }, 2);
      animateCopy(tl, c, 0.2);
    },
    stop() {},
  };
}

// 7. you: name and hand
function sceneYou({ name, hand, onFinish }) {
  const input = h('input', { class: 'name-in', type: 'text', placeholder: 'Your first name', autocomplete: 'given-name', 'aria-label': 'Your first name', maxlength: 24, value: name || '' });
  let side = hand || 'right';
  const segBtn = (v, label) => h('button', { type: 'button', class: 'hand-btn' + (side === v ? ' on' : ''), 'aria-pressed': String(side === v), onclick: (e) => { side = v; e.currentTarget.parentElement.querySelectorAll('.hand-btn').forEach((b) => { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); } }, label);
  const go = h('button', { type: 'submit', class: 'tee-btn' }, h('span', {}, 'Tee it up'), h('span', { class: 'tee-arrow', 'aria-hidden': 'true' }, '→'));
  const form = h('form', { class: 'you-form', onsubmit: (e) => { e.preventDefault(); onFinish({ name: input.value.trim().slice(0, 24), hand: side }); } },
    h('label', { class: 'you-lbl' }, h('span', { class: 'kicker' }, 'LAST THING'), h('span', { class: 'shout you-q' }, 'What do we call you?')),
    input,
    h('div', { class: 'hand-seg', role: 'group', 'aria-label': 'Which way do you swing?' }, segBtn('right', 'Right-handed'), segBtn('left', 'Left-handed')),
    go,
    h('p', { class: 'you-free' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), 'Your first lesson is on us.'));
  // on wide screens the golfer swings beside the form (the same dressed 3D golfer as the first scene)
  const art = h('div', { class: 'you-art', 'aria-hidden': 'true' });
  const el = h('section', { class: 'scene scene-cobalt scene-you' }, form, art);
  let stop = () => {};
  return {
    el, theme: 'dark', last: true,
    enter(tl) {
      if (!reduced() && window.matchMedia('(min-width: 900px)').matches) { stop = live3d(art); tl.from(art, { opacity: 0, x: 40, duration: 0.9, ease: 'expo.out' }, 0.1); }
      tl.from(form.querySelectorAll('.kicker, .you-q'), { yPercent: 60, opacity: 0, duration: 0.8, ease: 'expo.out', stagger: 0.08 }, 0)
        .from(input, { scaleX: 0.3, opacity: 0, transformOrigin: '0% 50%', duration: 0.7, ease: 'expo.out' }, 0.2)
        .from([form.querySelector('.hand-seg'), go, form.querySelector('.you-free')], { y: 20, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.08 }, 0.35)
        .add(() => { if (!phoneSim && window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true }); }, 0.6);
    },
    stop: () => stop(),
  };
}

// ------------------------------------------------------------------------------------------------
// the story player

export function intro(root, { name, hand, onDone, start = 0 }) {
  const finishIntro = (who) => { markSeen(); cleanup(); haptic('success'); onDone && onDone(who); };
  const makers = [sceneIdea, sceneFilm, sceneSee, sceneBest, sceneFix, sceneStreak, () => sceneYou({ name, hand, onFinish: finishIntro })];
  const STORY = makers.length - 1; // the last scene is the form, not a story page
  const SECS = 6.5;
  const bars = h('div', { class: 'story-bars', 'aria-hidden': 'true' }, Array.from({ length: STORY }, () => h('i', {}, h('b'))));
  const skip = h('button', { type: 'button', class: 'story-skip', onclick: (e) => { e.stopPropagation(); show(STORY, 1); } }, 'Skip');
  const prevB = h('button', { type: 'button', class: 'story-nav prev', 'aria-label': 'Previous', onclick: (e) => { e.stopPropagation(); show(cur - 1, -1); } }, '←');
  const nextB = h('button', { type: 'button', class: 'story-nav next', 'aria-label': 'Next', onclick: (e) => { e.stopPropagation(); show(cur + 1, 1); } }, '→');
  const stage = h('div', { class: 'story-stage', 'aria-live': 'polite' });
  const wipe = h('div', { class: 'story-wipe', 'aria-hidden': 'true' });
  const el = h('div', { class: 'story', role: 'region', 'aria-label': 'Welcome to Lowpoint' }, stage, wipe, h('div', { class: 'story-top' }, bars, skip), prevB, nextB);
  root.append(el);

  let cur = -1, scene = null, tl = null, barTween = null, holdT = 0, held = false, downX = 0, downY = 0, downAt = 0;

  function show(n, dir = 1) {
    n = Math.max(0, Math.min(STORY, n));
    if (n === cur) return;
    const old = scene;
    cur = n;
    scene = makers[n]();
    el.dataset.tone = scene.theme;
    el.classList.toggle('on-last', !!scene.last);
    stage.append(scene.el);
    // bars: past full, current fills, future empty
    [...bars.children].forEach((b, i) => gsap.set(b.firstChild, { scaleX: i < n ? 1 : 0 }));
    if (barTween) barTween.kill();
    if (n < STORY && !reduced()) {
      barTween = gsap.to(bars.children[n].firstChild, { scaleX: 1, duration: SECS, ease: 'none', onComplete: () => show(cur + 1, 1) });
    }
    if (tl) tl.kill();
    tl = gsap.timeline();
    if (old) {
      // the new scene wipes in behind a tracer edge
      const from = dir > 0 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)';
      if (reduced()) {
        gsap.fromTo(scene.el, { opacity: 0 }, { opacity: 1, duration: 0.25, onComplete: () => { old.stop(); old.el.remove(); } });
      } else {
        const nu = scene;
        gsap.fromTo(nu.el, { clipPath: from }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.62, ease: 'expo.inOut', onComplete: () => { old.stop(); old.el.remove(); gsap.set(nu.el, { clearProps: 'clipPath' }); } });
        gsap.fromTo(wipe, { left: dir > 0 ? '100%' : '0%', opacity: 1 }, { left: dir > 0 ? '0%' : '100%', duration: 0.62, ease: 'expo.inOut', onComplete: () => gsap.set(wipe, { opacity: 0 }) });
        gsap.fromTo(old.el, { x: 0 }, { x: dir > 0 ? '-12%' : '12%', duration: 0.62, ease: 'expo.inOut' });
      }
    }
    scene.enter(tl);
    if (old) tl.delay(reduced() ? 0 : 0.22);
    if (reduced()) tl.progress(1);
    prevB.disabled = n === 0;
    nextB.hidden = n >= STORY;
  }

  // tap: left third back, elsewhere forward. Hold to pause. Swipe either way.
  const onDown = (e) => {
    if (scene?.last || e.target.closest('button, input, a, form')) return;
    downX = e.clientX; downY = e.clientY; downAt = performance.now();
    holdT = setTimeout(() => { held = true; barTween && barTween.pause(); tl && tl.pause(); }, 260);
  };
  const onUp = (e) => {
    if (scene?.last || e.target.closest('button, input, a, form')) return;
    clearTimeout(holdT);
    if (held) { held = false; barTween && barTween.resume(); tl && tl.resume(); return; }
    if (!downAt) return;
    const dx = e.clientX - downX, dy = e.clientY - downY;
    downAt = 0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { show(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      if (e.clientX < window.innerWidth / 3) show(cur - 1, -1); else show(cur + 1, 1);
    }
  };
  const onKey = (e) => {
    if (e.target.closest && e.target.closest('input')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(cur + 1, 1); }
    else if (e.key === 'ArrowLeft') show(cur - 1, -1);
    else if (e.key === 'Escape') show(STORY, 1);
  };
  const onVis = () => { if (document.hidden) { barTween && barTween.pause(); } else if (!held) { barTween && barTween.resume(); } };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', () => { clearTimeout(holdT); held = false; downAt = 0; barTween && barTween.resume(); tl && tl.resume(); });
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  function cleanup() {
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    if (barTween) barTween.kill();
    if (tl) tl.kill();
    if (scene) scene.stop();
    gsap.to(el, { opacity: 0, scale: 1.04, duration: reduced() ? 0.15 : 0.45, ease: 'power2.in', onComplete: () => el.remove() });
  }
  show(start, 1);
  return { dispose: () => { window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); barTween && barTween.kill(); tl && tl.kill(); scene && scene.stop(); el.remove(); } };
}
