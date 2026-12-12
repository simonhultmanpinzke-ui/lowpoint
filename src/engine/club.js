// Club shaft tracker. Seeded by two taps at address (top of the grip, and the hosel where the shaft
// meets the head). Each frame it searches for the thin straight line that starts at the hands, using a
// ridge (thin-line) detector, a small motion cue, and continuity of angle and angular velocity.

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

export function toGray(imageData) {
  const { data, width, height } = imageData;
  const g = new Float32Array(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  return g;
}

export function sampler(g, W, H) {
  return (x, y) => {
    if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return NaN;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
    const a = g[i], b = g[i + 1], c = g[i + W], d = g[i + W + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/**
 * Watches the ground where the clubhead sat at address. The ball sits there until impact, so the first
 * lasting change to this patch after the top is the clubhead arriving and the ball leaving. That holds
 * when the shaft itself is lost in motion blur, which is when the club-based impact search fails.
 */
export class BallSpot {
  /** @param {object} o { W, H, grip:[x,y], head:[x,y] } in analysis pixels, at address */
  constructor(o) {
    this.W = o.W; this.H = o.H;
    const dx = o.head[0] - o.grip[0], dy = o.head[1] - o.grip[1];
    const L = Math.hypot(dx, dy) || 1;
    // centred on the marked head: the ball sits within a few ball-widths of it, whichever way the camera looks
    this.c = [o.head[0], o.head[1]];
    this.r = Math.max(8, 0.13 * L);
    this.N = 17;
  }

  /** brightness on an N x N grid over the patch (NaN off the frame) */
  sample(g) {
    const S = sampler(g, this.W, this.H), N = this.N, out = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      out[j * N + i] = S(this.c[0] + this.r * (2 * i / (N - 1) - 1), this.c[1] + this.r * (2 * j / (N - 1) - 1));
    }
    return out;
  }
}

export class ShaftTracker {
  /**
   * @param {object} o { W, H, grip:[x,y], head:[x,y], hands:[x,y]|null }
   */
  constructor(o) {
    this.W = o.W; this.H = o.H;
    const dx = o.head[0] - o.grip[0], dy = o.head[1] - o.grip[1];
    this.L0 = Math.hypot(dx, dy);
    this.theta = Math.atan2(dy, dx) * R2D;
    this.omega = 0;
    this.G = o.grip.slice();
    this.vG = [0, 0];
    this.Lvis = this.L0;
    this.w = Math.min(7, Math.max(2, this.L0 * 0.011));
    const u = [Math.cos(this.theta * D2R), Math.sin(this.theta * D2R)], n = [-u[1], u[0]];
    if (o.hands) {
      const h = [o.hands[0] - o.grip[0], o.hands[1] - o.grip[1]];
      this.sH = h[0] * u[0] + h[1] * u[1];       // hands position along shaft from grip top
      this.dH = h[0] * n[0] + h[1] * n[1];       // hands offset across shaft
    } else { this.sH = 0.1 * this.L0; this.dH = 0; }
    this.score0 = null;
    this.lost = 0;
    this.history = [];
  }

  lineScore(S, M, G, th, s0, s1, w) {
    const c = Math.cos(th * D2R), s = Math.sin(th * D2R), nx = -s, ny = c;
    const N = 28;
    let acc = 0, cnt = 0;
    for (let k = 0; k <= N; k++) {
      const r = s0 + (s1 - s0) * (k / N);
      const x = G[0] + c * r, y = G[1] + s * r;
      const m = S(x, y), l = S(x + nx * w, y + ny * w), q = S(x - nx * w, y - ny * w);
      if (Number.isNaN(m) || Number.isNaN(l) || Number.isNaN(q)) continue;
      let ridge = Math.abs(m - (l + q) / 2) - 0.6 * Math.abs(l - q);
      if (ridge < 0) ridge = 0;
      let mot = 0;
      if (M) { const pm = M(x, y); if (!Number.isNaN(pm)) mot = Math.abs(m - pm); }
      acc += ridge + 0.25 * Math.min(mot, 40);
      cnt++;
    }
    return cnt > N * 0.4 ? acc / cnt : 0;
  }

  /** Measure visible projected length along a line (shaft ends where the thin-line response fades). */
  visibleLength(S, G, th, w, core) {
    const c = Math.cos(th * D2R), s = Math.sin(th * D2R), nx = -s, ny = c;
    const step = Math.max(1.5, this.L0 / 120);
    const prof = [];
    for (let r = 0.15 * this.L0; r <= 1.3 * this.L0; r += step) {
      const x = G[0] + c * r, y = G[1] + s * r;
      const m = S(x, y), l = S(x + nx * w, y + ny * w), q = S(x - nx * w, y - ny * w);
      if (Number.isNaN(m) || Number.isNaN(l) || Number.isNaN(q)) { prof.push([r, 0]); continue; }
      prof.push([r, Math.max(0, Math.abs(m - (l + q) / 2) - 0.6 * Math.abs(l - q))]);
    }
    // smooth
    const sm = prof.map((p, i) => {
      let a = 0, k = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(prof.length - 1, i + 3); j++) { a += prof[j][1]; k++; }
      return [p[0], a / k];
    });
    const thr = Math.max(2.5, core * 0.35);
    let last = null, gap = 0;
    for (const [r, v] of sm) {
      if (v >= thr) { last = r; gap = 0; } else if (last !== null) { gap += step; if (gap > 0.12 * this.L0) break; }
    }
    return last;
  }

  /**
   * Track one frame.
   * @param gray Float32Array current frame, prevGray previous (or null)
   * @param hands [x,y] wrist midpoint px (or null), handsConf 0..1
   */
  step(gray, prevGray, hands, handsConf = 0.5) {
    const S = sampler(gray, this.W, this.H);
    const M = prevGray ? sampler(prevGray, this.W, this.H) : null;
    const thP = this.theta + this.omega * 0.9;
    const uP = [Math.cos(thP * D2R), Math.sin(thP * D2R)], nP = [-uP[1], uP[0]];
    // predicted grip point: motion model blended with the hands from body tracking
    let G = [this.G[0] + this.vG[0] * 0.8, this.G[1] + this.vG[1] * 0.8];
    if (hands) {
      const Gh = [hands[0] - uP[0] * this.sH - nP[0] * this.dH, hands[1] - uP[1] * this.sH - nP[1] * this.dH];
      const wh = Math.min(0.85, 0.25 + 0.6 * handsConf) * (this.lost > 2 ? 1 : 0.8);
      G = [G[0] * (1 - wh) + Gh[0] * wh, G[1] * (1 - wh) + Gh[1] * wh];
    }
    const dTh = Math.min(50, Math.max(9, Math.abs(this.omega) * 1.2 + 7 + this.lost * 6));
    const B = Math.max(6, this.L0 * (0.05 + Math.min(0.08, this.lost * 0.02)));
    const bStep = Math.max(1, this.w * 0.6);
    const ws = [this.w, this.w * 1.8];
    let best = { sc: -1 }, scores = [];
    for (let th = thP - dTh; th <= thP + dTh; th += 1) {
      const c = Math.cos(th * D2R), s = Math.sin(th * D2R), n = [-s, c];
      for (let b = -B; b <= B; b += bStep) {
        const g = [G[0] + n[0] * b, G[1] + n[1] * b];
        let sc = 0, wb = ws[0];
        for (const w of ws) { const v = this.lineScore(S, M, g, th, 0.3 * this.Lvis, 0.88 * this.Lvis, w); if (v > sc) { sc = v; wb = w; } }
        // continuity prior: penalize angular acceleration and offset from prediction
        const pen = 1 - Math.min(0.35, Math.abs(th - thP) / (dTh * 4)) - Math.min(0.25, Math.abs(b) / (B * 5));
        const tot = sc * pen;
        scores.push(tot);
        if (tot > best.sc) best = { sc: tot, raw: sc, th, b, g, w: wb };
      }
    }
    // refine
    for (let th = best.th - 1; th <= best.th + 1; th += 0.25) {
      const c = Math.cos(th * D2R), s = Math.sin(th * D2R), n = [-s, c];
      for (let db = -bStep; db <= bStep; db += bStep / 3) {
        const g = [best.g[0] + n[0] * db, best.g[1] + n[1] * db];
        const sc = this.lineScore(S, M, g, th, 0.3 * this.Lvis, 0.88 * this.Lvis, best.w);
        if (sc > best.raw) best = { ...best, raw: sc, sc, th, g };
      }
    }
    scores.sort((a, b) => a - b);
    const med = scores[scores.length >> 1] || 0;
    if (this.score0 === null) this.score0 = Math.max(best.raw, 4);
    const contrast = best.sc > 0 ? (best.sc - med) / best.sc : 0;
    const strength = Math.min(1, best.raw / (this.score0 * 0.6));
    const conf = Math.max(0, Math.min(1, contrast * 1.4)) * strength;

    let th = best.th, Gn = best.g;
    if (conf < 0.12) {
      // keep the prediction; mark low confidence
      th = thP; Gn = G; this.lost++;
    } else {
      this.lost = 0;
    }
    const L = conf >= 0.12 ? this.visibleLength(S, Gn, th, best.w, best.raw) : null;
    if (L) this.Lvis = Math.min(1.15 * this.L0, Math.max(0.12 * this.L0, 0.55 * L + 0.45 * this.Lvis));
    const newOmega = th - this.theta;
    this.omega = 0.65 * newOmega + 0.35 * this.omega;
    this.vG = [0.6 * (Gn[0] - this.G[0]) + 0.4 * this.vG[0], 0.6 * (Gn[1] - this.G[1]) + 0.4 * this.vG[1]];
    this.theta = th;
    this.G = Gn;
    const u = [Math.cos(th * D2R), Math.sin(th * D2R)];
    const out = {
      grip: [Gn[0], Gn[1]],
      head: [Gn[0] + u[0] * this.Lvis, Gn[1] + u[1] * this.Lvis],
      theta: th,
      len: this.Lvis / this.L0,
      conf,
    };
    this.history.push(out);
    return out;
  }
}
