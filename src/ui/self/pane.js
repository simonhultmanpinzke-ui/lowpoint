// One video with its own drawings: where the picture sits, what is drawn on it, and what the fingers do to it.
// One finger moves through the swing, or draws when a tool is in hand; two fingers move and enlarge the picture; a finger that rests plays it
// slowly for as long as it rests. Drawings are kept in the video's own coordinates (0..1), so they stay put through zoom, turning and mirroring.
import { placing, paintIn, swell } from './level.js';
import { h } from '../dom.js';
import { readVideoTiming } from '../../engine/mp4.js';
import { density } from '../../util/device.js';
import { play, haptic } from '../sound.js';
import { notch, spring } from '../feel.js';
import { handlesOf, moveHandle, paintShape, hitShape, thinStroke, meant, shownAt, steep, tag } from '../shapes.js';
import { between } from './body.js';

const STEP = 1 / 30; // a frame, until the file's own frame times are read
const FREE = new Set(['pen', 'penArrow']), PLACED = new Set(['timer', 'text']);
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], LEFT = '#5CA8FF', RIGHT = '#FF7D7D';
const clone = (l) => l.map((q) => ({ ...q, pts: q.pts.map((p) => p.slice()) })), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * @param file the clip
 * @param o { tool(), ink(), width(), here(): what is in hand; layers(): { body, head, hands, spine, grid, marks }; insets(): { top, bottom } the picture keeps clear of;
 *   onChange(why), onActive(P), onSay(text), onTap(), onHold(on), onReady(), onError() }
 */
