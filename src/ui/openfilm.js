// The opening film: a cartoon golfer made and filmed in 3D (tools/opening), with what the app sees drawn on top of it live:
// the tracking dots, the swing's own numbers, club speed at impact, the ball's flight and the name.
// demo/open-p.mp4 is cut for a phone held upright, open-l.mp4 for one on its side; open-p.json / open-l.json hold where
// every joint of the golfer is on each frame, projected through the same camera, so the dots sit on the body.
import { gsap } from 'gsap';
import { h } from './dom.js';
import { haptic } from './sound.js';

const LEAD = [['lsh', 'lel'], ['lel', 'lwr'], ['lhip', 'lknee'], ['lknee', 'lank'], ['lank', 'ltoe']];
const TRAIL = [['rsh', 'rel'], ['rel', 'rwr'], ['rhip', 'rknee'], ['rknee', 'rank'], ['rank', 'rtoe']];
const MID = [['lsh', 'rsh'], ['lhip', 'rhip'], ['lsh', 'lhip'], ['rsh', 'rhip']];
const HOT = '#FF5A2E', INK = '#F2F3F6', BLUE = '#4aa3ff', PINK = '#ff7ab4', CASE = 'rgba(11,11,12,0.62)';
const MONO = '"Martian Mono", ui-monospace, Menlo, monospace', SHOUT = '"Bricolage Grotesque", "Arial Narrow", sans-serif';
const clamp = (x) => Math.max(0, Math.min(1, x)), out = (x) => 1 - (1 - clamp(x)) ** 3;
/** how far u has come from a to b, eased at the end */
const inn = (u, a, b) => out((u - a) / (b - a));

