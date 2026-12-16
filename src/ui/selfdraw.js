// Self analysis: the golfer's own video, full screen, with drawing tools on a rail at the side, body dots
// on demand, zoom, a frame wheel, a side-by-side compare, a snapshot and a voice-over recording.
// Every drawing can be tapped afterwards: its ends drag to new places, its body drags the whole thing.
// Nothing is measured by the app here; the golfer reads the swing themselves.
// Drawings are kept in the video's own coordinates (0..1), so they stay put through zoom and turning.
import { h, s } from './dom.js';
import { openSheet } from './sheet.js';
import { loadPose, detectPose, resetTracking } from '../engine/pose.js';
import { readVideoTiming } from '../engine/mp4.js';

const INKS = [['Orange', '#FF5A1F'], ['Gold', '#FFD23F'], ['Green', '#3DDC84'], ['Teal', '#2EC4C9'], ['Cobalt', '#5B7BFF'], ['Paper', '#F2EDE3']];
// each tool keeps its own ink, so the rail shows which colour a tool draws in
const TOOL_INK = { arrow: '#FF5A1F', line: '#FFD23F', angle: '#FFD23F', pen: '#3DDC84', penArrow: '#3DDC84', circle: '#2EC4C9', rect: '#5B7BFF', timer: '#F2EDE3', text: '#F2EDE3' };
const WIDTHS = [['Thin', 2], ['Medium', 3.5], ['Thick', 6]];
const TOOLS = [
  ['arrow', 'Arrow', 'M18 6L6 18M6 18h8M6 18v-8'],
  ['line', 'Line', 'M5 19L19 5'],
  ['angle', 'Angle', 'M5 4l4 15h11M9.6 13.4a6 6 0 0 1 4.6 5.6'],
  ['pen', 'Pen', 'M4 18c3-9 5 3 8-4s4-7 8-6'],
  ['penArrow', 'Pen with arrow', 'M4 19c3-9 5 3 8-4s3-6 7-7M19 8l-4-.4M19 8l-1.2 3.8'],
  ['circle', 'Circle', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16'],
  ['rect', 'Box', 'M5 6h14v12H5z'],
  ['timer', 'Stopwatch', 'M12 9v4.5M9.5 2.5h5M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15M18.5 6.5l1.5-1.5'],
  ['text', 'Text', null],
];
const HINTS = {
  arrow: 'Drag from the tail to the point', line: 'Drag from one end to the other', angle: 'Drag the first line, then move the second',
  pen: 'Draw freely', penArrow: 'Draw freely, it ends in an arrow', circle: 'Drag out from the centre', rect: 'Drag from corner to corner',
  timer: 'Tap where the stopwatch goes. It starts at this frame', text: 'Tap where the text goes',
};
const SPEEDS = [1, 0.5, 0.25, 0.125];
const SPEED_LABEL = { 1: '1x', 0.5: '½x', 0.25: '¼x', 0.125: '⅛x' };
const STEP = 1 / 30; // a frame, until the file's own frame times are read
const TICK_PX = 12; // the frame wheel moves one frame per this many pixels
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30]];

/** The angle at b, between b→a and b→c, in degrees (0..180), in picture pixels. */
export function angleAt(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  const m = Math.hypot(...u) * Math.hypot(...v);
  if (!m) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / m))) * 180) / Math.PI;
}

/** Distance from point p to the segment a-b (pixels). */
export function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** The points a shape can be dragged by (rect: its four corners). */
export function handlesOf(sh) {
  if (sh.tool === 'rect') { const [a, b] = sh.pts; return [a, [b[0], a[1]], b, [a[0], b[1]]]; }
  if (['arrow', 'line', 'angle', 'circle'].includes(sh.tool)) return sh.pts;
  return [];
}

/** Move handle i of a shape to point p (normalised). */
export function moveHandle(sh, i, p) {
  if (sh.tool === 'rect') {
    const [a, b] = sh.pts;
    if (i === 0) sh.pts = [p, b]; else if (i === 2) sh.pts = [a, p];
    else if (i === 1) sh.pts = [[a[0], p[1]], [p[0], b[1]]]; else sh.pts = [[p[0], a[1]], [b[0], p[1]]];
    return;
  }
  if (sh.tool === 'circle' && i === 0) { const d = [p[0] - sh.pts[0][0], p[1] - sh.pts[0][1]]; sh.pts = sh.pts.map((q) => [q[0] + d[0], q[1] + d[1]]); return; }
  sh.pts[i] = p;
}

const clone = (shapes) => shapes.map((sh) => ({ ...sh, pts: sh.pts.map((p) => p.slice()) }));
const fmtClock = (t) => { const v = Math.max(0, t || 0); return `${String(Math.floor(v)).padStart(2, '0')}.${String(Math.floor((v % 1) * 100)).padStart(2, '0')}`; };
const svgIcon = (d, cls = '') => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: cls }, s('path', { d }));

