// The tracking drawn over a video frame: plane lines, slide and sway, hand and club paths, the skeleton and the club.
// Shared by the swing studio and the stills on each fix card, in the studio's colours (look.js).
import { LM } from '../engine/landmarks.js';
import { nearestIndex, isNum } from '../util/math.js';
import { clubSeenPath, turnFrame } from '../engine/smooth.js';
import { DRAWN } from '../engine/onpicture.js';
import { toFrame } from '../engine/steady.js';
import { LOOK } from './look.js';

// the clubhead where it was seen, the sightings joined up across the rest (engine/smooth.js), worked out once a track
const seenCache = new WeakMap();
export const seenPath = (v) => {
  const tr = v.tr; if (!tr.club) return null;
  let p = seenCache.get(tr);
  if (!p) {
    const impact = tr.kImp >= 0 && tr.shaft?.head ? { k: tr.kImp, head: tr.shaft.head } : null;
    p = clubSeenPath(tr.club, tr.clubDisp, { view: tr.view, impact, fs: v.fs || 60 });
    seenCache.set(tr, p);
  }
  return p;
};

/** The frame the club turns at the top in a view, where its path changes colour; worked out once a track. */
const turnCache = new WeakMap();
const turnOf = (v) => {
  const tr = v.tr; if (!turnCache.has(tr)) { const kT = v.events?.P?.P4?.k ?? v.events?.phases?.top?.k, sp = seenPath(v); turnCache.set(tr, turnFrame(sp && sp.map((q) => q?.head || null), kT, v.fs || 60)); }
  return turnCache.get(tr);
};

/**
 * The body as it is drawn on frame k: the joints of the solved golfer put back on the picture (engine/onpicture.js), each of them
 * there in every frame, and the body model's dots for the rest. A swing saved before that was kept has the dots alone.
 */
export function bodyAt(tr, k) {
  const f = tr.lm?.[k], d = tr.bodyDisp?.[k]; if (!f) return f;
  const o = f.slice();
  if (d) DRAWN.forEach((j, i) => { if (d[i]) o[j] = [d[i][0], d[i][1], f[j]?.[2] ?? 0, 1]; }); else if (tr.shDisp?.[k]) Object.assign(o, tr.shDisp[k]);
  return o;
}

/** With no solved body (a putt, a swing saved before): the joints the body model sees most of the time, drawn all the way through or not at all. */
const mostly = new WeakMap();
export function drawnJoint(tr, k, j) {
  if (tr.bodyDisp?.[k]) return true;
  if (!mostly.has(tr)) mostly.set(tr, Array.from({ length: 33 }, (_, i) => { const v = tr.lm.filter(Boolean).map((f) => f[i]?.[3] ?? 0).sort((a, b) => a - b); return v[v.length >> 1] > 0.15; }));
  return mostly.get(tr)[j];
}

/** The frame a view's drawing starts from: address. */
export function startIndex(v) {
  const e = v.events;
  if (!e) return v.addrK || 0;
  if (e.P) return e.P.P1.k;
  return e.phases?.address?.k ?? v.addrK ?? 0;
}

/**
 * Where the swing happens in a view's picture: { body, all } as [x0, y0, x1, y1] in its pixels, the golfer over the whole swing
 * and the same with the path of the clubhead, as the camera moved when it was held in the hand. Null when nobody was tracked.
 */
