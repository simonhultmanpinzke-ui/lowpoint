// The swing studio: the golfer's video, the 3D golfer and the sequence chart side by side, one to three of them at a time and
// all on one clock. Nothing but a small label lies over the pictures: a bar with what is drawn, the fixes, the drawing tools and
// the rest; the positions, the timeline and the transport; and the numbers at the frame shown. Upright those stand over and
// under the pictures, with the tools along the bottom edge. With the phone on its side the numbers and the tools go down the
// right. It is a section of its own that takes the whole screen; a tap on the picture leaves only the timeline round it.
import { h, s, clear } from './dom.js';
import { Viewer3D } from './viewer3d.js';
import { drawOverlay, startIndex, swingBox } from './overlay.js';
import { createNumbers } from './numbers.js';
import { seqChart } from './seqchart.js';
import { createInk } from './ink.js';
import { createFilm } from './film.js';
import { popMenu, closeMenu } from './menu.js';
import { lock } from './sheet.js';
import { LOOK } from './look.js';
import { play as beep, haptic } from './sound.js';
import { density } from '../util/device.js';
import { VIEW_NAMES } from '../engine/analysis.js';
import { inStep } from '../engine/instep.js';
import { bodyAt, clubAt } from '../engine/between.js';
import { sides } from '../engine/geometry.js';
import { nearestIndex, clamp, isNum } from '../util/math.js';

const KEY = 'lowpoint:studio';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...o })); } catch { /* private mode */ } };

const SPEEDS = [[1, '1×'], [0.5, '½×'], [0.25, '¼×'], [0.125, '⅛×']];
const I = {
  nums: ['M4 5.5h7v5.5H4zM13 5.5h7v5.5h-7zM4 13.5h7V19H4zM13 13.5h7V19h-7z'],
  person: ['M12 2.6a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z', 'M4.8 9.2c4.7 1 9.7 1 14.4 0M9.9 10v4.4L8.4 21.2M14.1 10v4.4l1.5 6.8M9.9 14.4h4.2'],
  spark: ['M10 3.8c.7 4.3 2.3 5.9 6.6 6.6-4.3.7-5.9 2.3-6.6 6.6-.7-4.3-2.3-5.9-6.6-6.6 4.3-.7 5.9-2.3 6.6-6.6z', 'M18 15c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z'],
  share: ['M12 14.5V3.6M8.2 7L12 3.4 15.8 7M7.5 10.5H5.5v9.5h13v-9.5h-2'],
  frame: ['M4 8V5.5C4 4.7 4.7 4 5.5 4H8M16 4h2.5c.8 0 1.5.7 1.5 1.5V8M20 16v2.5c0 .8-.7 1.5-1.5 1.5H16M8 20H5.5c-.8 0-1.5-.7-1.5-1.5V16', 'M12 7.6a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2zM8 16.6c.3-2.1 1.9-3.4 4-3.4s3.7 1.3 4 3.4'],
  more: ['M5.5 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM12 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM18.5 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z'],
  updown: ['M8 9.6L12 5.6l4 4M8 14.4l4 4 4-4'],
  body: ['M12 2.5a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM8.6 8.2h6.8c.9 0 1.5.7 1.5 1.6v4.4c0 1.3-1.7 1.3-1.7 0V11h-.4v10c0 1.2-1.9 1.2-1.9 0v-5.6h-1.8V21c0 1.2-1.9 1.2-1.9 0V11h-.4v3.2c0 1.3-1.7 1.3-1.7 0V9.8c0-.9.6-1.6 1.5-1.6z'],
  skeleton: ['M12 2.8a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z', 'M7.4 9h9.2l-1.6 5.6H9L7.4 9zM7.4 9L6 14M16.6 9l1.4 5M9.2 14.6L8 21M14.8 14.6L16 21'],
  xray: ['M12 2.8a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z', 'M8.3 8.6h7.4c.7 0 1.2.5 1.2 1.2v4.8M7.1 14.6V9.8c0-.7.5-1.2 1.2-1.2M9.2 11.5V21M14.8 11.5V21M12 9v6M12 15v5.5'],
  eye: ['M2.8 12c2.4-4.2 5.6-6.2 9.2-6.2s6.8 2 9.2 6.2c-2.4 4.2-5.6 6.2-9.2 6.2S5.2 16.2 2.8 12z', 'M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z'],
  golfer: ['M13.4 3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z', 'M12.8 8.4l-1.5 5.8 2.7 2.9v4M11.3 14.2L9 21.1M12.6 8.8L7.6 7.4M7.6 7.4l-4.2 4.4'],
  film: ['M3.6 6h16.8v12H3.6zM9.2 6v12M14.8 6v12'],
  back: ['M9.2 5.2L5 9.4l4.2 4.2M5.4 9.4h8.4a5 5 0 0 1 0 10H9.4'],
  loop: ['M16.8 3.4l2.9 2.9-2.9 2.9M4.2 11.6v-1.5a3.8 3.8 0 0 1 3.8-3.8h11.4M7.2 20.6l-2.9-2.9 2.9-2.9M19.8 12.4v1.5a3.8 3.8 0 0 1-3.8 3.8H4.6'],
  prev: ['M15 6v12l-9.5-6zM19 6v12'], next: ['M9 6v12l9.5-6zM5 6v12'],
  play: ['M7.5 5.2v13.6c0 .7.7 1.1 1.3.7l10.4-6.8a.8.8 0 0 0 0-1.4L8.8 4.5c-.6-.4-1.3 0-1.3.7z'], pause: ['M7.2 5h3v14h-3zM13.8 5h3v14h-3z'],
  one: ['M4 5h16v14H4z'], two: ['M4 5h16v14H4zM12 5v14'], three: ['M4 5h16v14H4zM12 5v14M4 12h8'],
};
const FILLED = /^(spark|body|play|pause|more)$/;
const ic = (n) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: FILLED.test(n) ? 'solid' : null }, I[n].map((d) => s('path', { d })));
const btn = (cls, name, label, act, ...kids) => h('button', { type: 'button', class: cls, 'aria-label': label, title: label, onclick: act }, name ? ic(name) : null, ...kids);

/** y at x on a rising table of points */
function along(xs, ys, x) {
  let a = 0, b = xs.length - 1; if (x <= xs[a]) return ys[a]; if (x >= xs[b]) return ys[b];
  while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; }
  return ys[a] + ((ys[b] - ys[a]) * (x - xs[a])) / (xs[b] - xs[a] || 1);
}