/** the tracking on one frame, u seconds in: each joint pops up (at: its place on screen), then the lines grow between them */
function body(g, D, at, u, k, fade) {
  const line = (a, b, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
  const grow = (pairs, col, t0) => pairs.forEach(([a, b], i) => { const p = inn(u, t0 + i * 0.05, t0 + 0.28 + i * 0.05); if (p <= 0) return; const A = at[a], B = at[b], E = [A[0] + (B[0] - A[0]) * p, A[1] + (B[1] - A[1]) * p]; line(A, E, CASE, 5.4 * k); line(A, E, col, 2.8 * k); });
  grow(MID, INK, 0.5); grow(LEAD, BLUE, 0.55); grow(TRAIL, PINK, 0.55);
  D.names.forEach((n, i) => {
    if (n === 'neck') return; // it lies on the head's dot at the top
    const p = clamp((u - 0.16 - i * 0.028) / 0.22); if (p <= 0) return; const q = at[n], back = 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2, col = n === 'club' || n === 'head' ? INK : n[0] === 'l' ? BLUE : PINK;
    if (p < 1) { g.strokeStyle = col; g.globalAlpha = fade * (1 - p); g.lineWidth = 1.2; g.beginPath(); g.arc(q[0], q[1], (6 + 16 * p) * k, 0, 7); g.stroke(); g.globalAlpha = fade; }
    const r = Math.max(0, 4.1 * k * back); g.fillStyle = 'rgba(11,11,12,0.8)'; g.beginPath(); g.arc(q[0], q[1], r + 1.4, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fill();
  });
}

/**
 * Plays the film in `el`. short: from the strike on, for someone who has seen it all. onName(): the moment for the name;
 * onEnd(): the film is over. Resolves false when a phone will not play it (low power mode): the last picture is shown then.
 */
export function openFilm(el, { short = false, onName, onEnd }) {
  const up = innerHeight >= innerWidth, file = `demo/open-${up ? 'p' : 'l'}`;
  const video = h('video', { class: 'sp-film', playsinline: '', preload: 'auto', 'aria-hidden': 'true', tabindex: '-1' }), cv = h('canvas', { class: 'sp-cv', 'aria-hidden': 'true' }), still = h('img', { class: 'sp-film', alt: '' });
  // the film's own first picture stands there while the film loads, so a slow connection never shows a black screen
  const first = h('img', { class: 'sp-film', alt: '', src: `${file}-${short ? 'hit' : 'first'}.jpg` }); video.style.opacity = '0';
  video.muted = true; video.defaultMuted = true; video.setAttribute('muted', ''); video.disableRemotePlayback = true;
  el.prepend(first, video, cv);
  const g = cv.getContext('2d');
  let started = false, D = null, W = 0, H = 0, dpr = 1, box = null, gone = false, named = false, over = false, struck = false, now = -1, url = '';
  const size = () => {
    dpr = Math.min(2, devicePixelRatio || 1); W = el.clientWidth || innerWidth; H = el.clientHeight || innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    // the film covers the screen; what does not fit goes mostly off the top (object-position in styles.css says the same)
    const k = Math.max(W / (D?.w || (up ? 720 : 1384)), H / (D?.h || (up ? 1560 : 640))), w = k * (D?.w || (up ? 720 : 1384)), hh = k * (D?.h || (up ? 1560 : 640)); box = { x: (W - w) / 2, y: (H - hh) * 0.72, w, h: hh };
  };
  size(); addEventListener('resize', size);
  const px = (p) => [box.x + p[0] * box.w, box.y + p[1] * box.h];
  const line = (a, b, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };

  // ---- the top of the swing: every joint found, then the turn read off them
  function track(F, s) {
    const J = D.joints[Math.min(D.joints.length - 1, Math.max(0, Math.round((F - s[0]) * D.fps)))]; if (!J) return;
    const at = {}; D.names.forEach((n, i) => { at[n] = px([J[2 * i], J[2 * i + 1]]); });
    const u = F - s[0], end = s[1] - s[0], k = Math.min(1.25, Math.max(0.8, Math.min(W, H) / 393)), fade = 1 - inn(u, end - 0.12, end);
    g.save(); g.globalAlpha = fade; g.lineCap = 'round'; g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 4;
    body(g, D, at, u, k, fade);
    g.shadowBlur = 0;
    // the numbers stand beside the body, the turns on a line to what they read; tempo is the whole swing's, so it stands alone
    const mid = (a, b) => [(at[a][0] + at[b][0]) / 2, (at[a][1] + at[b][1]) / 2], small = Math.min(W, H) < 350, side = Math.min(W * 0.5 - 14, Math.max(118, W * 0.2));
    const rows = [['CHEST TURN', D.nums.chest, '°', mid('lsh', 'rsh'), 1, -0.02], ['HIP TURN', D.nums.hip, '°', mid('lhip', 'rhip'), -1, 0.05], ['TEMPO', D.nums.tempo, ' : 1', at.lknee, 1, 0.02]];
    rows.forEach(([name, v, unit, a, dir, dy], i) => {
      const p = inn(u, 0.85 + i * 0.13, 1.25 + i * 0.13); if (p <= 0) return;
      const fs = small ? 26 : 32, x = dir > 0 ? Math.min(W - 96, a[0] + side * 0.62) : Math.max(16, a[0] - side * 0.62 - 84), y = a[1] + dy * H, n = v * inn(u, 0.85 + i * 0.13, 1.45 + i * 0.13), us = Math.round(fs * (i === 2 ? 0.6 : 0.8)), face = `800 ${fs}px ${SHOUT}`, name1 = `600 ${small ? 9 : 10}px ${MONO}`;
      g.font = name1; let full = g.measureText(name).width; g.font = face; full = Math.max(full, g.measureText(i === 2 ? v.toFixed(1) : String(v)).width + us * (i === 2 ? 1.15 : 0.5)); const ex = dir > 0 ? x - 10 : x + full + 12;
      g.globalAlpha = fade * p; if (i < 2) { const e = [a[0] + (ex - a[0]) * p, a[1] + (y - a[1]) * p]; line(a, e, CASE, 4.4); line(a, e, HOT, 2); g.fillStyle = HOT; g.beginPath(); g.arc(a[0], a[1], 2.6, 0, 7); g.fill(); }
      // on an ink slab: the course behind is bright
      g.fillStyle = 'rgba(11,10,11,0.82)'; g.beginPath(); g[g.roundRect ? 'roundRect' : 'rect'](x - 10, y - fs * 0.62 - 17, full + 22, fs * 0.96 + 27, 12); g.fill();
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = name1; g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillText(name, x, y - fs * 0.62);
      const txt = i === 2 ? n.toFixed(1) : String(Math.round(n)); g.font = face; g.fillStyle = '#fff'; g.fillText(txt, x, y + fs * 0.34); const tw = g.measureText(txt).width; g.fillStyle = HOT; g.font = `800 ${us}px ${SHOUT}`; g.fillText(unit, x + tw + 1, y + fs * (i === 2 ? 0.34 : 0.26));
    });
    g.restore();
  }
  // ---- the strike: a flash, and club speed held into the next cut
  function strike(F) {
    const u = F - D.hit; if (u < 0) return;
    if (u < 0.2) { g.fillStyle = `rgba(255,244,226,${0.5 * (1 - u / 0.2) ** 2})`; g.fillRect(0, 0, W, H); }
    const end = D.shots.pose[0], a = inn(u, 0.02, 0.2) * (1 - inn(F, end - 0.2, end)); if (a <= 0) return;
    const wide = W > H, fs = Math.min(104, wide ? H * 0.24 : W * 0.23), x = wide ? W * 0.075 : 22, y = wide ? H * 0.80 : H * 0.955, pop = 1 + 0.25 * (1 - inn(u, 0, 0.3));
    g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(pop, pop); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 16; g.textAlign = 'left'; g.font = `600 11px ${MONO}`; g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillText('CLUB SPEED', 2, -fs * 0.86); g.font = `800 ${fs}px ${SHOUT}`; g.fillStyle = '#fff'; const t = String(Math.round(D.nums.mph * (0.82 + 0.18 * inn(u, 0, 0.3)))); g.fillText(t, 0, 0); const w = g.measureText(t).width; g.font = `700 ${fs * 0.26}px ${SHOUT}`; g.fillText('mph', w + 6, 0); g.restore();
  }
  // ---- the ball's flight as a hot line, from the tee to where it is now
  function flight(F, s) {
    const u = F - s[0], n = D.flight, a = 1 - inn(F, s[1] - 0.12, s[1]);
    const J = D.flightAt[Math.min(D.flightAt.length - 1, Math.max(0, Math.round(u * D.fps)))]; if (!J) return;
    const pts = Array.from({ length: n }, (_, i) => px([J[2 * i], J[2 * i + 1]])); g.save(); g.globalAlpha = a; g.lineCap = g.lineJoin = 'round'; const path = () => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); };
    g.strokeStyle = 'rgba(255,90,46,0.30)'; g.lineWidth = 10; path(); g.strokeStyle = HOT; g.lineWidth = 3.4; path(); g.strokeStyle = 'rgba(255,236,220,0.9)'; g.lineWidth = 1.2; path();
    const e = pts[pts.length - 1]; g.fillStyle = '#fff'; g.shadowColor = HOT; g.shadowBlur = 14; g.beginPath(); g.arc(e[0], e[1], 3.4, 0, 7); g.fill(); g.restore();
  }
  const draw = (F) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (!D) return;
    const S = D.shots, inside = (s) => F >= s[0] - 1e-3 && F < s[1] - 1e-3;
    if (inside(S.top)) track(F, S.top);
    if (inside(S.fly)) flight(F, S.fly);
    if (F >= D.hit && F < S.pose[0]) { strike(F); if (!struck) { struck = true; haptic('medium'); } }
    if (F >= S.pose[0] + 0.12 && !named) { named = true; onName?.(); }
    if (F >= D.end - 0.05 && !over) { over = true; onEnd?.(); }
  };
  // the picture on the screen and the dots on top are the same frame: the browser says which one it just showed
  const show = () => { if (!started) { started = true; video.style.opacity = ''; clearTimeout(late); } };
  const frames = 'requestVideoFrameCallback' in HTMLVideoElement.prototype, seen = (_, m) => { if (gone || over) return; show(); now = m.mediaTime; draw(now + 1e-3); video.requestVideoFrameCallback(seen); };
  const tick = () => { if (!gone && !over && !frames && !video.paused) { show(); draw(video.currentTime); } };
  const fallback = () => { if (gone || over) return; over = true; clearTimeout(late); video.pause(); still.src = `${file}.jpg`; video.replaceWith(still); g.clearRect(0, 0, W, H); if (!named) { named = true; onName?.(); } gsap.delayedCall(2, () => onEnd?.()); };
  const late = setTimeout(fallback, short ? 3500 : 8000); // nobody waits longer than this for a film
  const ready = (async () => {
    try {
      // (the whole film first: jumping into it needs a server that sends parts of a file, and not every one does)
      const [r, m] = await Promise.all([fetch(`${file}.json`), fetch(`${file}.mp4`)]); if (!r.ok || !m.ok) throw new Error('no film'); D = await r.json(); url = URL.createObjectURL(new Blob([await m.arrayBuffer()], { type: 'video/mp4' })); if (gone || over) return false; size();
      await new Promise((ok, no) => { video.addEventListener('loadedmetadata', ok, { once: true }); video.addEventListener('error', no, { once: true }); video.src = url; video.load(); setTimeout(no, 4000); });
      if (short) await new Promise((ok) => { video.addEventListener('seeked', ok, { once: true }); video.currentTime = D.shots.hit[0] + 0.01; setTimeout(ok, 800); });
      if (gone || over) return false; if (frames) video.requestVideoFrameCallback(seen); else gsap.ticker.add(tick);
      video.addEventListener('ended', () => { draw(D.end); }); video.addEventListener('error', fallback, { once: true });
      const t0 = video.currentTime, slow = setTimeout(() => { if (video.currentTime - t0 < 0.05) fallback(); }, 2500); await video.play(); video.addEventListener('timeupdate', () => clearTimeout(slow), { once: true }); return true;
    } catch { fallback(); return false; }
  })();
  return { ready, video, stop() { gone = true; clearTimeout(late); removeEventListener('resize', size); gsap.ticker.remove(tick); video.pause(); video.removeAttribute('src'); video.load?.(); if (url) URL.revokeObjectURL(url); } };
}

