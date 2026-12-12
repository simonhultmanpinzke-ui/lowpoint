// Overhead putter tracker: follows the heel and toe of the putter face (two image patches, normalised
// cross-correlation, rigid-length constraint) and the ball (to detect impact and measure start line).

function patch(g, W, cx, cy, r) {
  const n = (2 * r + 1) * (2 * r + 1);
  const t = new Float32Array(n);
  let k = 0, s = 0;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const xi = Math.round(cx + x), yi = Math.round(cy + y);
    const v = g[yi * W + xi] ?? 0;
    t[k++] = v; s += v;
  }
  const m = s / n;
  let ss = 0;
  for (let i = 0; i < n; i++) { t[i] -= m; ss += t[i] * t[i]; }
  const d = Math.sqrt(ss) || 1;
  for (let i = 0; i < n; i++) t[i] /= d;
  return t;
}

function ncc(g, W, H, T, r, cx, cy) {
  if (cx - r < 0 || cy - r < 0 || cx + r >= W || cy + r >= H) return -1;
  let s = 0, ss = 0, st = 0, k = 0;
  const n = T.length;
  for (let y = -r; y <= r; y++) {
    const row = (cy + y) * W + cx;
    for (let x = -r; x <= r; x++) { const v = g[row + x]; s += v; ss += v * v; st += v * T[k++]; }
  }
  const m = s / n;
  const varr = ss - n * m * m;
  return varr > 1e-6 ? st / Math.sqrt(varr) : -1;
}

function search(g, W, H, T, r, px, py, R) {
  let best = -2, bx = Math.round(px), by = Math.round(py);
  const x0 = Math.round(px), y0 = Math.round(py);
  const grid = {};
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const v = ncc(g, W, H, T, r, x0 + dx, y0 + dy);
    grid[dx + ',' + dy] = v;
    if (v > best) { best = v; bx = x0 + dx; by = y0 + dy; }
  }
  // sub-pixel parabola refinement
  const gv = (dx, dy) => ncc(g, W, H, T, r, bx + dx, by + dy);
  const c = best, l = gv(-1, 0), rr = gv(1, 0), u = gv(0, -1), d = gv(0, 1);
  const sx = (l - rr) / (2 * (l - 2 * c + rr) || 1), sy = (u - d) / (2 * (u - 2 * c + d) || 1);
  return { x: bx + Math.max(-0.5, Math.min(0.5, sx)), y: by + Math.max(-0.5, Math.min(0.5, sy)), score: best };
}

export class PutterTracker {
  constructor({ W, H, heel, toe, ball }) {
    this.W = W; this.H = H;
    this.heel = heel.slice(); this.toe = toe.slice(); this.ball = ball.slice();
    this.len0 = Math.hypot(toe[0] - heel[0], toe[1] - heel[1]);
    this.r = Math.max(6, Math.min(24, Math.round(this.len0 * 0.22)));
    this.rb = Math.max(5, Math.min(20, Math.round(this.len0 * 0.22)));
    this.vH = [0, 0]; this.vT = [0, 0];
    this.T = null;
    this.ballMoved = false;
    this.ballV = [0, 0];
    this.ballGone = 0;
  }

  step(g /*, prevGray */) {
    const { W, H } = this;
    if (!this.T) {
      this.T = { heel: patch(g, W, this.heel[0], this.heel[1], this.r), toe: patch(g, W, this.toe[0], this.toe[1], this.r), ball: patch(g, W, this.ball[0], this.ball[1], this.rb) };
      this.ball0 = this.ball.slice();
      return { heel: this.heel.slice(), toe: this.toe.slice(), ball: this.ball.slice(), ballMoved: false, conf: 1 };
    }
    const pH = [this.heel[0] + this.vH[0], this.heel[1] + this.vH[1]];
    const pT = [this.toe[0] + this.vT[0], this.toe[1] + this.vT[1]];
    const R = Math.min(30, Math.max(6, Math.round(Math.hypot(...this.vH) * 1.6 + 5)));
    const a = search(g, W, H, this.T.heel, this.r, pH[0], pH[1], R);
    const b = search(g, W, H, this.T.toe, this.r, pT[0], pT[1], R);
    // rigid length constraint
    let hx = a.x, hy = a.y, tx = b.x, ty = b.y;
    const L = Math.hypot(tx - hx, ty - hy) || this.len0;
    const mx = (hx + tx) / 2, my = (hy + ty) / 2, ux = (tx - hx) / L, uy = (ty - hy) / L;
    hx = mx - ux * this.len0 / 2; hy = my - uy * this.len0 / 2; tx = mx + ux * this.len0 / 2; ty = my + uy * this.len0 / 2;
    const conf = Math.max(0, Math.min(1, (Math.min(a.score, b.score) - 0.3) / 0.6));
    if (conf > 0.15) {
      this.vH = [0.7 * (hx - this.heel[0]) + 0.3 * this.vH[0], 0.7 * (hy - this.heel[1]) + 0.3 * this.vH[1]];
      this.vT = [0.7 * (tx - this.toe[0]) + 0.3 * this.vT[0], 0.7 * (ty - this.toe[1]) + 0.3 * this.vT[1]];
      this.heel = [hx, hy]; this.toe = [tx, ty];
    } else {
      this.heel = pH; this.toe = pT;
    }
    // ball: still where it was?
    if (!this.ballMoved) {
      const s0 = ncc(g, W, H, this.T.ball, this.rb, Math.round(this.ball0[0]), Math.round(this.ball0[1]));
      // the putter face covering the ball also drops the score; require the face to be near the ball
      const faceDist = distToSeg(this.ball0, this.heel, this.toe);
      if (s0 < 0.55 && faceDist < this.rb * 2.2) this.ballGone++; else this.ballGone = 0;
      if (this.ballGone >= 2) this.ballMoved = true;
    } else {
      const pb = [this.ball[0] + this.ballV[0], this.ball[1] + this.ballV[1]];
      // first search after impact is wide: the ball can travel several radii between frames
      const first = !this.ballFound;
      const Rb = first ? Math.min(90, Math.round(this.len0 * 0.7)) : Math.min(40, Math.max(6, Math.round(Math.hypot(...this.ballV) * 1.5 + 6)));
      const m = search(g, W, H, this.T.ball, this.rb, pb[0], pb[1], Rb);
      if (m.score > 0.45) {
        if (first) { this.ballFound = true; const steps = Math.max(1, this.ballGone); this.ballV = [(m.x - this.ball[0]) / steps, (m.y - this.ball[1]) / steps]; this.ball = [m.x, m.y]; return { heel: this.heel.slice(), toe: this.toe.slice(), ball: this.ball.slice(), ballMoved: true, conf }; }
        this.ballV = [0.6 * (m.x - this.ball[0]) + 0.4 * this.ballV[0], 0.6 * (m.y - this.ball[1]) + 0.4 * this.ballV[1]];
        this.ball = [m.x, m.y];
      } else this.ball = pb;
    }
    return { heel: this.heel.slice(), toe: this.toe.slice(), ball: this.ball.slice(), ballMoved: this.ballMoved, conf };
  }
}

function distToSeg(p, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
}
