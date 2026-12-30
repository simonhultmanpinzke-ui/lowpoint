// The swing of a lesson: the golfer's video, the 3D golfer and the sequence chart side by side, one to three of them at a time and all on one
// clock. Under them the row of positions, a film strip and a wheel that goes frame by frame, as in self analysis (src/ui/self/), then the numbers
// at the frame shown and the tools. With the phone on its side, or on a wide screen, the numbers and the tools stand down the right. It is a section
// of its own that takes the whole screen; a tap on the picture leaves only the way through the swing.
import { h, s, clear } from './dom.js';
import { Viewer3D } from './viewer3d.js';
import { drawOverlay, startIndex, swingBox } from './overlay.js';
import { createNumbers } from './numbers.js';
import { seqChart } from './seqchart.js';
import { createStrip } from './self/strip.js';
import { createWheel } from './self/wheel.js';
import { createPanels, tile, choice } from './self/panel.js';
import { fig, P_, man, dots } from './self/man.js';
import { createRail } from './lesson/rail.js';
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
  person: ['M12 2.6a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z', 'M4.8 9.2c4.7 1 9.7 1 14.4 0M9.9 10v4.4L8.4 21.2M14.1 10v4.4l1.5 6.8M9.9 14.4h4.2'],
  spark: ['M10 3.8c.7 4.3 2.3 5.9 6.6 6.6-4.3.7-5.9 2.3-6.6 6.6-.7-4.3-2.3-5.9-6.6-6.6 4.3-.7 5.9-2.3 6.6-6.6z', 'M18 15c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z'],
  more: ['M5.5 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM12 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM18.5 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z'],
  updown: ['M8 9.6L12 5.6l4 4M8 14.4l4 4 4-4'],
  back: ['M9.2 5.2L5 9.4l4.2 4.2M5.4 9.4h8.4a5 5 0 0 1 0 10H9.4'],
  pen: ['M4.500 19.500l1-4L16.800 4.200a1.700 1.700 0 0 1 2.400 0l.6.6a1.700 1.700 0 0 1 0 2.400L8.500 18.500z', 'M14.800 6.200l3 3'], beside: ['M4.500 6h6.500v12H4.500z', 'M13 6h6.500v12H13z'],
  one: ['M4 5h16v14H4z'], two: ['M4 5h16v14H4zM12 5v14'], three: ['M4 5h16v14H4zM12 5v14M4 12h8'],
};
const FILLED = /^(spark|more)$/;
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
 *   counts(id): [in the tour range, just outside, outside] at a position, onDraw(view, t in its file): on to self analysis with this picture,
 *   pickOther(): lets the golfer choose another of their swings ({ R, name, mine: what this one is called beside it, close } or null) }
 * @returns { el, setT, selectPos, showFix, share, clean, stop, place, compare(other), dispose }
 */
