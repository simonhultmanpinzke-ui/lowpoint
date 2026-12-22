// Drawings over a picture: arrows, lines, angles, boxes, circles, free strokes, text and a stopwatch. How they look, where
// they can be picked up and how their ends move. Shared by self analysis and the swing viewer.
// Points are kept as fractions of the picture (0..1), so a drawing stays put through zoom and turning.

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
  const ang = Math.atan2(z[1] - a[1], z[0] - a[0]), L = 10 + lw * 2.4;
  g.beginPath();
  g.moveTo(z[0], z[1]);
  g.lineTo(z[0] - L * Math.cos(ang - 0.42), z[1] - L * Math.sin(ang - 0.42));
  g.lineTo(z[0] - L * Math.cos(ang + 0.42), z[1] - L * Math.sin(ang + 0.42));
  g.closePath(); g.fill();
}

/** Paint a drawing. X takes its points to pixels, now is the video's time for a stopwatch. Returns the box round it. */
export function paintShape(g, sh, X, now = 0) {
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
    if (sh.tool === 'timer') { const d = now - sh.t0; txt = `${d < 0 ? '−' : ''}${Math.abs(d).toFixed(2)} s`; }
    g.shadowBlur = 0;
    g.font = sh.tool === 'timer' ? '500 15px "Martian Mono", ui-monospace, monospace' : '600 18px "Instrument Sans", system-ui, sans-serif';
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
      g.font = '500 15px "Martian Mono", ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = g.measureText(txt).width + 14;
      g.shadowBlur = 0; g.fillStyle = 'rgba(20,20,20,0.82)';
      g.beginPath(); g.roundRect ? g.roundRect(tx - tw / 2, ty - 13, tw, 26, 8) : g.rect(tx - tw / 2, ty - 13, tw, 26); g.fill();
      g.fillStyle = sh.color; g.fillText(txt, tx, ty + 1);
    }
  }
  g.shadowBlur = 0;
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