export function drawScreen({ go, blob, title, from }) {
  let tool = null, width = WIDTHS[1][1], speed = 1, loop = true, bodyOn = false, gone = false, raf = 0;
  const history = [];
  const panes = [];
  const inkOf = { ...TOOL_INK };
  let active = null;

  const stage = h('div', { class: 'sd-stage' });
  const hint = h('p', { class: 'sd-hint', 'aria-live': 'polite' });
  let hintTimer = 0;
  const say = (msg, ms = 2600) => { hint.textContent = msg; hint.classList.toggle('on', !!msg); clearTimeout(hintTimer); if (msg && ms) hintTimer = setTimeout(() => hint.classList.remove('on'), ms); };

  // ---------------------------------------------------------------- one video with its own drawings
  function makePane(file) {
    const src = URL.createObjectURL(file);
    const video = h('video', { class: 'sd-video', playsinline: true, muted: true, preload: 'auto', src });
    video.muted = true; video.loop = loop; video.playbackRate = speed;
    const canvas = h('canvas', { class: 'sd-canvas', 'aria-label': 'Drawing area over the video' });
    const note = h('p', { class: 'sd-note', hidden: true }, 'This video could not be opened here. Try another one, or one filmed with this phone.');
    const el = h('div', { class: 'sd-pane' }, video, canvas, note);
    const P = { src, video, canvas, el, times: null, want: null, shapes: [], sel: null, cur: null, z: 1, ox: 0, oy: 0, pose: null, poseT: -1, posing: false, bb: new WeakMap() };
    // a phone shows no picture until the video has played: start it and stop at once, so the first frame is there
    video.addEventListener('loadedmetadata', () => {
      layout(P);
      const pr = video.play();
      const hold = () => { video.pause(); try { video.currentTime = 0.01; } catch { /* ignore */ } syncPlay(); };
      if (pr && pr.then) pr.then(hold, hold); else hold();
    });
    video.addEventListener('error', () => { note.hidden = false; });
    video.addEventListener('play', syncPlay); video.addEventListener('pause', syncPlay);
    video.addEventListener('seeked', () => { if (bodyOn) poseFor(P); });
    // seeks land one at a time: while one is under way the newest wish waits, so a fast wheel never queues up
    video.addEventListener('seeked', () => { if (P.want != null) { const t = P.want; P.want = null; video.currentTime = t; } });
    readVideoTiming(file).then((tm) => { if (tm && tm.times?.length > 2) P.times = tm.times; }).catch(() => {});
    video.load();
    wirePointers(P);
    return P;
  }

  // where the picture sits inside its pane, with the zoom and pan applied
  const box = (P) => {
    const W = P.el.clientWidth, H = P.el.clientHeight, vw = P.video.videoWidth || 9, vh = P.video.videoHeight || 16;
    const k = Math.min(W / vw, H / vh) * P.z, w = vw * k, hh = vh * k;
    return { x: (W - w) / 2 + P.ox, y: (H - hh) / 2 + P.oy, w, h: hh, W, H };
  };
  const clampPan = (P) => {
    if (P.z <= 1) { P.z = 1; P.ox = 0; P.oy = 0; return; }
    const W = P.el.clientWidth, H = P.el.clientHeight, b0 = box({ ...P, ox: 0, oy: 0 });
    const mx = Math.max(0, (b0.w - W) / 2), my = Math.max(0, (b0.h - H) / 2);
    P.ox = Math.max(-mx - 40, Math.min(mx + 40, P.ox)); P.oy = Math.max(-my - 40, Math.min(my + 40, P.oy));
  };
  const layout = (P) => {
    const b = box(P);
    Object.assign(P.video.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  };
  const toPx = (P, b) => (p) => [b.x + p[0] * b.w, b.y + p[1] * b.h];
  const toN = (P, e) => { const r = P.el.getBoundingClientRect(), b = box(P); return [(e.clientX - r.left - b.x) / b.w, (e.clientY - r.top - b.y) / b.h]; };
  const local = (P, e) => { const r = P.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  // ---------------------------------------------------------------- painting
  function paint(P) {
    const b = box(P), dpr = Math.min(3, window.devicePixelRatio || 1);
    const cw = Math.round(b.W * dpr), ch = Math.round(b.H * dpr);
    if (P.canvas.width !== cw || P.canvas.height !== ch) { P.canvas.width = cw; P.canvas.height = ch; }
    layout(P);
    const g = P.canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, b.W, b.H);
    const X = toPx(P, b);
    // body dots for the frame on screen
    if (bodyOn && P.pose && Math.abs(P.poseT - P.video.currentTime) < 0.02) {
      const L = P.pose.map(X);
      g.lineWidth = 2.5; g.strokeStyle = 'rgba(242,237,227,0.9)'; g.lineCap = 'round';
      g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 3;
      for (const [a, c] of BONES) { g.beginPath(); g.moveTo(...L[a]); g.lineTo(...L[c]); g.stroke(); }
      g.shadowBlur = 0;
      for (const j of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
        g.beginPath(); g.arc(L[j][0], L[j][1], j === 0 ? 5 : 4, 0, Math.PI * 2);
        g.fillStyle = j % 2 ? '#FF5A1F' : '#5B7BFF'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#141414'; g.stroke();
      }
    }
    for (const sh of P.cur ? [...P.shapes, P.cur] : P.shapes) drawShape(g, P, sh, X);
    if (P.sel && P.shapes.includes(P.sel)) {
      const sh = P.sel;
      g.save(); g.setLineDash([5, 5]); g.lineWidth = 1.2; g.strokeStyle = 'rgba(242,237,227,0.8)';
      const bb = P.bb.get(sh);
      if (bb) g.strokeRect(bb[0] - 8, bb[1] - 8, bb[2] - bb[0] + 16, bb[3] - bb[1] + 16);
      g.restore();
      for (const p of handlesOf(sh).map(X)) {
        g.beginPath(); g.arc(p[0], p[1], 9, 0, Math.PI * 2);
        g.fillStyle = '#F2EDE3'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = sh.color; g.stroke();
      }
    }
  }

  function arrowHead(g, a, z, lw) {
    const ang = Math.atan2(z[1] - a[1], z[0] - a[0]), L = 10 + lw * 2.4;
    g.beginPath();
    g.moveTo(z[0], z[1]);
    g.lineTo(z[0] - L * Math.cos(ang - 0.42), z[1] - L * Math.sin(ang - 0.42));
    g.lineTo(z[0] - L * Math.cos(ang + 0.42), z[1] - L * Math.sin(ang + 0.42));
    g.closePath(); g.fill();
  }

  function drawShape(g, P, sh, X) {
    const pts = sh.pts.map(X), lw = sh.w || 3.5;
    g.strokeStyle = sh.color; g.fillStyle = sh.color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 3;
    let bb = null;
    const grow = (p) => { bb = bb ? [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])] : [p[0], p[1], p[0], p[1]]; };
    pts.forEach(grow);
    if (sh.tool === 'circle' && pts.length > 1) {
      const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      g.beginPath(); g.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2); g.stroke();
      bb = [pts[0][0] - r, pts[0][1] - r, pts[0][0] + r, pts[0][1] + r];
    } else if (sh.tool === 'rect') {
      const [a, c] = pts;
      g.beginPath(); g.rect(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1])); g.stroke();
    } else if (sh.tool === 'timer' || sh.tool === 'text') {
      const p = pts[0];
      let txt = sh.text || '';
      if (sh.tool === 'timer') { const d = P.video.currentTime - sh.t0; txt = `${d < 0 ? '−' : ''}${Math.abs(d).toFixed(2)} s`; }
      g.shadowBlur = 0;
      g.font = sh.tool === 'timer' ? '600 15px "Plex Mono", ui-monospace, monospace' : '500 18px Inter, system-ui, sans-serif';
      g.textBaseline = 'middle'; g.textAlign = 'left';
      const pad = 10, icon = sh.tool === 'timer' ? 20 : 0, tw = g.measureText(txt || ' ').width + pad * 2 + icon, th = 32;
      g.fillStyle = 'rgba(20,20,20,0.82)';
      g.beginPath(); g.roundRect ? g.roundRect(p[0], p[1] - th / 2, tw, th, 9) : g.rect(p[0], p[1] - th / 2, tw, th); g.fill();
      g.fillStyle = sh.color;
      if (sh.tool === 'timer') {
        g.lineWidth = 1.8; g.strokeStyle = sh.color;
        g.beginPath(); g.arc(p[0] + pad + 7, p[1] + 1, 6.5, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(p[0] + pad + 7, p[1] + 1); g.lineTo(p[0] + pad + 7, p[1] - 3); g.stroke();
      }
      g.fillText(txt, p[0] + pad + icon, p[1] + 1);
      bb = [p[0], p[1] - th / 2, p[0] + tw, p[1] + th / 2];
    } else {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
      if ((sh.tool === 'arrow' || sh.tool === 'penArrow') && pts.length > 1) {
        // the point of a pen arrow follows the last few pixels of the stroke
        let a = pts[pts.length - 2];
        if (sh.tool === 'penArrow') for (let i = pts.length - 2; i >= 0; i--) { a = pts[i]; if (Math.hypot(pts[pts.length - 1][0] - a[0], pts[pts.length - 1][1] - a[1]) > 14) break; }
        arrowHead(g, a, pts[pts.length - 1], lw);
      }
      if (sh.tool === 'angle' && pts.length === 3) {
        const [a, v, c] = pts, deg = angleAt(a, v, c);
        const a0 = Math.atan2(a[1] - v[1], a[0] - v[0]), a1 = Math.atan2(c[1] - v[1], c[0] - v[0]);
        let dlt = a1 - a0; while (dlt > Math.PI) dlt -= 2 * Math.PI; while (dlt < -Math.PI) dlt += 2 * Math.PI;
        g.lineWidth = Math.max(2, lw * 0.6);
        g.beginPath(); g.arc(v[0], v[1], 24, a0, a0 + dlt, dlt < 0); g.stroke();
        const mid = a0 + dlt / 2, tx = v[0] + Math.cos(mid) * 50, ty = v[1] + Math.sin(mid) * 50;
        const txt = Math.round(deg) + '°';
        g.font = '600 15px "Plex Mono", ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const tw = g.measureText(txt).width + 14;
        g.shadowBlur = 0; g.fillStyle = 'rgba(20,20,20,0.82)';
        g.beginPath(); g.roundRect ? g.roundRect(tx - tw / 2, ty - 13, tw, 26, 8) : g.rect(tx - tw / 2, ty - 13, tw, 26); g.fill();
        g.fillStyle = sh.color; g.fillText(txt, tx, ty + 1);
      }
    }
    g.shadowBlur = 0;
    if (bb) P.bb.set(sh, bb);
  }

  // ---------------------------------------------------------------- picking and editing
  function hitTest(P, q) {
    const b = box(P), X = toPx(P, b);
    if (P.sel && P.shapes.includes(P.sel)) {
      const hs = handlesOf(P.sel).map(X);
      for (let i = 0; i < hs.length; i++) if (Math.hypot(hs[i][0] - q[0], hs[i][1] - q[1]) < 24) return { sh: P.sel, i };
    }
    for (let n = P.shapes.length - 1; n >= 0; n--) {
      const sh = P.shapes[n], pts = sh.pts.map(X), T = 16;
      let hit = false;
      if (sh.tool === 'circle') { const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), d = Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1]); hit = Math.abs(d - r) < T || d < 14; }
      else if (sh.tool === 'rect') { const c = handlesOf(sh).map(X); hit = c.some((p, i) => segDist(q, p, c[(i + 1) % 4]) < T); }
      else if (sh.tool === 'timer' || sh.tool === 'text') { const bb = P.bb.get(sh); hit = !!bb && q[0] > bb[0] - 6 && q[0] < bb[2] + 6 && q[1] > bb[1] - 6 && q[1] < bb[3] + 6; }
      else for (let i = 1; i < pts.length && !hit; i++) hit = segDist(q, pts[i - 1], pts[i]) < T;
      if (hit) return { sh, i: -1 };
    }
    return null;
  }

  const remember = (P) => { history.push({ P, shapes: clone(P.shapes) }); if (history.length > 60) history.shift(); syncEdit(); };

  function select(P, sh, withColours = false) {
    for (const Q of panes) if (Q !== P) Q.sel = null;
    P.sel = sh;
    // a drawing picked by a tap shows its colours beside the rail, ready to change
    if (sh && withColours) openColours(); else closeColours();
    syncEdit();
  }

  function editText(P, sh, fresh) {
    const b = box(P), p = toPx(P, b)(sh.pts[0]);
    const input = h('input', { class: 'sd-text-in', type: 'text', value: sh.text || '', 'aria-label': 'Text', enterkeyhint: 'done', maxlength: 60 });
    input.style.left = Math.max(4, Math.min(b.W - 200, p[0])) + 'px';
    input.style.top = Math.max(4, p[1] - 18) + 'px';
    const old = sh.text;
    sh.text = '';
    let done = false;
    const commit = () => {
      if (done) return; done = true;
      const v = input.value.trim();
      input.remove();
      if (!v) { if (fresh) P.shapes = P.shapes.filter((x) => x !== sh); else sh.text = old; }
      else sh.text = v;
      if (!P.shapes.includes(sh)) P.sel = null;
      syncEdit();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { input.value = old || ''; commit(); } });
    input.addEventListener('blur', commit);
    P.el.append(input);
    input.focus();
  }

  // ---------------------------------------------------------------- touch: draw, edit, pinch, pan
  function wirePointers(P) {
    const pts = new Map();
    let mode = null; // 'draw' | 'drag' | 'pan' | 'pinch'
    let drag = null, start = null, moved = false, pinch0 = null, tappedSel = false;
    const c = P.canvas;
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      setActive(P);
      c.setPointerCapture?.(e.pointerId);
      pts.set(e.pointerId, local(P, e));
      if (pts.size === 2) {
        // two fingers: zoom and move the picture; whatever one finger began is let go
        if (mode === 'draw') P.cur = null;
        const [a, b] = [...pts.values()];
        pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z: P.z, ox: P.ox, oy: P.oy };
        mode = 'pinch';
        return;
      }
      if (pts.size > 2) return;
      const q = local(P, e), p = toN(P, e);
      start = q; moved = false;
      const hit = hitTest(P, q);
      if (hit) {
        tappedSel = P.sel === hit.sh;
        select(P, hit.sh, true);
        remember(P);
        drag = { sh: hit.sh, i: hit.i, last: p };
        mode = 'drag';
        P.video.pause();
        return;
      }
      select(P, null);
      if (tool && tool !== 'timer' && tool !== 'text') {
        P.video.pause();
        mode = 'draw';
        P.cur = { tool, color: inkOf[tool], w: width, pts: tool === 'pen' || tool === 'penArrow' ? [p] : [p, p.slice()] };
        return;
      }
      mode = tool ? 'place' : 'pan';
      pinch0 = { ox: P.ox, oy: P.oy };
    });
    c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(P, e));
      const q = local(P, e), p = toN(P, e);
      if (start && Math.hypot(q[0] - start[0], q[1] - start[1]) > 5) moved = true;
      if (mode === 'pinch' && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const z = Math.max(1, Math.min(6, pinch0.z * (d / pinch0.d)));
        // keep the picture under the fingers' midpoint where it was
        const W = P.el.clientWidth, H = P.el.clientHeight, f = z / pinch0.z;
        P.z = z;
        P.ox = m[0] - W / 2 - (pinch0.m[0] - W / 2 - pinch0.ox) * f;
        P.oy = m[1] - H / 2 - (pinch0.m[1] - H / 2 - pinch0.oy) * f;
        clampPan(P);
      } else if (mode === 'draw' && P.cur) {
        if (P.cur.tool === 'pen' || P.cur.tool === 'penArrow') P.cur.pts.push(p); else P.cur.pts[1] = p;
      } else if (mode === 'drag' && drag && moved) {
        if (drag.i >= 0) moveHandle(drag.sh, drag.i, p);
        else { const d = [p[0] - drag.last[0], p[1] - drag.last[1]]; drag.sh.pts = drag.sh.pts.map((r) => [r[0] + d[0], r[1] + d[1]]); }
        drag.last = p;
      } else if (mode === 'pan' && P.z > 1 && moved) {
        P.ox = pinch0.ox + (q[0] - start[0]); P.oy = pinch0.oy + (q[1] - start[1]); clampPan(P);
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (mode === 'pinch') { if (!pts.size) mode = null; return; }
      if (pts.size) return;
      if (mode === 'draw' && P.cur) {
        const b = box(P), a = P.cur.pts[0], z = P.cur.pts[P.cur.pts.length - 1];
        const big = P.cur.tool === 'pen' || P.cur.tool === 'penArrow' ? P.cur.pts.length > 2 : Math.hypot((z[0] - a[0]) * b.w, (z[1] - a[1]) * b.h) > 8;
        if (big) {
          remember(P);
          if (P.cur.tool === 'angle') {
            // the first line ends at the corner; the second leg starts off square to it, ready to move
            const [p0, v] = P.cur.pts, ax = (p0[0] - v[0]) * b.w, ay = (p0[1] - v[1]) * b.h;
            P.cur.pts = [p0, v, [v[0] - ay / b.w, v[1] + ax / b.h]];
          }
          if (P.cur.tool === 'pen' || P.cur.tool === 'penArrow') P.cur.pts = thin(P.cur.pts, b);
          P.shapes.push(P.cur);
          if (P.cur.tool !== 'pen' && P.cur.tool !== 'penArrow') select(P, P.cur);
          if (P.cur.tool === 'angle') say('Drag the round ends to set the angle');
        }
        P.cur = null;
      } else if (mode === 'drag' && drag) {
        if (!moved) history.pop();
        if (!moved && tappedSel && drag.sh.tool === 'text') editText(P, drag.sh, false);
      } else if (mode === 'place' && !moved && tool) {
        const p = toN(P, e);
        remember(P);
        const sh = { tool, color: inkOf[tool], w: width, pts: [p], t0: P.video.currentTime, text: '' };
        P.shapes.push(sh);
        select(P, sh);
        if (tool === 'text') editText(P, sh, true);
      }
      mode = null; drag = null; start = null;
      syncEdit();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    // trackpad pinch and ctrl+wheel on a computer
    c.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && P.z === 1) return;
      e.preventDefault();
      const q = local(P, e), z0 = P.z, z = Math.max(1, Math.min(6, z0 * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
      const W = P.el.clientWidth, H = P.el.clientHeight, f = z / z0;
      P.z = z; P.ox = q[0] - W / 2 - (q[0] - W / 2 - P.ox) * f; P.oy = q[1] - H / 2 - (q[1] - H / 2 - P.oy) * f; clampPan(P);
    }, { passive: false });
  }

  // a free-pen stroke keeps a point every 2 pixels or so
  const thin = (pts, b) => pts.filter((p, i) => i === 0 || i === pts.length - 1 || Math.hypot((p[0] - pts[i - 1][0]) * b.w, (p[1] - pts[i - 1][1]) * b.h) > 1.5);

  function setActive(P) {
    if (active === P) return;
    active = P;
    for (const Q of panes) Q.el.classList.toggle('is-active', Q === P && panes.length > 1);
    syncEdit();
  }

  // ---------------------------------------------------------------- body dots
  let poseReady = null;
  async function poseFor(P) {
    if (!bodyOn || P.posing || !P.video.videoWidth) return;
    const t = P.video.currentTime;
    if (P.pose && Math.abs(P.poseT - t) < 0.005) return;
    if (!P.video.paused) return;
    P.posing = true;
    try {
      if (!poseReady) { say('Loading the body model…', 0); poseReady = loadPose('heavy', (m) => say(m, 0)); }
      await poseReady;
      const vw = P.video.videoWidth, vh = P.video.videoHeight, k = Math.min(1, 960 / Math.max(vw, vh));
      const cv = document.createElement('canvas'); cv.width = Math.round(vw * k); cv.height = Math.round(vh * k);
      cv.getContext('2d').drawImage(P.video, 0, 0, cv.width, cv.height);
      resetTracking();
      const r = detectPose(cv);
      P.pose = r ? r.lm.map((q) => [q[0], q[1]]) : null; P.poseT = t;
      say(r ? '' : 'No golfer found on this frame', r ? 1 : 2400);
    } catch (e) {
      poseReady = null; bodyOn = false; syncBody();
      say(e?.message || 'Body dots are not available on this device', 4000);
    } finally {
      P.posing = false;
      if (bodyOn && P.video.paused && Math.abs(P.video.currentTime - t) > 0.005) poseFor(P);
    }
  }

  // ---------------------------------------------------------------- snapshot and voice-over
  function compose(cv) {
    const r0 = stage.getBoundingClientRect(), k = cv.width / r0.width, g = cv.getContext('2d');
    g.fillStyle = '#141414'; g.fillRect(0, 0, cv.width, cv.height);
    for (const P of panes) {
      const r = P.el.getBoundingClientRect(), b = box(P), x = (r.left - r0.left) * k, y = (r.top - r0.top) * k;
      g.save(); g.beginPath(); g.rect(x, y, r.width * k, r.height * k); g.clip();
      try { g.drawImage(P.video, x + b.x * k, y + b.y * k, b.w * k, b.h * k); } catch { /* not ready */ }
      g.drawImage(P.canvas, x, y, r.width * k, r.height * k);
      g.restore();
    }
  }
  const sizeFor = (maxSide) => { const r = stage.getBoundingClientRect(), k = Math.min(3, maxSide / Math.max(r.width, r.height)); return [Math.round(r.width * k / 2) * 2, Math.round(r.height * k / 2) * 2]; };
  async function saveBlob(file, name) {
    const f = new File([file], name, { type: file.type });
    try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: 'Lowpoint' }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    const url = URL.createObjectURL(file), a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function snapshot() {
    // the picture without the round ends of a picked drawing
    for (const P of panes) { P.video.pause(); P.sel = null; paint(P); }
    syncEdit();
    const cv = document.createElement('canvas');
    [cv.width, cv.height] = sizeFor(1600);
    compose(cv);
    const b = await new Promise((res) => cv.toBlob(res, 'image/png'));
    if (b) { flash(); await saveBlob(b, 'lowpoint-frame.png'); } else say('The picture could not be saved here');
  }
  function flash() { stage.classList.remove('sd-flash'); void stage.offsetWidth; stage.classList.add('sd-flash'); }

  let rec = null;
  async function toggleRecord() {
    if (rec) { rec.stop(); return; }
    if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) { say('Recording is not available in this browser', 4000); return; }
    const cv = document.createElement('canvas');
    [cv.width, cv.height] = sizeFor(1280);
    const stream = cv.captureStream(30);
    let mic = null;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); mic.getAudioTracks().forEach((t) => stream.addTrack(t)); }
    catch { say('No microphone: recording the screen without your voice', 3500); }
    const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    let mr;
    try { mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined); } catch { mic?.getTracks().forEach((t) => t.stop()); say('Recording is not available in this browser', 4000); return; }
    const chunks = [], t0 = performance.now();
    let draw = 0;
    const frame = () => { compose(cv); recBtn.dataset.time = fmtClock((performance.now() - t0) / 1000); draw = requestAnimationFrame(frame); };
    mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    mr.onstop = async () => {
      cancelAnimationFrame(draw);
      mic?.getTracks().forEach((t) => t.stop());
      rec = null; syncRec();
      const out = new Blob(chunks, { type: mr.mimeType || type || 'video/webm' });
      if (out.size && !gone) await saveBlob(out, `lowpoint-voiceover.${/mp4/.test(out.type) ? 'mp4' : 'webm'}`);
    };
    rec = mr; mr.start(500); frame(); syncRec();
    say('Recording. Talk through the swing, draw as you go. Tap again to stop', 3500);
  }

  // ---------------------------------------------------------------- compare two videos side by side
  const pickSecond = h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const P = makePane(f);
    panes.push(P); stage.append(P.el); stage.classList.add('two');
    setActive(P); syncCompare();
    say('Tap a side to scrub it on its own. Play runs both', 3500);
  } });
  function toggleCompare() {
    if (panes.length > 1) {
      const P = panes.pop();
      P.video.pause(); P.el.remove(); URL.revokeObjectURL(P.src);
      for (let i = history.length - 1; i >= 0; i--) if (history[i].P === P) history.splice(i, 1);
      stage.classList.remove('two'); setActive(panes[0]); panes[0].el.classList.remove('is-active'); syncCompare();
      return;
    }
    pickSecond.click();
  }

  // ---------------------------------------------------------------- the chrome
  const btn = (cls, label, kid, onclick) => h('button', { class: cls, type: 'button', 'aria-label': label, title: label, onclick }, kid);
  const close = btn('sd-top-b', 'Close', svgIcon('M6 6l12 12M18 6L6 18'), () => go(from || 'home'));
  const camBtn = btn('sd-top-b', 'Save this frame', svgIcon('M4 8h3l1.6-2.2h6.8L17 8h3v11H4zM12 17a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2'), snapshot);
  const recBtn = btn('sd-rec', 'Record a voice-over', h('span', { class: 'sd-rec-in' }, svgIcon('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M6 11a6 6 0 0 0 12 0M12 17v3')), toggleRecord);
  const syncRec = () => { recBtn.classList.toggle('on', !!rec); recBtn.setAttribute('aria-label', rec ? 'Stop recording' : 'Record a voice-over'); if (!rec) delete recBtn.dataset.time; };
  const vsBtn = btn('sd-top-b sd-vs', 'Compare with another video', h('span', { class: 'sd-vs-in' }, h('b', {}, 'V'), h('b', {}, 'S')), toggleCompare);
  const syncCompare = () => { vsBtn.setAttribute('aria-pressed', String(panes.length > 1)); vsBtn.setAttribute('aria-label', panes.length > 1 ? 'Close the second video' : 'Compare with another video'); };
  const moreBtn = btn('sd-top-b', 'More', svgIcon('M5 12h.01M12 12h.01M19 12h.01', 'dots'), openMore);
  const top = h('header', { class: 'sd-top' }, close, camBtn, recBtn, vsBtn, moreBtn, pickSecond);

  const bodyBtn = btn('sd-side-b', 'Body dots', svgIcon('M12 3.5a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6M4 9h16M12 9v5.5M8.5 21l3.5-6.5 3.5 6.5'), () => {
    bodyOn = !bodyOn; syncBody();
    if (bodyOn) { for (const P of panes) { P.video.pause(); poseFor(P); } say('Body dots show on a paused frame', 2400); }
  });
  const syncBody = () => bodyBtn.setAttribute('aria-pressed', String(bodyOn));
  const zoomBtn = btn('sd-side-b', 'Zoom to the golfer', svgIcon('M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4M12 8.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6M8.5 16.5c.6-2 2-3 3.5-3s2.9 1 3.5 3'), () => {
    const P = active;
    if (P.z > 1.01) { P.z = 1; P.ox = 0; P.oy = 0; return; }
    // around the golfer when the body dots know where they are, else the middle of the picture
    let c = [0.5, 0.5];
    if (P.pose) { const xs = P.pose.map((q) => q[0]), ys = P.pose.map((q) => q[1]); c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }
    const b = box(P), W = P.el.clientWidth, H = P.el.clientHeight;
    P.z = 2;
    P.ox = -(b.x + c[0] * b.w - W / 2) * 2; P.oy = -(b.y + c[1] * b.h - H / 2) * 2;
    clampPan(P);
  });
  const trashBtn = btn('sd-side-b', 'Delete', svgIcon('M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13'), () => {
    const P = active;
    if (P.sel && P.shapes.includes(P.sel)) { remember(P); P.shapes = P.shapes.filter((x) => x !== P.sel); P.sel = null; }
    else if (P.shapes.length) { remember(P); P.shapes = []; say('All drawings cleared. Undo brings them back'); }
    syncEdit();
  });
  const undoBtn = btn('sd-side-b', 'Undo', svgIcon('M9 7L5 11l4 4M5 11h9a5 5 0 0 1 0 10h-3'), () => {
    const last = history.pop();
    if (!last) return;
    last.P.shapes = last.shapes; last.P.sel = null; last.P.cur = null;
    syncEdit();
  });
  const side = h('div', { class: 'sd-side' }, bodyBtn, zoomBtn, trashBtn, undoBtn);
  function syncEdit() {
    const P = active;
    undoBtn.disabled = !history.length;
    trashBtn.disabled = !P || (!P.shapes.length && !P.cur);
    trashBtn.setAttribute('aria-label', P && P.sel && P.shapes.includes(P.sel) ? 'Delete this drawing' : 'Clear all drawings');
    trashBtn.title = trashBtn.getAttribute('aria-label');
  }

  // the tool rail: X puts the pen down (then a tap picks a drawing); each tool shows its own ink
  const none = btn('sd-tool sd-none', 'No tool: pick and move drawings', svgIcon('M6 6l12 12M18 6L6 18'), () => useTool(null));
  const toolBtns = TOOLS.map(([id, name, d]) => {
    const b = btn('sd-tool', name, d ? svgIcon(d) : h('span', { class: 'sd-aa' }, 'Aa'), () => {
      // a second tap on the tool in hand opens its colours
      if (tool === id) { colours.classList.contains('open') ? closeColours() : openColours(); return; }
      useTool(id);
    });
    b.dataset.tool = id;
    return b;
  });
  function useTool(id) {
    tool = id;
    closeColours();
    for (const Q of panes) Q.sel = null;
    syncTools(); syncEdit();
    say(tool ? HINTS[tool] + '. Tap it again for colours' : 'Tap a drawing to move it, its ends or its colour');
  }
  function syncTools() {
    none.setAttribute('aria-pressed', String(!tool));
    toolBtns.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.tool === tool)); b.style.setProperty('--c', inkOf[b.dataset.tool]); });
  }
  // the colours open beside the rail: for the tool in hand, or for the drawing picked
  const colourBtns = INKS.map(([name, c]) => h('button', { class: 'sd-colour', type: 'button', style: { '--c': c }, 'aria-label': name, title: name, onclick: () => pickColour(c) }));
  const colours = h('div', { class: 'sd-colours', role: 'group', 'aria-label': 'Colour' }, colourBtns);
  const pickedShape = () => (active && active.sel && active.shapes.includes(active.sel) ? active.sel : null);
  function syncColours() {
    const sh = pickedShape(), c = sh ? sh.color : tool ? inkOf[tool] : null;
    colourBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(INKS[i][1] === c)));
  }
  function openColours() { syncColours(); colours.classList.add('open'); }
  function closeColours() { colours.classList.remove('open'); }
  function pickColour(c) {
    const sh = pickedShape();
    if (sh) { remember(active); sh.color = c; inkOf[sh.tool] = c; }
    else if (tool) { inkOf[tool] = c; closeColours(); }
    syncTools(); syncColours();
  }
  const fold = btn('sd-fold', 'Hide the tools', svgIcon('M6 15l6-6 6 6'), () => {
    const hidden = rail.classList.toggle('folded');
    if (hidden) closeColours();
    fold.setAttribute('aria-label', hidden ? 'Show the tools' : 'Hide the tools'); fold.title = fold.getAttribute('aria-label');
  });
  const rail = h('div', { class: 'sd-rail', role: 'toolbar', 'aria-label': 'Drawing tools', 'aria-orientation': 'vertical' }, none, h('div', { class: 'sd-tools' }, toolBtns), fold);

  // time, scrubber and the frame wheel, over the bottom of the picture
  const clock = h('span', { class: 'sd-clock num' }, '00.00');
  const seek = h('input', { class: 'sd-seek', type: 'range', min: 0, max: 1000, value: 0, step: 1, 'aria-label': 'Position in the video' });
  seek.addEventListener('input', () => { stopSpin(); const v = active.video; v.pause(); if (v.duration) { const t = (seek.value / 1000) * v.duration; if (v.seeking) active.want = t; else v.currentTime = t; } });
  const wheel = h('div', { class: 'sd-wheel', role: 'slider', tabindex: '0', 'aria-label': 'Frame wheel: drag or flick to move frame by frame' });
  // the wheel follows the finger, and a flick keeps it rolling and slowing down, one frame per notch
  let wh = null, spin = 0, wheelPx = null;
  const stopSpin = () => { cancelAnimationFrame(spin); spin = 0; };
  wheel.addEventListener('pointerdown', (e) => {
    e.preventDefault(); stopSpin();
    wheel.setPointerCapture?.(e.pointerId);
    for (const P of panes) P.video.pause();
    const now = performance.now();
    wh = { x: e.clientX, i0: frameOf(active), dx: 0, v: 0, lastX: e.clientX, lastT: now };
    wheelPx = wh.i0 * TICK_PX;
  });
  wheel.addEventListener('pointermove', (e) => {
    if (!wh) return;
    const now = performance.now(), dt = Math.max(1, now - wh.lastT);
    const inst = (wh.lastX - e.clientX) / dt;
    wh.v = 0.75 * inst + 0.25 * wh.v;
    wh.lastX = e.clientX; wh.lastT = now;
    wh.dx = wh.x - e.clientX;
    roll(wh.i0, wh.dx);
  });
  const roll = (i0, dx) => { wheelPx = i0 * TICK_PX + dx; toFrame(active, i0 + Math.round(dx / TICK_PX)); };
  const wheelUp = () => {
    if (!wh) return;
    const { i0 } = wh;
    let { v, dx } = wh;
    const fresh = performance.now() - wh.lastT < 80;
    wh = null;
    if (!fresh || Math.abs(v) < 0.15) { wheelPx = null; return; }
    // a flick: keep rolling, slowing down as a wheel does
    let last = performance.now();
    const n = frameCount(active);
    const go = (now) => {
      const dt = Math.min(40, now - last); last = now;
      dx += v * dt; v *= Math.exp(-dt / 380);
      roll(i0, dx);
      const i = i0 + Math.round(dx / TICK_PX);
      if (Math.abs(v) < 0.02 || i <= 0 || i >= n - 1) { spin = 0; wheelPx = null; return; }
      spin = requestAnimationFrame(go);
    };
    spin = requestAnimationFrame(go);
  };
  wheel.addEventListener('pointerup', wheelUp); wheel.addEventListener('pointercancel', wheelUp);
  wheel.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') stepBy(1); if (e.key === 'ArrowLeft') stepBy(-1); });

  // frames: the file's own frame times when they could be read, else 30 a second
  const frameCount = (P) => (P.times ? P.times.length : Math.max(1, Math.floor((P.video.duration || 0) / STEP)));
  function frameOf(P) {
    const t = P.want != null ? P.want : P.video.currentTime;
    if (!P.times) return Math.round(t / STEP);
    let lo = 0, hi = P.times.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (P.times[m] <= t + 1e-4) lo = m; else hi = m - 1; }
    return lo;
  }
  function toFrame(P, i) {
    const n = frameCount(P);
    i = Math.max(0, Math.min(n - 1, i));
    // land in the middle of the frame, so rounding never shows the one before
    const t = P.times ? P.times[i] + ((P.times[i + 1] ?? P.times[i] + STEP) - P.times[i]) / 2 : i * STEP + STEP / 2;
    const d = P.video.duration || 0, tt = Math.max(0, Math.min(d ? d - 0.001 : 0, t));
    if (P.video.seeking) P.want = tt; else { P.want = null; P.video.currentTime = tt; }
  }
  const scrub = h('div', { class: 'sd-scrub' }, clock, seek, wheel);

  // transport
  const stepBy = (dir) => { stopSpin(); for (const P of panes) P.video.pause(); toFrame(active, frameOf(active) + dir); };
  const loopBtn = btn('sd-tr', 'Loop', svgIcon('M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4'), () => {
    loop = !loop; for (const P of panes) P.video.loop = loop; loopBtn.setAttribute('aria-pressed', String(loop));
  });
  loopBtn.setAttribute('aria-pressed', 'true');
  const backBtn = btn('sd-tr', 'One frame back', svgIcon('M7 5v14M19 5L9 12l10 7z', 'solid'), () => stepBy(-1));
  const playBtn = btn('sd-tr sd-play', 'Play', null, () => {
    const anyPaused = panes.some((P) => P.video.paused);
    for (const P of panes) { if (anyPaused) P.video.play().catch(() => {}); else P.video.pause(); }
  });
  const fwdBtn = btn('sd-tr', 'One frame forward', svgIcon('M17 5v14M5 5l10 7-10 7z', 'solid'), () => stepBy(1));
  const speedBtn = btn('sd-tr sd-speed', 'Speed', '1x', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    for (const P of panes) P.video.playbackRate = speed;
    speedBtn.textContent = SPEED_LABEL[speed]; speedBtn.setAttribute('aria-label', `Speed ${SPEED_LABEL[speed]}`);
  });
  function syncPlay() {
    const playing = panes.some((P) => !P.video.paused);
    playBtn.replaceChildren(svgIcon(playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M7 4.5v15L19.5 12z', 'solid'));
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play'); playBtn.title = playBtn.getAttribute('aria-label');
  }
  const transport = h('footer', { class: 'sd-transport' }, loopBtn, backBtn, playBtn, fwdBtn, speedBtn);

  function openMore() {
    const sh = openSheet({ title: 'Drawing' });
    const wRow = h('div', { class: 'sd-more-row', role: 'group', 'aria-label': 'Line weight' }, WIDTHS.map(([name, w]) => h('button', {
      class: 'btn sm', type: 'button', 'aria-pressed': String(w === width),
      onclick: (e) => {
        width = w;
        const P = active;
        if (P.sel && P.shapes.includes(P.sel)) { remember(P); P.sel.w = w; }
        wRow.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      },
    }, name)));
    sh.body.append(
      h('p', { class: 'sd-more-lbl' }, 'Line'), wRow,
      h('div', { class: 'new-list sd-more-acts' },
        h('button', { class: 'btn', type: 'button', onclick: () => { sh.close(); toggleCompare(); } }, panes.length > 1 ? 'Close the second video' : 'Compare with another video'),
        h('button', { class: 'btn', type: 'button', disabled: !panes.some((P) => P.shapes.length), onclick: () => { for (const P of panes) if (P.shapes.length) { remember(P); P.shapes = []; P.sel = null; } syncEdit(); sh.close(); } }, 'Clear all drawings')),
      h('p', { class: 'note' }, 'Tap a drawing to pick it: drag its round ends to change it, drag the line itself to move it, and pick its colour beside the tools. Tap a tool twice for its colours. Two fingers zoom.'));
  }

  // ---------------------------------------------------------------- the loop that keeps it all drawn
  const tick = () => {
    if (gone) return;
    for (const P of panes) paint(P);
    const v = active.video;
    if (v.duration && document.activeElement !== seek) seek.value = String(Math.round((v.currentTime / v.duration) * 1000));
    clock.textContent = fmtClock(v.currentTime);
    const px = wheelPx != null ? wheelPx : frameOf(active) * TICK_PX;
    wheel.style.setProperty('--off', `${-px % (TICK_PX * 10)}px`);
    if (v.duration) seek.style.setProperty('--p', `${(100 * v.currentTime) / v.duration}%`);
    raf = requestAnimationFrame(tick);
  };
  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, .sheet')) return;
    if (e.key === ' ') { e.preventDefault(); playBtn.click(); }
    else if (e.key === 'ArrowRight' || e.key === '.') stepBy(1);
    else if (e.key === 'ArrowLeft' || e.key === ',') stepBy(-1);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && active.sel) trashBtn.click();
    else if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); undoBtn.click(); }
    else if (e.key === 'Escape') { active.sel = null; active.cur = null; }
  };
  document.addEventListener('keydown', onKey);

  const first = makePane(blob);
  panes.push(first); stage.append(first.el); active = first;
  const ro = new ResizeObserver(() => { for (const P of panes) clampPan(P); }); ro.observe(stage);
  const main = h('main', { class: 'selfdraw', 'aria-label': title || 'Self analysis' },
    top, h('div', { class: 'sd-view' }, stage, side, colours, rail, hint, scrub), transport);
  syncPlay(); syncEdit(); syncTools(); syncBody(); syncCompare(); syncRec();
  raf = requestAnimationFrame(tick);
  main._sd = { panes }; // read by the test driver (scratchpad/r24/draw.cjs)
  document.documentElement.dataset.sd = '1';
  return {
    els: [main],
    dispose: () => {
      gone = true; cancelAnimationFrame(raf); ro.disconnect(); clearTimeout(hintTimer);
      document.removeEventListener('keydown', onKey);
      delete document.documentElement.dataset.sd;
      if (rec) try { rec.stop(); } catch { /* ignore */ }
      for (const P of panes) { P.video.pause(); URL.revokeObjectURL(P.src); }
    },
  };
}
