// The tracking drawn over a video frame: plane lines, hand and club paths, the skeleton and the club.
// Shared by the lesson's player and the stills on each fix card.
import { LM } from '../engine/landmarks.js';
import { nearestIndex, isNum } from '../util/math.js';
import { clubSeenPath } from '../engine/smooth.js';

// the clubhead where the shaft was seen, straight lines across the rest (engine/smooth.js), worked out once a track
const seenCache = new WeakMap();
const seenPath = (tr) => {
  if (!tr.club) return null;
  let p = seenCache.get(tr);
  if (!p) {
    const impact = tr.kImp >= 0 && tr.shaft?.head ? { k: tr.kImp, head: tr.shaft.head } : null;
    p = clubSeenPath(tr.club, tr.clubDisp, { view: tr.view, impact });
    seenCache.set(tr, p);
  }
  return p;
};

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/** The frame a view's drawing starts from: address. */
export function startIndex(v) {
  const e = v.events;
  if (!e) return v.addrK || 0;
  if (e.P) return e.P.P1.k;
  return e.phases?.address?.k ?? v.addrK ?? 0;
}

/**
 * Draw the overlay for frame k of view d ({ key, v, ctx, k0 }) in the view's pixel coordinates.
 * `shownW` is the drawn width on screen, so lines keep their weight at any size. `mark` circles one
 * part of the body or club for a fix card: 'hips', 'shoulders', 'head', 'leadArm', 'hands', 'clubhead', 'feet'.
 */
