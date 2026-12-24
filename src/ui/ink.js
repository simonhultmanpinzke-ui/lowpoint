// Drawing on the swing viewer: arrows, boxes, curved arrows, circles and words over whatever it shows, 3D included. The
// compass opens the tools; with them open a finger draws, with them shut it turns the figure or scrubs the video again.
// A drawing can be tapped afterwards: its ends drag to new places, its body drags the whole thing.
import { density } from '../util/device.js';
import { h, s } from './dom.js';
import { handlesOf, moveHandle, paintShape, hitShape, thinStroke } from './shapes.js';

const TOOLS = [
  ['arrow', 'Arrow', '#FF2D2D', 'M19 17L6 8M6 8l1.2 5.4M6 8l5.4-.6'],
  ['rect', 'Box', '#3DD968', 'M4 7h16v10H4z'],
  ['penArrow', 'Curved arrow', '#FFE033', 'M3 14c2.5-6 5.5-6 8.5-2s5.5 4 8-1M19.5 11l-3.6.2M19.5 11l.9 3.5'],
  ['circle', 'Circle', '#22D3EE', 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14'],
  ['text', 'Words', '#EDEDEF', null],
];
const COMPASS = 'M12 3.2a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4M11.3 6.6L7 19.5M12.7 6.6L17 19.5M9 14.5a8 8 0 0 0 6 0';
const svg = (d) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d }));

/** stage: the element drawn over. onOpen(open): the tools were opened or shut. The rail takes the place of the viewer's
 *  own tools while they are open, so nothing lies on the picture; time still moves, to draw on another moment. */
