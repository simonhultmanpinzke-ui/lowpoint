// Drawings over a picture: arrows, lines, angles, boxes, circles, free strokes, text and a stopwatch. How they look, where
// they can be picked up and how their ends move. Shared by self analysis and the swing viewer.
// Points are kept as fractions of the picture (0..1), so a drawing stays put through zoom and turning. A drawing with a time of
// its own (at, seconds in the video) shows only around that moment.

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

function arrowHead(g, a, z, lw) {
  const ang = Math.atan2(z[1] - a[1], z[0] - a[0]), L = 11 + lw * 2.6;
  g.beginPath();
  g.moveTo(z[0], z[1]);
  g.lineTo(z[0] - L * Math.cos(ang - 0.42), z[1] - L * Math.sin(ang - 0.42));
  g.lineTo(z[0] - L * 0.72 * Math.cos(ang), z[1] - L * 0.72 * Math.sin(ang));
  g.lineTo(z[0] - L * Math.cos(ang + 0.42), z[1] - L * Math.sin(ang + 0.42));
  g.closePath();
}

/** How steep the line from a to b stands (pixels): 0 lies flat, 90 stands upright. */
export const steep = (a, b) => (Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * 180) / Math.PI;

const HOLD = 0.05, FADE = 0.22; // seconds of film: a drawing kept to one moment stands this long round it, then fades
/** How much of a drawing shows at time t (seconds in the video): all of it, unless it belongs to one moment (sh.at). */
export const shownAt = (sh, t) => (sh.at == null ? 1 : Math.max(0, Math.min(1, 1 - (Math.abs(t - sh.at) - HOLD) / (FADE - HOLD))));