export function makePane(file, o) {
  const src = URL.createObjectURL(file), video = h('video', { class: 'sf-video', playsinline: true, muted: true, preload: 'auto', src }); video.muted = true;
  const canvas = h('canvas', { class: 'sf-canvas', 'aria-label': 'Drawing area over the video' }), loupe = h('canvas', { class: 'sf-loupe', 'aria-hidden': 'true' }), soft = h('canvas', { class: 'sf-soft', width: 24, height: 40, 'aria-hidden': 'true' }), el = h('div', { class: 'sf-pane' }, soft, video, canvas, loupe);
  const P = { file, el, video, canvas, src, times: null, shapes: [], sel: null, cur: null, z: 1, ox: 0, oy: 0, flip: false, tilt: 0, body: null, want: null, ready: false, back: [], ahead: [], dirty: true };
  const bbs = new WeakMap(); let guide = null, near = null, resting = 0, born = null; // guide: the line a drawing just fell into; born: the drawing that is popping into place

  // ---------- the video
  video.addEventListener('loadedmetadata', () => {
    // a phone shows no picture until the video has played: start it and stop at once, so the first frame is there
    const hold = () => { video.pause(); P.ready = true; if (P.start != null) P.seek(P.start); else try { video.currentTime = 0.001; } catch { /* ignore */ } P.dirty = true; o.onReady(P); }, pr = video.play(); if (pr?.then) pr.then(hold, hold); else hold();
  }, { once: true });
  video.addEventListener('error', () => o.onError(P));
  // seeks land one at a time: while one is under way the newest wish waits, so a fast wheel never queues up
  video.addEventListener('seeked', () => { P.dirty = true; if (P.want != null) { const t = P.want; P.want = null; video.currentTime = t; } });
  readVideoTiming(file).then((tm) => { if (tm?.times?.length > 2) { P.times = tm.times; P.dirty = true; o.onChange('times'); } }).catch(() => {});
  // while it plays, the time of the picture that is really on the screen, so a drawing never runs ahead of it
  let seen = null; const eye = (_, m) => { seen = m.mediaTime; if (!video.paused) video.requestVideoFrameCallback(eye); }; video.addEventListener('play', () => { seen = null; if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(eye); }); video.addEventListener('pause', () => { seen = null; P.dirty = true; });
  video.load();
  P.duration = () => (Number.isFinite(video.duration) ? video.duration : 0); P.now = () => (P.want != null ? P.want : !video.paused && seen != null && Math.abs(seen - video.currentTime) < 0.12 ? seen : video.currentTime);
  P.seek = (t) => { const d = P.duration(), x = Math.max(0, Math.min(d ? d - 0.001 : 0, t)); if (video.seeking) P.want = x; else { P.want = null; video.currentTime = x; } P.dirty = true; };
  P.count = () => (P.times ? P.times.length : Math.max(1, Math.floor(P.duration() / STEP)));
  P.frameAt = (t) => { if (!P.times) return Math.round(t / STEP - 0.4); let lo = 0, hi = P.times.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (P.times[m] <= t + 1e-4) lo = m; else hi = m - 1; } return lo; };
  P.frame = () => P.frameAt(P.now());
  // the middle of a frame, so rounding never shows the one before
  P.timeOf = (i) => { i = Math.max(0, Math.min(P.count() - 1, i)); return P.times ? P.times[i] + ((P.times[i + 1] ?? P.times[i] + STEP) - P.times[i]) / 2 : (i + 0.5) * STEP; };
  P.toFrame = (i) => P.seek(P.timeOf(i));

  // ---------- where the picture sits
  /** at rest: as large as the width allows, its foot on the controls (feet and ball are what a golfer looks at), a little sky under the buttons at the top */
  const rest = () => {
    const W = el.clientWidth, H = el.clientHeight, vw = video.videoWidth || 9, vh = video.videoHeight || 16, I = o.insets(P), room = H - I.top, k0 = Math.min(W / vw, room / vh), wide = W / vw / (I.sight || 1), k = I.sight ? Math.min(wide, room / vh) : vh * wide <= H * 1.17 ? wide : Math.min(wide, Math.max(k0, H / vh)), w = vw * k, ht = vh * k;
    return { k, w, h: ht, x: (W - w) / 2, y: ht > room ? H - ht : I.top + (room - ht) / 2, W, H, room, top: I.top };
  };
  const box = () => { const r = rest(), w = r.w * P.z, ht = r.h * P.z, cx = r.x + r.w / 2 + P.ox, cy = r.y + r.h / 2 + P.oy; return { x: cx - w / 2, y: cy - ht / 2, w, h: ht, W: r.W, H: r.H }; };
  const clampPan = () => {
    if (P.laid) return; if (P.z <= 1.001 && rest().w <= rest().W + 1) { P.z = Math.max(P.z, least()); if (P.z >= 1) { P.ox = 0; P.oy = 0; return; } P.ox = 0; const r = rest(); P.oy = r.top + r.room / 2 - (r.y + r.h / 2); return; }
    const r = rest(), mx = Math.max(0, (r.w * P.z - r.W) / 2) + 30, w = r.h * P.z, lo = r.H - w / 2 - 30 - (r.y + r.h / 2), hi = r.top + w / 2 + 30 - (r.y + r.h / 2); P.ox = Math.max(-mx, Math.min(mx, P.ox)); P.oy = lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, P.oy));
  };
  /** the zoom at which all of the picture is in sight */
  const least = () => { const r = rest(); return Math.min(1, r.room / r.h, r.W / r.w); };
  P.box = box; P.fit = () => { clampPan(); P.dirty = true; };
  // zooming by itself goes on a spring; under two fingers it follows them
  const zs = spring(0, { k: 260, c: 30, onStep: (u) => { if (!glide) return; P.z = glide.a.z + (glide.b.z - glide.a.z) * u; P.ox = glide.a.ox + (glide.b.ox - glide.a.ox) * u; P.oy = glide.a.oy + (glide.b.oy - glide.a.oy) * u; P.dirty = true; } }); let glide = null;
  P.zoomTo = (z, c = null) => { const a = { z: P.z, ox: P.ox, oy: P.oy }; let b = { z: 1, ox: 0, oy: 0 }; if (z > 1.001) { const r = rest(); P.z = z; const m = c ? off(c, r) : [0, 0]; P.ox = -m[0] * z; P.oy = c ? r.top + r.room / 2 - (r.y + r.h / 2) - m[1] * z : 0; clampPan(); b = { z: P.z, ox: P.ox, oy: P.oy }; Object.assign(P, a); } else if (z < 1) { P.z = z; clampPan(); b = { z: P.z, ox: P.ox, oy: P.oy }; Object.assign(P, a); } glide = { a, b }; zs.jump(0); zs.set(1); };
  P.least = least;
  /** Put the picture so that two points of it (0..1) land on two points of the pane (pixels): one swing exactly over another. */
  P.layOn = (n0, n1, p0, p1) => { const r = rest(), m = off(n0, r), len = dist(m, off(n1, r)); if (!len) return; const z = dist(p0, p1) / len; P.laid = true; const b = { z, ox: p0[0] - (r.x + r.w / 2) - m[0] * z, oy: p0[1] - (r.y + r.h / 2) - m[1] * z }; glide = { a: { z: P.z, ox: P.ox, oy: P.oy }, b }; zs.jump(0); zs.set(1); };
  P.unlay = () => { if (!P.laid) return; P.laid = false; P.z = 1; P.ox = P.oy = 0; clampPan(); P.dirty = true; };
  const toPx = (b) => placing(b, P.tilt, P.flip).px, off = (p, r) => placing({ x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h }, P.tilt, P.flip).px(p), local = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, toN = (q, b = box()) => placing(b, P.tilt, P.flip).n(q);
  P.px = (p) => toPx(box())(p); P.film = (g, x, y, w, h) => { try { paintIn(g, video, x, y, w, h, P.tilt, P.flip); } catch { /* not ready */ } };

  // ---------- painting
  P.paint = (g = null, scale = 0) => {
    const b = box(); if (!b.W || !b.H) return; const own = !g;
    if (own) {
      if (!P.dirty && video.paused && !P.cur && !resting) { if (P.softLate && !video.seeking) backdrop(b); return; } P.dirty = false; const d = Math.min(3, density()), cw = Math.round(b.W * d), ch = Math.round(b.H * d); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      const vs = video.style; vs.width = `${b.w.toFixed(1)}px`; vs.height = `${b.h.toFixed(1)}px`; vs.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)${P.tilt ? ` rotate(${P.tilt}deg) scale(${swell(P.tilt, b.w, b.h).toFixed(4)})` : ''}${P.flip ? ' scaleX(-1)' : ''}`; vs.clipPath = P.tilt ? `polygon(${[[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map((q) => toN(q, b).map((u) => `${(u * 100).toFixed(2)}%`).join(' ')).join(', ')})` : '';
      g = canvas.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, b.W, b.H); backdrop(b);
    } else { g.save(); g.scale(scale, scale); }
    const X = toPx(b), t = P.now(), L = o.layers(P); g.save(); g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip();
    if (L.grid) grid(g, b); body(g, X, b, L); g.restore();
    if (L.marks !== false) for (const q of P.cur ? [...P.shapes, P.cur] : P.shapes) {
      const pop = born?.q === q ? Math.max(0, 1 - (performance.now() - born.t) / 260) : 0; const bb = paintShape(g, pop ? { ...q, w: q.w * (1 + 1.4 * pop) } : q, X, t, { read: own && (q === P.cur || q === P.sel) }); if (bb) bbs.set(q, bb); if (pop) P.dirty = true;
    }
    if (own && guide) { g.save(); g.setLineDash([6, 7]); g.lineWidth = 1.2; g.strokeStyle = 'rgba(248, 244, 234, 0.75)'; g.beginPath(); g.moveTo(...guide[0]); g.lineTo(...guide[1]); g.stroke(); g.restore(); }
    if (own && near) { g.lineWidth = 2; g.strokeStyle = '#F8F4EA'; g.beginPath(); g.arc(near[0], near[1], 13, 0, Math.PI * 2); g.stroke(); }
    if (own && P.sel && P.shapes.includes(P.sel) && L.marks !== false) {
      const q = P.sel, bb = bbs.get(q);
      if (bb && !handlesOf(q).length) { g.save(); g.setLineDash([5, 5]); g.lineWidth = 1.3; g.strokeStyle = 'rgba(248, 244, 234, 0.85)'; g.beginPath(); g.roundRect ? g.roundRect(bb[0] - 7, bb[1] - 7, bb[2] - bb[0] + 14, bb[3] - bb[1] + 14, 12) : g.rect(bb[0] - 7, bb[1] - 7, bb[2] - bb[0] + 14, bb[3] - bb[1] + 14); g.stroke(); g.restore(); }
      for (const p of handlesOf(q).map(X)) { g.beginPath(); g.arc(p[0], p[1], 9.5, 0, Math.PI * 2); g.fillStyle = 'rgba(12, 11, 10, 0.4)'; g.fill(); g.beginPath(); g.arc(p[0], p[1], 8, 0, Math.PI * 2); g.fillStyle = '#F8F4EA'; g.fill(); g.beginPath(); g.arc(p[0], p[1], 4, 0, Math.PI * 2); g.fillStyle = q.color; g.fill(); }
    }
    if (!own) g.restore();
  };
  // where the picture does not fill the stage, the picture itself stands behind it, soft and dark; painted anew a few times a second at most
  let softAt = 0; const backdrop = (b) => { const bare = b.y > 1 || b.x > 1 || b.y + b.h < b.H - 1 || b.x + b.w < b.W - 1; soft.classList.toggle('on', bare); const now = performance.now(); if (!bare || now - softAt < (video.paused ? 180 : 450) || !video.videoWidth) { if (bare && video.videoWidth) P.softLate = true; return; } softAt = now; P.softLate = false; const c = soft.getContext('2d'), k = Math.max(b.W / b.w, b.H / b.h), w = Math.min(1, b.W / b.w / k), ht = Math.min(1, b.H / b.h / k); try { c.drawImage(video, (video.videoWidth * (1 - w)) / 2, (video.videoHeight * (1 - ht)) / 2, video.videoWidth * w, video.videoHeight * ht, 0, 0, 24, 40); } catch { /* not ready */ } };
  /** The body and the drawings on a picture w wide and h high whose corner is at 0, 0 of g (the video itself is painted by the caller) */
  P.paintOn = (g, w, h, layers = o.layers(P)) => { const b = { x: 0, y: 0, w, h, W: w, H: h }, X = toPx(b); g.save(); if (layers.grid) grid(g, b); body(g, X, b, layers); if (layers.marks !== false) for (const q of P.shapes) paintShape(g, q, X, P.now()); g.restore(); };
  /** A small picture of what is on the screen now, as a data URL */
  P.thumb = (side = 320) => { const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null; const k = side / Math.max(vw, vh), cv = document.createElement('canvas'); cv.width = Math.round(vw * k); cv.height = Math.round(vh * k); const c = cv.getContext('2d'), w = 390, h = (390 * vh) / vw; c.scale(cv.width / w, cv.width / w); try { P.film(c, 0, 0, w, h); P.paintOn(c, w, h, { marks: true }); return cv.toDataURL('image/jpeg', 0.72); } catch { return null; } };
  const grid = (g, b) => { g.lineWidth = 1; g.strokeStyle = 'rgba(248, 244, 234, 0.34)'; g.beginPath(); const n = 8, s = b.w / n; for (let i = 1; i < n; i++) { g.moveTo(b.x + i * s, b.y); g.lineTo(b.x + i * s, b.y + b.h); } for (let y = b.y + b.h - s; y > b.y; y -= s) { g.moveTo(b.x, y); g.lineTo(b.x + b.w, y); } g.stroke(); };
  /** a way through the air: its dark edge all at once, then the ink piece by piece, so it never looks like beads on a string */
  const trail = (g, seg, w) => {
    if (!seg.length) return; g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = 'rgba(12, 11, 10, 0.3)'; g.lineWidth = w + 2.6; g.beginPath(); let e = null; for (const [p, q] of seg) { if (e !== p) g.moveTo(...p); g.lineTo(...q); e = q; } g.stroke();
    g.lineWidth = w; for (let i = 0; i < seg.length;) { const [, , c, al] = seg[i], lv = Math.round(al * 12); g.beginPath(); let e = null; while (i < seg.length && seg[i][2] === c && Math.round(seg[i][3] * 12) === lv) { const [p, q] = seg[i]; if (e !== p) g.moveTo(...p); g.lineTo(...q); e = q; i++; } g.strokeStyle = c; g.globalAlpha = lv / 12; g.lineCap = 'butt'; g.stroke(); } g.restore();
  };
  function body(g, X, b, L) {
    const K = P.body?.known; if (!K?.size) return; const i = P.frameAt(P.now()), f = between(K, i, P.body.gap || 40); if (!(L.body || L.head || L.hands || L.spine || L.club)) return;
    const u = Math.min(2.2, Math.max(1, b.w / 300)), line = (a, c, col, w) => { g.lineCap = 'round'; g.strokeStyle = 'rgba(12, 11, 10, 0.4)'; g.lineWidth = w + 2.4; g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.stroke(); };
    if (L.hands) {
      // the path the hands have taken: back in blue, down in gold, brighter where they are now
      const top = P.flags?.find((q) => q.id === 'P4'), hit = P.flags?.find((q) => q.id === 'P7'), from = P.flags?.find((q) => q.id === 'P1'), ti = top ? P.frameAt(top.t) : 1e9, end = Math.min(i, P.count() - 1), a = from ? P.frameAt(from.t) : 0; const step = Math.max(1, Math.round(P.count() / 320)), seg = []; let was = null;
      for (let k = a; k <= end; k += step) { const q = between(K, k, P.body.gap || 40), c = q && X(mid(q[15], q[16])); if (c && was) seg.push([was, c, k <= ti ? '#4CC9F0' : hit && k > P.frameAt(hit.t) ? '#F8F4EA' : '#FFD23F', 0.35 + 0.65 * Math.max(0, 1 - (end - k) / Math.max(20, P.count() * 0.35))]); was = c || was; } trail(g, seg, 3 * u);
    }
    if (L.club && P.body.club?.size) {
      // the clubhead's way: every frame it was seen in, joined only where it was seen without a break
      const a = P.flags?.find((q) => q.id === 'P1'), from = a ? P.frameAt(a.t) - 2 : 0, seg = []; let was = null, wi = -99; for (const [k, q] of P.body.club) { if (k < from || k > i) continue; const c = X(q); if (was && k - wi <= 6) seg.push([was, c, k]); was = c; wi = k; }
      trail(g, seg.map(([p, q, k]) => [p, q, '#FF6A35', 0.35 + 0.65 * Math.max(0, 1 - (i - k) / Math.max(24, P.count() * 0.3))]), 3 * u);
      if (was && i - wi <= 3) { g.beginPath(); g.arc(was[0], was[1], 5.5 * u, 0, Math.PI * 2); g.fillStyle = '#F8F4EA'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = '#FF6A35'; g.stroke(); }
    }
    if (!f) return; const Q = f.map(X);
    if (L.head) {
      // where the head was at address stays as a ring; the head now is drawn inside it, so any drift shows
      const first = P.flags?.find((q) => q.id === 'P1'), f0 = between(K, first ? P.frameAt(first.t) : [...K.keys()].reduce((m, k) => Math.min(m, k), 1e9), 60), head = (m) => { const e = mid(m[7], m[8]), sh = mid(m[11], m[12]), hp = mid(m[23], m[24]), r = 0.19 * dist(sh, hp); return { c: [(e[0] + m[0][0]) / 2, (e[1] + m[0][1]) / 2 - 0.12 * r], r: Math.max(8, r) }; };
      const A = f0 && head(f0.map(X)), B = head(Q); if (A) { g.setLineDash([7, 6]); g.lineWidth = 2; g.strokeStyle = 'rgba(248, 244, 234, 0.95)'; g.beginPath(); g.arc(...A.c, A.r * 1.25, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); const w = dist(A.c, B.c); if (w > A.r * 0.25) line(A.c, B.c, '#FF6A35', 2); }
      g.lineWidth = 3; g.strokeStyle = 'rgba(12, 11, 10, 0.4)'; g.beginPath(); g.arc(...B.c, B.r * 1.25, 0, Math.PI * 2); g.stroke(); g.lineWidth = 2.4; g.strokeStyle = '#FF6A35'; g.stroke();
    }
    if (L.spine) { const a = mid(Q[11], Q[12]), c = mid(Q[23], Q[24]), l = dist(a, c) || 1, d = [(a[0] - c[0]) / l, (a[1] - c[1]) / l], z = [a[0] + d[0] * l * 0.55, a[1] + d[1] * l * 0.55]; line(c, z, '#9D99FF', 3 * u); const lean = 90 - steep(c, z); if (lean > 0.5) tag(g, `${Math.round(lean)}°`, z[0], z[1] - 18, '#C9C6FF', 13); }
    if (L.body) {
      const grow = P.body.shown ? Math.min(1, (performance.now() - P.body.shown) / 420) : 1; if (grow < 1) P.dirty = true; const c = mid(mid(Q[11], Q[12]), mid(Q[23], Q[24])), e = 1 - (1 - grow) ** 3, R = Q.map((p) => [c[0] + (p[0] - c[0]) * e, c[1] + (p[1] - c[1]) * e]);
      for (const [a, z] of BONES) line(R[a], R[z], a % 2 === z % 2 ? (a % 2 ? LEFT : RIGHT) : '#F8F4EA', 2.4 * u);
      for (const j of JOINTS) { g.beginPath(); g.arc(R[j][0], R[j][1], 3.6 * u + 1.4, 0, Math.PI * 2); g.fillStyle = 'rgba(12, 11, 10, 0.5)'; g.fill(); g.beginPath(); g.arc(R[j][0], R[j][1], 3.6 * u, 0, Math.PI * 2); g.fillStyle = j % 2 ? LEFT : RIGHT; g.fill(); }
    }
  }

  // ---------- the magnifying glass over the finger
  const magnify = (q) => {
    if (!q) { loupe.classList.remove('on'); return; } const R = 56, d = Math.min(3, density()), b = box(), Z = 2.2; if (loupe.width !== Math.round(2 * R * d)) loupe.width = loupe.height = Math.round(2 * R * d);
    const g = loupe.getContext('2d'), up = q[1] > R * 2 + 44, x = Math.max(R + 4, Math.min(b.W - R - 4, up ? q[0] : q[0] + (q[0] > b.W / 2 ? -1 : 1) * (R + 50))), y = up ? q[1] - R - 40 : Math.max(R + 6, q[1]);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, 2 * R, 2 * R); g.save(); g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip(); g.fillStyle = '#0d0c0b'; g.fillRect(0, 0, 2 * R, 2 * R); g.translate(R - q[0] * Z, R - q[1] * Z); g.scale(Z, Z);
    P.film(g, b.x, b.y, b.w, b.h);
    const X = toPx(b); for (const s of P.cur ? [...P.shapes, P.cur] : P.shapes) paintShape(g, { ...s, w: (s.w || 3.5) / 1.7 }, X, P.now()); g.restore();
    g.strokeStyle = 'rgba(248, 244, 234, 0.95)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(R - 9, R); g.lineTo(R - 3, R); g.moveTo(R + 3, R); g.lineTo(R + 9, R); g.moveTo(R, R - 9); g.lineTo(R, R - 3); g.moveTo(R, R + 3); g.lineTo(R, R + 9); g.stroke();
    loupe.style.transform = `translate(${(x - R).toFixed(1)}px, ${(y - R).toFixed(1)}px)`; loupe.classList.add('on');
  };

  // ---------- falling into line
  let held = '';
  const latch = (key) => { if (key && key !== held) notch('snap', 0); held = key; };
  /** Where an end lands: on a joint of the body or on another drawing's end when it is close, else level or upright with the end it belongs to. q, from: pixels */
  function land(q, from, self) {
    near = guide = null; const b = box(), X = toPx(b), L = o.layers(P); let best = null; const look = (p, key) => { const d = dist(p, q); if (d < 13 && (!best || d < best.d)) best = { p, d, key }; };
    if (L.body && P.body) { const f = between(P.body.known, P.frame(), P.body.gap || 40); if (f) for (const j of [0, ...JOINTS]) look(X(f[j]), 'j' + j); }
    P.shapes.forEach((s, n) => { if (s !== self && shownAt(s, P.now()) > 0.5) handlesOf(s).forEach((p, i) => look(X(p), `s${n}.${i}`)); });
    if (best) { near = best.p; latch(best.key); return best.p; }
    if (from) {
      const d = dist(q, from); if (d > 26) { const a = (Math.atan2(q[1] - from[1], q[0] - from[0]) * 180) / Math.PI, r = Math.round(a / 90) * 90; if (Math.abs(a - r) < 2.6) { const flat = Math.abs(r % 180) < 1, p = flat ? [q[0], from[1]] : [from[0], q[1]]; guide = flat ? [[0, from[1]], [b.W, from[1]]] : [[from[0], 0], [from[0], b.H]]; latch(flat ? 'h' : 'v'); return p; } }
    }
    latch(''); return q;
  }

  // ---------- editing
  P.remember = () => { P.back.push(clone(P.shapes)); if (P.back.length > 80) P.back.shift(); P.ahead = []; };
  const swap = (A, B) => { if (!A.length) return false; B.push(clone(P.shapes)); P.shapes = A.pop(); P.sel = P.cur = null; P.dirty = true; o.onChange('shapes'); return true; };
  P.undo = () => swap(P.back, P.ahead); P.redo = () => swap(P.ahead, P.back);
  P.select = (q) => { P.sel = q; P.dirty = true; o.onChange('sel'); };
  P.add = (q) => { P.shapes.push(q); born = { q, t: performance.now() }; P.dirty = true; o.onChange('shapes'); };
  P.write = (q, fresh) => {
    const b = box(), p = toPx(b)(q.pts[0]), old = q.text || '', input = h('input', { class: 'sf-words', type: 'text', value: old, 'aria-label': 'Text', enterkeyhint: 'done', maxlength: 60, placeholder: 'Write here' }); input.style.left = `${Math.max(8, Math.min(b.W - 214, p[0]))}px`; input.style.top = `${Math.max(8, p[1] - 21)}px`; q.text = ''; let done = false; P.dirty = true;
    const end = () => { if (done) return; done = true; const v = input.value.trim(); input.remove(); if (v) { q.text = v; if (fresh) born = { q, t: performance.now() }; } else if (fresh) { P.shapes = P.shapes.filter((x) => x !== q); P.back.pop(); } else q.text = old; if (!P.shapes.includes(P.sel)) P.sel = null; P.dirty = true; o.onChange('shapes'); };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(); } if (e.key === 'Escape') { input.value = old; end(); } }); input.addEventListener('blur', end); el.append(input); input.focus();
  };
  const hit = (q) => {
    if (o.layers(P).marks === false) return null; const b = box(), X = toPx(b); if (P.sel && P.shapes.includes(P.sel)) { const hs = handlesOf(P.sel).map(X); let i = -1, d = 26; hs.forEach((p, k) => { const e = dist(p, q); if (e < d) { d = e; i = k; } }); if (i >= 0) return { q: P.sel, i }; }
    for (let n = P.shapes.length - 1; n >= 0; n--) { const s = P.shapes[n]; if (shownAt(s, P.now()) > 0.3 && hitShape(s, q, X, bbs.get(s), o.tool() ? 11 : 18)) return { q: s, i: -1 }; } return null;
  };

  // ---------- the fingers
  const pts = new Map(); let mode = null, g = null, tap = null;
  const calm = () => { clearTimeout(g?.timer); clearTimeout(g?.rest); };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return; e.preventDefault(); if (document.activeElement?.classList.contains('sf-words')) document.activeElement.blur(); o.onActive(P); zs.stop(); try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } pts.set(e.pointerId, local(e));
    if (pts.size === 2) {
      // two fingers: whatever one of them had begun is let go
      calm(); if (mode === 'draw') P.cur = null; if (mode === 'drag' && g.moved && P.back.length) { P.shapes = P.back.pop(); P.sel = null; } if (mode === 'slow') o.onHold(false); if (mode === 'scrub') o.onScrub(P, 0, 'end'); guide = near = null; magnify(null); const [a, b] = [...pts.values()]; g = { d: dist(a, b) || 1, m: mid(a, b), z: P.z, ox: P.ox, oy: P.oy }; mode = 'pinch'; return;
    }
    if (pts.size > 2) return; const q = local(e), H = hit(q), tool = o.tool(); g = { q, n: toN(q), moved: false, t: performance.now(), was: P.sel }; held = '';
    if (H) { g.hit = H; P.remember(); mode = 'drag'; g.last = g.n; if (P.sel !== H.q) { haptic('light'); play('tap'); } P.select(H.q); video.pause(); return; }
    if (tool && !PLACED.has(tool)) {
      video.pause(); if (P.sel) P.select(null); mode = 'draw'; const p = FREE.has(tool) ? q : land(q, null, null), n = toN(p); P.cur = { tool, color: o.ink(), w: o.width(), pts: FREE.has(tool) ? [n] : [n, n.slice()], ...(o.here() ? { at: P.now() } : {}) }; g.from = p; return;
    }
    mode = tool ? 'place' : 'look'; if (!tool) g.timer = setTimeout(() => { if (mode !== 'look' || g.moved) return; mode = 'slow'; haptic('medium'); o.onHold(true); }, 380);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, local(e)); P.dirty = true;
    if (mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()], m = mid(a, b), r = rest(), c = [r.x + r.w / 2, r.y + r.h / 2], lo = least(); let z = g.z * (dist(a, b) / g.d); z = z > 8 ? 8 + (z - 8) * 0.15 : z < lo ? lo - (lo - z) * 0.3 : z; const f = z / g.z; P.z = z; P.ox = m[0] - c[0] - (g.m[0] - c[0] - g.ox) * f; P.oy = m[1] - c[1] - (g.m[1] - c[1] - g.oy) * f; return;
    }
    if (!g || pts.size > 1) return; const q = local(e); if (!g.moved && dist(q, g.q) > (mode === 'look' ? 7 : 5)) { g.moved = true; clearTimeout(g.timer); if (mode === 'look') { mode = 'scrub'; g.q = q; o.onScrub(P, 0, 'start'); } }
    // a finger that rested first and then slides wanted to go through the swing, not to watch it slowly
    if (mode === 'slow' && Math.abs(q[0] - g.q[0]) > 18) { o.onHold(false); mode = 'scrub'; g.q = q; o.onScrub(P, 0, 'start'); }
    if (mode === 'draw' && P.cur) {
      if (FREE.has(P.cur.tool)) {
        // a stroke that comes to rest turns into the shape it was meant to be
        if (g.clean) return; P.cur.pts.push(toN(q)); clearTimeout(g.rest); g.rest = setTimeout(() => { if (mode !== 'draw' || !P.cur) return; const b = box(), m = meant(P.cur.pts.map(toPx(b))); if (!m) return; P.cur = { ...P.cur, tool: m.tool, pts: m.pts.map((p) => toN(p, b)) }; g.clean = true; born = { q: P.cur, t: performance.now() }; play('snap'); haptic('medium'); P.dirty = true; }, 420);
      } else { const p = land(q, P.cur.tool === 'line' || P.cur.tool === 'arrow' || P.cur.tool === 'angle' ? g.from : null, null); P.cur.pts[1] = toN(p); }
      if (!FREE.has(P.cur.tool)) magnify(q);
    } else if (mode === 'drag' && g.moved) {
      const H = g.hit, n = toN(q); if (H.i >= 0) {
        const s = H.q, X = toPx(box()), other = s.tool === 'line' || s.tool === 'arrow' ? X(s.pts[1 - H.i]) : s.tool === 'angle' && H.i !== 1 ? X(s.pts[1]) : null; moveHandle(s, H.i, toN(land(q, other, s))); magnify(q);
      } else { const d = [n[0] - g.last[0], n[1] - g.last[1]]; H.q.pts = H.q.pts.map((p) => [p[0] + d[0], p[1] + d[1]]); }
      g.last = n;
    } else if (mode === 'scrub') o.onScrub(P, (q[0] - g.q[0]) / (el.clientWidth || 1), 'move');
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return; const ok = e.type === 'pointerup'; P.dirty = true;
    if (mode === 'pinch') { if (!pts.size) { mode = null; const lo = least(), z = P.z, ox = P.ox, oy = P.oy; P.z = Math.max(lo, Math.min(8, z)); if (Math.abs(P.z - 1) < 0.07) P.z = 1; clampPan(); const b = { z: P.z, ox: P.ox, oy: P.oy }; if (Math.abs(b.z - z) + Math.abs(b.ox - ox) + Math.abs(b.oy - oy) > 0.01) { glide = { a: { z, ox, oy }, b }; Object.assign(P, glide.a); zs.jump(0); zs.set(1); if (b.z === 1 && z !== 1) haptic('select'); } o.onChange('zoom'); } return; }
    if (pts.size) return; calm(); const was = mode, G = g; mode = null; g = null; guide = near = null; magnify(null);
    if (was === 'draw' && P.cur) {
      const c = P.cur, b = box(), X = toPx(b), a = X(c.pts[0]), z = X(c.pts[c.pts.length - 1]); P.cur = null; const big = FREE.has(c.tool) ? c.pts.length > 3 : dist(a, z) > 10;
      if (ok && big) {
        P.remember(); if (c.tool === 'angle') { const ax = a[0] - z[0], ay = a[1] - z[1]; c.pts = [c.pts[0], c.pts[1], toN([z[0] - ay * 0.86 - ax * 0.12, z[1] + ax * 0.86 - ay * 0.12], b)]; }
        // the points of a stroke are thinned evenly on the screen
        if (FREE.has(c.tool)) c.pts = thinStroke(c.pts, b); P.shapes.push(c); if (!FREE.has(c.tool)) P.sel = c; play('tap'); haptic('light'); o.onChange('shapes'); if (c.tool === 'angle') o.onSay('Pull the free end to set the angle');
      } else if (!big && ok) { const H = hit(G.q); if (H) P.select(H.q); }
    } else if (was === 'drag') { if (!G.moved) { P.back.pop(); if (G.was === G.hit.q && G.hit.q.tool === 'text') P.write(G.hit.q, false); } else { haptic('select'); o.onChange('shapes'); } }
    else if (was === 'place' && !G.moved && ok) {
      if (G.was) { P.select(null); return; } P.remember(); const t = o.tool(), q = { tool: t, color: o.ink(), w: o.width(), pts: [G.n], t0: P.now(), text: '', ...(o.here() ? { at: P.now() } : {}) }; P.add(q); P.sel = q; play('pick'); haptic('light'); if (t === 'text') P.write(q, true); o.onChange('shapes');
    } else if (was === 'slow') o.onHold(false);
    else if (was === 'scrub') o.onScrub(P, 0, 'end');
    else if (was === 'look' && ok) {
      const t = performance.now(), q = G.q; if (G.was) { P.select(null); tap = null; return; }
      if (tap && t - tap.t < 300 && dist(tap.q, q) < 34) { clearTimeout(tap.wait); tap = null; haptic('light'); if (P.z > 1.02 || P.z < 0.98) P.zoomTo(1); else P.zoomTo(2.4, toN(q)); return; }
      tap = { t, q, wait: setTimeout(() => { tap = null; o.onTap(P); }, 240) };
    }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  // a trackpad: pinch or ctrl and wheel enlarge, two fingers move an enlarged picture, sideways goes through the frames
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); zs.stop(); const r = rest(), c = [r.x + r.w / 2, r.y + r.h / 2], q = local(e); if (e.ctrlKey) { const z0 = P.z, z = Math.max(least(), Math.min(8, z0 * Math.exp(-e.deltaY * 0.01))), f = z / z0; P.z = z; P.ox = q[0] - c[0] - (q[0] - c[0] - P.ox) * f; P.oy = q[1] - c[1] - (q[1] - c[1] - P.oy) * f; clampPan(); } else if (P.z > 1.01) { P.ox -= e.deltaX; P.oy -= e.deltaY; clampPan(); } else { g2 += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0; if (Math.abs(g2) > 14) { o.onStep(P, Math.sign(g2)); g2 = 0; } } P.dirty = true;
  }, { passive: false }); let g2 = 0;
  P.gesture = () => mode; P.dispose = () => { calm(); zs.stop(); video.pause(); video.removeAttribute('src'); try { video.load(); } catch { /* ignore */ } URL.revokeObjectURL(src); el.remove(); };
  return P;
}