export function swingBox(v) {
  const tr = v.tr, W = tr.W, H = tr.H, put = (b, X, Y, k) => { const M = tr.cam?.[k], [x, y] = M ? toFrame(M, X, Y) : [X, Y]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
  const E = v.events, a = E?.P ? E.P.P1.k : (E?.phases?.address?.k ?? 0), z = E?.P ? E.P.P10.k : (E?.phases?.finish?.k ?? tr.idx.length - 1), body = [Infinity, Infinity, -Infinity, -Infinity];
  if (tr.lm) for (let k = Math.max(0, Math.round(a)); k <= Math.min(tr.lm.length - 1, Math.round(z)); k++) for (const p of tr.lm[k] || []) if (p && !(p[3] < 0.3)) put(body, p[0], p[1], k);
  if (!isFinite(body[0])) { if (!tr.club) return null; for (const c of tr.club) if (c) for (const p of [c.heel, c.toe, c.ball, c.grip, c.head]) if (p) put(body, p[0], p[1]); if (!isFinite(body[0])) return null; }
  const all = body.slice(), sp = tr.view === 'oh' || v.view === 'oh' ? null : seenPath(v);
  if (sp) for (let k = Math.max(0, Math.round(a)); k <= Math.min(sp.length - 1, Math.round(z)); k++) if (sp[k]?.head) put(all, sp[k].head[0], sp[k].head[1], k);
  const grow = (b, m) => [Math.max(0, b[0] - m), Math.max(0, b[1] - m), Math.min(W, b[2] + m), Math.min(H, b[3] + m)], m = 0.035 * (body[3] - body[1]);
  return { body: grow(body, m), all: grow(all, m) };
}

/**
 * Draw the overlay for frame k of view d ({ key, v, ctx, k0 }) in the view's pixel coordinates.
 * `shownW` is the drawn width on screen, so lines keep their weight at any size. `mark` circles one
 * part of the body or club for a fix card: 'hips', 'shoulders', 'head', 'leadArm', 'hands', 'clubhead', 'feet'.
 */
export function drawOverlay(d, k, o) {
  // everything lies in the address picture: with a phone held in the hand, this frame shows it a little shifted, and so it is drawn
  const M = d.v.tr.cam?.[k], { ctx } = d; if (!M) return draw(d, k, o);
  ctx.save(); ctx.transform(M.a, M.b, -M.b, M.a, M.x, M.y); try { draw(d, k, o); } finally { ctx.restore(); }
}

function draw(d, k, { layers: L, S, kind, shownW = 0, mark = null }) {
  const { ctx, v } = d, tr = v.tr;
  const lw = Math.max(1.5, (tr.W / Math.max(160, shownW || tr.W)) * 2);
  const col = { lead: LOOK.lead, trail: LOOK.trail, plane: LOOK.plane, hand: LOOK.hand, handDown: LOOK.handDown, tracer: LOOK.club, down: LOOK.down, gold: LOOK.gold, white: 'rgba(255,255,255,0.95)', faint: 'rgba(255,255,255,0.45)' };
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
  const smooth = (pts, color, w, a = 0, z = pts.length - 1) => { if (z - a < 1) return; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); for (let i = a + 1; i <= z; i++) curveTo(pts, i); ctx.stroke(); };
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

  const lm = tr.lm, fA = bodyAt(tr, k0), f = bodyAt(tr, k);
  const club = tr.club;
  const hands = (q) => (q ? [(q[S.leadWr][0] + q[S.trailWr][0]) / 2, (q[S.leadWr][1] + q[S.trailWr][1]) / 2] : null);
  // plane lines and guides
  if (L.plane && fA) {
    if (d.key === 'dtl' && club && club[k0]) {
      const c0 = club[k0];
      const [a, b] = extend(c0.head, c0.grip, -0.3, 3.2), sh = fA[S.trailSh], [a2, b2] = extend(c0.head, sh, -0.1, 1.5);
      ctx.fillStyle = 'rgba(167,139,250,0.14)'; ctx.beginPath(); ctx.moveTo(c0.head[0], c0.head[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(b2[0], b2[1]); ctx.closePath(); ctx.fill();
      line(a, b, col.plane, lw * 1.3);
      line(a2, b2, col.plane, lw * 1.1, [lw * 4, lw * 3]);
    } else if (d.key === 'fo' || (d.key === 'dtl' && kind === 'putt')) {
      const head = [(fA[LM.lear][0] + fA[LM.rear][0] + fA[LM.nose][0]) / 3, (fA[LM.lear][1] + fA[LM.rear][1] + fA[LM.nose][1]) / 3];
      const hip = [(fA[S.leadHip][0] + fA[S.trailHip][0]) / 2, (fA[S.leadHip][1] + fA[S.trailHip][1]) / 2];
      line([head[0], 0], [head[0], tr.H], col.faint, lw * 0.8, [lw * 3, lw * 3]);
      line([0, head[1] - 0.06 * tr.H], [tr.W, head[1] - 0.06 * tr.H], col.faint, lw * 0.8, [lw * 3, lw * 3]);
      if (d.key === 'fo') line([hip[0], hip[1] - 0.12 * tr.H], [hip[0], hip[1] + 0.12 * tr.H], col.faint, lw * 0.8, [lw * 3, lw * 3]);
    }
  }
  // slide and sway, face on: a band as wide as the hips stood at address, and where their middle is now
  if (L.sway && d.key === 'fo' && fA && f) {
    const hip = (q) => [(q[S.leadHip][0] + q[S.trailHip][0]) / 2, (q[S.leadHip][1] + q[S.trailHip][1]) / 2], a = hip(fA), b = hip(f), knee = (fA[S.leadKnee][1] + fA[S.trailKnee][1]) / 2, sh = (fA[S.leadSh][1] + fA[S.trailSh][1]) / 2;
    const half = Math.abs(fA[S.leadHip][0] - fA[S.trailHip][0]) / 2 + 0.17 * Math.abs(knee - a[1]), y0 = a[1] - 0.52 * (a[1] - sh), y1 = a[1] + 0.72 * (knee - a[1]);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(a[0] - half, y0, 2 * half, y1 - y0);
    for (const x of [a[0] - half, a[0] + half]) { line([x, y0], [x, y1], 'rgba(0,0,0,0.4)', lw * 2.4); line([x, y0], [x, y1], col.white, lw * 1.3); }
    line([a[0], y0], [a[0], y1], col.white, lw * 0.9, [lw * 2.5, lw * 2.5]);
    line([a[0], b[1]], b, 'rgba(0,0,0,0.45)', lw * 3.4); line([a[0], b[1]], b, col.gold, lw * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(b[0], b[1], lw * 3.4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = col.gold; ctx.beginPath(); ctx.arc(b[0], b[1], lw * 2.5, 0, Math.PI * 2); ctx.fill();
  }
  // paths up to now, blue going back and orange coming down and through: the middle of the clubhead, paler where the shaft could
  // not be seen, and the hands, thinner and lighter
  const seen = (c) => Math.max(0.3, Math.min(1, ((c?.conf ?? 0) - 0.1) / 0.4));
  // drawn from the smoothed club and hands (see engine/smooth.js), so the lines follow the motion and
  // not the tracker's frame-to-frame jitter; older saved results fall back to the raw track
  const cd = tr.clubDisp, hd = tr.handDisp;
  const gripAt = (j) => (cd && cd[j] ? cd[j].hands || cd[j].grip : club && club[j] ? club[j].grip : hd && hd[j] ? hd[j] : hands(lm[j]));
  // the clubhead only where the club was tracked; across a stretch it was not, the frames either side joined
  // up; none before the first or after the last such frame
  const sp = club ? seenPath(v) : null;
  const headAt = (j) => sp?.[j]?.head || null;
  if (L.hands) {
    const pts = [], kT = turnOf(v); let m = 0;
    for (let j = k0; j <= k; j++) { const p = gripAt(j); if (p) { pts.push(p); if (j <= kT) m = pts.length - 1; } }
    smooth(pts, 'rgba(0,0,0,0.5)', lw * 1.9);
    smooth(pts, col.hand, lw * 1.05, 0, m); smooth(pts, col.handDown, lw * 1.05, m);
  }
  if (L.clubPath && club) {
    // through the frames it was seen in, one curved piece per frame, each as solid as the shaft was clear in its
    // two frames; lost for a moment, a shade paler, the way it can only have gone; across any other stretch it was not
    // seen, paler still, the straight line that joins the frames either side
    const pts = [], cf = [], fl = [], js = [], cv = [];
    for (let j = k0; j <= k; j++) { const q = sp?.[j]; if (q) { pts.push(q.head); cf.push(q.way ? 0.8 : seen(club[j])); fl.push(q.seen || !!q.way); cv.push(q.seen || !!q.arc || !!q.way); js.push(j); } }
    const inRun = (i, h) => h >= 0 && h < pts.length && cv[h] && Math.abs(js[h] - js[i]) === 1;
    const step = (i) => {
      if (cv[i - 1] && cv[i] && js[i] - js[i - 1] === 1) { const [c1, c2] = ctrl(pts[inRun(i - 1, i - 2) ? i - 2 : i - 1], pts[i - 1], pts[i], pts[inRun(i, i + 1) ? i + 1 : i]); ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], pts[i][0], pts[i][1]); } else ctx.lineTo(pts[i][0], pts[i][1]);
    };
    // the dark edge first and in one piece, then the line itself
    if (pts.length > 1) { ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = lw * 2.7; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) step(i); ctx.stroke(); }
    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), back = rgb(col.tracer), down = rgb(col.down), kT = turnOf(v), after = (i) => js[i - 1] >= kT; ctx.lineWidth = lw * 1.85;
    // drawn in runs of the same strength, so the joints between two pieces do not show as beads
    const strong = (i) => (fl[i - 1] && fl[i] && js[i] - js[i - 1] === 1 ? Math.max(0.75, Math.min(cf[i - 1], cf[i])) > 0.87 ? 1 : 0.85 : 0.62);
    for (let i = 1; i < pts.length;) { const q = strong(i), late = after(i); ctx.strokeStyle = `rgb(${(late ? down : back).map((x) => Math.round(x * q + 255 * (1 - q) * 0.55)).join(',')})`; ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); for (; i < pts.length && strong(i) === q && after(i) === late; i++) step(i); ctx.stroke(); }
  }
  // skeleton: pale bars in the side colours with solid joints, as the 3D skeleton has them, edged dark so it reads on grass or sky
  if (L.skeleton && f) {
    const P = (j) => f[j];
    const ok = (j) => f[j] && drawnJoint(tr, k, j);
    const bones = [], edge = 'rgba(0,0,0,0.42)';
    for (const [a, b] of [['Sh', 'El'], ['El', 'Wr'], ['Hip', 'Knee'], ['Knee', 'Ank'], ['Ank', 'Heel'], ['Heel', 'Toe'], ['Ank', 'Toe'], ['Sh', 'Hip']]) {
      bones.push([S['trail' + a], S['trail' + b], LOOK.trailBar], [S['lead' + a], S['lead' + b], LOOK.leadBar]);
    }
    const ready = bones.filter(([a, b]) => ok(a) && ok(b)), mid = (a, b) => [(f[a][0] + f[b][0]) / 2, (f[a][1] + f[b][1]) / 2], sm = mid(LM.lsh, LM.rsh), hm = mid(LM.lhip, LM.rhip);
    for (const [a, b] of ready) line(P(a), P(b), edge, lw * 2.7);
    if (!L.lines) for (const [a, b] of [[LM.lsh, LM.rsh], [LM.lhip, LM.rhip]]) { line(P(a), P(b), edge, lw * 2.7); line(P(a), P(b), LOOK.goldBar, lw * 1.6); }
    if (L.lines) { line(hm, sm, 'rgba(0,0,0,0.3)', lw * 1.9, [lw * 2.4, lw * 2.6]); line(hm, sm, col.gold, lw * 0.95, [lw * 2.4, lw * 2.6]); }
    for (const [a, b, c] of ready) line(P(a), P(b), c, lw * 1.6);
    // the spine and the ring round the ears come with the tilts. The ring keeps its size as the head turns, so what it shows is the head moving
    if (L.lines) {
      const head = mid(LM.lear, LM.rear), r = v.cal?.s ? 0.075 * v.cal.s : Math.hypot(f[LM.lear][0] - f[LM.rear][0], f[LM.lear][1] - f[LM.rear][1]) * 0.75 + 4;
      for (const [c, w] of [[edge, 2.4], [LOOK.goldBar, 1.3]]) { ctx.lineWidth = lw * w; ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(head[0], head[1], r, 0, Math.PI * 2); ctx.stroke(); }
    }
  }
  // the lines through the shoulders and the hips, past the joints on both sides
  if (L.lines && f) for (const [a, b] of [[S.leadSh, S.trailSh], [S.leadHip, S.trailHip]]) if (f[a] && f[b]) {
    const A = f[a], B = f[b], out = 0.3 * Math.hypot(fA ? fA[S.leadSh][0] - fA[S.leadHip][0] : 0, fA ? fA[S.leadSh][1] - fA[S.leadHip][1] : 0.2 * tr.H), l = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1, u = [(A[0] - B[0]) / l, (A[1] - B[1]) / l], e = Math.min(out, l * 1.1);
    const p = [A[0] + u[0] * e, A[1] + u[1] * e], q = [B[0] - u[0] * e, B[1] - u[1] * e]; line(p, q, 'rgba(0,0,0,0.5)', lw * 2.3); line(p, q, col.gold, lw * 1.3);
  }
  if ((L.skeleton || L.lines) && f) {
    const parts = L.skeleton ? ['Sh', 'El', 'Wr', 'Hip', 'Knee', 'Ank'] : ['Sh', 'Hip'];
    for (const side of ['trail', 'lead']) for (const part of parts) {
      const p = f[S[side + part]]; if (!p || !drawnJoint(tr, k, S[side + part])) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(p[0], p[1], lw * 2.35, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = side === 'lead' ? col.lead : col.trail; ctx.beginPath(); ctx.arc(p[0], p[1], lw * 1.85, 0, Math.PI * 2); ctx.fill();
    }
  }
  // (not in a picture in which nobody can tell where it is: engine/clublost.js)
  if (L.club && club && club[k] && !club[k].lost && sp?.[k]) {
    const c = { grip: cd?.[k]?.grip || gripAt(k), head: sp[k].head };
    // seen, the club is drawn plainly; where it was not, from the hands to the joined-up head, fainter
    ctx.globalAlpha = sp[k].seen ? Math.max(0.75, seen(club[k])) : sp[k].way ? 0.75 : 0.55;
    // along the shaft itself where it was seen, then across the head to its middle
    // (bent, as a shaft is on its way down and a phone's picture bends it more: through its middle where it was seen to lie)
    const neck = sp[k].seen && cd?.[k]?.neck, mid = neck && cd[k].mid, [g, n, h] = [c.grip, neck, c.head];
    for (const [w, ink] of [[2.4, 'rgba(0,0,0,0.45)'], [1.2, col.white]]) {
      ctx.strokeStyle = ink; ctx.lineWidth = lw * w; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(g[0], g[1]);
      if (mid) ctx.quadraticCurveTo(2 * mid[0] - (g[0] + n[0]) / 2, 2 * mid[1] - (g[1] + n[1]) / 2, n[0], n[1]); else if (neck) ctx.lineTo(n[0], n[1]);
      ctx.lineTo(h[0], h[1]); ctx.stroke();
    }
    // the middle of the head: a dot at the front of its path
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(c.head[0], c.head[1], lw * 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(c.head[0], c.head[1], lw * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k > turnOf(v) ? col.down : col.tracer; ctx.beginPath(); ctx.arc(c.head[0], c.head[1], lw * 1.8, 0, Math.PI * 2); ctx.fill();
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
const STILL_LAYERS = { skeleton: true, lines: true, club: true, plane: false, clubPath: true };

/** The time of a position (P1–P10, or a putting phase). */
export function posTime(R, P) {
  const at = R.kind === 'swing' ? R.P?.[P] : R.phases?.[P === 'stroke' ? 'impact' : P];
  return isNum(at?.t) ? at.t : null;
}

/**
 * Draw finding f's still: the frame at its position from the camera that shows it best, with the
 * tracking and a circle on what to look at. Resolves { url, key, P } (a JPEG data URL) or null.
 */
export async function renderStill(R, f, { S, maxSide = 960 } = {}) {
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
  drawOverlay({ key, v, ctx, k0: startIndex(v) }, k, { layers: { ...STILL_LAYERS, hands: mark === 'hands' }, S, kind: R.kind, shownW: 240, mark: key === 'oh' ? null : mark });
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
