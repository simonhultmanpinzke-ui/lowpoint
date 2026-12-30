// Charts: tour-band ruler, line charts with crosshair, and x–y path charts. Plain SVG, text in text inks.
import { units } from './units.js';
import { h, s } from './dom.js';
import { fmtVal } from './dom.js';
import { notch } from './feel.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------------------------------------
// Tour band: where your value sits against the tour range, with the model-swing marks.

/** Drawn at the width it stands in, and again when that changes, so its marks and words keep their size. */
export function tourBand(o) {
  const el = h('div', { class: 'band' }, bandSvg(o));
  let was = 0;
  new ResizeObserver(() => { const W = Math.round(el.clientWidth); if (W > 60 && W !== was) { was = W; el.replaceChildren(bandSvg({ ...o, W })); } }).observe(el);
  return el;
}

function bandSvg({ v, ref, unit, others = [], W = 260, words = false, tone = 'var(--ink)', tight = false }) {
  const H = 34, padX = 6;
  const vals = [v, ref?.lo, ref?.hi, ref?.mean, ...others.map((o) => o.v)].filter(isNum);
  if (!vals.length) return '';
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(hi - lo, ref ? (ref.hi - ref.lo) * 0.8 : 1, 1e-3);
  lo -= span * 0.18; hi += span * 0.18;
  const X = (x) => padX + (x - lo) / (hi - lo) * (W - 2 * padX);
  const y = 13;
  const kids = [s('line', { x1: padX, x2: W - padX, y1: y, y2: y, stroke: 'var(--hair-strong)', 'stroke-width': 1 })];
  if (ref) {
    kids.push(s('rect', { x: X(ref.lo), y: y - 6, width: Math.max(2, X(ref.hi) - X(ref.lo)), height: 12, rx: 4, fill: 'var(--band)' },
      s('title', {}, `Tour range ${fmtVal(ref.lo, unit)} to ${fmtVal(ref.hi, unit)}`)));
    if (isNum(ref.mean)) kids.push(s('line', { x1: X(ref.mean), x2: X(ref.mean), y1: y - 6, y2: y + 6, stroke: 'var(--ink-3)', 'stroke-width': 1.5 }, s('title', {}, `Tour average ${fmtVal(ref.mean, unit)}`)));
  }
  // the T / A letters sit under their marks, pushed apart when two marks nearly meet so they never overprint
  const marks = others.filter((o) => isNum(o.v)).map((o) => ({ o, x: X(o.v), lx: X(o.v) })).sort((a, b) => a.x - b.x);
  const gap = 11;
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1], b = marks[i];
    if (b.lx - a.lx < gap) { const mid = (a.lx + b.lx) / 2; a.lx = mid - gap / 2; b.lx = mid + gap / 2; }
  }
  for (const { o, x, lx } of marks) {
    kids.push(s('g', {},
      s('path', { d: `M${x} ${y + 8} l-4 7 h8z`, fill: 'var(--ink-2)' }),
      s('text', { x: Math.max(5, Math.min(W - 5, lx)), y: y + 25, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--ink-2)', 'font-weight': 600 }, o.short),
      s('title', {}, `${o.name}: about ${fmtVal(o.v, unit)}`)));
  }
  if (isNum(v)) kids.push(s('circle', { cx: X(v), cy: y, r: tight ? 7 : 6, fill: tone, stroke: 'var(--surface)', 'stroke-width': 2 }, s('title', {}, `You: ${fmtVal(v, unit)}`)));
  // said in words where the marks stand alone: which is you, which is the tour
  if (words && ref && isNum(v) && !marks.length) {
    const mid = Math.max(18, Math.min(W - 18, (X(ref.lo) + X(ref.hi)) / 2)), gapW = 38;
    let you = Math.max(12, Math.min(W - 12, X(v)));
    if (Math.abs(you - mid) < gapW) { you = v <= (ref.lo + ref.hi) / 2 ? mid - gapW : mid + gapW; you = Math.max(12, Math.min(W - 12, you)); }
    const w = (x, tx, b) => s('text', { x, y: y + 24, 'text-anchor': 'middle', 'font-size': 12, fill: b ? 'var(--ink)' : 'var(--ink-2)', 'font-weight': b ? 600 : 400 }, tx);
    kids.push(w(you, 'You', true), w(mid, 'Tour'));
  }
  const svg = s('svg', { viewBox: `0 0 ${W} ${tight && !marks.length ? 26 : H + 8}`, role: 'img', 'aria-label': `You ${fmtVal(v, unit)}; tour ${ref ? fmtVal(ref.lo, unit) + ' to ' + fmtVal(ref.hi, unit) : 'no reference'}` }, kids);
  return svg;
}

