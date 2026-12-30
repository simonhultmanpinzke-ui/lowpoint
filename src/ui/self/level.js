// A picture put straight: turned about its own middle and grown just enough that no corner stands empty. Everything that is drawn on it
// is kept in 0..1 of the picture itself, so it turns along. tilt: degrees, clockwise on the screen; flip: mirrored (before it is turned).
const RAD = Math.PI / 180;

/** How much a picture w by h has to grow to fill its own frame when it is turned */
export const swell = (tilt, w, h) => { const a = Math.abs(tilt) * RAD; return a ? Math.cos(a) + Math.max(w / h, h / w) * Math.sin(a) : 1; };

/** Between a point of the picture (0..1) and the frame b { x, y, w, h } it is shown in */
export function placing(b, tilt = 0, flip = false) {
  const fx = (x) => (flip ? 1 - x : x);
  if (!tilt) return { px: (p) => [b.x + fx(p[0]) * b.w, b.y + p[1] * b.h], n: (q) => [fx((q[0] - b.x) / b.w), (q[1] - b.y) / b.h] };
  const s = swell(tilt, b.w, b.h), c = Math.cos(tilt * RAD), d = Math.sin(tilt * RAD), mx = b.x + b.w / 2, my = b.y + b.h / 2;
  return {
    px: (p) => { const x = (fx(p[0]) - 0.5) * b.w * s, y = (p[1] - 0.5) * b.h * s; return [mx + x * c - y * d, my + x * d + y * c]; },
    n: (q) => { const x = q[0] - mx, y = q[1] - my; return [fx((x * c + y * d) / s / b.w + 0.5), (y * c - x * d) / s / b.h + 0.5]; },
  };
}

/** Paint a video (or a picture) into the frame, turned and mirrored; what stands out over the frame is cut */
export function paintIn(g, img, x, y, w, h, tilt = 0, flip = false) {
  if (!tilt && !flip) { g.drawImage(img, x, y, w, h); return; }
  g.save(); if (tilt) { g.beginPath(); g.rect(x, y, w, h); g.clip(); } g.translate(x + w / 2, y + h / 2); if (tilt) { const s = swell(tilt, w, h); g.rotate(tilt * RAD); g.scale(s, s); } if (flip) g.scale(-1, 1);
  try { g.drawImage(img, -w / 2, -h / 2, w, h); } finally { g.restore(); }
}
