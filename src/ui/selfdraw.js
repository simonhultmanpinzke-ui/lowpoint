// Draw on your own video: lines, angles, circles and a free pen over the swing, with slow motion and
// frame-by-frame stepping. Nothing is measured by the app here; the golfer reads the swing themselves.
// Drawings are kept in the video's own coordinates (0..1), so they stay put when the screen turns.
import { h, s } from './dom.js';

const COLORS = [['Orange', '#FF5A1F'], ['White', '#FFFFFF'], ['Blue', '#4C6FFF'], ['Gold', '#FFD23F']];
const TOOLS = [
  ['line', 'Line', 'M5 19L19 5'],
  ['angle', 'Angle', 'M5 5l4 14h11M9.8 14.5a5 5 0 0 1 3.9 4.3'],
  ['circle', 'Circle', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16'],
  ['pen', 'Pen', 'M4 18c3-9 5 3 8-4s4-7 8-6'],
];
const SPEEDS = [[1, '1×'], [0.5, '½'], [0.25, '¼'], [0.125, '⅛']];
const STEP = 1 / 30;

/** The angle at b, between b→a and b→c, in degrees (0..180), in picture pixels. */
export function angleAt(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  const m = Math.hypot(...u) * Math.hypot(...v);
  if (!m) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / m))) * 180) / Math.PI;
}