/**
 * One shot of the film in a loop, the top of the backswing, with the tracking on it: what the phone sees (intro.js).
 * It holds at the top for a moment, all joints found, then swings on. Returns { stop }.
 */
export function filmLoop(el, { onReady } = {}) {
  const video = h('video', { class: 'fp-film', playsinline: '', preload: 'auto', tabindex: '-1' }), cv = h('canvas', { class: 'fp-cv' }), g = cv.getContext('2d');
  video.muted = true; video.defaultMuted = true; video.setAttribute('muted', ''); video.disableRemotePlayback = true; video.style.opacity = '0'; el.append(video, cv);
  let D = null, gone = false, url = '', held = false, wait = 0, W = 0, H = 0; const HOLD = 1.75;
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = el.clientWidth; H = el.clientHeight; cv.width = Math.round(W * d); cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0); };
  const paint = (F) => {
    if (cv.clientWidth !== W) size(); g.clearRect(0, 0, W, H); const s = D.shots.top, J = D.joints[Math.min(D.joints.length - 1, Math.max(0, Math.round((F - s[0]) * D.fps)))], at = {}, q = Math.max(W / D.w, H / D.h), w = q * D.w, hh = q * D.h;
    D.names.forEach((n, i) => { at[n] = [(W - w) / 2 + J[2 * i] * w, (H - hh) / 2 + J[2 * i + 1] * hh]; }); const u = F - s[0], end = s[1] - s[0];
    g.save(); g.lineCap = 'round'; g.globalAlpha = 1 - inn(u, end - 0.15, end - 0.03); body(g, D, at, u, 0.78, g.globalAlpha); g.restore();
  };
  const tick = () => {
    if (gone || !D) return; const s = D.shots.top, F = video.currentTime;
    if (F < s[0] - 0.02 || F >= s[1] - 0.045) { if (!video.seeking) { held = false; video.currentTime = s[0] + 0.01; } g.clearRect(0, 0, W, H); return; }
    video.style.opacity = ''; paint(F);
    if (!held && F - s[0] >= HOLD) { held = true; video.pause(); wait = setTimeout(() => { if (!gone) video.play().catch(() => {}); }, 1100); }
  };
  (async () => {
    try {
      const [r, m] = await Promise.all([fetch('demo/open-p.json'), fetch('demo/open-p.mp4')]); if (!r.ok || !m.ok) return; const d = await r.json(); url = URL.createObjectURL(new Blob([await m.arrayBuffer()], { type: 'video/mp4' })); if (gone) return URL.revokeObjectURL(url);
      await new Promise((ok, no) => { video.addEventListener('loadedmetadata', ok, { once: true }); video.addEventListener('error', no, { once: true }); video.src = url; video.load(); setTimeout(no, 4000); });
      video.currentTime = d.shots.top[0] + 0.01; await video.play(); if (gone) return undefined; D = d; size(); gsap.ticker.add(tick); onReady?.();
    } catch { /* the picture under it stays */ } return undefined;
  })();
  return { stop() { gone = true; clearTimeout(wait); gsap.ticker.remove(tick); video.pause(); video.removeAttribute('src'); video.load?.(); video.remove(); cv.remove(); if (url) URL.revokeObjectURL(url); } };
}