export function drawOverlay(d, k, { layers: L, S, kind, shownW = 0, mark = null }) {
  const { ctx, v } = d, tr = v.tr;
  const lw = Math.max(1.5, (tr.W / Math.max(160, shownW || tr.W)) * 2);
  const col = { lead: css('--lead') || '#257de0', trail: css('--trail') || '#ee7fac', plane: '#9887ef', hand: '#22c55e', tracer: css('--tracer') || '#FF4A1F', gold: css('--data-gold') || '#FFD23F', white: 'rgba(255,255,255,0.95)', faint: 'rgba(255,255,255,0.45)' };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (a, b, color, w, dash) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); };
  const poly = (pts, color, w, dash) => { if (pts.length < 2) return; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.setLineDash([]); };
  // a smooth curve through tracked points (chord-weighted Catmull-Rom as cubic Béziers): at 30 fps the
  // downswing is a handful of samples, and straight lines between them draw corners the club never made
  const ctrl = (p0, p1, p2, p3) => {
    const d01 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), d12 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), d23 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const a = d12 / (d01 + d12 || 1), b = d12 / (d12 + d23 || 1);
    return [[p1[0] + (p2[0] - p0[0]) * a / 3, p1[1] + (p2[1] - p0[1]) * a / 3], [p2[0] - (p3[0] - p1[0]) * b / 3, p2[1] - (p3[1] - p1[1]) * b / 3]];
  };
  const curveTo = (pts, i) => { const [c1, c2] = ctrl(pts[Math.max(0, i - 2)], pts[i - 1], pts[i], pts[Math.min(pts.length - 1, i + 1)]); ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], pts[i][0], pts[i][1]); };
  const smooth = (pts, color, w) => { if (pts.length < 2) return; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) curveTo(pts, i); ctx.stroke(); };
  const extend = (a, b, s0, s1) => [[a[0] + (b[0] - a[0]) * s0, a[1] + (b[1] - a[1]) * s0], [a[0] + (b[0] - a[0]) * s1, a[1] + (b[1] - a[1]) * s1]];
  const k0 = d.k0;

  if (d.key === 'oh') {
    const C = tr.club, c = C[k], cA = C[k0];
    if (!c) return;
    if (L.plane && v.cal && v.ohc) {
      const b0 = v.ohc[k0].ball;
      line(v.cal.from([b0[0] - 0.8, b0[1]]), v.cal.from([b0[0] + 3, b0[1]]), col.plane, lw, [lw * 4, lw * 3]);
    }
    if (L.clubPath) poly(C.slice(k0, k + 1).filter(Boolean).map((q) => [(q.heel[0] + q.toe[0]) / 2, (q.heel[1] + q.toe[1]) / 2]), col.hand, lw);
    if (L.club) {
      line(c.heel, c.toe, col.white, lw * 2.2);
      if (cA && k !== k0) line(cA.heel, cA.toe, col.faint, lw, [lw * 2, lw * 2]);
    }
    ctx.strokeStyle = '#f2a600'; ctx.lineWidth = lw; ctx.beginPath();
    const rB = v.cal ? 0.021335 * v.cal.s : 8;
    ctx.arc(c.ball[0], c.ball[1], rB, 0, Math.PI * 2); ctx.stroke();
    return;
  }

  const lm = tr.lm, fA = lm[k0];
  // face on, the shoulders as drawn around the top and through the finish (src/engine/shoulders.js): the line
  // tilted as the turn tilts it
  const sd = tr.shDisp?.[k];
  const f = sd && lm[k] ? Object.assign(lm[k].slice(), sd) : lm[k];
  const club = tr.club;
  const hands = (q) => (q ? [(q[S.leadWr][0] + q[S.trailWr][0]) / 2, (q[S.leadWr][1] + q[S.trailWr][1]) / 2] : null);
  // plane lines and guides
  if (L.plane && fA) {
    if (d.key === 'dtl' && club && club[k0]) {
      const c0 = club[k0];
      const [a, b] = extend(c0.head, c0.grip, -0.3, 3.2);
      line(a, b, col.plane, lw * 1.2);
      const sh = fA[S.trailSh];
      const [a2, b2] = extend(c0.head, sh, -0.1, 1.5);
      line(a2, b2, col.plane, lw, [lw * 4, lw * 3]);
    } else if (d.key === 'fo' || (d.key === 'dtl' && kind === 'putt')) {
      const head = [(fA[LM.lear][0] + fA[LM.rear][0] + fA[LM.nose][0]) / 3, (fA[LM.lear][1] + fA[LM.rear][1] + fA[LM.nose][1]) / 3];
      const hip = [(fA[S.leadHip][0] + fA[S.trailHip][0]) / 2, (fA[S.leadHip][1] + fA[S.trailHip][1]) / 2];
      line([head[0], 0], [head[0], tr.H], col.faint, lw * 0.8, [lw * 3, lw * 3]);
      line([0, head[1] - 0.06 * tr.H], [tr.W, head[1] - 0.06 * tr.H], col.faint, lw * 0.8, [lw * 3, lw * 3]);
      if (d.key === 'fo') line([hip[0], hip[1] - 0.12 * tr.H], [hip[0], hip[1] + 0.12 * tr.H], col.faint, lw * 0.8, [lw * 3, lw * 3]);
    }
  }
  // paths up to now: the hands in green, the clubhead as a shot-tracer line that fades where the
  // shaft could not be seen
  const seen = (c) => Math.max(0.3, Math.min(1, ((c?.conf ?? 0) - 0.1) / 0.4));
  // drawn from the smoothed club and hands (see engine/smooth.js), so the lines follow the motion and
  // not the tracker's frame-to-frame jitter; older saved results fall back to the raw track
  const cd = tr.clubDisp, hd = tr.handDisp;
  const gripAt = (j) => (cd && cd[j] ? cd[j].grip : club && club[j] ? club[j].grip : hd && hd[j] ? hd[j] : hands(lm[j]));
  // the clubhead only where the club was tracked; across a stretch it was not, a straight line between the
  // frames either side where it was; none before the first or after the last such frame
  const sp = club ? seenPath(tr) : null;
  const headAt = (j) => sp?.[j]?.head || null;
  if (L.hands) {
    const pts = [];
    for (let j = k0; j <= k; j++) { const p = gripAt(j); if (p) pts.push(p); }
    smooth(pts, 'rgba(0,0,0,0.35)', lw * 2.6);
    smooth(pts, col.hand, lw * 1.2);
  }
  if (L.clubPath && club) {
    // through the frames it was seen in, one curved piece per frame, each as solid as the shaft was clear in its
    // two frames; across a stretch it was not seen, a straight line between the seen frames either side
    const pts = [], cf = [], fl = [], js = [];
    for (let j = k0; j <= k; j++) { const q = sp?.[j]; if (q) { pts.push(q.head); cf.push(seen(club[j])); fl.push(q.seen); js.push(j); } }
    const inRun = (i, h) => h >= 0 && h < pts.length && fl[h] && Math.abs(js[h] - js[i]) === 1;
    ctx.strokeStyle = col.tracer; ctx.lineWidth = lw * 1.5;
    for (let i = 1; i < pts.length; i++) {
      const curved = fl[i - 1] && fl[i] && js[i] - js[i - 1] === 1;
      ctx.globalAlpha = 0.9 * (curved ? Math.max(0.5, Math.min(cf[i - 1], cf[i])) : 0.6);
      ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      if (curved) {
        const [c1, c2] = ctrl(pts[inRun(i - 1, i - 2) ? i - 2 : i - 1], pts[i - 1], pts[i], pts[inRun(i, i + 1) ? i + 1 : i]);
        ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], pts[i][0], pts[i][1]);
      } else ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // skeleton: dark-edged bones and ringed joints, so it reads on grass, sky or a net
  if (L.skeleton && f) {
    const P = (j) => f[j];
    const ok = (j) => f[j] && f[j][3] > 0.15;
    const bones = [];
    const pairs = [['Sh', 'El'], ['El', 'Wr'], ['Hip', 'Knee'], ['Knee', 'Ank'], ['Ank', 'Heel'], ['Heel', 'Toe'], ['Ank', 'Toe'], ['Sh', 'Hip']];
    for (const [a, b] of pairs) {
      bones.push([S['trail' + a], S['trail' + b], col.trail, 1.7]);
      bones.push([S['lead' + a], S['lead' + b], col.lead, 1.7]);
    }
    bones.push([LM.lsh, LM.rsh, col.white, 1.5], [LM.lhip, LM.rhip, col.white, 1.5]);
    const ready = bones.filter(([a, b]) => ok(a) && ok(b));
    for (const [a, b, , w] of ready) line(P(a), P(b), 'rgba(0,0,0,0.42)', lw * (w + 1.6));
    const sm = [(f[LM.lsh][0] + f[LM.rsh][0]) / 2, (f[LM.lsh][1] + f[LM.rsh][1]) / 2], hm = [(f[LM.lhip][0] + f[LM.rhip][0]) / 2, (f[LM.lhip][1] + f[LM.rhip][1]) / 2];
    line(hm, sm, 'rgba(0,0,0,0.42)', lw * 2.8);
    for (const [a, b, c, w] of ready) line(P(a), P(b), c, lw * w);
    line(hm, sm, col.white, lw * 1.2);
    const head = [(f[LM.lear][0] + f[LM.rear][0]) / 2, (f[LM.lear][1] + f[LM.rear][1]) / 2];
    const r = Math.hypot(f[LM.lear][0] - f[LM.rear][0], f[LM.lear][1] - f[LM.rear][1]) * 0.75 + 4;
    ctx.lineWidth = lw * 2.6; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(head[0], head[1], r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = lw * 1.2; ctx.strokeStyle = col.white; ctx.beginPath(); ctx.arc(head[0], head[1], r, 0, Math.PI * 2); ctx.stroke();
    const joint = (p, ring, rad) => {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(p[0], p[1], rad + lw * 1.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(p[0], p[1], rad + lw * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, Math.PI * 2); ctx.fill();
    };
    for (const side of ['lead', 'trail']) {
      for (const part of ['Sh', 'El', 'Wr', 'Hip', 'Knee', 'Ank']) {
        const j = S[side + part];
        if (ok(j)) joint(f[j], side === 'lead' ? col.lead : col.trail, lw * 1.15);
      }
    }
  }
  if (L.club && club && club[k] && sp?.[k]) {
    const c = { grip: gripAt(k), head: sp[k].head };
    // seen, the club is drawn plainly; where it was not, from the hands to the straight-line head, fainter
    ctx.globalAlpha = sp[k].seen ? Math.max(0.75, seen(club[k])) : 0.55;
    line(c.grip, c.head, 'rgba(0,0,0,0.45)', lw * 3.2);
    line(c.grip, c.head, col.white, lw * 1.7);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(c.head[0], c.head[1], lw * 3.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col.gold; ctx.beginPath(); ctx.arc(c.head[0], c.head[1], lw * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // the part of the body or club a fix card is about, circled the way a coach marks a frame
  if (mark && f) {
    const mid = (a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2];
    const dist = (a, b) => Math.hypot(f[a][0] - f[b][0], f[a][1] - f[b][1]);
    const H = tr.H;
    const at = {
      hips: () => [mid(LM.lhip, LM.rhip), Math.max(dist(LM.lhip, LM.rhip) * 0.9, 0.06 * H)],
      shoulders: () => [mid(LM.lsh, LM.rsh), Math.max(dist(LM.lsh, LM.rsh) * 0.75, 0.07 * H)],
      head: () => [mid(LM.lear, LM.rear), Math.max(dist(LM.lear, LM.rear) * 1.5, 0.045 * H)],
      leadArm: () => [f[S.leadEl], Math.max(dist(S.leadSh, S.leadEl) * 0.75, 0.05 * H)],
      hands: () => { const p = gripAt(k); return p ? [p, 0.05 * H] : null; },
      clubhead: () => { const p = headAt(k); return p ? [p, 0.05 * H] : null; },
      feet: () => [mid(S.leadAnk, S.trailAnk), Math.max(dist(S.leadAnk, S.trailAnk) * 0.7, 0.06 * H)],
    }[mark]?.();
    if (at && at[0]) {
      const [[x, y], r] = at;
      ctx.lineWidth = lw * 3.4; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = lw * 1.7; ctx.strokeStyle = col.tracer; ctx.setLineDash([lw * 3.2, lw * 2.2]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Stills for the fix cards: the golfer's own frame at the position the fix is about.

/** Which camera shows each fix best, and what to circle on it. */
const STILL = {
  'early-extension': ['dtl', 'hips'], 'loses-posture': ['dtl', 'head'], 'over-the-top': ['dtl', 'hands'], 'stuck-under': ['dtl', 'hands'],
  'top-position': ['dtl', 'hands'], 'restricted-turn': ['dtl', 'shoulders'], sway: ['fo', 'hips'], 'hang-back': ['fo', 'hips'],
  'pelvis-impact': ['fo', 'hips'], 'reverse-pivot': ['fo', 'shoulders'], casting: ['fo', 'hands'], 'lead-arm-top': ['fo', 'leadArm'],
  'chicken-wing': ['fo', 'leadArm'], tempo: ['dtl', null], sequence: ['fo', 'hips'],
  'tilt-back-turn-through': ['fo', 'shoulders'], 'turn-back-tilt-through': ['fo', 'shoulders'], 'plane-both': ['dtl', 'shoulders'],
  'face-impact': ['oh', null], path: ['oh', null], 'tempo-putt': ['fo', null], decel: ['fo', 'hands'], wrists: ['fo', 'hands'],
  head: ['fo', 'head'], strike: ['oh', null], 'setup-eyes': ['dtl', 'head'],
};
const SETUP_STILL = { ballPos: ['fo', 'clubhead'], stanceRatio: ['fo', 'feet'], spineDTL: ['dtl', 'hips'], armHang: ['dtl', 'hands'] };
const STILL_LAYERS = { skeleton: true, club: true, plane: false, hands: true, clubPath: true };

/** The time of a position (P1–P10, or a putting phase). */
export function posTime(R, P) {
  const at = R.kind === 'swing' ? R.P?.[P] : R.phases?.[P === 'stroke' ? 'impact' : P];
  return isNum(at?.t) ? at.t : null;
}

/**
 * Draw finding f's still: the frame at its position from the camera that shows it best, with the
 * tracking and a circle on what to look at. Resolves { url, key, P } (a JPEG data URL) or null.
 */
export async function renderStill(R, f, { S, maxSide = 600 } = {}) {
  const [want, mark] = (f.id === 'setup' ? SETUP_STILL[f.evidence?.[0]?.id] : STILL[f.id]) || [];
  const key = (want && R.views[want] && want) || (R.kind === 'swing' && R.views.dtl ? 'dtl' : R.master);
  const v = R.views[key];
  const P = f.evidence?.[0]?.P;
  const T = posTime(R, P);
  if (!v || T == null) return null;
  const k = nearestIndex(v.t, v.tmap ? v.tmap(T) : T);
  const sc = Math.min(1, maxSide / Math.max(v.tr.W, v.tr.H));
  const cv = document.createElement('canvas');
  cv.width = Math.round(v.tr.W * sc); cv.height = Math.round(v.tr.H * sc);
  const ctx = cv.getContext('2d');
  ctx.scale(sc, sc);
  await v.vs.src.drawFrame(v.tr.idx[k], ctx, v.tr.W, v.tr.H);
  drawOverlay({ key, v, ctx, k0: startIndex(v) }, k, { layers: STILL_LAYERS, S, kind: R.kind, shownW: 240, mark: key === 'oh' ? null : mark });
  return { url: cv.toDataURL('image/jpeg', 0.84), key, P };
}

/** Stills for a lesson's focus fixes, keyed by finding id. Drawn once and kept on the state. */
export async function focusStills(state, S) {
  const R = state.result, out = state.stills || (state.stills = {});
  for (const f of state.diag?.focus || []) {
    if (out[f.id]) continue;
    try { out[f.id] = await renderStill(R, f, { S }); } catch { out[f.id] = null; }
  }
  return out;
}
