// Hands-free capture: finds a swing in the live camera picture, so the golfer can just hit balls.
//
// The recorder feeds it, about 30 times a second, how much of the detection box changed since the last
// frame (energy: the share of pixels that changed, 0..1) and where that change sits (cx, cy: 0..1 across
// the box), and now and then the body (feedPose: hands, shoulders, hips from the pose model). A swing
// is a burst of motion that peaks sharply (the downswing) and dies away (the finish), with the body
// staying where it stood; walking in, teeing a ball, a waggle or someone passing behind are not.
//
// It errs on the side of keeping a swing: the window it reports runs from the takeaway to the end of the
// follow-through, the recorder adds a margin either side, and a finish that runs into walking away still
// counts. Sensitivity 'relaxed' takes more (smaller swings, a partly hidden golfer), 'strict' fewer.

const SENS = {
  relaxed: { peak: 0.018, travel: 0.4, minSpan: 0.35, maxSpan: 4.0, up: 0.56 },
  normal: { peak: 0.028, travel: 0.32, minSpan: 0.45, maxSpan: 3.5, up: 0.5 },
  strict: { peak: 0.045, travel: 0.25, minSpan: 0.6, maxSpan: 3.0, up: 0.44 },
};

export class SwingDetector {
  constructor({ sensitivity = 'normal' } = {}) {
    this.set(sensitivity);
    this.buf = [];        // { t, e, cx, cy } for the last few seconds
    this.poses = [];      // { t, handY, shY, hipX, hipY, torso } for the last few seconds
    this.floor = 0.002;   // the picture's own flicker: sensor noise, exposure, leaves in the wind
    this.quietFrom = null;
    this.busyUntil = -Infinity; // a swing already reported covers up to here
    this.lastActive = -Infinity;
    this.settled = true;
  }

  set(sensitivity) { this.p = SENS[sensitivity] || SENS.normal; this.sensitivity = SENS[sensitivity] ? sensitivity : 'normal'; }

  /** thresholds above the noise floor: motion starts at on, has stopped below off */
  get on() { return Math.max(0.006, this.floor * 3 + 0.003); }
  get off() { return Math.max(0.004, this.floor * 2 + 0.002); }

  feedPose(t, pose) { if (pose) { this.poses.push({ t, ...pose }); while (this.poses.length && this.poses[0].t < t - 8) this.poses.shift(); } }

  /**
   * One frame. Returns null, or an event:
   *  { type: 'settle', t } motion has stopped (a good moment to start a fresh recording),
   *  { type: 'swing', start, peak, end } a swing from the takeaway to the end of the follow-through.
   */
  feed(t, e, cx = 0.5, cy = 0.5) {
    const b = this.buf;
    b.push({ t, e, cx, cy });
    while (b.length && b[0].t < t - 8) b.shift();
    // the floor follows the quiet frames only, slowly, and is never lifted by motion
    if (e < this.on) this.floor += ((Math.min(e, this.floor * 3 + 0.002)) - this.floor) * 0.02;
    let ev = null;
    if (e >= this.on) { this.lastActive = t; this.quietFrom = null; this.settled = false; } else if (this.quietFrom == null) this.quietFrom = t;
    if (!this.settled && this.quietFrom != null && t - this.quietFrom >= 0.4) { this.settled = true; ev = { type: 'settle', t }; }
    return this.look(t) || ev;
  }