/**
 * @param o { R: the analysis, ws: what the lesson remembers ({ T, layers, compare, speed, studio }), S: lead and trail landmarks,
 *   posList: [{ id, short, name, t }], ideal: the fixed swing or null, fixes: [{ title, P, a }], title, sub, clubName,
 *   locked: the chart and most numbers need Pro, onUnlock(), onFixClub(): the club is off, put it right by hand (or null), onPos(id),
 *   pickOther(): lets the golfer choose another of their swings ({ R, name, mine: what this one is called beside it, close } or null) }
 * @returns { el, setT, selectPos, showFix, share, clean, stop, place, compare(other), dispose }
 */
export function createStudio(o) {
  const { R, ws, S, posList, ideal, fixes = [], clubName = '', locked = false, onUnlock, onFixClub = null, onPos, onClean, pickOther = null } = o, kind = R.kind;
  const M = R.views[R.master], t0 = M.t[0], t1 = M.t[M.t.length - 1], cams = ['fo', 'dtl', 'oh'].filter((k) => R.views[k]);
  const solid = !!R.fused && (!!R.fused.solved || R.fused.mode === 'two-view'), seq = !!R.sequence?.t?.length, kinds = [...cams, ...(solid ? ['3d'] : []), ...(seq ? ['ks'] : [])];
  const NAME = { '3d': '3D golfer', ks: 'Kinematic sequence' }, SHORT = { '3d': '3D', ks: 'KS' }; cams.forEach((k) => { NAME[k] = VIEW_NAMES[k]; SHORT[k] = VIEW_NAMES[k]; });
  const was = saved(), L = (ws.layers = { skeleton: true, lines: true, club: true, hands: false, clubPath: true, plane: false, sway: false, ...(was.layers || {}), ...(ws.layers || {}) });
  const order = [cams[0], ...(solid ? ['3d'] : []), ...(seq ? ['ks'] : []), ...kinds].filter((k, i, a) => k && a.indexOf(k) === i); // the third part is the sequence chart
  const st = ws.studio || (ws.studio = { n: clamp(was.n || 2, 1, Math.min(3, kinds.length)), ids: order.slice(), style: was.style || 'body', cam: null });
  if (!isNum(ws.T)) ws.T = t0; if (!SPEEDS.some(([v]) => v === ws.speed)) ws.speed = was.speed || 0.25; if (ws.loop === undefined) ws.loop = was.loop !== false;
  const on = (id) => st.ids.slice(0, st.n).includes(id), marks = posList.filter((p) => isNum(p.t)), KEYS = kind === 'swing' ? ['P1', 'P4', 'P7'] : ['address', 'top', 'impact'];
  const SIDES = [['fo', 'Face on'], ['dtl', 'Down the line'], ['tgt', 'From the target'], ['back', 'From behind you'], ['top', 'From above']], STYLES = [['body', 'Figure'], ['skeleton', 'Skeleton'], ['xray', 'See-through']];
  let playing = false, turn = 0, kF = 0, lastAsk = 0, viewer = null, film = null, flat = null, bare = false, other = null; // other: the swing beside this one

  // ---------- the parts of the stage ----------
  const surf = {}, pane = {}, names = {};
  const own = (d, T) => { const t = d.clock ? d.clock(T) : T; return d.v.tmap ? d.v.tmap(t) : t; };
  const nameOf = (id) => (other && cams.includes(id) ? other.mine : SHORT[id]);

  // clock: from this swing's time to the time of the swing the video is of, where that is another one
  function camera(key, v = R.views[key], S = o.S, clock = null) {
    const W = v.tr.W, H = v.tr.H, src = v.vs.src, cv = h('canvas', { class: 'st-cv', role: 'img', 'aria-label': `${VIEW_NAMES[v.view] || VIEW_NAMES[key]} video with the tracking${clock ? `, ${other.name}` : ''}` }), ctx = cv.getContext('2d'), el = h('div', { class: 'st-video' }, cv);
    const big = Math.min(1, 1600 / Math.max(src.width || W, src.height || H)), still = document.createElement('canvas'); still.width = Math.round((src.width || W) * big); still.height = Math.round((src.height || H) * big); const sctx = still.getContext('2d'), soft = document.createElement('canvas'), sg = soft.getContext('2d'); soft.width = 14; soft.height = Math.max(4, Math.round(14 * H / W));
    const box = swingBox(v), d = { key, v, clock, ctx, k0: startIndex(v), want: -1, shown: -1, live: false }, files = src.times, idx = v.tr.idx;
    // the time in the file for a moment on the clock, and back
    const rows = M.t.map((T) => along(v.t, idx.map((i) => files[i]), own(d, T))); d.toFile = (T) => along(M.t, rows, T); d.toClock = (f) => along(rows, M.t, f);
    let w = 0, ht = 0, a = 0, b = 0, dpr = 1, base = { s: 1, x: 0, y: 0 }, own2 = null, busy = false, whole = false;
    const settle = (q) => {
      const rh = Math.max(40, ht - a - b), vw = W * q.s, vh = H * q.s;
      return { s: q.s, x: vw <= w ? (w - vw) / 2 : clamp(q.x, w - vw, 0), y: vh <= rh ? a + (rh - vh) / 2 : clamp(q.y, ht - b - vh, a) };
    };
    // the golfer as large as fits between the controls with the clubhead's path in the pane, where it may run under the glass; never smaller than the whole picture
    const fit = () => {
      const rh = Math.max(40, ht - a - b), c = Math.min(w / W, rh / H); if (!box || whole) return (base = settle({ s: c, x: 0, y: 0 }));
      const A = box.all, B = box.body, near = 0.75 * Math.min(w / (B[2] - B[0]), rh / (B[3] - B[1])), far = Math.min(w / (A[2] - A[0]), (ht - 12) / (A[3] - A[1]), rh / (B[3] - B[1])), z0 = clamp(Math.max(far, near), c, 4 * c), full = rh / H, wide = Math.min(full, (w * 0.98) / (B[2] - B[0])), z = wide > z0 && wide < z0 * 1.6 ? wide : z0, q = z > far * 1.02 ? B : A;
      // the ball stands clear of the timeline where the picture can go up that far: the club at impact is what a golfer looks for
      const mid = a + rh / 2 - (z * (B[1] + B[3])) / 2, lo = 6 - z * A[1], hi = ht - 6 - z * A[3], y = Math.min(mid, Math.max(ht - b - 5 - z * A[3], a * 0.6 - z * B[1]));
      base = settle({ s: z, x: w / 2 - (z * (q[0] + q[2])) / 2, y: lo <= hi ? clamp(y, lo, hi) : y }); return base;
    };
    const compose = (img = still) => {
      const q = own2 || base; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#050506'; ctx.fillRect(0, 0, cv.width, cv.height); if (d.shown < 0) return;
      // room above or beside the picture is filled with the picture itself, very soft and dark, so the pane is never half empty
      if (H * q.s < ht - 8 || W * q.s < w - 8) {
        try {
          sg.drawImage(img, 0, 0, soft.width, soft.height); const c = Math.max(w / W, ht / H) * 1.08; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(soft, (w - W * c) / 2, (ht - H * c) / 2, W * c, H * c);
          ctx.fillStyle = 'rgba(5, 5, 6, 0.72)'; ctx.fillRect(0, 0, w, ht);
        } catch { /* not ready */ }
      }
      ctx.setTransform(dpr * q.s, 0, 0, dpr * q.s, dpr * q.x, dpr * q.y); try { ctx.drawImage(img, 0, 0, W, H); } catch { /* not ready */ }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawOverlay(d, d.shown, { layers: L, S, kind, shownW: W * q.s }); ctx.restore(); // nothing is drawn past the edge of the picture
    };
    const request = (k) => {
      d.want = k; lastAsk = performance.now(); if (busy || d.live || !on(key) || k < 0) return; busy = true;
      (async () => { while (d.want !== d.shown && !d.live && on(key)) { const kk = d.want; try { await src.drawFrame(idx[kk], sctx, still.width, still.height); } catch { /* keep the last one */ } if (d.live) break; d.shown = kk; compose(); } busy = false; })();
    };

    // one finger scrubs, two move and enlarge the picture, two quick taps go between the golfer and the whole picture
    const fing = new Map(), at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let g = null, moved = false, tap = null;
    const zoom = (z, m, q) => { const c = Math.min(w / W, Math.max(40, ht - a - b) / H), k = clamp(z, c, 8 * c); own2 = settle({ s: k, x: m[0] - ((g?.m?.[0] ?? m[0]) - q.x) * (k / q.s), y: m[1] - ((g?.m?.[1] ?? m[1]) - q.y) * (k / q.s) }); if (!d.live) compose(); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return; el.setPointerCapture?.(e.pointerId); fing.set(e.pointerId, at(e));
      if (fing.size === 1) { g = { x: e.clientX, T: ws.T }; moved = false; } else if (fing.size === 2) { const [p, q] = [...fing.values()]; g = { d: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q: { ...(own2 || base) } }; moved = true; }
    });
    el.addEventListener('pointermove', (e) => {
      if (!fing.has(e.pointerId)) return; fing.set(e.pointerId, at(e));
      if (g?.d && fing.size >= 2) { const [p, q] = [...fing.values()]; zoom((g.q.s * Math.hypot(p[0] - q[0], p[1] - q[1])) / g.d, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], g.q); }
      else if (g && !g.d) { const dx = e.clientX - g.x; if (!moved && Math.abs(dx) > 5) { moved = true; stop(); g.x = e.clientX; g.T = ws.T; return; } if (moved) setT(M.t[nearestIndex(M.t, clamp(g.T + (dx / (w || 300)) * (t1 - t0) * 0.5, t0, t1))]); }
    });
    const up = (e) => {
      if (!fing.delete(e.pointerId)) return; if (fing.size) return;
      if (!moved && e.type === 'pointerup') { const n = performance.now(); if (tap && n - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { tap = null; if (own2) own2 = null; else whole = !whole; fit(); if (!d.live) compose(); haptic('select'); } else tap = { t: n, x: e.clientX, y: e.clientY }; }
      g = null;
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); const m = at(e), q = own2 || base; g = { m }; zoom(q.s * Math.exp(-e.deltaY * 0.0022), m, q); g = null; }, { passive: false });

    return {
      el, d, box, request, compose, canvas: cv,
      size(nw, nh, na, nb) {
        const r = Math.min(3, density()); if (nw === w && nh === ht && na === a && nb === b && r === dpr) return; if (nw !== w || nh !== ht) own2 = null; w = nw; ht = nh; a = na; b = nb; dpr = r;
        cv.width = Math.round(w * dpr); cv.height = Math.round(ht * dpr); fit(); compose();
      },
      setT(T) { if (!d.live) request(nearestIndex(v.t, own(d, T))); },
      redraw() { if (!d.live) compose(); },
      get whole() { return whole; }, frame(v) { own2 = null; whole = v; fit(); if (!d.live) compose(); },
    };
  }

  function golfer3D() {
    const el = h('div', { class: 'st-3d' }); viewer = new Viewer3D(el, { hand: R.hand, kind, heightM: R.heightM });
    if (!viewer.failed) {
      viewer.setData(R); if (shade) ghost(...shade); else { if (ideal?.applied?.length) viewer.setIdeal(ideal); viewer.setCompare(ws.compare && ideal?.applied?.length ? ws.compare : 'you'); } viewer.setLayers(L); viewer.setStyle(st.style);
      viewer.setPreset(st.cam || (kind === 'putt' || R.master === 'fo' ? 'fo' : 'dtl'), false);
    }
    return { el, size: (w, ht, a, b) => { viewer.setPad?.(a, b); }, setT(T) { if (!viewer.failed) viewer.setFrame(playing ? along(R.fused.t, R.fused.t.map((_, i) => i), T) : nearestIndex(R.fused.t, T)); }, redraw() { if (!viewer.failed) viewer.setLayers(L); } };
  }

  function chart() {
    if (locked) {
      const el = h('div', { class: 'st-shut' }, h('span', {}, lock()), h('b', {}, 'Your kinematic sequence'), h('p', {}, 'How fast your hips, torso, arm and club turn, and the order they peak in.'), h('button', { type: 'button', class: 'st-pill st-gold', onclick: () => onUnlock?.() }, 'See it with Pro'));
      return { el, size(w, ht, a, b) { el.style.padding = `${a + 8}px 14px ${b + 8}px`; }, setT() {}, redraw() {} };
    }
    const c = seqChart(R, { onScrub: (T) => { stop(); setT(M.t[nearestIndex(M.t, T)]); } });
    return { el: c.el, size: (w, ht, a, b, corner) => c.setPad(a, b, corner ? 46 : 0), setT: c.setT, redraw() {}, svg: () => c.el.querySelector('svg'), dispose: c.dispose };
  }

  const surface = (id) => {
    if (surf[id]) return surf[id];
    const f = (surf[id] = id === '3d' ? golfer3D() : id === 'ks' ? chart() : id === 'was' ? camera(id, other.R.views[other.cam], sides(other.R.hand), other.step.at) : camera(id)), sel = h('div', { class: 'st-sel' });
    pane[id] = h('div', { class: 'st-pane', 'data-kind': f.d ? 'cam' : id, 'data-id': id }, f.el, sel); panes.append(pane[id]);
    sel.append(btn('st-pick-b', null, `Showing ${NAME[id]}. Change it`, (e) => pickKind(id, e.currentTarget), (names[id] = h('b', {}, nameOf(id))), ic('updown')));
    if (id === '3d' && !viewer.failed) {
      const name = h('b', {}), side = btn('st-pick-b', null, 'Where to look from', (e) => popMenu(e.currentTarget, SIDES.map(([k, label]) => ({ label, on: viewer.preset === k, act: () => { st.cam = k; viewer.setPreset(k); draw(); } })), { label: 'Where to look from' }), name, ic('updown'));
      // turned or zoomed by hand: a button back to where it stood, and two quick taps do the same
      const home = btn('st-pick-b st-home', 'back', 'Back to where it stood', () => { beep('tap'); haptic('select'); viewer.back(); }), draw = () => { name.textContent = SIDES.find(([k]) => k === viewer.preset)?.[1] || 'Turned'; home.hidden = !!viewer.preset; }; viewer.onPreset = draw; viewer.onOrbit = draw; draw(); sel.append(side, home);
      let tap = null; f.el.addEventListener('pointerup', (e) => { const n = performance.now(), two = tap && n - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30; tap = two ? null : { t: n, x: e.clientX, y: e.clientY }; if (two && !viewer.preset) { haptic('select'); viewer.back(); } });
    }
    return f;
  };
  const pickKind = (id, b) => popMenu(b, [...kinds.map((k) => ({ label: NAME[k], on: k === id, act: () => swap(id, k) })), ...(id === 'was' ? ['-', { label: 'Another swing', act: () => choose() }, { label: 'Stop comparing', act: () => compare(null) }] : [])], { label: 'What this part shows' });
  function swap(a, b) { if (a === b) return; const i = st.ids.indexOf(a), j = st.ids.indexOf(b); if (j >= 0) st.ids[j] = a; else st.ids.push(a); st.ids[i] = b; stop(); place(); }
  /** bring a part of the stage in, or take it away */
  function show(id, want = true) {
    if (!kinds.includes(id) || on(id) === want) return; stop();
    st.ids = st.ids.filter((k) => k !== id);
    if (want) { if (st.n < Math.min(3, kinds.length)) st.n++; st.ids.splice(st.n - 1, 0, id); } else { st.ids.push(id); if (st.n > 1) st.n--; }
    save({ n: st.n }); place();
  }

  // ---------- another swing beside this one ----------
  // Its video stands next to this one's, from the same side, and runs in step with it: the same position at the same moment, whatever the tempo of each. In 3D it stands over this one.
  /** x: what pickOther gives, or null to stop */
  function compare(x) {
    stop(); const step = x && inStep(R, x.R), cam = step && [...st.ids, ...cams].find((k) => cams.includes(k) && x.R.views[k]); if (x && !cam) { x.close?.(); say('These two were not filmed from the same side'); return; }
    const back = other ? other.back : { n: st.n, ids: st.ids.slice() }; alone(); if (!x) Object.assign(st, back);
    other = x ? { ...x, step, cam, back } : null; el.classList.toggle('pair', !!other);
    nums.setOther(other && other.R.fused ? { R: other.R, name: other.name, frame: (k) => nearestIndex(other.R.fused.t, step.at(R.fused.t[k])) } : null);
    if (other) {
      kinds.push('was'); NAME.was = `The other swing, ${other.name}`; SHORT.was = other.name; st.ids = [cam, 'was', ...st.ids.filter((k) => k !== cam)]; st.n = Math.max(2, Math.min(st.n, 3));
    }
    if (other && solid && other.R.fused?.solved && other.R.hand === R.hand) ghost(overThis(other), 'both'); else if (shade) ghost(ideal, ws.compare);
    for (const id of Object.keys(names)) names[id].textContent = nameOf(id); place();
  }
  /** the other swing off the stage and its videos let go */
  function alone() { if (!other) return; drop('was'); st.ids = st.ids.filter((k) => k !== 'was'); kinds.splice(kinds.indexOf('was'), 1); other.close?.(); other = null; }
  const drop = (id) => { pane[id]?.remove(); delete pane[id]; delete surf[id]; delete names[id]; };
  /** its 3D golfer at this swing's moments */
  const overThis = ({ R: B, step }) => { const at = R.fused.t.map((T) => along(B.fused.t, B.fused.t.map((_, i) => i), step.at(T))); return { frames: at.map((x) => bodyAt(B.fused.frames, x)), club3d: B.club3d ? at.map((x) => clubAt(B.club3d, x)) : null, ball: null, applied: [], color: LOOK.other }; };
  let shade = null; // what stands over the golfer in 3D: the fixed swing, or the other one
  const ghost = (I, mode) => { shade = [I, mode]; if (viewer && !viewer.failed) { viewer.setIdeal(I); viewer.setCompare(I ? mode || 'you' : 'you'); } };
  const choose = async () => { stop(); const x = await pickOther?.(); if (!x) return; if (!el.isConnected) return x.close?.(); compare(x); };

  // ---------- where they stand ----------
  const shape = (id) => { if (id === 'ks') return 1.7; if (id === '3d') return 0.74; const b = surf[id]?.box?.body; return b ? clamp((b[2] - b[0]) / (b[3] - b[1]), 0.5, 1.1) : 0.75; };
  function cells(ids, W, H) {
    const at = (x, y, w, h) => ({ x, y, w, h }), half = Math.floor(W / 2), opts = []; if (ids.length === 1) return [at(0, 0, W, H)];
    const good = (cs) => ids.reduce((q, id, i) => { const c = cs[i], r = shape(id), w = Math.min(c.w, c.h * r); return q + (w / Math.sqrt(r)) * (id === 'ks' ? (c.w < 260 ? 0.3 : 0.75) : 1); }, 0);
    if (ids.length === 2) { const u = Math.round(H * (ids[1] === 'ks' ? 0.6 : ids[0] === 'ks' ? 0.4 : 0.5)); opts.push([at(0, 0, half, H), at(half, 0, W - half, H)], [at(0, 0, W, u), at(0, u, W, H - u)]); } else if (H < 340) { // too low for two rows
      const ks = ids.includes('ks'), w = Math.floor(W * (ks ? 0.31 : 1 / 3)); let x = 0; return ids.map((id, i) => { const n = i === 2 ? W - x : id === 'ks' ? W - 2 * w : w, c = at(x, 0, n, H); x += n; return c; });
    } else {
      const wide = ids.includes('ks') ? ids.indexOf('ks') : 2, tall = ids.includes('3d') ? ids.indexOf('3d') : 2, u = Math.round(H * 0.58), m = Math.round(H * 0.5), A = [], B = []; let j = 0, k = 0;
      ids.forEach((_, i) => { A[i] = i === wide ? at(0, u, W, H - u) : j++ ? at(half, 0, W - half, u) : at(0, 0, half, u); B[i] = i === tall ? at(half, 0, W - half, H) : k++ ? at(0, m, half, H - m) : at(0, 0, half, m); }); opts.push(A, B);
    }
    return opts.reduce((x, y) => (good(y) > good(x) ? y : x));
  }
  const lying = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
  function place() {
    const low = lying.matches && el.clientWidth > 420; if (low !== flat) { flat = low; el.classList.toggle('flat', flat); spots.hidden = flat ? !saved().spotsFlat : saved().spots === false; }
    el.dataset.n = st.n; const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
    const ids = st.ids.slice(0, st.n), side = other && ids.find((k) => cams.includes(k) && other.R.views[k]); if (side && side !== other.cam) { other.cam = side; drop('was'); } // (the other swing from the side this one is shown from)
    for (const id of ids) surface(id);
    const cs = cells(ids, W, H);
    for (const id of Object.keys(pane)) pane[id].hidden = !ids.includes(id);
    ids.forEach((id, i) => { const c = cs[i], p = pane[id]; Object.assign(p.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px` }); p.classList.toggle('left', c.x > 0); p.classList.toggle('under', c.y > 0); p.classList.toggle('tight', c.w < 230); surf[id].size(c.w, c.h, 0, 0); });
    drawLayout(); setT(ws.T);
  }

  // ---------- the bar over the stage ----------
  const redraw = () => { save({ layers: { ...L } }); for (const id of Object.keys(surf)) surf[id].redraw(); };
  const layer = (id, name, why = null) => ({ label: name[0].toUpperCase() + name.slice(1), on: L[id] && !why, off: !!why, sub: why, act: () => { L[id] = !L[id]; if (id === 'plane' && L.plane && !on('3d') && !on('dtl') && kinds.includes('dtl')) show('dtl'); redraw(); } });
  const overlays = (e) => popMenu(e.currentTarget, [
    layer('clubPath', kind === 'swing' ? 'club path' : 'putter path'), layer('hands', 'hand path'),
    layer('sway', 'slide and sway', cams.includes('fo') ? null : 'Face-on video only'), layer('plane', 'swing plane', cams.includes('dtl') || solid ? null : 'Down-the-line video only'),
    layer('skeleton', 'skeleton on the video'), layer('lines', 'shoulder and hip lines'), layer('club', kind === 'swing' ? 'club' : 'putter'),
    ...(solid ? ['-', ...STYLES.map(([k, label]) => ({ label: `3D golfer: ${label.toLowerCase()}`, on: st.style === k, act: () => { st.style = k; save({ style: k }); if (!on('3d')) show('3d'); surface('3d'); if (!viewer.failed) viewer.setStyle(k); } }))] : [])], { label: 'What is drawn on the swing' });
  const coach = (e) => popMenu(e.currentTarget, [...fixes.map((f) => ({ label: f.title, sub: f.a ? `${posOf(f.P)} · ${f.a.label}` : posOf(f.P), act: () => (f.a ? showFix(f.a) : selectPos(f.P)) })), fixes.length ? null : { label: 'Nothing major to fix', off: true },
    ...(solid && ideal?.applied?.length ? ['-', ...[['you', 'Your swing'], ['both', 'The fix over your swing'], ['fixed', 'Only the fixed swing']].map(([m, label]) => ({ label, on: (ws.compare || 'you') === m, act: () => setCompare(m) }))] : [])], { label: 'Your fixes on the swing' });
  const posOf = (P) => { const p = posList.find((q) => q.id === P); return p ? (kind === 'swing' ? `${p.id} ${p.name}` : p.name) : ''; };
  const SAY = { you: 'Your swing as filmed', both: 'Orange is your own swing with the fix', fixed: 'Your own swing with the fix' };
  const setCompare = (m) => { ws.compare = m; if (!on('3d')) show('3d'); surface('3d'); if (shade && shade[0] !== ideal) ghost(ideal, m); else viewer.setCompare(m); drawFix(); say(SAY[m]); };
  const more = (e) => popMenu(e.currentTarget, [
    { label: 'Swing positions', on: !spots.hidden, act: () => { const v = spots.hidden; spots.hidden = !v; save(flat ? { spotsFlat: v } : { spots: v }); place(); } }, { label: 'Frames of the swing', on: !!film && !film.el.hidden, act: () => { const v = !film || film.el.hidden; showFilm(v); save({ film: v }); place(); } }, '-',
    { label: surf[cams[0]]?.whole ? 'The golfer, as large as it fits' : 'The whole picture', act: () => reframe() },
    pickOther ? '-' : null, pickOther ? (other ? { label: 'Stop comparing', act: () => compare(null) } : { label: 'Compare with another swing', sub: 'Side by side and in step', act: () => choose() }) : null,
    onFixClub ? '-' : null, onFixClub ? { label: 'Put the club right', sub: 'If the line is not on your club', act: () => { stop(); onFixClub(); } } : null], { label: 'More' });
  // the tools: a drawing over its name, along the bottom edge
  const tool = (cls, name, word, label, act) => btn(`st-t ${cls}`, name, label === word ? word : `${word}: ${label.toLowerCase()}`, act, h('span', {}, word));
  const fixB = tool('st-spark', 'spark', 'Fixes', 'Your fixes on the swing', coach), drawFix = () => fixB.classList.toggle('lit', !!ws.compare && ws.compare !== 'you');
  const allB = tool('st-all', 'nums', 'Show all', 'All the numbers', () => { const v = !el.classList.contains('all'); beep('tap'); haptic('select'); save({ all: v }); drawAll(v); });
  const drawAll = (v) => { el.classList.toggle('all', v); allB.setAttribute('aria-pressed', String(v)); allB.lastElementChild.textContent = v ? 'Show less' : 'Show all'; };
  const panes = h('div', { class: 'st-panes' }), stage = h('div', { class: 'st-stage' }, panes), ink = createInk(stage, { onOpen: (v) => { el.classList.toggle('inking', v); if (v) stop(); } });
  ink.btn.className = 'st-t st-compass'; ink.btn.append(h('span', {}, 'Draw'));
  const tools = h('div', { class: 'st-tools', role: 'toolbar', 'aria-label': 'Tools' }, tool('', 'person', 'Lines', 'What is drawn on the swing', overlays), fixB, ink.btn, allB, tool('st-more-b', 'more', 'More', 'More', more)); drawFix();
  const chip = h('p', { class: 'st-say', role: 'status' }); let sayT = 0;
  const say = (text, cls) => { chip.textContent = text; chip.classList.toggle('turn', cls === 'turn'); chip.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => chip.classList.remove('on'), 2600); };

  // the golfer as large as there is room for, or the whole picture; the 3D golfer goes back to where the camera stood
  const reframe = () => { const vids = cams.filter((k) => on(k) && surf[k]), v = vids.length ? !surf[vids[0]].whole : false; for (const k of vids) surf[k].frame(v); if (on('3d') && !viewer.failed) viewer.setPreset(viewer.preset || st.cam || 'fo'); haptic('select'); if (vids.length) say(v ? 'The whole picture' : 'The golfer, as large as it fits'); };

  // ---------- the timeline, the transport and the layout ----------
  const pct = (T) => ((T - t0) / (t1 - t0 || 1)) * 100, clock = h('span', { class: 'st-clock' }, '0.000'), fill = h('i', { class: 'fill' }), thumb = h('i', { class: 'thumb' });
  const range = h('input', { type: 'range', min: t0, max: t1, step: 'any', value: ws.T, 'aria-label': 'Time in the swing' }), track = h('div', { class: 'st-track' }, h('i', { class: 'rail' }), fill, marks.map((p) => h('i', { class: 'mk' + (KEYS.includes(p.id) ? ' key' : ''), style: { left: `${pct(p.t)}%` } }, KEYS.includes(p.id) ? h('em', {}, p.short) : null)), thumb, range);
  // the names over the marks stand apart where two moments are close (the top and the impact of a putt)
  const spread = () => {
    const em = [...track.querySelectorAll('.mk em')].filter((e) => e.offsetWidth), W = track.clientWidth; if (em.length < 2 || !W) return;
    const w = em.map((e) => e.offsetWidth / 2), c0 = em.map((e) => (parseFloat(e.parentNode.style.left) / 100) * W), c = c0.slice();
    for (let n = 0; n < 12; n++) for (let i = 1; i < c.length; i++) { const over = c[i - 1] + w[i - 1] + 5 - (c[i] - w[i]); if (over > 0.5) { c[i - 1] -= over / 2; c[i] += over / 2; } }
    em.forEach((e, i) => { e.style.marginLeft = `${(c[i] - c0[i]).toFixed(1)}px`; });
  };
  new ResizeObserver(spread).observe(track);
  // the thumb is drawn to a position when it comes near one: those are the frames the tour ranges are for
  let near = null;
  range.addEventListener('input', () => {
    stop(); const T = +range.value, reach = (7 / (track.clientWidth || 300)) * (t1 - t0), p = marks.reduce((a, q) => (Math.abs(q.t - T) < Math.abs((a?.t ?? Infinity) - T) ? q : a), null), hit = p && Math.abs(p.t - T) < reach ? p : null;
    if (hit && hit.id !== near) haptic('select'); near = hit?.id || null; setT(hit ? hit.t : M.t[nearestIndex(M.t, T)]);
  });
  const spots = h('div', { class: 'st-spots', role: 'group', 'aria-label': kind === 'swing' ? 'Swing positions' : 'Stroke phases' }, marks.map((p) => h('button', { type: 'button', 'data-p': p.id, 'aria-label': kind === 'swing' ? `${p.id}, ${p.name}` : p.name, title: p.name, onclick: () => { beep('tap'); haptic('select'); selectPos(p.id); } }, p.short)));
  spots.hidden = was.spots === false; const strip = h('div', { class: 'st-strip' });
  const showFilm = (v) => { if (v && !film) { film = createFilm({ v: M, t0, t1, idle: () => !playing && performance.now() - lastAsk > 260, onGrab: () => stop(), onScrub: (T) => setT(M.t[nearestIndex(M.t, T)]) }); strip.append(film.el); film.setT(ws.T); } film?.show(v); };
  const speedB = h('button', { type: 'button', class: 'st-speed', 'aria-label': 'Playing speed', onclick: () => { const i = SPEEDS.findIndex(([v]) => v === ws.speed); ws.speed = SPEEDS[(i + 1) % SPEEDS.length][0]; save({ speed: ws.speed }); drawSpeed(); beep('tap'); haptic('select'); if (playing) { stop(); start(); } } });
  const loopB = btn('st-tog', 'loop', 'Play again and again', () => { ws.loop = !ws.loop; save({ loop: ws.loop }); drawSpeed(); beep('tap'); haptic('select'); });
  const drawSpeed = () => { speedB.textContent = SPEEDS.find(([v]) => v === ws.speed)[1]; loopB.setAttribute('aria-pressed', String(ws.loop)); };
  const playB = btn('st-play', 'play', 'Play', () => (playing ? stop() : start())), prevB = btn('', 'prev', 'Previous frame', () => {}), nextB = btn('', 'next', 'Next frame', () => {});
  const step = (n) => { stop(); setT(M.t[clamp(nearestIndex(M.t, ws.T) + n, 0, M.t.length - 1)]); };
  for (const [b, n] of [[prevB, -1], [nextB, 1]]) { // a press steps one frame, holding runs through them
    let t = 0; const end = () => { clearTimeout(t); t = 0; };
    b.addEventListener('pointerdown', (e) => { if (e.button) return; step(n); haptic('select'); const go = () => { step(n); t = setTimeout(go, 70); }; t = setTimeout(go, 380); }); for (const q of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(q, end); b.addEventListener('click', (e) => { if (!e.detail) step(n); });
  }
  const layB = h('button', { type: 'button', class: 'st-ib st-lay', onclick: (e) => popMenu(e.currentTarget, [[1, 'one', 'One'], [2, 'two', 'Two'], [3, 'three', 'Three']].filter(([n]) => n <= kinds.length).map(([n, i, label]) => ({ label, icon: ic(i), on: st.n === n, act: () => { stop(); st.n = n; save({ n }); place(); } })), { label: 'Layout' }), 'aria-label': 'Layout', title: 'Layout' }, ic('two')), drawLayout = () => { if (layB.dataset.n === `${st.n}`) return; layB.dataset.n = st.n; layB.lastElementChild.replaceWith(ic(['one', 'two', 'three'][st.n - 1])); };
  const ctl = h('div', { class: 'st-ctl' }, h('div', { class: 'st-time' }, strip, spots, h('div', { class: 'st-line' }, clock, track)), h('div', { class: 'st-row' }, h('div', { class: 'st-pace' }, speedB, loopB), h('div', { class: 'st-go' }, prevB, playB, nextB), layB));

  stage.append(ink.canvas, chip);
  const nums = createNumbers({ R, clubName, heightCm: Math.round((R.heightM || 0) * 100), go: (k) => { stop(); setT(R.fused.t[k]); }, free: locked ? (kind === 'putt' ? ['headSway', 'shTilt'] : ['pelvisTurn', 'pelvisSway']) : null, onLocked: () => onUnlock?.() });
  const el = h('section', { class: 'st', 'aria-label': kind === 'swing' ? 'Your swing' : 'Your stroke' }, stage, ctl, nums.ok ? nums.el : null, tools, ink.rail);
  allB.hidden = !nums.ok; drawAll(!!was.all);

  // ---------- the clock ----------
  let atPos;
  function setT(T) {
    ws.T = clamp(T, t0, t1); const x = pct(ws.T); fill.style.width = thumb.style.left = `${x}%`; range.value = ws.T; clock.textContent = (ws.T - t0).toFixed(3);
    for (const id of Object.keys(surf)) if (on(id)) surf[id].setT(ws.T);
    if (R.fused) { kF = nearestIndex(R.fused.t, ws.T); nums.setFrame(kF); } film?.setT(ws.T);
    const hit = marks.find((p) => Math.abs(p.t - ws.T) < 0.004)?.id || '', last = marks.filter((p) => p.t <= ws.T + 0.004).pop()?.id || '', now = `${hit}|${last}`;
    if (now !== atPos) { atPos = now; for (const b of spots.children) { b.setAttribute('aria-pressed', String(b.dataset.p === hit)); b.classList.toggle('at', b.dataset.p === last); } if (hit) onPos?.(hit); }
  }
  function selectPos(id) { const p = marks.find((q) => q.id === id); if (!p) return; stop(); setT(p.t); }

  // The videos play themselves, so they run smoothly at any speed, and the clock follows the first of them; the overlays, the
  // figure, the chart and the numbers follow the clock. Where a browser cannot say which frame it shows, every frame is sought.
  let runs = [], raf = 0, last = 0;
  function follow(d, my) {
    const src = d.v.vs.src, vid = src.video; if (typeof vid.requestVideoFrameCallback !== 'function' || !src.times?.length) return false;
    d.live = true; const run = { d, T: null, at: 0, born: performance.now(), end: null }; runs.push(run);
    run.pace = () => { const e = 0.03, slope = (d.toFile(Math.min(t1, ws.T + e)) - d.toFile(Math.max(t0, ws.T - e))) / (Math.min(t1, ws.T + e) - Math.max(t0, ws.T - e) || 1); return clamp(ws.speed * (slope > 0 ? slope : 1), 0.0625, 8); };
    run.seek = (T) => { run.T = null; run.born = performance.now(); vid.currentTime = d.toFile(T) + src.dt * 0.35; };
    run.stop = () => { if (run.over) return; run.over = true; runs = runs.filter((r) => r !== run); try { vid.pause(); vid.cancelVideoFrameCallback(run.cb); } catch { /* already gone */ } d.live = false; d.shown = d.shown < 0 ? d.shown : -2; run.end?.(); };
    src.exclusive(() => new Promise((done) => {
      if (run.over || my !== turn) return done(); run.end = done;
      const frame = (now, md) => { if (run.over) return; run.T = d.toClock(md.mediaTime); run.at = performance.now(); d.shown = d.want = nearestIndex(d.v.t, own(d, run.T)); surf[d.key].compose(vid); run.cb = vid.requestVideoFrameCallback(frame); };
      run.seek(ws.T); vid.playbackRate = run.rate = run.pace(); run.cb = vid.requestVideoFrameCallback(frame); Promise.resolve(vid.play()).catch(() => run.stop());
    }));
    return true;
  }
  function tick(now) {
    if (!playing) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; let T = ws.T; const lead = runs[0];
    for (const r of runs.slice()) if (r.T == null && performance.now() - r.born > 1500) r.stop(); // no frames came: it is sought instead
    if (lead && lead.T == null) { raf = requestAnimationFrame(tick); return; } // the picture is on its way
    T += dt * ws.speed;
    if (lead?.T != null) { const seen = lead.T + Math.min(0.12, (performance.now() - lead.at) / 1000) * ws.speed, e = seen - T; T += Math.abs(e) > 0.2 ? e : e * 0.2; T = Math.max(T, ws.T); }
    for (const r of runs) if (r !== lead && r.T != null) { const e = T - (r.T + ((performance.now() - r.at) / 1000) * ws.speed), want = r.pace() * (1 + clamp(e * 3, -0.4, 0.4)); if (Math.abs(want / r.rate - 1) > 0.08) r.d.v.vs.src.video.playbackRate = r.rate = clamp(want, 0.0625, 8); }
    if (T >= t1 - 1e-4) { if (!ws.loop) { setT(t1); stop(); return; } setT(t0); for (const r of runs) { r.seek(t0); const v = r.d.v.vs.src.video; if (v.paused) Promise.resolve(v.play()).catch(() => r.stop()); } } else setT(T);
    raf = requestAnimationFrame(tick);
  }
  function start() {
    if (playing) return; if (ws.T >= t1 - 0.02) setT(t0); playing = true; const my = ++turn; playB.replaceChildren(ic('pause')); playB.setAttribute('aria-label', 'Pause');
    for (const id of st.ids.slice(0, st.n)) if (surf[id]?.d) follow(surf[id].d, my);
    last = performance.now(); raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (!playing) return; playing = false; turn++; cancelAnimationFrame(raf); for (const r of runs.slice()) r.stop(); playB.replaceChildren(ic('play')); playB.setAttribute('aria-label', 'Play'); setT(M.t[nearestIndex(M.t, ws.T)]);
  }

  /** a fix from the lesson: the fixed swing over the golfer's own, from the side that shows it, at its position */
  function showFix(a) { if (!on('3d')) show('3d'); setCompare('both'); st.cam = a.cam; viewer.setPreset(a.cam); selectPos(a.at); say(a.label); }

  // ---------- only the swing ----------
  // a tap on a picture takes away everything but the timeline and the transport, another brings it back; two quick taps are the
  // picture's own (the golfer or the whole of it)
  function clean(v) { if (bare === v) return; bare = v; el.classList.toggle('bare', v); onClean?.(v); if (!v) chip.classList.remove('on'); if (v && !saved().bare) { save({ bare: 1 }); say('Tap the picture again for the rest'); } }
  let tapAt = null, tapT = 0;
  panes.addEventListener('pointerdown', (e) => { tapAt = tapAt && tapAt.id !== e.pointerId ? null : e.button || e.target.closest('button, .st-ks, .st-shut') ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
  panes.addEventListener('pointerup', (e) => {
    const p = tapAt; tapAt = null; if (!p || p.id !== e.pointerId || performance.now() - p.t > 280 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return;
    if (tapT) { clearTimeout(tapT); tapT = 0; return; } tapT = setTimeout(() => { tapT = 0; if (el.isConnected && !ink.isOpen()) { haptic('select'); clean(!bare); } }, 330);
  }, true);

  // ---------- a picture to share ----------
  async function share() {
    stop(); closeMenu(); const W = stage.clientWidth, H = stage.clientHeight, foot = nums.ok ? 104 : 38, k = 3, cv = document.createElement('canvas'), g = cv.getContext('2d'), r0 = stage.getBoundingClientRect(); cv.width = W * k; cv.height = (H + foot) * k; g.scale(k, k); g.fillStyle = '#050506'; g.fillRect(0, 0, W, H + foot);
    for (const id of st.ids.slice(0, st.n)) {
      const r = pane[id].getBoundingClientRect(), x = r.left - r0.left, y = r.top - r0.top; g.save(); g.beginPath(); g.rect(x, y, r.width, r.height); g.clip();
      try {
        if (id === '3d') g.drawImage(viewer.snapshot(), x, y, r.width, r.height); else if (surf[id].canvas) g.drawImage(surf[id].canvas, x, y, r.width, r.height);
        else if (surf[id].svg) { const v = surf[id].svg(), q = v.getBoundingClientRect(), c = v.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', q.width * k); c.setAttribute('height', q.height * k); c.setAttribute('font-family', 'system-ui, sans-serif'); const im = new Image(); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(c))}`; await im.decode(); g.drawImage(im, q.left - r0.left, q.top - r0.top, q.width, q.height); }
      } catch { /* the rest still makes a picture */ }
      if (other && surf[id].d) { g.font = `650 12px ${getComputedStyle(el).fontFamily}`; const t = nameOf(id), w = g.measureText(t).width, m = id === 'was' ? 14 : 0; g.fillStyle = 'rgba(20, 20, 22, 0.72)'; g.beginPath(); g.roundRect(x + 8, y + 8, w + 20 + m, 26, 13); g.fill(); if (m) { g.fillStyle = LOOK.other; g.beginPath(); g.arc(x + 21, y + 21, 4, 0, 7); g.fill(); } g.fillStyle = '#EDEDEF'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, x + 18 + m, y + 21.5); }
      g.restore();
    }
    g.save(); ink.paint(g, 1); g.restore(); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const tiles = nums.ok ? nums.read() : [], per = Math.max(1, Math.floor(W / 92)), few = tiles.slice(0, per), F = getComputedStyle(el).fontFamily, C = { 0: '#3DD968', 1: '#FF9F2E', 2: '#FF4D4D' };
    few.forEach((q, i) => { const x = (W * (i + 0.5)) / few.length; g.fillStyle = '#EDEDEF'; g.font = `600 9.5px ${F}`; g.fillText(q.name.toUpperCase(), x, H + 22); g.fillStyle = C[q.level] || '#EDEDEF'; g.font = `700 19px ${F}`; g.fillText(q.value, x, H + 45); g.fillStyle = q.other ? LOOK.other : '#A1A1A6'; g.font = q.other ? `650 11px ${F}` : `500 9px ${F}`; g.fillText(q.other || q.word.toUpperCase(), x, H + 60); });
    // signed with the wordmark, and on the right what it shows: the position, the club
    const base = H + foot - 13, near = marks.reduce((a, m) => (Math.abs(m.t - ws.T) < Math.abs((a?.t ?? Infinity) - ws.T) ? m : a), null), at = near && Math.abs(near.t - ws.T) < 0.02 ? (kind === 'swing' ? `${near.id} ${near.name}` : near.name) : '';
    g.textAlign = 'left'; g.fillStyle = '#FAFAFA'; g.font = `640 18px "Bricolage Grotesque", ${F}`; g.letterSpacing = '-0.9px'; g.fillText('Low', 14, base); const lw = g.measureText('Low').width;
    g.fillStyle = '#EF6B3E'; g.font = 'italic 400 18px Fraunces, Georgia, serif'; g.letterSpacing = '-0.3px'; g.fillText('point', 14 + lw, base); g.letterSpacing = '0px';
    g.textAlign = 'right'; g.fillStyle = '#A9A9B1'; g.font = `550 11.5px ${F}`; g.fillText([at, clubName].filter(Boolean).join(' · '), W - 14, base - 1);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92)); if (!blob) return; const f = new File([blob], 'lowpoint-swing.jpg', { type: 'image/jpeg' });
    try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); say('Picture saved');
  }

  const onKey = (e) => {
    if (!el.isConnected || !el.offsetParent || document.querySelector('.scrim:not(.out), .st-menu-back:not(.out)') || e.target.closest?.('input:not([type="range"]), select, textarea, [contenteditable]')) return;
    if (e.key === ' ') { if (e.target.closest?.('button')) return; e.preventDefault(); playing ? stop() : start(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(e.shiftKey ? -10 : -1); } else if (e.key === 'ArrowRight') { e.preventDefault(); step(e.shiftKey ? 10 : 1); } else if (e.key === 'Escape' && bare) { e.preventDefault(); clean(false); }
  };
  document.addEventListener('keydown', onKey);
  let q = 0; const ro = new ResizeObserver(() => { cancelAnimationFrame(q); q = requestAnimationFrame(place); }); ro.observe(stage);
  lying.addEventListener('change', place);
  drawSpeed(); if (was.film) showFilm(true);
  // it is widest with the phone on its side, which is worth saying the first few times
  if (window.innerHeight > window.innerWidth * 1.3 && window.innerWidth < 600) { const n = was.turned || 0; if (n < 2) { save({ turned: n + 1 }); setTimeout(() => { if (el.offsetParent) say('Turn the phone for the wide view', 'turn'); }, 1200); } }
  return {
    el, setT, selectPos, showFix, share, clean, stop, place, compare,
    dispose() { stop(); if (other) { const { back } = other; alone(); Object.assign(st, back); } closeMenu(); clearTimeout(sayT); clearTimeout(tapT); document.removeEventListener('keydown', onKey); lying.removeEventListener('change', place); ro.disconnect(); ink.dispose(); film?.dispose(); surf.ks?.dispose?.(); viewer?.dispose(); clear(el); },
  };
}