/** A small dark label with a word or a number on it, centred on x, y. */
export function tag(g, txt, x, y, color, size = 14) {
  g.font = `600 ${size}px "Martian Mono", ui-monospace, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(txt).width + size * 1.1, ht = size * 1.9;
  g.shadowBlur = 0; g.fillStyle = 'rgba(18, 17, 15, 0.86)';
  g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - ht / 2, w, ht, ht / 2) : g.rect(x - w / 2, y - ht / 2, w, ht); g.fill();
  g.fillStyle = color; g.fillText(txt, x, y + 0.5);
  return [x - w / 2, y - ht / 2, x + w / 2, y + ht / 2];
}

/**
 * Paint a drawing. X takes its points to pixels, now is the video's time for a stopwatch. Returns the box round it.
 * read: a line also says how steep it stands.
 */
export function paintShape(g, sh, X, now = 0, { read = false } = {}) {
  const pts = sh.pts.map(X), lw = sh.w || 3.5, seen = shownAt(sh, now);
  g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowBlur = 0;
  let bb = null;
  const grow = (p) => { bb = bb ? [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])] : [p[0], p[1], p[0], p[1]]; };
  pts.forEach(grow);
  if (seen <= 0) return bb;
  const op = g.globalAlpha; g.globalAlpha = op * seen;
  // a dark edge first, then the ink: it reads on grass, on sky and on a white shirt alike
  const ink = (path, w = lw) => { g.strokeStyle = 'rgba(12, 11, 10, 0.42)'; g.lineWidth = w + 2.6; path(); g.stroke(); g.strokeStyle = sh.color; g.lineWidth = w; path(); g.stroke(); };
  if (sh.tool === 'circle' && pts.length > 1) {
    const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    ink(() => { g.beginPath(); g.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2); });
    bb = [pts[0][0] - r, pts[0][1] - r, pts[0][0] + r, pts[0][1] + r];
  } else if (sh.tool === 'rect') {
    const [a, c] = pts;
    ink(() => { g.beginPath(); g.rect(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1])); });
  } else if (sh.tool === 'timer' || sh.tool === 'text') {
    const p = pts[0];
    let txt = sh.text || '';
    if (sh.tool === 'timer') { const d = now - sh.t0; txt = `${d < 0 ? '−' : ''}${Math.abs(d).toFixed(2)} s`; }
    g.font = sh.tool === 'timer' ? '500 15px "Martian Mono", ui-monospace, monospace' : '600 18px "Instrument Sans", system-ui, sans-serif';
    g.textBaseline = 'middle'; g.textAlign = 'left';
    const pad = 11, icon = sh.tool === 'timer' ? 21 : 0, tw = g.measureText(txt || ' ').width + pad * 2 + icon, th = 34;
    g.fillStyle = 'rgba(18, 17, 15, 0.86)';
    g.beginPath(); g.roundRect ? g.roundRect(p[0], p[1] - th / 2, tw, th, sh.tool === 'timer' ? th / 2 : 10) : g.rect(p[0], p[1] - th / 2, tw, th); g.fill();
    if (sh.tool === 'timer') {
      const d = now - sh.t0, cx = p[0] + pad + 7, cy = p[1], turn = ((d % 1) + 1) % 1 * Math.PI * 2 - Math.PI / 2; // the hand goes round once a second
      g.lineWidth = 1.8; g.strokeStyle = sh.color; g.fillStyle = sh.color;
      g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 4.6 * Math.cos(turn), cy + 4.6 * Math.sin(turn)); g.stroke();
    }
    g.fillStyle = sh.color;
    g.fillText(txt, p[0] + pad + icon, p[1] + 1);
    bb = [p[0], p[1] - th / 2, p[0] + tw, p[1] + th / 2];
  } else {
    const n = pts.length, arrow = (sh.tool === 'arrow' || sh.tool === 'penArrow') && n > 1; let a = null, end = pts[n - 1];
    if (arrow) {
      // the point of a pen arrow follows the last few pixels of the stroke
      a = pts[n - 2]; if (sh.tool === 'penArrow') for (let i = n - 2; i >= 0; i--) { a = pts[i]; if (Math.hypot(end[0] - a[0], end[1] - a[1]) > 14) break; }
      // the line stops inside the head, so its round end never pokes out of the point
      const L = Math.hypot(end[0] - a[0], end[1] - a[1]) || 1, cut = Math.min(L * 0.9, 6 + lw * 1.6); end = [end[0] - ((end[0] - a[0]) / L) * cut, end[1] - ((end[1] - a[1]) / L) * cut];
    }
    ink(() => {
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      // a free stroke bends through the middles of its points, so it never shows corners
      if (n > 3) { for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + (i === n - 2 ? end[0] : pts[i + 1][0])) / 2, (pts[i][1] + (i === n - 2 ? end[1] : pts[i + 1][1])) / 2); g.lineTo(end[0], end[1]); }
      else pts.forEach((p, i) => { if (i) g.lineTo(...(i === n - 1 ? end : p)); });
    });
    if (arrow) { arrowHead(g, a, pts[n - 1], lw); g.strokeStyle = 'rgba(12, 11, 10, 0.42)'; g.lineWidth = 2.4; g.stroke(); g.fillStyle = sh.color; g.fill(); }
    if (sh.tool === 'angle' && n === 3) {
      const [a, v, c] = pts, deg = angleAt(a, v, c), la = Math.hypot(a[0] - v[0], a[1] - v[1]), lc = Math.hypot(c[0] - v[0], c[1] - v[1]), R = Math.max(16, Math.min(34, 0.5 * Math.min(la, lc)));
      const a0 = Math.atan2(a[1] - v[1], a[0] - v[0]), a1 = Math.atan2(c[1] - v[1], c[0] - v[0]);
      let dlt = a1 - a0; while (dlt > Math.PI) dlt -= 2 * Math.PI; while (dlt < -Math.PI) dlt += 2 * Math.PI;
      g.globalAlpha = op * seen * 0.3; g.fillStyle = sh.color; g.beginPath(); g.moveTo(v[0], v[1]); g.arc(v[0], v[1], R, a0, a0 + dlt, dlt < 0); g.closePath(); g.fill(); g.globalAlpha = op * seen;
      g.strokeStyle = sh.color; g.lineWidth = Math.max(1.6, lw * 0.5); g.beginPath(); g.arc(v[0], v[1], R, a0, a0 + dlt, dlt < 0); g.stroke();
      const mid = a0 + dlt / 2, d = R + 27; tag(g, Math.round(deg) + '°', v[0] + Math.cos(mid) * d, v[1] + Math.sin(mid) * d, sh.color, 14);
    }
    if (read && sh.tool === 'line' && n === 2) {
      // beside the middle of the line, on its upper side
      const [p, q] = pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; let nx = -(q[1] - p[1]) / L, ny = (q[0] - p[0]) / L; if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
      tag(g, Math.round(steep(p, q)) + '°', (p[0] + q[0]) / 2 + nx * 30, (p[1] + q[1]) / 2 + ny * 30, sh.color, 13);
    }
  }
  g.globalAlpha = op;
  return bb;
}

/** Is q (pixels) on this drawing? bb: the box it was last painted in. */
export function hitShape(sh, q, X, bb, T = 16) {
  const pts = sh.pts.map(X);
  if (sh.tool === 'circle') { const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), d = Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1]); return Math.abs(d - r) < T || d < 14; }
  if (sh.tool === 'rect') { const c = handlesOf(sh).map(X); return c.some((p, i) => segDist(q, p, c[(i + 1) % 4]) < T); }
  if (sh.tool === 'timer' || sh.tool === 'text') return !!bb && q[0] > bb[0] - 6 && q[0] < bb[2] + 6 && q[1] > bb[1] - 6 && q[1] < bb[3] + 6;
  for (let i = 1; i < pts.length; i++) if (segDist(q, pts[i - 1], pts[i]) < T) return true;
  return false;
}

/** A free stroke keeps a point every 2 pixels or so (b: { w, h } of the picture in pixels). */
export const thinStroke = (pts, b) => pts.filter((p, i) => i === 0 || i === pts.length - 1 || Math.hypot((p[0] - pts[i - 1][0]) * b.w, (p[1] - pts[i - 1][1]) * b.h) > 1.5);

/**
 * What a free stroke was meant to be, when the finger rests at its end: a straight line, a circle or a box. pts: pixels.
 * @returns { tool, pts } in the same pixels, or null when it is a stroke of its own
 */
export function meant(pts) {
  const n = pts.length; if (n < 6) return null;
  let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (len < 40) return null;
  const a = pts[0], z = pts[n - 1], gap = Math.hypot(z[0] - a[0], z[1] - a[1]);
  if (gap > 0.9 * len && pts.every((p) => segDist(p, a, z) < Math.max(7, 0.07 * gap))) return { tool: 'line', pts: [a, z] };
  if (gap > 0.32 * len) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, ht = y1 - y0; if (Math.min(w, ht) < 14) return null;
  const c = [(x0 + x1) / 2, (y0 + y1) / 2], off = (f) => pts.reduce((s, p) => s + f(p), 0) / n;
  // how far off the points lie from the circle, and from the box, that would hold the stroke
  const R = (w + ht) / 4, round = off((p) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - R)) / R, box = off((p) => Math.min(p[0] - x0, x1 - p[0], p[1] - y0, y1 - p[1])) / R;
  if (round < 0.16 && round < 1.3 * box + 0.03 && Math.max(w, ht) < 1.45 * Math.min(w, ht)) return { tool: 'circle', pts: [c, [c[0] + R * Math.SQRT1_2, c[1] - R * Math.SQRT1_2]] };
  return box < 0.12 ? { tool: 'rect', pts: [[x0, y0], [x1, y1]] } : null;
}