export function drawScreen({ topBar, go, blob, title }) {
  const src = URL.createObjectURL(blob);
  const video = h('video', { class: 'sd-video', playsinline: true, muted: true, loop: true, preload: 'auto', src });
  video.muted = true;
  const canvas = h('canvas', { class: 'sd-canvas', 'aria-label': 'Drawing area over the video' });
  const stage = h('div', { class: 'sd-stage' }, video, canvas);
  let tool = 'line', color = COLORS[0][1], shapes = [], cur = null, speed = 1, gone = false, raf = 0;

  // ----- geometry: where the picture sits inside the stage -----
  const box = () => {
    const W = stage.clientWidth, H = stage.clientHeight, vw = video.videoWidth || 16, vh = video.videoHeight || 9;
    const k = Math.min(W / vw, H / vh), w = vw * k, hh = vh * k;
    return { x: (W - w) / 2, y: (H - hh) / 2, w, h: hh, W, H };
  };
  const toN = (e) => { const r = stage.getBoundingClientRect(), b = box(); return [(e.clientX - r.left - b.x) / b.w, (e.clientY - r.top - b.y) / b.h]; };
  const paint = () => {
    const b = box(), dpr = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(b.W * dpr) || canvas.height !== Math.round(b.H * dpr)) { canvas.width = Math.round(b.W * dpr); canvas.height = Math.round(b.H * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, b.W, b.H);
    const P = (p) => [b.x + p[0] * b.w, b.y + p[1] * b.h];
    for (const sh of cur ? [...shapes, cur] : shapes) {
      g.strokeStyle = sh.color; g.fillStyle = sh.color; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
      g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 3;
      const pts = sh.pts.map(P);
      g.beginPath();
      if (sh.tool === 'circle' && pts.length > 1) g.arc(pts[0][0], pts[0][1], Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), 0, Math.PI * 2);
      else { pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); }
      g.stroke();
      if (sh.tool === 'angle') {
        for (const p of pts) { g.beginPath(); g.arc(p[0], p[1], 4, 0, Math.PI * 2); g.fill(); }
        if (pts.length === 3) {
          const [a, v, c] = pts, deg = angleAt(a, v, c);
          const a0 = Math.atan2(a[1] - v[1], a[0] - v[0]), a1 = Math.atan2(c[1] - v[1], c[0] - v[0]);
          let dlt = a1 - a0; while (dlt > Math.PI) dlt -= 2 * Math.PI; while (dlt < -Math.PI) dlt += 2 * Math.PI;
          g.beginPath(); g.arc(v[0], v[1], 22, a0, a0 + dlt, dlt < 0); g.stroke();
          const mid = a0 + dlt / 2, tx = v[0] + Math.cos(mid) * 46, ty = v[1] + Math.sin(mid) * 46;
          const txt = Math.round(deg) + '°';
          g.font = '600 15px "Plex Mono", ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
          const tw = g.measureText(txt).width + 12;
          g.shadowBlur = 0; g.fillStyle = 'rgba(20,20,20,0.82)'; g.fillRect(tx - tw / 2, ty - 12, tw, 24);
          g.fillStyle = sh.color; g.fillText(txt, tx, ty + 1);
        }
      }
    }
    g.shadowBlur = 0;
  };

  // ----- drawing -----
  const hint = h('p', { class: 'sd-hint', 'aria-live': 'polite' });
  const setHint = () => {
    hint.textContent = tool === 'angle'
      ? (cur ? (cur.pts.length === 1 ? 'Now tap the corner of the angle.' : 'Tap the end of the second line.') : 'Angle: tap three points. The middle one is the corner.')
      : tool === 'line' ? 'Line: drag from one end to the other.' : tool === 'circle' ? 'Circle: drag out from its centre.' : 'Pen: draw freely.';
  };
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = toN(e);
    if (tool === 'angle') {
      if (!cur) cur = { tool, color, pts: [p] };
      else cur.pts.push(p);
      if (cur.pts.length === 3) { shapes.push(cur); cur = null; }
      setHint(); paint(); return;
    }
    video.pause(); syncPlay();
    canvas.setPointerCapture?.(e.pointerId);
    dragging = true;
    cur = { tool, color, pts: tool === 'pen' ? [p] : [p, p] };
    paint();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || !cur) return;
    const p = toN(e);
    if (cur.tool === 'pen') cur.pts.push(p); else cur.pts[1] = p;
    paint();
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (cur) {
      const b = box(), a = cur.pts[0], z = cur.pts[cur.pts.length - 1];
      // a tap with no drag is not a shape
      if (cur.tool === 'pen' ? cur.pts.length > 2 : Math.hypot((z[0] - a[0]) * b.w, (z[1] - a[1]) * b.h) > 6) shapes.push(cur);
      cur = null; paint(); syncEdit();
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // ----- tools -----
  const toolBtns = TOOLS.map(([id, name, d]) => h('button', { class: 'sd-tool', 'aria-pressed': String(id === tool), 'aria-label': name, title: name,
    onclick: () => { tool = id; cur = null; toolBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(TOOLS[i][0] === id))); setHint(); paint(); } },
    s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d })), h('span', {}, name)));
  const colBtns = COLORS.map(([name, c]) => h('button', { class: 'sd-col', style: { '--c': c }, 'aria-pressed': String(c === color), 'aria-label': name + ' ink',
    onclick: () => { color = c; if (cur) cur.color = c; colBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(COLORS[i][1] === c))); paint(); } }));
  const undo = h('button', { class: 'sd-act', onclick: () => { if (cur) cur = null; else shapes.pop(); setHint(); paint(); syncEdit(); } }, 'Undo');
  const wipe = h('button', { class: 'sd-act', onclick: () => { shapes = []; cur = null; setHint(); paint(); syncEdit(); } }, 'Clear');
  const syncEdit = () => { const none = !shapes.length && !cur; undo.disabled = none; wipe.disabled = none; };

  // ----- transport -----
  const icon = (d) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d }));
  const playBtn = h('button', { class: 'sd-play', 'aria-label': 'Play' });
  const syncPlay = () => { const p = video.paused; playBtn.replaceChildren(icon(p ? 'M8 5v14l11-7z' : 'M7 5h4v14H7zM13 5h4v14h-4z')); playBtn.setAttribute('aria-label', p ? 'Play' : 'Pause'); };
  playBtn.addEventListener('click', () => { if (video.paused) video.play().catch(() => {}); else video.pause(); syncPlay(); });
  const stepBy = (dir) => { video.pause(); syncPlay(); const d = video.duration || 0; video.currentTime = Math.max(0, Math.min(d ? d - 0.001 : 0, video.currentTime + dir * STEP)); };
  const back = h('button', { class: 'sd-step', 'aria-label': 'One frame back', onclick: () => stepBy(-1) }, icon('M15 6l-6 6 6 6'));
  const fwd = h('button', { class: 'sd-step', 'aria-label': 'One frame forward', onclick: () => stepBy(1) }, icon('M9 6l6 6-6 6'));
  const seek = h('input', { class: 'sd-seek', type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Position in the video' });
  seek.addEventListener('input', () => { video.pause(); syncPlay(); if (video.duration) video.currentTime = (seek.value / 1000) * video.duration; });
  const time = h('span', { class: 'sd-time num' }, '0.00 s');
  const spBtns = SPEEDS.map(([v, label]) => h('button', { class: 'sd-speed', 'aria-pressed': String(v === speed), 'aria-label': `Speed ${label}`,
    onclick: () => { speed = v; video.playbackRate = v; spBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i][0] === v))); } }, label));
  const tick = () => {
    if (gone) return;
    if (video.duration && document.activeElement !== seek) seek.value = String(Math.round((video.currentTime / video.duration) * 1000));
    time.textContent = video.currentTime.toFixed(2) + ' s';
    raf = requestAnimationFrame(tick);
  };
  // a phone shows no picture until the video has played: start it and stop at once, so the first frame is there
  const note = h('p', { class: 'sd-note', hidden: true }, 'This video could not be opened here. Try another one, or one filmed with this phone.');
  stage.append(note);
  video.addEventListener('loadedmetadata', () => {
    paint();
    const p = video.play();
    const hold = () => { video.pause(); try { video.currentTime = 0.01; } catch { /* ignore */ } syncPlay(); };
    if (p && p.then) p.then(hold, hold); else hold();
  });
  video.addEventListener('error', () => { note.hidden = false; });
  video.load();
  video.addEventListener('play', syncPlay); video.addEventListener('pause', syncPlay);
  const ro = new ResizeObserver(paint); ro.observe(stage);

  const main = h('main', { class: 'selfdraw' },
    stage, hint,
    h('div', { class: 'sd-bar sd-transport' }, back, playBtn, fwd, seek, time),
    h('div', { class: 'sd-bar' }, h('div', { class: 'sd-group', role: 'group', 'aria-label': 'Speed' }, spBtns), h('div', { class: 'sd-group sd-right' }, undo, wipe)),
    h('div', { class: 'sd-bar' }, h('div', { class: 'sd-group', role: 'group', 'aria-label': 'Tool' }, toolBtns), h('div', { class: 'sd-group sd-right', role: 'group', 'aria-label': 'Ink' }, colBtns)));
  syncPlay(); syncEdit(); setHint(); raf = requestAnimationFrame(tick);
  return { els: [topBar(title || 'Draw on your swing', h('button', { class: 'btn sm', onclick: () => go('library') }, 'Library')), main], dispose: () => { gone = true; cancelAnimationFrame(raf); ro.disconnect(); video.pause(); URL.revokeObjectURL(src); } };
}
