// The kinematic sequence: how fast the pelvis, the torso, the lead arm and the club turn, frame by frame, with the swing
// positions marked, each peak lettered and the order they peak in at the top. Follows the viewer's clock and scrubs it.
import { h, s, clear } from './dom.js';
import { LOOK } from './look.js';

const LINES = [['pelvis', 'P', 'Pelvis', LOOK.pelvis], ['thorax', 'T', 'Torso', LOOK.thorax], ['arm', 'A', 'Arm', LOOK.arm], ['club', 'C', 'Club head', LOOK.head]];
const isNum = Number.isFinite, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const short = (v) => (Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(v));

/** R: an analysed swing. onScrub(t): the chart was dragged to master time t. */
export function seqChart(R, { onScrub } = {}) {
  const q = R.sequence; if (!q?.t?.length) return null;
  const P = R.P, tI = P.P7.t, T = q.t.map((x) => x + tI), t0 = P.P1.t, tEnd = Math.min(T[T.length - 1], Math.max(tI + 0.12, Math.min(P.P9?.t ?? Infinity, tI + 0.28)));
  const rows = LINES.filter(([id]) => q[id]?.some(isNum)), ka = T.findIndex((x) => x >= t0), kb = T.length - 1 - [...T].reverse().findIndex((x) => x <= tEnd);
  let lo = -200, hi = 800; for (const [id] of rows) for (let k = ka; k <= kb; k++) if (isNum(q[id][k])) { lo = Math.min(lo, q[id][k]); hi = Math.max(hi, q[id][k]); }
  const step = hi - lo > 2400 ? 500 : hi - lo > 1200 ? 250 : 200; lo = Math.floor(lo / step) * step; hi = Math.ceil((hi * 1.04) / step) * step;
  const svg = s('svg', { class: 'st-ks-svg', role: 'img', 'aria-label': `Kinematic sequence. Peak order: ${q.order.map((id) => LINES.find((l) => l[0] === id)[2].toLowerCase()).join(', ')}` });
  const foot = h('div', { class: 'st-ks-key' }, rows.map(([, , name, c]) => h('span', {}, h('i', { style: { background: c } }), name)));
  const el = h('div', { class: 'st-ks' }, svg, foot);
  let X = null, W = 0, H = 0, now = t0, cursor = null, pad = [0, 0, 0];
  const m = { l: 40, r: 14, t: 40, b: 20 };

  function draw() {
    const box = svg.getBoundingClientRect(); W = Math.round(box.width); H = Math.round(box.height); if (W < 60 || H < 60) return;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); clear(svg);
    X = (t) => m.l + ((t - t0) / (tEnd - t0)) * (W - m.l - m.r); const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b), g = [], txt = (x, y, str, o = {}) => s('text', { x, y, 'font-size': 10, fill: 'rgba(237,237,239,.62)', ...o }, str);
    g.push(txt(8, 14, 'Degrees/sec'));
    const every = (H - m.t - m.b) / ((hi - lo) / step) < 15 ? 2 : 1;
    for (let v = lo, i = 0; v <= hi + 1; v += step, i++) { g.push(s('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'rgba(237,237,239,.5)' : 'rgba(237,237,239,.12)' })); if (v === 0 || Math.round((v - 0) / step) % every === 0) g.push(txt(m.l - 6, Y(v) + 3.5, short(v), { 'text-anchor': 'end' })); }
    const ticks = []; for (let x = 0; x <= tEnd - t0 + 1e-6; x += 0.2) ticks.push(x);
    ticks.forEach((x, i) => g.push(txt(X(t0 + x), H - m.b + 14, (x ? x.toFixed(1) : '0') + (i === ticks.length - 1 ? ' s' : ''), { 'text-anchor': 'middle' })));
    // the top and impact are always named, the others where there is room beside them
    const taken = [], free = (x) => taken.every((z) => Math.abs(z - x) > 18), spots = ['P4', 'P7', 'P2', 'P3', 'P5', 'P6', 'P8'].filter((p) => isNum(P[p]?.t) && P[p].t >= t0 && P[p].t <= tEnd);
    for (const p of spots) { const x = X(P[p].t), main = /P[47]/.test(p); g.push(s('line', { x1: x, x2: x, y1: m.t - 4, y2: H - m.b, stroke: main ? 'rgba(237,237,239,.72)' : 'rgba(237,237,239,.3)', 'stroke-dasharray': '3 3' })); if (main || free(x)) { g.push(txt(x, m.t - 9, p, { 'text-anchor': 'middle', ...(main ? { fill: '#EDEDEF' } : {}) })); taken.push(x); } }
    for (const [id, , , c] of rows) { let d = '', pen = false; for (let k = ka; k <= kb; k++) { const v = q[id][k]; if (!isNum(v)) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(T[k]).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; } g.push(s('path', { d, fill: 'none', stroke: c, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...(id === 'club' ? { 'stroke-dasharray': '7 4' } : {}) })); }
    // each peak lettered, above its dot or beside it where another letter is in the way, and the order they come in
    const dots = rows.map(([id, L, , c]) => ({ pk: q.peaks[id], L, c })).filter((d) => d.pk).map((d) => ({ ...d, x: X(tI + d.pk.tMs / 1000), y: Y(d.pk.v) })).sort((a, b) => a.x - b.x), full = [...taken.map((x) => [x - 7, 0, x + 7, m.t - 7]), ...dots.map((d) => [d.x - 3, d.y - 3, d.x + 3, d.y + 3])], hits = (b) => full.some((z) => b[0] < z[2] && b[2] > z[0] && b[1] < z[3] && b[3] > z[1]);
    for (const { x, y, L, c } of dots) {
      const [box, at] = [[[x - 4, y - 15, x + 4, y - 6], 'middle'], [[x + 5, y - 5, x + 13, y + 4], 'start'], [[x - 13, y - 5, x - 5, y + 4], 'end'], [[x - 4, y + 6, x + 4, y + 15], 'middle']].find(([b]) => !hits(b) && b[2] < W - 2) || [[x - 4, y - 15, x + 4, y - 6], 'middle']; full.push(box);
      g.push(s('circle', { cx: x, cy: y, r: 2.6, fill: c })); g.push(txt(at === 'middle' ? x : at === 'start' ? box[0] : box[2], box[3] - 1, L, { 'text-anchor': at, fill: c, 'font-weight': 700, 'font-size': 11, stroke: '#050506', 'stroke-width': 2.5, 'paint-order': 'stroke' }));
    }
    const ord = q.order.filter((id) => rows.some((r) => r[0] === id)), kids = []; ord.forEach((id, i) => { const [, L, , c] = LINES.find((l) => l[0] === id); if (i) kids.push(s('tspan', { fill: 'rgba(237,237,239,.5)' }, ' - ')); kids.push(s('tspan', { fill: c, 'font-weight': 700 }, L)); });
    g.push(s('text', { x: W - m.r, y: 14, 'text-anchor': 'end', 'font-size': 11 }, kids));
    cursor = s('g', {}); g.push(cursor); svg.append(...g); setT(now);
  }

  function setT(t) {
    now = t; if (!cursor) return; clear(cursor); if (t < t0 - 0.02 || t > tEnd + 0.02) return;
    let k = ka; while (k < kb && Math.abs(T[k + 1] - t) <= Math.abs(T[k] - t)) k++;
    const x = X(clamp(t, t0, tEnd)), right = x > W * 0.62; cursor.append(s('line', { x1: x, x2: x, y1: m.t - 4, y2: H - m.b, stroke: LOOK.gold, 'stroke-width': 1.6 }));
    rows.forEach(([id, L, , c], i) => { const v = q[id][k]; cursor.append(s('text', { x: x + (right ? -6 : 6), y: m.t + 10 + i * 13, 'text-anchor': right ? 'end' : 'start', 'font-size': 10.5, 'font-weight': 700, fill: c, stroke: '#050506', 'stroke-width': 3, 'paint-order': 'stroke' }, `${L}: ${isNum(v) ? Math.round(v) : '–'}`)); });
  }

  let on = false; const go = (e) => { if (!X) return; const r = svg.getBoundingClientRect(); onScrub?.(clamp(t0 + ((e.clientX - r.left - m.l) / (W - m.l - m.r)) * (tEnd - t0), t0, tEnd)); };
  svg.addEventListener('pointerdown', (e) => { on = true; svg.setPointerCapture?.(e.pointerId); go(e); }); svg.addEventListener('pointermove', (e) => { if (on) go(e); });
  for (const n of ['pointerup', 'pointercancel']) svg.addEventListener(n, () => { on = false; });
  const ro = new ResizeObserver(draw); ro.observe(svg);
  return { el, setT, /** a, b: under the bar and the controls; c: a button stands in the top right corner, this wide */
    setPad: (a, b, c = 0) => { if (pad[0] === a && pad[1] === b && pad[2] === c) return; pad = [a, b, c]; el.style.paddingTop = `${a}px`; el.style.paddingBottom = `${b}px`; el.style.paddingRight = c ? `${c}px` : ''; }, dispose: () => ro.disconnect() };
}