export function createStudio(o) {
  const { R, ws, posList, ideal, fixes = [], clubName = '', locked = false, onUnlock, onFixClub = null, onPos, onClean, onDraw = null, counts = () => [0, 0, 0], pickOther = null } = o, kind = R.kind;
  const M = R.views[R.master], t0 = M.t[0], t1 = M.t[M.t.length - 1], cams = ['fo', 'dtl', 'oh'].filter((k) => R.views[k]);
  const solid = !!R.fused && (!!R.fused.solved || R.fused.mode === 'two-view'), seq = !!R.sequence?.t?.length, kinds = [...cams, ...(solid ? ['3d'] : []), ...(seq ? ['ks'] : [])];
  const NAME = { '3d': '3D golfer', ks: 'Kinematic sequence' }, SHORT = { '3d': '3D', ks: 'KS' }; cams.forEach((k) => { NAME[k] = VIEW_NAMES[k]; SHORT[k] = VIEW_NAMES[k]; });
  const was = saved(), L = (ws.layers = { skeleton: true, lines: true, club: true, hands: false, clubPath: true, plane: false, sway: false, ...(was.layers || {}), ...(ws.layers || {}) });
  const order = [cams[0], ...(solid ? ['3d'] : []), ...(seq ? ['ks'] : []), ...kinds].filter((k, i, a) => k && a.indexOf(k) === i); // the third part is the sequence chart
  const st = ws.studio || (ws.studio = { n: clamp(was.n || 2, 1, Math.min(3, kinds.length)), ids: order.slice(), style: was.style || 'body', cam: null });
  if (!isNum(ws.T)) ws.T = t0; if (!SPEEDS.some(([v]) => v === ws.speed)) ws.speed = was.speed || 0.25; if (ws.loop === undefined) ws.loop = was.loop !== false; if (ws.part && !(ws.part[0] >= t0 - 0.01 && ws.part[1] <= t1 + 0.01)) ws.part = null;
  const most = () => Math.min(kinds.length, window.innerWidth < 480 && window.innerHeight < 640 ? 2 : 3), on = (id) => st.ids.slice(0, st.n).includes(id), marks = posList.filter((p) => isNum(p.t));
  const SIDES = [['fo', 'Face on'], ['dtl', 'Down the line'], ['tgt', 'From the target'], ['back', 'From behind you'], ['top', 'From above']], STYLES = [['body', 'Figure'], ['skeleton', 'Skeleton'], ['xray', 'See-through']];
  let playing = false, turn = 0, kF = 0, viewer = null, flat = null, bare = false, other = null; // other: the swing beside this one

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
      const q = own2 || base; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#12110F'; ctx.fillRect(0, 0, cv.width, cv.height); if (d.shown < 0) return;
      // room above or beside the picture is filled with the picture itself, very soft and dark, so the pane is never half empty
      if (H * q.s < ht - 8 || W * q.s < w - 8) {
        try {
          sg.drawImage(img, 0, 0, soft.width, soft.height); const c = Math.max(w / W, ht / H) * 1.08; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(soft, (w - W * c) / 2, (ht - H * c) / 2, W * c, H * c);
          ctx.fillStyle = 'rgba(18, 17, 15, 0.74)'; ctx.fillRect(0, 0, w, ht);
        } catch { /* not ready */ }
      }
      ctx.setTransform(dpr * q.s, 0, 0, dpr * q.s, dpr * q.x, dpr * q.y); try { ctx.drawImage(img, 0, 0, W, H); } catch { /* not ready */ }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawOverlay(d, d.shown, { layers: L, S, kind, shownW: W * q.s }); ctx.restore(); // nothing is drawn past the edge of the picture
    };
    const request = (k) => {
      d.want = k; if (busy || d.live || !on(key) || k < 0) return; busy = true;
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
    if (want) { if (st.n < most()) st.n++; st.ids.splice(st.n - 1, 0, id); } else { st.ids.push(id); if (st.n > 1) st.n--; }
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
    const low = lying.matches && el.clientWidth > 420, wide = !lying.matches && el.clientWidth >= 900, now = `${low}${wide}`; if (now !== flat) { flat = now; el.classList.toggle('flat', low || wide); el.classList.toggle('wide', wide); }
    const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
    st.n = Math.min(st.n, most()); const ids = st.ids.slice(0, st.n), side = other && ids.find((k) => cams.includes(k) && other.R.views[k]); if (side && side !== other.cam) { other.cam = side; drop('was'); } // (the other swing from the side this one is shown from)
    for (const id of ids) surface(id);
    const cs = cells(ids, W, H);
    for (const id of Object.keys(pane)) pane[id].hidden = !ids.includes(id);
    ids.forEach((id, i) => { const c = cs[i], p = pane[id]; Object.assign(p.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px` }); p.classList.toggle('left', c.x > 0); p.classList.toggle('under', c.y > 0); p.classList.toggle('tight', c.w < 230); surf[id].size(c.w, c.h, 0, 0, kinds.length > 1 && c.x + c.w > W - 2 && c.y + c.h > H - 2); });
    drawLayout(); setT(ws.T); if (!filmed) { filmed = true; setTimeout(() => { if (el.isConnected && M.vs.src?.file) strip.load(M.vs.src.file, (u) => M.tr.idx[nearestIndex(M.t, t0 + u * (t1 - t0))]); }, 700); }
  }

  // ---------- the bar over the stage ----------
  const redraw = () => { save({ layers: { ...L } }); for (const id of Object.keys(surf)) surf[id].redraw(); };
  const layer = (id) => (v) => { L[id] = v; if (id === 'plane' && v && !on('3d') && !on('dtl') && kinds.includes('dtl')) show('dtl'); redraw(); };
  const lines = () => {
    const club = kind === 'swing' ? 'Club' : 'Putter', fo = cams.includes('fo'), side = cams.includes('dtl') || solid, T = (name, art, id, note) => tile(name, art, L[id] && !note, layer(id), { off: !!note, note });
    return [h('div', { class: 'sf-opts' },
      T('Body', fig(man(1), dots()), 'skeleton'), T('Tilts', fig(man(), P_('M15.500 16.500l12.500-3.500M11 26.500l13-2.500', { class: 'hot v' })), 'lines'), T(club, fig(man(), P_('M27 24l9 14', { class: 'hot' })), 'club'),
      T(`${club} path`, fig(man(), P_('M31 38C46 24 38 3 18 4', { class: 'hot b' })), 'clubPath'), T('Hand path', fig(man(), P_('M26.500 24C38 22 39 10 31 5', { class: 'hot' })), 'hands'),
      T('Slide', fig(man(), P_('M17.500 4v36M27.500 4v36', { class: 'hot v', 'stroke-dasharray': '3 4' })), 'sway', fo ? null : 'Face on only'), T('Plane', fig(man(), P_('M8 41L40 6', { class: 'hot b' })), 'plane', side ? null : 'Down the line only')),
    solid ? h('p', { class: 'st-lab' }, 'The 3D golfer') : null,
    solid ? choice(STYLES, st.style, (k) => { st.style = k; save({ style: k }); if (!on('3d')) show('3d'); surface('3d'); if (!viewer.failed) viewer.setStyle(k); }, 'How the 3D golfer looks') : null].filter(Boolean);
  };
  const coach = (e) => popMenu(e.currentTarget, [...fixes.map((f) => ({ label: f.title, sub: f.a ? `${posOf(f.P)} · ${f.a.label}` : posOf(f.P), act: () => (f.a ? showFix(f.a) : selectPos(f.P)) })), fixes.length ? null : { label: 'Nothing major to fix', off: true },
    ...(solid && ideal?.applied?.length ? ['-', ...[['you', 'Your swing'], ['both', 'The fix over your swing'], ['fixed', 'Only the fixed swing']].map(([m, label]) => ({ label, on: (ws.compare || 'you') === m, act: () => setCompare(m) }))] : [])], { label: 'Your fixes on the swing' });
  const posOf = (P) => { const p = posList.find((q) => q.id === P); return p ? (kind === 'swing' ? `${p.id} ${p.name}` : p.name) : ''; };
  const SAY = { you: 'Your swing as filmed', both: 'Orange is your own swing with the fix', fixed: 'Your own swing with the fix' };
  const setCompare = (m) => { ws.compare = m; if (!on('3d')) show('3d'); surface('3d'); if (shade && shade[0] !== ideal) ghost(ideal, m); else viewer.setCompare(m); drawFix(); say(SAY[m]); };
  const more = (e) => popMenu(e.currentTarget, [
    { label: 'Play again and again', on: ws.loop, act: () => { ws.loop = !ws.loop; save({ loop: ws.loop }); } }, { label: 'The whole picture', on: !!surf[cams.find((k) => on(k)) || cams[0]]?.whole, act: () => reframe() },
    onFixClub ? '-' : null, onFixClub ? { label: 'Put the club right', sub: 'If the line is not on your club', act: () => { stop(); onFixClub(); } } : null], { label: 'More' });
  const beside = (e) => (other ? popMenu(e.currentTarget, [{ label: 'Another swing', act: () => choose() }, { label: 'Stop comparing', act: () => compare(null) }], { label: 'The swing beside this one' }) : (beep('tap'), haptic('select'), choose()));
  // on to self analysis with the picture that is on the stage, at this moment
  const draw = () => { const k = st.ids.slice(0, st.n).find((id) => cams.includes(id)) || R.master, d = surf[k]?.d; stop(); beep('open'); haptic('light'); onDraw(k, d ? d.toFile(ws.T) : null); };
  // the tools: a drawing over its name, along the bottom edge
  const tool = (cls, name, word, label, act) => btn(`st-t ${cls}`, name, label === word ? word : `${word}: ${label.toLowerCase()}`, act, h('span', {}, word));
  const fixB = tool('st-spark', 'spark', 'Fixes', 'Your fixes on the swing', coach), drawFix = () => fixB.classList.toggle('lit', !!ws.compare && ws.compare !== 'you');
  const panes = h('div', { class: 'st-panes' }), stage = h('div', { class: 'st-stage' }, panes);
  const linesB = tool('', 'person', 'Lines', 'What is drawn on the swing', () => panels.toggle('lines', linesB, lines)), vsB = pickOther ? tool('', 'beside', 'Compare', 'With another swing', beside) : null;
  const tools = h('div', { class: 'st-tools', role: 'toolbar', 'aria-label': 'Tools' }, linesB, fixB, onDraw ? tool('', 'pen', 'Draw', 'In self analysis', draw) : null, vsB, tool('', 'more', 'More', 'More', more)); drawFix();
  const chip = h('p', { class: 'st-say', role: 'status' }); let sayT = 0;
  const say = (text, cls) => { chip.textContent = text; chip.classList.toggle('turn', cls === 'turn'); chip.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => chip.classList.remove('on'), 2600); };

  // the golfer as large as there is room for, or the whole picture; the 3D golfer goes back to where the camera stood
  const reframe = () => { const vids = cams.filter((k) => on(k) && surf[k]), v = vids.length ? !surf[vids[0]].whole : false; for (const k of vids) surf[k].frame(v); if (on('3d') && !viewer.failed) viewer.setPreset(viewer.preset || st.cam || 'fo'); haptic('select'); if (vids.length) say(v ? 'The whole picture' : 'The golfer, as large as it fits'); };

  // ---------- the way through the swing: the positions, the film and the wheel ----------
  const at = () => nearestIndex(M.t, ws.T), ts = marks.map((p) => p.t), xs = marks.map((_, i) => i), BUTTER = '#F3EBB2'; let byRail = false, filmed = false;
  const rail = marks.length ? createRail({ stops: marks.map((p) => ({ ...p, n: counts(p.id) })), label: kind === 'swing' ? 'Swing positions' : 'Stroke phases', say: (i) => marks[i].name, onMove: (x, byHand) => { if (!byHand) return; stop(); byRail = true; setT(along(xs, ts, x)); byRail = false; } }) : null;
  const strip = createStrip({ quiet: true, duration: () => t1 - t0, time: () => ws.T - t0, seek: (t) => { if (t == null) return; stop(); const T = t0 + t; setT(marks.find((p) => Math.abs(p.t - T) < 1e-3)?.t ?? M.t[nearestIndex(M.t, T)]); }, onPart: (a, b) => { ws.part = a <= 1e-6 && b >= t1 - t0 - 1e-6 ? null : [t0 + a, t0 + b]; } });
  strip.flags(marks.map((p) => ({ id: p.id, name: p.short, t: p.t - t0, color: BUTTER }))); if (ws.part) strip.setPart(...ws.part.map((T) => (T - t0) / (t1 - t0)));
  const ribs = new Map(marks.map((p) => [nearestIndex(M.t, p.t), p])), toFrame = (i) => setT(ribs.get(i)?.t ?? M.t[i]);
  const wheel = createWheel({ count: () => M.t.length, at, to: toFrame, start: () => stop(), mark: (i) => (ribs.has(i) ? BUTTER : null), label: 'Turn to go through the swing, frame by frame' });
  const speedB = h('button', { type: 'button', class: 'sf-speed num', onclick: () => { const i = SPEEDS.findIndex(([v]) => v === ws.speed); ws.speed = SPEEDS[(i + 1) % SPEEDS.length][0]; save({ speed: ws.speed }); drawSpeed(true); beep('tick'); haptic('select'); if (playing) { stop(); start(); } } });
  const drawSpeed = (roll) => { const i = SPEEDS.findIndex(([v]) => v === ws.speed); speedB.style.setProperty('--turn', i); speedB.setAttribute('aria-label', `Speed: ${['normal', 'half', 'a quarter', 'an eighth'][i]}`); speedB.replaceChildren(h('span', { class: roll ? 'in' : '' }, SPEEDS[i][1])); };
  const playB = h('button', { type: 'button', class: 'sf-play', 'aria-label': 'Play', onclick: () => { haptic('light'); if (playing) stop(); else start(); } }, h('span', { class: 'sf-pp', 'aria-hidden': 'true' }, h('i'), h('i')));
  const step = (n) => { stop(); toFrame(clamp(at() + n, 0, M.t.length - 1)); };
  const layB = h('button', { type: 'button', class: 'st-lay', onclick: (e) => popMenu(e.currentTarget, [[1, 'one', 'One'], [2, 'two', 'Two'], [3, 'three', 'Three']].filter(([n]) => n <= most()).map(([n, i, label]) => ({ label, icon: ic(i), on: st.n === n, act: () => { stop(); st.n = n; save({ n }); place(); } })), { label: 'Layout' }), 'aria-label': 'Layout', title: 'Layout' }, ic('two')), drawLayout = () => { layB.hidden = kinds.length < 2; if (layB.dataset.n === `${st.n}`) return; layB.dataset.n = st.n; layB.lastElementChild.replaceWith(ic(['one', 'two', 'three'][st.n - 1])); };
  const ctl = h('div', { class: 'st-ctl' }, rail?.el, strip.el, h('div', { class: 'st-drive' }, playB, wheel.el, speedB));

  stage.append(layB, chip);
  const nums = createNumbers({ R, clubName, heightCm: Math.round((R.heightM || 0) * 100), go: (k) => { stop(); setT(R.fused.t[k]); }, free: locked ? (kind === 'putt' ? ['headSway', 'shTilt'] : ['pelvisTurn', 'pelvisSway']) : null, onLocked: () => onUnlock?.() });
  // four numbers and the next ones a swipe away; the grip over them opens all of them
  const grip = h('button', { type: 'button', class: 'st-grip', 'aria-label': 'All the numbers' }, h('i', { 'aria-hidden': 'true' })), box = h('div', { class: 'st-box' }, grip, nums.el);
  const el = h('section', { class: 'st', 'aria-label': kind === 'swing' ? 'Your swing' : 'Your stroke' }, stage, ctl, nums.ok ? box : null, tools), panels = createPanels(el);
  const drawAll = (v) => { el.classList.toggle('all', v); grip.setAttribute('aria-expanded', String(v)); }, all = (v) => { if (v === el.classList.contains('all')) return; beep(v ? 'open' : 'tap'); haptic('select'); save({ all: v }); if (v) nums.el.scrollLeft = 0; else nums.el.scrollTop = 0; drawAll(v); }; drawAll(!!was.all);
  { let y = null, did = false; grip.addEventListener('pointerdown', (e) => { y = e.clientY; did = false; try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ } }); grip.addEventListener('pointermove', (e) => { if (y == null || did) return; const d = e.clientY - y; if (Math.abs(d) > 16) { did = true; all(d < 0); } }); for (const q of ['pointerup', 'pointercancel']) grip.addEventListener(q, () => { y = null; }); grip.addEventListener('click', () => { if (did) { did = false; return; } all(!el.classList.contains('all')); }); }
  stage.addEventListener('pointerdown', () => panels.close(), true); ctl.addEventListener('pointerdown', () => panels.close(), true);

  // ---------- the clock ----------
  let atPos = '';
  function setT(T) {
    ws.T = clamp(T, t0, t1); for (const id of Object.keys(surf)) if (on(id)) surf[id].setT(ws.T);
    if (R.fused) { kF = nearestIndex(R.fused.t, ws.T); nums.setFrame(kF); }
    strip.paint(); if (!wheel.busy) wheel.paint(); if (rail && !byRail && !rail.held) rail.to(along(ts, xs, ws.T), { quick: true });
    const hit = marks.find((p) => Math.abs(p.t - ws.T) < 0.004)?.id || ''; if (hit !== atPos) { atPos = hit; if (hit) onPos?.(hit); }
  }
  function selectPos(id) { const p = marks.find((q) => q.id === id); if (!p) return; stop(); setT(p.t); }

  // The videos play themselves, so they run smoothly at any speed, and the clock follows the first of them; the overlays, the
  // figure, the chart and the numbers follow the clock. Where a browser cannot say which frame it shows, every frame is sought.
  let runs = [], raf = 0, last = 0; const from = () => ws.part?.[0] ?? t0, till = () => ws.part?.[1] ?? t1;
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
    if (T >= till() - 1e-4) { if (!ws.loop) { setT(till()); stop(); return; } setT(from()); for (const r of runs) { r.seek(from()); const v = r.d.v.vs.src.video; if (v.paused) Promise.resolve(v.play()).catch(() => r.stop()); } } else setT(T);
    raf = requestAnimationFrame(tick);
  }
  function start() {
    if (playing) return; wheel.stop(); rail?.stop(); if (ws.T >= till() - 0.02 || ws.T < from() - 0.02) setT(from()); playing = true; const my = ++turn; playB.classList.add('on'); playB.setAttribute('aria-label', 'Pause');
    for (const id of st.ids.slice(0, st.n)) if (surf[id]?.d) follow(surf[id].d, my);
    last = performance.now(); raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (!playing) return; playing = false; turn++; cancelAnimationFrame(raf); for (const r of runs.slice()) r.stop(); playB.classList.remove('on'); playB.setAttribute('aria-label', 'Play'); setT(M.t[nearestIndex(M.t, ws.T)]);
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
    if (tapT) { clearTimeout(tapT); tapT = 0; return; } tapT = setTimeout(() => { tapT = 0; if (el.isConnected) { haptic('select'); clean(!bare); } }, 330);
  }, true);

  // ---------- a picture to share ----------
  async function share() {
    stop(); closeMenu(); const W = stage.clientWidth, H = stage.clientHeight, foot = nums.ok ? 104 : 38, k = 3, cv = document.createElement('canvas'), g = cv.getContext('2d'), r0 = stage.getBoundingClientRect(); cv.width = W * k; cv.height = (H + foot) * k; g.scale(k, k); g.fillStyle = '#12110F'; g.fillRect(0, 0, W, H + foot);
    for (const id of st.ids.slice(0, st.n)) {
      const r = pane[id].getBoundingClientRect(), x = r.left - r0.left, y = r.top - r0.top; g.save(); g.beginPath(); g.rect(x, y, r.width, r.height); g.clip();
      try {
        if (id === '3d') g.drawImage(viewer.snapshot(), x, y, r.width, r.height); else if (surf[id].canvas) g.drawImage(surf[id].canvas, x, y, r.width, r.height);
        else if (surf[id].svg) { const v = surf[id].svg(), q = v.getBoundingClientRect(), c = v.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', q.width * k); c.setAttribute('height', q.height * k); c.setAttribute('font-family', 'system-ui, sans-serif'); const im = new Image(); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(c))}`; await im.decode(); g.drawImage(im, q.left - r0.left, q.top - r0.top, q.width, q.height); }
      } catch { /* the rest still makes a picture */ }
      if (other && surf[id].d) { g.font = `650 12px ${getComputedStyle(el).fontFamily}`; const t = nameOf(id), w = g.measureText(t).width, m = id === 'was' ? 14 : 0; g.fillStyle = 'rgba(20, 19, 17, 0.72)'; g.beginPath(); g.roundRect(x + 8, y + 8, w + 20 + m, 26, 13); g.fill(); if (m) { g.fillStyle = LOOK.other; g.beginPath(); g.arc(x + 21, y + 21, 4, 0, 7); g.fill(); } g.fillStyle = '#F2EDE3'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, x + 18 + m, y + 21.5); }
      g.restore();
    }
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const tiles = nums.ok ? nums.read() : [], per = Math.max(1, Math.floor(W / 92)), few = tiles.slice(0, per), F = getComputedStyle(el).fontFamily, C = { 0: '#A9B4FF', 1: '#F3EBB2', 2: '#FF7F52' };
    few.forEach((q, i) => { const x = (W * (i + 0.5)) / few.length; g.fillStyle = '#F2EDE3'; g.font = `600 11px ${F}`; g.fillText(q.name, x, H + 22); g.fillStyle = C[q.level] || '#F2EDE3'; g.font = `740 22px "Bricolage Grotesque", ${F}`; g.fillText(q.value, x, H + 45); g.fillStyle = q.other ? LOOK.other : 'rgba(242, 237, 227, 0.66)'; g.font = q.other ? `650 11px ${F}` : `500 10.5px ${F}`; g.fillText(q.other || q.word, x, H + 60); });
    // signed with the wordmark, and on the right what it shows: the position, the club
    const base = H + foot - 13, near = marks.reduce((a, m) => (Math.abs(m.t - ws.T) < Math.abs((a?.t ?? Infinity) - ws.T) ? m : a), null), at = near && Math.abs(near.t - ws.T) < 0.02 ? (kind === 'swing' ? `${near.id} ${near.name}` : near.name) : '';
    g.textAlign = 'left'; g.fillStyle = '#FAFAFA'; g.font = `640 18px "Bricolage Grotesque", ${F}`; g.letterSpacing = '-0.9px'; g.fillText('Low', 14, base); const lw = g.measureText('Low').width;
    g.fillStyle = '#EF6B3E'; g.font = 'italic 400 18px Fraunces, Georgia, serif'; g.letterSpacing = '-0.3px'; g.fillText('point', 14 + lw, base); g.letterSpacing = '0px';
    g.textAlign = 'right'; g.fillStyle = 'rgba(242, 237, 227, 0.66)'; g.font = `550 11.5px ${F}`; g.fillText([at, clubName].filter(Boolean).join(' · '), W - 14, base - 1);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92)); if (!blob) return; const f = new File([blob], 'lowpoint-swing.jpg', { type: 'image/jpeg' });
    try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); say('Picture saved');
  }

  const onKey = (e) => {
    if (!el.isConnected || !el.offsetParent || document.querySelector('.scrim:not(.out), .st-menu-back:not(.out)') || e.target.closest?.('input:not([type="range"]), select, textarea, [contenteditable]')) return;
    if (e.key === ' ') { if (e.target.closest?.('button')) return; e.preventDefault(); playing ? stop() : start(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(e.shiftKey ? -10 : -1); } else if (e.key === 'ArrowRight') { e.preventDefault(); step(e.shiftKey ? 10 : 1); } else if (e.key === 'Escape' && panels.open) { e.preventDefault(); panels.close(); } else if (e.key === 'Escape' && bare) { e.preventDefault(); clean(false); }
  };
  document.addEventListener('keydown', onKey);
  let q = 0; const ro = new ResizeObserver(() => { cancelAnimationFrame(q); q = requestAnimationFrame(place); }); ro.observe(stage);
  lying.addEventListener('change', place);
  drawSpeed();
  // it is widest with the phone on its side, which is worth saying the first few times
  if (window.innerHeight > window.innerWidth * 1.3 && window.innerWidth < 600) { const n = was.turned || 0; if (n < 2) { save({ turned: n + 1 }); setTimeout(() => { if (el.offsetParent) say('Turn the phone for the wide view', 'turn'); }, 1200); } }
  return {
    el, setT, selectPos, showFix, share, clean, stop, place, compare,
    dispose() { stop(); if (other) { const { back } = other; alone(); Object.assign(st, back); } closeMenu(); clearTimeout(sayT); clearTimeout(tapT); document.removeEventListener('keydown', onKey); lying.removeEventListener('change', place); ro.disconnect(); panels.close(); rail?.stop(); wheel.dispose(); strip.dispose(); surf.ks?.dispose?.(); viewer?.dispose(); clear(el); },
  };
}