export function createInk(stage, { onOpen } = {}) {
  let tool = 'arrow', open = false, cur = null, sel = null, shapes = [];
  const back = [], boxes = new WeakMap();
  const cv = h('canvas', { class: 'st-ink', 'aria-label': 'Drawings' });
  const X = (p) => [p[0] * cv.clientWidth, p[1] * cv.clientHeight];
  const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const keep = () => { back.push(shapes.map((q) => ({ ...q, pts: q.pts.map((p) => p.slice()) }))); if (back.length > 60) back.shift(); };

  function paint(ctx = null, scale = 0) {
    const w = cv.clientWidth, ht = cv.clientHeight; if (!w || !ht) return;
    let g = ctx;
    if (!g) {
      const d = Math.min(3, density()); if (cv.width !== Math.round(w * d) || cv.height !== Math.round(ht * d)) { cv.width = Math.round(w * d); cv.height = Math.round(ht * d); }
      g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, ht);
    } else { g.save(); g.scale(scale, scale); }
    for (const q of cur ? [...shapes, cur] : shapes) { const bb = paintShape(g, q, X); if (bb) boxes.set(q, bb); }
    if (!ctx && sel && open) for (const p of handlesOf(sel).map(X)) { g.beginPath(); g.arc(p[0], p[1], 8, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = sel.color; g.stroke(); }
    if (ctx) g.restore();
    undo.disabled = !back.length; wipe.disabled = !shapes.length;
  }

  function words(q, fresh) {
    const p = X(q.pts[0]), old = q.text || '', input = h('input', { class: 'st-words', type: 'text', value: old, maxlength: 60, 'aria-label': 'Words', enterkeyhint: 'done' });
    Object.assign(input.style, { left: `${Math.max(8, Math.min(cv.clientWidth - 190, p[0]))}px`, top: `${Math.max(8, p[1] - 18)}px` });
    q.text = ''; let done = false;
    const end = () => { if (done) return; done = true; const v = input.value.trim(); input.remove(); if (v) q.text = v; else if (fresh) { shapes = shapes.filter((z) => z !== q); back.pop(); } else q.text = old; if (!shapes.includes(sel)) sel = null; paint(); };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(); if (e.key === 'Escape') { input.value = old; end(); } });
    input.addEventListener('blur', end); stage.append(input); input.focus();
  }

  let drag = null, q0 = null, moved = false;
  cv.addEventListener('pointerdown', (e) => {
    if (!open || !e.isPrimary) return; e.preventDefault(); cv.setPointerCapture?.(e.pointerId); const q = at(e), n = [q[0] / cv.clientWidth, q[1] / cv.clientHeight]; q0 = q; moved = false; drag = null;
    const ends = sel ? handlesOf(sel).map(X) : [], i = ends.findIndex((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 24), hit = i >= 0 ? sel : [...shapes].reverse().find((z) => hitShape(z, q, X, boxes.get(z)));
    if (hit) { keep(); drag = { z: hit, i, last: n, again: sel === hit }; sel = hit; }
    else { sel = null; if (tool !== 'text') cur = { tool, color: TOOLS.find((t) => t[0] === tool)[2], w: 4, pts: tool === 'penArrow' ? [n] : [n, n.slice()] }; }
    paint();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!q0 || !e.isPrimary) return; const q = at(e), n = [q[0] / cv.clientWidth, q[1] / cv.clientHeight]; if (Math.hypot(q[0] - q0[0], q[1] - q0[1]) > 5) moved = true;
    if (cur) { if (cur.tool === 'penArrow') cur.pts.push(n); else cur.pts[1] = n; }
    else if (drag && moved) { if (drag.i >= 0) moveHandle(drag.z, drag.i, n); else { const d = [n[0] - drag.last[0], n[1] - drag.last[1]]; drag.z.pts = drag.z.pts.map((p) => [p[0] + d[0], p[1] + d[1]]); } drag.last = n; }
    paint();
  });
  const up = (e) => {
    if (!q0 || !e.isPrimary) return; const q = at(e);
    if (cur) {
      const b = { w: cv.clientWidth, h: cv.clientHeight }, A = X(cur.pts[0]), big = cur.tool === 'penArrow' ? cur.pts.length > 3 : Math.hypot(q[0] - A[0], q[1] - A[1]) > 8;
      if (big && e.type === 'pointerup') { keep(); if (cur.tool === 'penArrow') cur.pts = thinStroke(cur.pts, b); shapes.push(cur); }
      cur = null;
    } else if (drag) { if (!moved) { back.pop(); if (drag.again && drag.z.tool === 'text') words(drag.z, false); } }
    else if (tool === 'text' && !moved && e.type === 'pointerup') { keep(); const z = { tool: 'text', color: TOOLS[4][2], w: 4, text: '', pts: [[q[0] / cv.clientWidth, q[1] / cv.clientHeight]] }; shapes.push(z); sel = z; words(z, true); }
    q0 = drag = null; paint();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  const tools = TOOLS.map(([id, name, c, d]) => h('button', { type: 'button', class: 'st-tool', 'data-tool': id, style: { '--c': c }, 'aria-label': name, title: name, onclick: () => { tool = id; sel = null; sync(); paint(); } }, d ? svg(d) : h('span', {}, 'Aa')));
  const undo = h('button', { type: 'button', class: 'st-tool st-word', onclick: () => { if (back.length) { shapes = back.pop(); sel = null; paint(); } } }, 'Undo');
  const wipe = h('button', { type: 'button', class: 'st-tool st-word', onclick: () => { if (shapes.length) { keep(); shapes = []; sel = null; paint(); } } }, 'Clear');
  const done = h('button', { type: 'button', class: 'st-tool st-word st-fin', onclick: () => { setOpen(false); btn.focus({ preventScroll: true }); } }, 'Done');
  const rail = h('div', { class: 'st-rail', role: 'toolbar', 'aria-label': 'Drawing tools', hidden: true }, tools, undo, wipe, done);
  const btn = h('button', { type: 'button', class: 'st-ib st-compass', 'aria-label': 'Draw on the swing', title: 'Draw', 'aria-pressed': 'false', onclick: () => setOpen(!open) }, svg(COMPASS));
  const sync = () => { for (const b of tools) b.setAttribute('aria-pressed', String(b.dataset.tool === tool)); };
  function setOpen(on) { open = on; sel = null; rail.hidden = !on; btn.setAttribute('aria-pressed', String(on)); cv.classList.toggle('on', on); sync(); paint(); onOpen?.(on); }
  const ro = new ResizeObserver(() => paint()); ro.observe(stage); sync();
  return { canvas: cv, btn, rail, setOpen, paint, isOpen: () => open, any: () => shapes.length > 0, clear: () => { keep(); shapes = []; sel = null; paint(); }, dispose: () => ro.disconnect() };
}