  /** Is there a finished swing in the last few seconds, not reported yet? */
  look(t) {
    const b = this.buf, P = this.p;
    if (b.length < 8) return null;
    // the strongest frame in the last 3 s that came after the last reported swing
    let pi = -1;
    for (let i = b.length - 1; i >= 0 && b[i].t >= t - 3; i--) if (b[i].t > this.busyUntil && (pi < 0 || b[i].e > b[pi].e)) pi = i;
    if (pi < 0) return null;
    const pk = b[pi];
    if (pk.e < Math.max(P.peak, this.on * 2.5)) return null;
    // has it died away: a third of a second (the finish) well below the peak
    const low = Math.max(this.off, pk.e * 0.35);
    let calmFrom = null;
    for (let i = pi + 1; i < b.length; i++) { if (b[i].e < low) { if (calmFrom == null) calmFrom = b[i].t; } else calmFrom = null; }
    if (calmFrom == null || t - calmFrom < 0.35) return null;
    // the swing's span: out from the peak while there is motion (gaps of up to 0.2 s allowed: the top)
    const floorE = Math.max(this.off, pk.e * 0.1);
    const edge = (dir) => {
      let i = pi, last = pi, gap = 0;
      for (let k = pi + dir; k >= 0 && k < b.length; k += dir) {
        if (b[k].e >= floorE) { last = k; gap = 0; } else if ((gap += Math.abs(b[k].t - b[k - dir].t)) > 0.2) break;
        i = k;
      }
      return last;
    };
    const si = edge(-1), ei = edge(1);
    const start = b[si].t, end = b[ei].t, span = end - start;
    const verdict = (ok, why) => {
      // either way this peak is done with: a rejected burst must not come back as a swing a frame later
      this.busyUntil = Math.max(this.busyUntil, ok ? end + 1.2 : end);
      return ok ? { type: 'swing', start, peak: pk.t, end, span, energy: pk.e } : (this.lastReject = { why, start, end, peak: pk.t }, null);
    };
    if (span < P.minSpan) return verdict(false, 'too short');
    if (span > P.maxSpan) return verdict(false, 'too long');
    // the body stays put: the centre of the motion in the first and last parts of the span (weighted by motion)
    const mid = (start + end) / 2;
    const centre = (a, z) => {
      let w = 0, x = 0;
      for (let k = si; k <= ei; k++) if (b[k].t >= a && b[k].t <= z) { w += b[k].e; x += b[k].e * b[k].cx; }
      return w > 0 ? x / w : null;
    };
    const c0 = centre(start, mid), c1 = centre(mid, end);
    if (c0 != null && c1 != null && Math.abs(c1 - c0) > P.travel) return verdict(false, 'moved across');
    // walking into the box: the motion starts at its side and ends well inside it (a swing starts at the
    // hands, in the middle). Only the start is checked: a finish that runs into walking away is still kept.
    const s0 = centre(start, start + 0.3), s1 = centre(end - 0.3, end);
    if (s0 != null && s1 != null && Math.min(s0, 1 - s0) < 0.2 && Math.abs(s1 - s0) > 0.2) return verdict(false, 'walked in');
    // the club goes up: at the top and in the finish the motion is high in the box (teeing a ball, picking
    // one up or a bag being moved stay low). Three frames running, to ignore a single flicker.
    const act = [];
    for (let k = si; k <= ei; k++) if (b[k].e >= this.on) act.push(b[k]);
    let top = 1;
    for (let k = 0; k + 2 < act.length; k++) top = Math.min(top, (act[k].cy + act[k + 1].cy + act[k + 2].cy) / 3);
    if (act.length >= 3 && top > P.up) return verdict(false, 'stayed low');
    // the body, when the model saw it a few times: the hands go up to the shoulders at least once and the hips
    // stay where they were (walking and bending down do neither)
    const ps = this.poses.filter((q) => q.t >= start - 0.4 && q.t <= end + 0.4);
    if (ps.length >= 3) {
      const up = ps.some((q) => q.handY <= q.shY + 0.25 * q.torso);
      const hx = ps.map((q) => q.hipX), torso = Math.max(...ps.map((q) => q.torso));
      const walked = Math.max(...hx) - Math.min(...hx) > 0.9 * torso;
      if (!up) return verdict(false, 'hands stayed low');
      if (walked) return verdict(false, 'walked');
    }
    return verdict(true);
  }
}

/** Motion in a grey frame against the previous one: share of pixels that changed, and where (0..1). */
export function frameMotion(cur, prev, w, h, thresh = 18) {
  if (!prev) return { e: 0, cx: 0.5, cy: 0.5 };
  let n = 0, sx = 0, sy = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (Math.abs(cur[i] - prev[i]) > thresh) { n++; sx += x; sy += y; }
  }
  const tot = w * h;
  return { e: n / tot, cx: n ? sx / n / w : 0.5, cy: n ? sy / n / h : 0.5 };
}

/** Pose landmarks (normalized, 33 points) to what the detector needs, in box units. */
export function poseSummary(lm) {
  if (!lm) return null;
  const vis = (i) => (lm[i][3] ?? 1) > 0.3;
  if (!vis(11) || !vis(12) || !vis(23) || !vis(24)) return null;
  const shY = (lm[11][1] + lm[12][1]) / 2, hipY = (lm[23][1] + lm[24][1]) / 2, hipX = (lm[23][0] + lm[24][0]) / 2;
  const hands = [15, 16].filter(vis).map((i) => lm[i][1]);
  if (!hands.length) return null;
  return { handY: Math.min(...hands), shY, hipX, hipY, torso: Math.max(0.05, hipY - shY) };
}