/** One measurement on two days: the tour range, an open dot for then, an arrow to a full dot for now. */
export function moveBand(o) {
  const el = h('div', { class: 'band move ' + o.how }); let was = 0;
  const draw = (W) => {
    const { v, ref, unit } = o, H = 40, pad = 9, y = 12, vals = [v, o.was, ref.lo, ref.hi], lo0 = Math.min(...vals), hi0 = Math.max(...vals), sp = Math.max(hi0 - lo0, 1e-3) * 0.08, lo = lo0 - sp, hi = hi0 + sp;
    const X = (x) => pad + ((x - lo) / (hi - lo)) * (W - 2 * pad), a = X(o.was), b = X(v), dir = Math.sign(b - a) || 1, far = Math.abs(b - a), t = (X(ref.lo) + X(ref.hi)) / 2;
    const kids = [s('line', { class: 'mv-base', x1: pad, x2: W - pad, y1: y, y2: y }), s('rect', { class: 'mv-tour', x: X(ref.lo), y: y - 7, width: Math.max(3, X(ref.hi) - X(ref.lo)), height: 14, rx: 4 })];
    if (far > 22) kids.push(s('path', { class: 'mv-arrow', d: `M${a + dir * 7} ${y}H${b - dir * 11}m${-dir * 5} -4.5l${dir * 5} 4.5l${-dir * 5} 4.5` }));
    kids.push(s('circle', { class: 'mv-then', cx: a, cy: y, r: 5 }), s('circle', { class: 'mv-now', cx: b, cy: y, r: 7 }));
    // the names under their marks, pushed apart where they would touch; the tour gives way first
    const at = [{ x: b, t: 'Now', c: 'on', w: 30 }, { x: a, t: 'Then', c: '', w: 32 }, { x: t, t: 'Tour', c: '', w: 32 }], put = [];
    if (Math.abs(at[0].x - at[1].x) < 36) { const m = (a + b) / 2; at[0].x = m + dir * 18; at[1].x = m - dir * 18; }
    for (const w of at) { w.x = Math.max(w.w / 2, Math.min(W - w.w / 2, w.x)); if (w.t === 'Tour' && put.some((q) => Math.abs(q.x - w.x) < 36)) { const l = X(ref.lo) + 16, r = X(ref.hi) - 16, free = [r, l].find((x) => x > 16 && x < W - 16 && !put.some((q) => Math.abs(q.x - x) < 36)); if (free == null) continue; w.x = free; } put.push(w); }
    kids.push(...put.map((w) => s('text', { class: 'mv-t ' + w.c, x: w.x, y: y + 24, 'text-anchor': 'middle' }, w.t)));
    el.replaceChildren(s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${o.label}: ${fmtVal(o.was, unit)} then, ${fmtVal(v, unit)} now; tour ${fmtVal(ref.lo, unit)} to ${fmtVal(ref.hi, unit)}` }, kids));
  };
  draw(280);
  new ResizeObserver(() => { const W = Math.round(el.clientWidth); if (W > 60 && W !== was) { was = W; draw(W); } }).observe(el);
  return el;
}

// ---------------------------------------------------------------------------------------------
// Line chart with a hover crosshair.

const cm = (v) => (isNum(v) ? v * 2.54 : v);
let tipEl = null;
function tip() { if (!tipEl) { tipEl = h('div', { class: 'tip', role: 'status' }); tipEl.style.display = 'none'; document.body.append(tipEl); } return tipEl; }

/**
 * @param o { series:[{name,color,x[],y[]}], xLabel, yLabel, unit, xUnit, marks:[{x,label}], height, W, yZero }
 */
export function lineChart(o) {
  if (o.unit === 'in' && units() === 'cm') o = { ...o, unit: 'cm', series: o.series.map((q) => ({ ...q, y: Array.from(q.y, cm) })) };
  // drawn about as wide as it stands, so the words keep their size on a phone
  const W = o.W || (window.innerWidth < 700 ? 380 : 640), H = o.height || 240, m = { l: W < 500 ? 38 : 48, r: 14, t: o.marks?.length ? 24 : 10, b: 34 };
  // the height is set by what is drawn: a value outside the stretch shown used to squash the lines
  const inX = (x) => isNum(x) && x >= (o.xMin ?? -Infinity) && x <= (o.xMax ?? Infinity);
  const xs = o.series.flatMap((q) => q.x).filter(isNum), ys = o.series.flatMap((q) => q.y.filter((_, i) => inX(q.x[i]))).filter(isNum);
  if (!xs.length || !ys.length) return h('div', { class: 'empty' }, 'Not enough data for this chart.');
  let x0 = o.xMin ?? Math.min(...xs), x1 = o.xMax ?? Math.max(...xs);
  let y0 = Math.min(...ys, o.yZero ? 0 : Infinity), y1 = Math.max(...ys, o.yZero ? 0 : -Infinity);
  const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad;
  const ticks = niceTicks(y0, y1, 5);
  y0 = Math.min(y0, ticks[0]); y1 = Math.max(y1, ticks[ticks.length - 1]);
  const X = (x) => m.l + (x - x0) / (x1 - x0 || 1) * (W - m.l - m.r);
  const Y = (y) => m.t + (1 - (y - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
  const g = [];
  for (const t of ticks) {
    g.push(s('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: 'var(--hair)', 'stroke-width': 1 }));
    g.push(s('text', { x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--ink-2)', class: 'num' }, fmtTick(t)));
  }
  if (y0 < 0 && y1 > 0) g.push(s('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: 'var(--hair-strong)', 'stroke-width': 1 }));
  for (const t of niceTicks(x0, x1, 6)) {
    if (t < x0 || t > x1) continue;
    g.push(s('text', { x: X(t), y: H - m.b + 16, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--ink-2)', class: 'num' }, fmtTick(t)));
  }
  if (o.xLabel) g.push(s('text', { x: W - m.r, y: H - 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--ink-2)' }, o.xLabel));
  if (o.unit) g.push(s('text', { x: m.l - 8, y: H - 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--ink-2)' }, o.unit === '°' ? 'deg' : o.unit));
  let lastMk = -99;
  for (const mk of o.marks || []) {
    if (!isNum(mk.x) || mk.x < x0 || mk.x > x1) continue;
    g.push(s('line', { x1: X(mk.x), x2: X(mk.x), y1: m.t, y2: H - m.b, stroke: 'var(--hair-strong)', 'stroke-width': 1 }));
    // the names stand above the plot, clear of the lines; one that would touch the last one is left out
    if (X(mk.x) - lastMk < 22) continue; lastMk = X(mk.x);
    g.push(s('text', { x: X(mk.x), y: m.t - 9, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--ink-2)', 'font-weight': 600 }, mk.label));
  }
  for (const q of o.series) {
    let d = '';
    q.x.forEach((x, i) => { if (!isNum(x) || !isNum(q.y[i]) || x < x0 || x > x1) return; d += (d ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(q.y[i]).toFixed(1); });
    g.push(s('path', { d, fill: 'none', stroke: q.color, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (q.peak) g.push(s('circle', { cx: X(q.peak.x), cy: Y(q.peak.y), r: 4.5, fill: q.color, stroke: 'var(--surface)', 'stroke-width': 2 }));
  }
  const cross = s('line', { y1: m.t, y2: H - m.b, stroke: 'var(--ink-3)', 'stroke-width': 1, visibility: 'hidden' });
  const dots = o.series.map((q) => s('circle', { r: 4, fill: q.color, stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' }));
  const hit = s('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.aria || o.series.map((q) => q.name).join(', ') }, g, cross, dots, hit);
  // with o.read the key above the chart carries the values: at rest those at one moment (or each line's peak),
  // under a finger those under it, so nothing has to float beside the finger and cover the lines
  const near = (q, xv) => { let bi = -1, bd = Infinity; q.x.forEach((x, j) => { const dd = Math.abs(x - xv); if (dd < bd && isNum(q.y[j])) { bd = dd; bi = j; } }); return bi; };
  if (o.read) {
    const dec = o.unit === 'in' || o.unit === 'cm' ? 1 : 0, u = o.unit === 'in' || o.unit === 'cm' ? ' ' + o.unit : o.unit === '°' ? '°' : ''; // a speed's unit stands once, in the line above
    const say = (v) => (isNum(v) ? (Math.abs(v) < 0.5 / 10 ** dec ? 0 : v).toFixed(dec).replace('-', '−') + u : '–');
    const vals = o.series.map(() => h('b', { class: 'num' }));
    const when = h('p', { class: 'read-when' });
    const rest = () => {
      cross.setAttribute('visibility', 'hidden'); last = null; o.onAt?.(null);
      o.series.forEach((q, i) => {
        const j = o.read.peak ? -1 : near(q, o.read.x);
        vals[i].textContent = say(o.read.peak ? q.peak?.y : q.y[j]);
        if (j < 0) return dots[i].setAttribute('visibility', 'hidden');
        dots[i].setAttribute('cx', X(q.x[j])); dots[i].setAttribute('cy', Y(q.y[j])); dots[i].setAttribute('visibility', 'visible');
      });
      when.textContent = o.read.label;
    };
    // a finger that passes a named moment (the top, impact) feels it
    const stops = (o.marks || []).filter((k) => isNum(k.x)); let last = null;
    const at = (e) => {
      const r = svg.getBoundingClientRect(), px = Math.min(W - m.r, Math.max(m.l, (e.clientX - r.left) / r.width * W)), xv = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0);
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
      o.series.forEach((q, i) => { const j = near(q, xv); if (j < 0) return; vals[i].textContent = say(q.y[j]); dots[i].setAttribute('cx', X(q.x[j])); dots[i].setAttribute('cy', Y(q.y[j])); dots[i].setAttribute('visibility', 'visible'); });
      o.onAt?.(xv); if (last != null && stops.some((k) => (k.x - last) * (k.x - xv) <= 0 && last !== xv)) notch(); last = xv;
      const n = Math.abs(xv), t = o.xUnit === 'ms' ? `${n.toFixed(0)} ms` : `${n.toFixed(2)} s`;
      when.textContent = (n < (o.xUnit === 'ms' ? 4 : 0.004) ? 'At impact' : `${t} ${xv < 0 ? 'before' : 'after'} impact`) + (o.unit === '°/s' ? ', °/s' : '');
    };
    hit.style.touchAction = 'pan-y';
    hit.addEventListener('pointerdown', at); hit.addEventListener('pointermove', at);
    for (const k of ['pointerleave', 'pointerup', 'pointercancel']) hit.addEventListener(k, rest);
    rest();
    const key = h('div', { class: 'read-key' + (o.read.peak ? ' in-order' : '') }, o.series.map((q, i) => h('div', {}, h('span', {}, h('i', { style: { background: q.color } }), q.name), vals[i])));
    return h('div', { class: 'chart' }, when, key, svg);
  }
  const T = tip();
  hit.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * W;
    const xv = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0);
    cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
    T.replaceChildren(h('b', {}, `${fmtTick(xv)} ${o.xUnit || ''}`));
    o.series.forEach((q, i) => {
      let bi = -1, bd = Infinity;
      q.x.forEach((x, j) => { const dd = Math.abs(x - xv); if (dd < bd && isNum(q.y[j])) { bd = dd; bi = j; } });
      if (bi < 0) return;
      dots[i].setAttribute('cx', X(q.x[bi])); dots[i].setAttribute('cy', Y(q.y[bi])); dots[i].setAttribute('visibility', 'visible');
      T.append(h('div', {}, h('i', { style: { display: 'inline-block', width: '10px', height: '3px', background: q.color, marginRight: '6px', verticalAlign: 'middle', borderRadius: '2px' } }), `${q.name}: ${fmtTick(q.y[bi])} ${o.unit || ''}`));
    });
    T.style.display = 'block';
    T.style.left = Math.min(window.innerWidth - 270, e.clientX + 14) + 'px';
    T.style.top = e.clientY + 14 + 'px';
  });
  hit.addEventListener('pointerleave', () => { T.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); });
  const legend = o.series.length > 1 ? h('div', { class: 'legend' }, o.series.map((q) => h('span', {}, h('i', { style: { background: q.color } }), q.name))) : null;
  return h('div', { class: 'chart' }, legend, svg);
}

/**
 * x–y path chart with equal scales (e.g. a shoulder path seen down the line, or a putter path from above).
 * @param o { paths:[{name,color,pts:[[x,y]], dashed}], refLines:[{name, p0, p1, color}], xLabel, yLabel, unit, height }
 */
export function pathChart(o) {
  if (o.unit === 'in' && units() === 'cm') { const pt = (p) => [cm(p[0]), cm(p[1])]; o = { ...o, unit: 'cm', paths: o.paths.map((p) => ({ ...p, pts: p.pts.map(pt) })), refLines: (o.refLines || []).map((r) => ({ ...r, p0: pt(r.p0), p1: pt(r.p1) })) }; }
  const W = 420, H = o.height || 300, m = 34;
  const all = [...o.paths.flatMap((p) => p.pts), ...(o.refLines || []).flatMap((r) => [r.p0, r.p1])].filter((p) => isNum(p[0]) && isNum(p[1]));
  if (all.length < 2) return h('div', { class: 'empty' }, 'Not enough data for this chart.');
  let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
  let y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  const span = Math.max(x1 - x0, y1 - y0, 0.5) * 1.15;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const sc = Math.min(W - 2 * m, H - 2 * m) / span;
  const X = (x) => W / 2 + (x - cx) * sc;
  const Y = (y) => H / 2 - (y - cy) * sc;
  const g = [];
  // light grid every nice step
  const step = niceStep(span / 6);
  for (let v = Math.ceil((cx - span) / step) * step; v <= cx + span; v += step) { const x = X(v); if (x >= 0 && x <= W) g.push(s('line', { x1: x, x2: x, y1: 0, y2: H, stroke: 'var(--hair)' })); }
  for (let v = Math.ceil((cy - span) / step) * step; v <= cy + span; v += step) { const y = Y(v); if (y >= 0 && y <= H) g.push(s('line', { x1: 0, x2: W, y1: y, y2: y, stroke: 'var(--hair)' })); }
  g.push(s('text', { x: W - 6, y: H - 8, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--ink-2)' }, `grid ${fmtTick(step)} ${o.unit || ''}`));
  for (const r of o.refLines || []) g.push(s('line', { x1: X(r.p0[0]), y1: Y(r.p0[1]), x2: X(r.p1[0]), y2: Y(r.p1[1]), stroke: r.color || 'var(--ink-3)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, s('title', {}, r.name)));
  for (const p of o.paths) {
    const d = p.pts.filter((q) => isNum(q[0]) && isNum(q[1])).map((q, i) => (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1)).join('');
    g.push(s('path', { d, fill: 'none', stroke: p.color, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': p.dashed ? '2 4' : null }, s('title', {}, p.name)));
    const last = p.pts[p.pts.length - 1];
    if (last && isNum(last[0])) g.push(s('circle', { cx: X(last[0]), cy: Y(last[1]), r: 4, fill: p.color, stroke: 'var(--surface)', 'stroke-width': 2 }));
  }
  if (o.origin) g.push(s('circle', { cx: X(0), cy: Y(0), r: 4, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 2 }, s('title', {}, o.origin)));
  if (o.xLabel) g.push(s('text', { x: 8, y: H - 8, 'font-size': 11, fill: 'var(--ink-2)' }, o.xLabel));
  if (o.yLabel) g.push(s('text', { x: 8, y: 16, 'font-size': 11, fill: 'var(--ink-2)' }, o.yLabel));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.aria || 'Path chart' }, g);
  const items = [...o.paths.map((p) => ({ name: p.name, color: p.color })), ...(o.refLines || []).map((r) => ({ name: r.name, color: r.color || 'var(--ink-3)', dash: true }))];
  const legend = h('div', { class: 'legend' }, items.map((q) => h('span', {}, h('i', { style: { background: q.dash ? `repeating-linear-gradient(90deg, ${q.color} 0 5px, transparent 5px 9px)` : q.color } }), q.name)));
  return h('div', { class: 'chart' }, legend, svg);
}

function niceStep(x) {
  const p = 10 ** Math.floor(Math.log10(Math.abs(x) || 1));
  const f = x / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
function niceTicks(a, b, n) {
  const st = niceStep((b - a) / n);
  const out = [];
  for (let v = Math.floor(a / st) * st; v <= b + st * 0.5; v += st) out.push(+v.toFixed(10));
  return out;
}
const fmtTick = (v) => tickText(v).replace('-', '−');
function tickText(v) {
  const a = Math.abs(v);
  if (a < 0.005) return '0';
  if (a >= 10000) return (v / 1000).toFixed(0) + 'K';
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(0);
  if (a >= 1) return v.toFixed(1).replace(/\.0$/, '');
  return v.toFixed(2).replace(/0$/, '');
}
