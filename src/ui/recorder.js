// Film in the app: the camera full screen. In Auto the golfer just hits balls: each swing is found in the
// picture (src/engine/swingdetect.js) and kept as its own clip, from a little before the takeaway to a
// little after the finish. In Manual the button starts and stops. Clips land in a tray at the bottom and in
// the Library; one tap takes a clip on to an analysis.
//
// Recording without a button press needs footage from before the swing is known. Two recorders run on the
// camera, started five seconds apart and dropped after eleven, so there is always one that began well
// before any takeaway: when a swing is found, that one is kept and runs on to the end of the follow-through.
// A browser that will not run two at once gets one, started afresh whenever the picture goes still.
//
// In the iPhone app the camera is the phone's own (src/native/swingcam.js): it films at 240 fps where the
// phone can (WebKit's camera stops at 60), keeps the last seconds on the phone, and each swing is cut out
// of that. The page then only sees a small grey copy of the box, about 30 times a second, for the detector.
import { h, s } from './dom.js';
import { openSheet } from './sheet.js';
import { play, haptic } from './sound.js';
import { still } from './feel.js';
import { rows, pickRow, flipRow } from './rows.js';
import { camView } from './camview.js';
import { clipPics } from './clippics.js';
import { openViewer } from './gallery.js';
import { SwingDetector, frameMotion, poseSummary } from '../engine/swingdetect.js';
import { loadPose, detectPose } from '../engine/pose.js';
import { saveRecording, keepShot } from '../store/library.js';
import { monitor } from '../store/monitor.js';
import { pairUp } from '../monitors/shot.js';
import { monitorRow, openMonitor, resumeMonitor, nowWords, shotLine } from './monitor.js';
import { phoneSim } from '../util/device.js';
import { hasNativeCamera, nativeRates, openNativeCamera } from '../native/swingcam.js';
import { lidarAvailable, lidarSwing, recordLidar } from '../native/lidar.js';

const KEY = 'lowpoint:recorder';
// 240 fps unless the golfer picks another rate (Simon 2026-12-18); the phone gives the nearest it has
const DEFAULTS = { mode: 'auto', view: 'dtl', quality: '720', fps: 240, post: 1.5, replay: true, sens: 'normal', facing: 'environment' };
const PREFS_V = 2; // 2: the default became 240 fps; a rate saved before that (30 or 60) is dropped once
const loadPrefs = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (saved.v !== PREFS_V) delete saved.fps;
    return { ...DEFAULTS, ...saved, v: PREFS_V };
  } catch { return { ...DEFAULTS, v: PREFS_V }; }
};
const keepPrefs = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };

const LIFE = 11, STAGGER = 5, LEAD = 1.5; // seconds: a rolling recorder's life, the gap between two, the least kept before a takeaway
const NLEAD = 2, MANUAL_MAX = 60; // native camera: kept before a takeaway; the longest clip filmed with the button
const RATES = [30, 60, 120, 240];
const SAMPLE_W = 60; // the detection box is read at this many pixels across
const now = () => performance.now() / 1000;
// tests read what happened here (scratchpad/r34/rec.cjs)
const log = (...a) => { const L = globalThis.__lpRecLog; if (L) L.push([+now().toFixed(2), ...a]); };
const svgIcon = (d, cls = '') => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: cls }, s('path', { d }));
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const all = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return all.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) ?? '';
}

/**
 * coach: practice mode (practice.js) on top of the same camera. { view, el: stands under the picture in place of the button, over: lies on the picture,
 * corner: the button top right, close(), line(): what the status says, eyes(moving): seconds between two looks at the body or 0, body(t, points, w, h),
 * wants(): is a swing to be kept now, heard(): a swing was found, clip(c): it is saved ({ blob, start, hit, exact, shot }), camera(state, more): 'live' or 'none' }
 */
export function recordScreen({ go, onAnalyse, onImport, left = () => false, coach = null }) {
  const P = loadPrefs(), own = { mode: P.mode, view: P.view, replay: P.replay }, savePrefs = (p) => keepPrefs(coach ? { ...p, ...own } : p.mode === 'lidar' ? { ...p, mode: 'auto' } : p); if (coach) Object.assign(P, { mode: 'auto', view: coach.view, replay: false });
  let stream = null, gone = false, armed = P.mode === 'auto', single = false, paused = 0;
  let det = new SwingDetector({ sensitivity: P.sens });
  const recs = [];          // { mr, t0, chunks, keep, swing, cutAt, cutMax, manual }
  const clips = [];         // this visit's clips, newest last
  let filmInput = null, mime = pickMime(), track = null, fpsNow = 0, wake = null, loopId = 0, manualRec = null, scanning = false;
  let pose = null, poseBusy = false, poseAt = 0, poseCost = 0, poseLooks = 0, poseSlowRun = 0, poseSlow = false, seenAt = -Infinity, sayUntil = 0;
  // the iPhone app's own camera: its handle, its frame rates, the swings waiting to be cut, its clock
  let ncam = null, nRates = null, pend = [], clockAt = null, camSeq = 0, camPortrait = true;
  // seconds on the clock the detector runs on: the camera's own in the app, the page's in a browser
  const clock = () => (ncam && clockAt ? clockAt[0] + (now() - clockAt[1]) : now());

  // ------------------------------------------------------------------ the screen
  const video = h('video', { class: 'rec-video', autoplay: true, playsinline: true, muted: true });
  video.muted = true; video.setAttribute('playsinline', '');
  const boxSvg = s('svg', { class: 'rec-guide', 'aria-hidden': 'true' });
  const status = h('p', { class: 'rec-status', role: 'status', 'aria-live': 'polite' });
  const info = h('span', { class: 'rec-info' });
  const replay = h('div', { class: 'rec-replay', hidden: true });
  const sample = h('canvas', { width: SAMPLE_W, height: 80 });
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  let prevGray = null, lastT = 0;

  const btn = (cls, label, kid, onclick) => h('button', { class: cls, type: 'button', 'aria-label': label, onclick }, kid);
  const close = btn('rec-b', 'Close', svgIcon('M6 6l12 12M18 6L6 18'), () => (coach ? coach.close() : go('home')));
  const settingsBtn = btn('rec-b', 'Recording settings', svgIcon('M4 7h10M18 7h2M4 17h4M12 17h8M14 4.500v5M8 14.500v5'), () => openSettings());
  const top = h('header', { class: 'rec-top' }, close, status, coach ? coach.corner : settingsBtn);
  // how to stand: a golfer in thin lines swings inside the box until a real one stands there
  const ghostBox = h('div', { class: 'rec-ghost', 'aria-hidden': 'true' }), ghosts = {}; let ghost = null;
  const viewSeg = h('div', { class: 'seg rec-views', role: 'group', 'aria-label': 'Where the phone stands' });
  const flash = h('i', { class: 'rec-flash', 'aria-hidden': 'true' });
  // the launch monitor, when there is one: how it is doing, then the last ball in figures that can be read from where the golfer stands
  const mon = monitor(), monNow = h('span', { class: 'rec-mon-now' }), monBox = h('button', { class: 'rec-mon', type: 'button', hidden: true, onclick: () => { paused++; openMonitor().done.then(() => { paused = Math.max(0, paused - 1); }); } });
  const stage = h('div', { class: 'rec-stage' }, video, ghostBox, boxSvg, flash, info, coach ? coach.over : [monBox, viewSeg], top, replay);

  const modeSeg = h('div', { class: 'seg rec-modes', role: 'group', 'aria-label': 'Recording mode' });
  const recBtn = h('button', { class: 'rec-btn', type: 'button', onclick: () => onRecBtn() }, h('i', { class: 'rec-ring', 'aria-hidden': 'true' }), h('span', { class: 'rec-btn-in' }));
  const pics = clipPics(), tray = h('button', { class: 'rec-tray', type: 'button', onclick: () => (clips.length ? openClip(clips[clips.length - 1]) : onImport()) });
  const flip = btn('rec-side', 'Switch camera', svgIcon('M4 8h3l1.600-2.200h6.800L17 8h3v11H4zM9 13.500a3 3 0 0 1 5.200-2M15 12.500a3 3 0 0 1-5.200 2M14.200 9.600v1.900h-1.900M9.800 16.400v-1.900h1.900'), () => {
    P.facing = P.facing === 'user' ? 'environment' : 'user'; savePrefs(P); play('tap'); haptic('select'); if (!still()) flip.firstChild.animate([{ transform: 'none' }, { transform: 'rotate(180deg)' }], { duration: 420, easing: 'cubic-bezier(.3,1.3,.4,1)' }); startCamera();
  });
  const bar = coach ? h('footer', { class: 'rec-bar rec-coach' }, coach.el) : h('footer', { class: 'rec-bar' }, h('div', { class: 'rec-row' }, tray, recBtn, flip), modeSeg);
  const root = h('div', { class: 'recorder' + (coach ? ' coached' : '') }, h('div', { class: 'rec-view' }, stage), bar);

  const seg = (el, opts, get, set) => {
    const draw = () => { el.replaceChildren(...opts.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(get() === v), onclick: () => { if (get() !== v) { play('tap'); haptic('select'); set(v); draw(); } } }, label))); };
    draw();
    return draw;
  };
  // (a phone with LiDAR can measure the golfer too: one swing at a time, filmed by its own camera, src/native/lidar.js. Not kept as the way to begin: most swings are filmed in slow motion)
  const modes = [['auto', 'Auto'], ['manual', 'Manual']], drawModes = seg(modeSeg, modes, () => P.mode, (v) => { P.mode = v; savePrefs(P); setMode(); });
  if (!coach) lidarAvailable().then((ok) => { if (ok && !gone) { modes.push(['lidar', 'LiDAR']); drawModes(); } });
  seg(viewSeg, [['fo', 'Face on'], ['dtl', 'Down the line']], () => P.view, (v) => { P.view = v; savePrefs(P); drawGuide(); showGhost(true); });
  function showGhost(on) {
    const cam = (ghosts[P.view] ||= camView(P.view, { left, ink: '#FFFFFF' })); if (ghost !== cam) { ghost?.stop(); ghost = cam; ghostBox.replaceChildren(cam.el); }
    ghostBox.classList.toggle('on', on); if (on) cam.start(); else setTimeout(() => { if (!ghostBox.classList.contains('on')) cam.stop(); }, 500);
  }

  const say = (msg, hold = 0) => { if (hold) sayUntil = now() + hold; else if (now() < sayUntil) return; if (status.textContent !== msg) status.textContent = msg; };

  // ------------------------------------------------------------------ the detection box and its level bars
  // The golfer stands in the middle of the box with the club in view at the top of the swing; the two bars
  // either side are level with the box's middle, to line up with the horizon or the edge of a mat.
  let boxPx = null; // the box on screen: x, y, w, h
  function drawGuide() {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    // upright, the box keeps clear of the status line above it and of its own words and the frame rate below
    const up = innerHeight >= innerWidth, head = up ? top.offsetHeight + 8 : 16, foot = coach ? 40 : up ? (monBox.hidden ? 98 : Math.max(98, Math.min(74 + monBox.offsetHeight, H * 0.36))) : 40;
    const bw = Math.min(W * 0.74, H * 0.62), bh = Math.min(H - head - foot, H * 0.78, bw * 1.62);
    const x = (W - bw) / 2, y = head + (H - head - foot - bh) / 2, r = 22, c = Math.min(38, bw * 0.17);
    Object.assign(ghostBox.style, { left: `${x}px`, top: `${y + bh * 0.05}px`, width: `${bw}px`, height: `${bh * 0.92}px` });
    boxPx = { x, y, w: bw, h: bh };
    boxSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const corner = (cx, cy, dx, dy) => `M${cx} ${cy + dy * c}V${cy + dy * r}Q${cx} ${cy} ${cx + dx * r} ${cy}H${cx + dx * c}`;
    const midY = y + bh / 2;
    boxSvg.replaceChildren(
      s('path', { class: 'rec-corners', d: [corner(x, y, 1, 1), corner(x + bw, y, -1, 1), corner(x, y + bh, 1, -1), corner(x + bw, y + bh, -1, -1)].join('') }),
      s('path', { class: 'rec-level', d: `M${x - 22} ${midY}H${x + 10}M${x + bw - 10} ${midY}H${x + bw + 22}` }),
      s('text', { class: 'rec-box-k', x: x + bw / 2, y: y + bh + 23, 'text-anchor': 'middle' }, 'Whole body and club in the box'));
    if (ncam) {
      // the phone films upright for the way it was held when the camera opened: turned, open it again
      if ((innerHeight >= innerWidth) !== camPortrait) { camPortrait = !camPortrait; startCamera(); return; }
      ncam.layout();
      sendBox();
    }
    if (aim) slide();
  }
  // the native camera reads the box itself, as parts of its upright picture
  function sendBox() {
    if (!ncam) return;
    const b = boxInVideo(), W = ncam.info.width, H = ncam.info.height;
    if (b && W && H) ncam.setBox({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H });
  }
  const videoSize = () => (ncam ? [ncam.info.width, ncam.info.height] : [video.videoWidth, video.videoHeight]);
  // Practice mode knows where the golfer stands: the finder then watches the room a swing takes round them, near or far, and the
  // picture, which is cut to fill the screen, is moved so that all of them can be seen. { x, nose, feet, tall } as parts of the picture.
  let aim = null;
  function aimAt(f) {
    if (f === null) { aim = null; if (ncam) ncam.layout(); slide(); sendBox(); return; } if (!f || Math.max(f[27][3] ?? 1, f[28][3] ?? 1) < 0.2) return; const nose = f[0][1], feet = Math.max(f[27][1], f[28][1], f[31][1], f[32][1]), tall = feet - nose, x = (f[23][0] + f[24][0]) / 2; if (!(tall > 0.12) || nose < -0.05) return;
    if (aim && Math.abs(aim.x - x) < 0.06 * tall && Math.abs(aim.nose - nose) < 0.05 * tall && Math.abs(aim.tall - tall) < 0.08 * tall) return;
    aim = { x, nose, feet: Math.min(1, feet), tall }; prevGray = null; slide(); sendBox();
  }
  function slide() {
    const [vw, vh] = videoSize(), W = stage.clientWidth, H = stage.clientHeight; if (!vw || !vh || !W || !H) return; if (!aim) { video.style.objectPosition = ''; return; }
    const k = Math.max(W / vw, H / vh), clamp = (o, room) => Math.min(0, Math.max(room, o)), { nose, feet, tall } = aim, lo = nose - 0.36 * tall, hi = feet + 0.07 * tall, x = ncam && P.facing === 'user' ? 1 - aim.x : aim.x;
    // room for the club above the head when there is some, but the feet first
    const oy = clamp((hi - lo) * vh * k > H ? H - hi * vh * k : H / 2 - ((lo + hi) / 2) * vh * k, H - vh * k), ox = clamp(W / 2 - x * vw * k, W - vw * k);
    if (ncam) ncam.layout({ x: ox, y: oy, w: vw * k, h: vh * k }); else video.style.objectPosition = `${ox.toFixed(1)}px ${oy.toFixed(1)}px`;
  }
  const ro = new ResizeObserver(drawGuide);
  ro.observe(stage);

  // the box in the video's own pixels (the picture fills the screen, cropped), with a margin so a golfer a
  // little outside it still counts
  function boxInVideo() {
    const [vw, vh] = videoSize();
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!vw || !vh || !boxPx) return null;
    if (aim) { const { x, nose, feet, tall } = aim, a = Math.max(0, x * vw - 0.65 * tall * vh), b = Math.min(vw, x * vw + 0.65 * tall * vh), c = Math.max(0, nose - 0.42 * tall) * vh; return { x: a, y: c, w: b - a, h: Math.min(1, feet + 0.05 * tall) * vh - c }; }
    const k = Math.max(W / vw, H / vh), ox = (W - vw * k) / 2, oy = (H - vh * k) / 2, m = 0.12;
    let x0 = (boxPx.x - boxPx.w * m - ox) / k, x1 = (boxPx.x + boxPx.w * (1 + m) - ox) / k;
    let y0 = (boxPx.y - boxPx.h * m - oy) / k, y1 = (boxPx.y + boxPx.h * (1 + m) - oy) / k;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(vw, x1); y1 = Math.min(vh, y1);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // ------------------------------------------------------------------ the launch monitor
  let lastShot = null;
  function showMonitor() {
    const st = mon.state, last = st.shots.find((q) => q.at > born) || null, was = monBox.hidden, tall = monBox.offsetHeight; monBox.hidden = st.step === 'none'; monBox.classList.toggle('off', ['failed', 'again', 'trouble'].includes(st.step)); monNow.textContent = nowWords(st);
    const key = last || (/^(failed|none)$/.test(st.step) ? 'off' : 'on'); if (key !== lastShot || !monNow.isConnected) { lastShot = key; monBox.replaceChildren(monNow, ...(key === 'off' ? [] : [shotLine(last)])); monBox.setAttribute('aria-label', 'Launch monitor'); }
    root.classList.toggle('with-mon', !monBox.hidden); matchShots(); if (was !== monBox.hidden || tall !== monBox.offsetHeight) drawGuide();
  }
  /** every ball to the swing it was hit with: the numbers come after the clip, or the clip after the numbers */
  function matchShots() {
    const P = pairUp(clips.map((c) => c.wall).filter(Boolean), mon.state.shots);
    for (const c of clips) { const q = c.wall && P.get(c.wall); if (!q || c.shot === q) continue; c.shot = q; if (c.id) keepShot(c.id, q); if (replayOf === c) replayShot(c); coach?.shot(c, q); }
  }
  /** from the clock of the camera to the clock on the wall, in ms */
  const wall = (from, to) => { const k = Date.now() - clock() * 1000; return { from: k + from * 1000, to: k + to * 1000 }; }, born = Date.now();

  // ------------------------------------------------------------------ the camera
  async function startCamera() {
    const my = ++camSeq;
    stopRecorders(true);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null; track = null; prevGray = null; lastT = 0;
    await closeNative();
    if (gone || my !== camSeq) return;
    root.classList.remove('no-cam'); stage.querySelector('.rec-nocam')?.remove();
    say('Opening the camera…', 0.01);
    if (hasNativeCamera() && await startNative(my)) return;
    if (gone || my !== camSeq) return;
    if (!navigator.mediaDevices?.getUserMedia) return noCamera('This browser cannot open the camera.');
    const big = P.quality === '1080';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        facingMode: P.facing, width: { ideal: big ? 1920 : 1280 }, height: { ideal: big ? 1080 : 720 }, frameRate: { ideal: +P.fps, max: +P.fps },
      } });
    } catch (e) {
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      return noCamera(denied ? 'Lowpoint is not allowed to use the camera.' : 'The camera could not be opened.', denied);
    }
    if (gone || my !== camSeq) { stream.getTracks().forEach((t) => t.stop()); return; }
    track = stream.getVideoTracks()[0];
    const st = track?.getSettings?.() || {};
    fpsNow = Math.round(st.frameRate || P.fps);
    video.srcObject = stream;
    video.classList.toggle('mirror', P.facing === 'user');
    try { await video.play(); } catch { /* autoplay with a muted stream is allowed; the frame callback starts it anyway */ }
    await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
    const lines = Math.min(video.videoWidth, video.videoHeight);
    info.textContent = `${lines >= 1000 ? '1080p' : lines >= 700 ? '720p' : `${lines}p`} · ${fpsNow} fps`;
    drawGuide();
    try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
    if (mime === null) return noCamera('This browser can show the camera but cannot record it. Update iOS, or film with the Camera app and import the video.');
    coach?.camera('live'); setMode();
    loop();
    loadBody();
  }

  // The iPhone app: the phone's own camera at 240 fps (or the nearest rate it has). false: use the web camera.
  async function startNative(my) {
    let cam;
    try {
      nRates = await nativeRates(P.facing);
      if (!nRates || gone || my !== camSeq) return !!nRates;
      cam = await openNativeCamera({ facing: P.facing, fps: +P.fps, quality: P.quality, stage, onFrame: onNativeFrame });
    } catch (e) {
      if (e && (e.code === 'denied' || /not allowed/i.test(e.message || ''))) { noCamera('Lowpoint is not allowed to use the camera.', true); return true; }
      log('native camera', 'failed', String(e?.message || e));
      return false;
    }
    if (gone || my !== camSeq) { cam.close(); return true; }
    ncam = cam; clockAt = null; pend = []; prevGray = null; lastT = 0;
    fpsNow = cam.info.fps;
    camPortrait = innerHeight >= innerWidth;
    root.classList.add('native-cam');
    document.documentElement.classList.add('lp-cam-under');
    const lines = Math.min(cam.info.width, cam.info.height);
    info.textContent = `${lines >= 1000 ? '1080p' : lines >= 700 ? '720p' : `${lines}p`} · ${fpsNow} fps`;
    drawGuide();
    try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
    log('native camera', fpsNow, cam.info.width, cam.info.height);
    coach?.camera('live'); setMode();
    keepAlive();
    loadBody();
    return true;
  }
  async function closeNative() {
    if (!ncam) return;
    const c = ncam;
    ncam = null; clockAt = null;
    root.classList.remove('native-cam');
    document.documentElement.classList.remove('lp-cam-under');
    await c.close();
  }
  function onNativeFrame(t, g, W, H) {
    if (gone || !ncam) return;
    clockAt = [t, now()];
    tick(t, paused ? null : motionFrom(g, W, H, t));
  }

  // No live camera: the preview of the app inside Claude (no camera for pages there), a refused camera, or a
  // browser without one. On a phone the system camera can still film a swing through a file input (it opens
  // the Camera's video mode and hands the clip back), so the plus always leads to filming.
  function noCamera(why, denied = false) {
    root.classList.add('no-cam');
    const preview = phoneSim || window.top !== window;
    const touch = !phoneSim && (navigator.maxTouchPoints || 0) > 0;
    let filmed = 0; const film = filmInput = h('input', { type: 'file', accept: 'video/*', capture: 'environment', hidden: true, onclick: () => { filmed = Date.now(); }, onchange: async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      mon.swing(); const c = await addClip(f, 0, true, fpsNow, { from: filmed || Date.now(), to: Date.now() });
      if (c && !coach) openClip(c);
    } });
    const title = preview ? (touch ? 'Film with your phone\u2019s camera' : 'The live camera is off in this preview') : why;
    // the phone's standard camera sheet is all a page here can open: one button, about 30 fps, no setting
    const where = preview
      ? (touch ? 'This preview can only open the phone\u2019s standard camera, which films one swing at a time at 30 fps. For 240 fps, film in Slo-mo in your Camera app, then choose the video.' : 'Auto filming at 240 fps works in the Lowpoint app on your iPhone. Here you can pick a video you have.')
      : denied ? 'Allow the camera in Settings, Lowpoint, then come back.' : 'Close other apps that use the camera and try again.';
    if (coach) { coach.camera('none', { title, where, denied, preview, film: touch ? () => film.click() : null, add: (f, swing = null) => addClip(f, swing?.start || 0, true, 0, null, swing), again: () => startCamera() }); showGhost(true); status.textContent = ''; stage.append(film); return; }
    const panel = h('div', { class: 'rec-nocam' },
      h('b', {}, title), h('p', {}, where),
      h('div', { class: 'rec-nocam-do' },
        touch ? h('button', { class: 'btn primary large', onclick: () => film.click() }, 'Film a swing') : null,
        h('button', { class: touch ? 'btn large' : 'btn primary large', onclick: () => onImport() }, touch ? 'Choose a video' : 'Choose a video instead'),
        denied || preview ? null : h('button', { class: 'btn large', onclick: () => startCamera() }, 'Try again')),
      film);
    showGhost(true);
    stage.querySelector('.rec-nocam')?.remove();
    stage.append(panel); if (innerHeight > innerWidth) stage.style.setProperty('--nc', `${panel.offsetHeight}px`);
    if (!touch) filmInput = null;
    // the big button films too (a plain record button); Auto and Manual need the live camera
    recBtn.dataset.mode = 'manual'; recBtn.classList.remove('on'); recBtn.setAttribute('aria-pressed', 'false');
    recBtn.setAttribute('aria-label', touch ? 'Film a swing with the camera' : 'Choose a video');
    status.textContent = '';
  }

  // the body model, for a better guess at what is a swing and to say when nobody is in the box; the
  // camera and the motion check work without it
  async function loadBody() {
    if (pose || phoneSim) return;
    const t0 = now();
    try { pose = await loadPose('heavy'); } catch { pose = null; }
    log('body model', pose ? 'ready' : 'none', +(now() - t0).toFixed(2));
  }

  // ------------------------------------------------------------------ recorders
  function startRec({ keep = false, manual = false } = {}) {
    if (!stream) return null;
    let mr;
    try {
      mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: P.quality === '1080' ? 12e6 : 7e6 });
    } catch {
      try { mr = new MediaRecorder(stream); } catch { return null; }
    }
    const r = { mr, t0: now(), chunks: [], keep, manual, swing: null, cutAt: null, cutMax: null, stopped: false };
    mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    mr.onstop = () => finish(r);
    mr.onerror = () => { if (recs.some((x) => x !== r && !x.stopped)) single = true; r.keep = false; stopRec(r, false); };
    try { mr.start(); } catch { return null; }
    recs.push(r);
    log('rec start', recs.length);
    return r;
  }
  function stopRec(r, keep) {
    if (r.stopped) return;
    r.stopped = true; r.keep = keep;
    try { if (r.mr.state !== 'inactive') r.mr.stop(); else finish(r); } catch { finish(r); }
  }
  function stopRecorders(keepKept) {
    // native: a swing already found is always cut (the frames are on the phone either way)
    for (const c of [...pend]) cutNative(c, Math.min(c.cutAt, clock()));
    if (manualRec?.native) { if (keepKept) stopManual(); else manualRec = null; }
    for (const r of [...recs]) stopRec(r, keepKept && r.keep && !!(r.swing || r.manual));
  }
  function finish(r) {
    const i = recs.indexOf(r);
    if (i >= 0) recs.splice(i, 1);
    log('rec end', r.keep ? 'kept' : 'dropped', +(now() - r.t0).toFixed(2));
    if (!r.keep || !r.chunks.length) return;
    const type = (r.mr.mimeType || mime || 'video/mp4').split(';')[0];
    const blob = new Blob(r.chunks, { type });
    const swingAt = r.swing ? Math.max(0, r.swing.start - r.t0) : 0;
    addClip(blob, swingAt, r.manual, fpsNow, r.swing ? r.wall : wall(r.t0, now()), r.swing ? { start: swingAt, hit: Math.max(0, r.swing.peak - r.t0), exact: false } : null);
  }

  // Auto: keep two rolling recorders; when a swing is found, keep the one that began before it
  function roll(t) {
    if (ncam) return rollNative(t);
    const free = recs.filter((r) => !r.keep && !r.stopped);
    for (const r of free) if (t - r.t0 > (single ? 40 : LIFE)) stopRec(r, false);
    const live = free.filter((r) => !r.stopped);
    const newest = live.reduce((a, r) => Math.max(a, r.t0), -Infinity);
    if (!live.length || (!single && live.length < 2 && t - newest >= STAGGER)) {
      const r = startRec();
      if (!r && live.length) single = true; // two at once refused: one recorder, renewed when the picture is still
    }
    for (const r of recs) if (r.keep && r.cutAt != null && !r.stopped && t >= r.cutAt) {
      // still moving (a second look at the swing, a slow finish): run on a little, up to three seconds
      if (det.lastActive > t - 0.25 && t < r.cutMax) r.cutAt = t + 0.3; else stopRec(r, true);
    }
  }
  /** the edge of the picture lights up: seen from where the golfer stands */
  const caught = () => { play('strike'); haptic('medium'); flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); };
  function onSwing(ev, t) {
    mon.swing(); coach?.heard(); const when = wall(ev.start, ev.end);
    if (ncam) {
      // the phone keeps every frame: cut from a little before the takeaway once the finish is over
      const cutAt = Math.max(ev.end + +P.post, t + 0.3);
      pend.push({ from: ev.start - NLEAD, at: ev.start, hit: ev.peak, cutAt, cutMax: cutAt + 3, manual: false, wall: when });
      say('Swing found, saving…', 1.2);
      return;
    }
    const free = recs.filter((r) => !r.keep && !r.stopped);
    if (!free.length) return;
    const before = free.filter((r) => r.t0 <= ev.start - LEAD);
    const r = before.length ? before.reduce((a, b) => (b.t0 > a.t0 ? b : a)) : free.reduce((a, b) => (b.t0 < a.t0 ? b : a));
    r.keep = true; r.swing = ev; r.wall = when;
    r.cutAt = Math.max(ev.end + +P.post, t + 0.3); r.cutMax = r.cutAt + 3;
    say('Swing found, saving…', 1.2);
  }
  function rollNative(t) {
    for (const c of [...pend]) if (t >= c.cutAt) {
      // still moving (a second look at the swing, a slow finish): run on a little, up to three seconds
      if (det.lastActive > t - 0.25 && t < c.cutMax) c.cutAt = t + 0.3; else cutNative(c, c.cutAt);
    }
  }
  function cutNative(c, to) {
    const i = pend.indexOf(c);
    if (i >= 0) pend.splice(i, 1);
    const cam = ncam;
    if (!cam) return;
    cam.clip(c.from, Math.max(to, c.from + 0.5))
      .then((r) => addClip(r.blob, Math.max(0, c.at - r.start), c.manual, r.fps, c.wall, c.hit ? { start: c.at - r.start, hit: c.hit - r.start, exact: true } : null))
      .catch((e) => { log('clip failed', String(e?.message || e)); if (!gone) say('That clip could not be saved', 2.5); });
  }
  function startManualNative() {
    const r = { t0: clock(), native: true, manual: true };
    ncam.mark().then((t) => { if (manualRec === r && Number.isFinite(t) && t > 0) r.t0 = t; }).catch(() => {});
    return r;
  }
  function stopManual() {
    const r = manualRec;
    manualRec = null;
    if (!r) return;
    if (r.native) cutNative({ from: r.t0 - 0.2, at: r.t0, manual: true, wall: wall(r.t0, clock()) }, clock());
    else stopRec(r, true);
  }

  function onSettle(t) {
    // one recorder only: start it afresh once the picture is still and it has run a while, so it holds
    // the next address
    if (!single) return;
    const r = recs.find((x) => !x.keep && !x.stopped);
    if (r && t - r.t0 > 12) { stopRec(r, false); startRec(); }
  }

  // ------------------------------------------------------------------ watching the picture
  function readMotion(t) {
    const b = boxInVideo();
    if (!b || b.w < 8 || b.h < 8) return null;
    const W = SAMPLE_W, H = Math.max(8, Math.round(SAMPLE_W * b.h / b.w));
    if (sample.height !== H) { sample.height = H; prevGray = null; }
    sctx.drawImage(video, b.x, b.y, b.w, b.h, 0, 0, W, H);
    const px = sctx.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8;
    return motionFrom(g, W, H, t);
  }
  function motionFrom(g, W, H, t) {
    if (prevGray && prevGray.length !== g.length) prevGray = null;
    const m = frameMotion(g, prevGray, W, H);
    prevGray = g;
    // a frame that came late carries more change than one at the camera's pace: count it as less
    const dt = lastT ? t - lastT : 1 / 30;
    lastT = t;
    // (gently: after a stall the picture jumps, and in a swing most of that jump is the swing itself)
    m.raw = m.e;
    if (dt > 0.05) m.e *= Math.sqrt(0.05 / dt);
    return m;
  }

  // The body model runs on the same thread as the motion check, so a look that takes long freezes the
  // watching: on a phone whose model is slow (no graphics chip for it), stop using it and go on motion alone.
  // The first look sets the model up and is always slow, so it does not count.
  function bodyCheck(t, moving) {
    if (!pose || (poseSlow && !coach) || poseBusy || paused) return;
    const every = coach ? coach.eyes(moving, poseCost) : moving ? (poseCost < 0.07 ? 0.2 : 0) : 0.8;
    if (!every || t - poseAt < every) return;
    poseBusy = true; poseAt = t;
    if (ncam) {
      // the native camera's picture is not in the page: look at a small still of it
      ncam.snapshot().then((img) => { if (img && !gone && pose) bodyLook(t, img, img.naturalWidth, img.naturalHeight); }).catch(() => {}).finally(() => { poseBusy = false; });
      return;
    }
    bodyLook(t, video, video.videoWidth, video.videoHeight);
    poseBusy = false;
  }
  function bodyLook(t, src, w, h2) {
    const t0 = performance.now();
    try {
      const res = detectPose(src, null, Math.max(1, (t - (bodyCheck.last || t)) * 1000));
      bodyCheck.last = t;
      const sum = poseSummary(res?.lm);
      if (sum) { seenAt = t; det.feedPose(t, sum); } if (coach) coach.body(t, res?.lm || null, w, h2);
    } catch { pose = null; }
    poseCost = (performance.now() - t0) / 1000;
    if (poseLooks++ === 0) return;
    poseSlowRun = poseCost > 0.12 ? poseSlowRun + 1 : 0;
    if (poseCost > 0.3 || poseSlowRun >= 2) { poseSlow = true; log('body model', 'too slow', +poseCost.toFixed(2)); }
  }

  function step() {
    if (gone || !stream) return;
    const t = now();
    tick(t, !paused && video.readyState >= 2 ? readMotion(t) : null);
  }
  // one look at the picture (m: its motion, or null while paused), on the detector's clock
  let level = 0;
  function tick(t, m) {
    if (m) { level += (Math.min(1, m.e / (det.on * 3 || 1)) - level) * 0.3; recBtn.style.setProperty('--e', level.toFixed(3)); }
    if (ghostBox.classList.contains('on') && (t - seenAt < 1 || clips.length)) showGhost(false);
    if (m && P.mode === 'auto' && armed) {
      const ev = det.feed(t, m.e, m.cx, m.cy);
      globalThis.__lpRecE?.push([+t.toFixed(3), +m.e.toFixed(4), +m.raw.toFixed(4)]);
      if (det.lastReject) { log('not a swing', det.lastReject.why, +(det.lastReject.end - det.lastReject.start).toFixed(2)); det.lastReject = null; }
      if (ev?.type === 'swing') { log('swing', +ev.start.toFixed(2), +ev.end.toFixed(2), +ev.energy.toFixed(3)); if (!coach || coach.wants()) { caught(); onSwing(ev, t); } }
      else if (ev?.type === 'settle') onSettle(t);
      bodyCheck(t, m.e >= det.on);
    }
    if (P.mode === 'auto' && armed) roll(t); coach?.tick?.(t, m, det.on);
    if (manualRec?.native && t - manualRec.t0 > MANUAL_MAX) { stopManual(); syncBtn(); say('Saved. A clip stops at one minute', 2.5); }
    statusLine(t);
  }
  function loop() {
    const id = ++loopId;
    const next = () => {
      if (gone || id !== loopId) return;
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => { step(); next(); });
      else requestAnimationFrame(() => { step(); next(); });
    };
    next();
    // the frame callback stops with the picture (a camera hiccup): a slow timer keeps the recorders rolling
    const keep = setInterval(() => { if (gone || id !== loopId) clearInterval(keep); else if (P.mode === 'auto' && armed) roll(now()); }, 500);
  }
  // the native camera brings its own frames: only the slow timer, in case they stop
  function keepAlive() {
    const id = ++loopId;
    const keep = setInterval(() => { if (gone || id !== loopId) clearInterval(keep); else if (P.mode === 'auto' && armed) roll(clock()); }, 500);
  }

  function statusLine(t) {
    if (root.classList.contains('no-cam')) return; if (coach) return say(coach.line());
    if (P.mode === 'lidar') return say('Stand 2 to 4 m away');
    if (P.mode === 'manual') {
      say(manualRec ? `Recording ${mmss(t - manualRec.t0)}` : 'Tap the button to record');
      return;
    }
    if (!armed) return say('Paused. Tap the button to go on');
    if (pose && !poseSlow && poseLooks > 1 && t - seenAt > 3) return say('Step into the box');
    say(clips.length ? `Ready, ${clips.length} saved` : 'Ready, just swing');
  }

  // ------------------------------------------------------------------ modes and the button
  function setMode() {
    root.dataset.mode = P.mode;
    if (P.mode !== 'auto') { if (P.mode === 'lidar' && manualRec) stopManual(); stopRecorders(false); armed = false; }
    else { if (manualRec) stopManual(); armed = true; det = new SwingDetector({ sensitivity: P.sens }); }
    showGhost(P.mode === 'auto' && !clips.length && !(coach && poseLooks > 1));
    syncBtn();
  }
  function syncBtn() {
    const on = P.mode === 'auto' ? armed : !!manualRec;
    recBtn.classList.toggle('on', on);
    recBtn.dataset.mode = P.mode;
    recBtn.setAttribute('aria-label', P.mode === 'auto' ? (armed ? 'Stop watching for swings' : 'Watch for swings') : P.mode === 'lidar' ? 'Film one swing with LiDAR' : (manualRec ? 'Stop recording' : 'Record'));
    recBtn.setAttribute('aria-pressed', String(on));
    root.classList.toggle('watching', P.mode === 'auto' && armed);
    root.classList.toggle('filming', !!manualRec);
  }
  /** One swing with the LiDAR: its own screen over this one, and then straight to the analysis, which has the distances with the video. */
  async function filmLidar() {
    if (scanning) return; scanning = true; paused++; const view = P.view; let take = null, file = null;
    try { stopRecorders(true); await closeNative(); take = await recordLidar({ single: true }); if (take?.video) file = await lidarSwing(take); } catch (e) { say(e?.message || 'The LiDAR could not be opened', 4); }
    scanning = false; paused = Math.max(0, paused - 1); if (gone) return;
    if (file) onAnalyse(file, view); else startCamera();
  }
  function onRecBtn() {
    if (P.mode === 'lidar') { haptic('light'); play('tap'); filmLidar(); return; }
    // no live camera: the phone's own camera, one clip at a time (or a video from the library)
    if (!stream && !ncam) { if (root.classList.contains('no-cam')) { if (filmInput) filmInput.click(); else onImport(); } return; }
    haptic('light');
    if (P.mode === 'auto') {
      armed = !armed;
      if (!armed) stopRecorders(true); else det = new SwingDetector({ sensitivity: P.sens });
    } else if (manualRec) {
      stopManual();
    } else {
      manualRec = ncam ? startManualNative() : startRec({ keep: true, manual: true });
      if (manualRec) play('tap');
    }
    syncBtn();
    statusLine(clock());
  }

  // ------------------------------------------------------------------ clips
  async function addClip(blob, swingAt, manual, fps = fpsNow, when = null, swing = null) {
    const at = new Date().toISOString(), key = `new:${clips.length}:${at}`;
    const clip = { blob, swingAt, view: P.view, at, url: URL.createObjectURL(blob), id: null, key, manual, fps, wall: when, shot: null, swing };
    clips.push(clip); if (coach && !gone) coach.clip(clip); matchShots(); const had = clip.shot;
    clip.id = swing?.sample ? null : await saveRecording(blob, { view: P.view, at, swingAt, kind: 'swing', fps, shot: had }).catch(() => null);
    if (clip.id && clip.shot !== had) keepShot(clip.id, clip.shot);
    if (gone) return;
    if (coach) return clip;
    // heard from the ball, metres from the phone: the swing is in the cup
    play('cup'); haptic('success');
    if (!manual) say(`Swing ${clips.length} saved`, 2);
    if (P.replay && !manual && !paused) showReplay(clip); else drawTray(true);
    return clip;
  }
  /** what the library and the full-screen view call a clip */
  const asSwing = (c, i) => { const id = c.id || c.key, lessonId = id.slice(0, id.lastIndexOf(':')); return { id: lessonId, clips: [{ id, lessonId, view: c.view, at: c.at, swingAt: c.swingAt, fps: c.fps, kind: 'swing', recorded: true, blob: c.blob, shot: c.shot }], at: c.at, name: `${c.manual ? 'Clip' : 'Swing'} ${i + 1}`, lesson: null, score: null, kind: 'swing', fresh: true }; };
  function drawTray(fresh = false) {
    const last = clips.slice(-3);
    if (!last.length) {
      tray.className = 'rec-tray'; tray.replaceChildren(svgIcon('M4 6h16v12H4zM4 15l4.500-4 3.500 3 3-2.500L20 15M9 9.500h.01'));
      tray.setAttribute('aria-label', 'Choose a video instead');
      return;
    }
    tray.className = 'rec-tray has' + (fresh ? ' fresh' : '');
    // the last three lie on each other like photographs
    tray.replaceChildren(...last.map((c, i) => h('span', { class: 'rec-card', style: { '--k': last.length - 1 - i } }, pics.of(asSwing(c, 0).clips[0], 'rec-card-v'))), h('span', { class: 'rec-tray-n num' }, String(clips.length)));
    tray.setAttribute('aria-label', `${clips.length} ${clips.length === 1 ? 'swing' : 'swings'}: open the last one`);
  }

  // right after a swing: it plays back once at speed and once at half speed over the camera, then drops into the tray
  let replayStop = null, replayOf = null;
  const replayShot = (c) => { replay.querySelector('.rec-nums')?.remove(); if (c.shot) replay.append(shotLine(c.shot, 3, 'rec-nums')); };
  function showReplay(clip) {
    replayStop?.();
    const v = h('video', { muted: true, playsinline: true, src: clip.url });
    v.muted = true;
    const tag = h('span', { class: 'rec-replay-k' }, `Swing ${clips.indexOf(clip) + 1}`);
    replay.replaceChildren(v, tag); replayOf = clip; replayShot(clip);
    replay.hidden = false;
    let pass = 0, timer = 0, over = false;
    const end = (now) => {
      if (over) return; over = true; clearTimeout(timer); v.pause(); replayStop = null; replayOf = null; const gone1 = () => { replay.hidden = true; replay.replaceChildren(); drawTray(true); play('drop'); haptic('light'); };
      const a = stage.getBoundingClientRect(), b = tray.getBoundingClientRect(); if (now === true || still() || !b.width || !replay.animate) return gone1();
      const k = b.width / a.width, iy = Math.max(0, (a.height - b.height / k) / 2);
      const m = replay.animate([{ transform: 'none', clipPath: 'inset(0px round 0px)' }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${k})`, clipPath: `inset(${iy}px 0px round ${15 / k}px)` }], { duration: 460, easing: 'cubic-bezier(.4,0,.1,1)', fill: 'forwards' }); m.onfinish = m.oncancel = () => { m.onfinish = m.oncancel = null; gone1(); m.cancel(); };
    };
    replayStop = () => end(true); replay.onclick = () => end();
    const from = Math.max(0, clip.swingAt - 0.3);
    const go1 = () => {
      pass++;
      if (pass > 2) return end();
      v.playbackRate = pass === 1 ? 1 : 0.5;
      tag.textContent = `Swing ${clips.indexOf(clip) + 1}${pass === 1 ? '' : ', half speed'}`;
      try { v.currentTime = from; } catch { /* not seekable yet */ }
      v.play().catch(() => end());
    };
    v.addEventListener('loadedmetadata', go1, { once: true });
    v.addEventListener('ended', go1);
    timer = setTimeout(end, 15000);
  }

  /** The swings of this visit full screen, side by side (gallery.js); the camera waits */
  function openClip(clip) {
    paused++; replayStop?.(); play('open'); haptic('light');
    const list = clips.map(asSwing);
    openViewer(list, list[clips.indexOf(clip)], {
      pics, from: () => tray.querySelector('.rec-card:last-of-type'), origin: 'record', go, analyse: onAnalyse,
      onDelete: (id) => { const i = clips.findIndex((c) => (c.id || c.key) === id); if (i >= 0) { URL.revokeObjectURL(clips[i].url); clips.splice(i, 1); } drawTray(); },
      onClose: () => { paused = Math.max(0, paused - 1); },
    });
  }

  function openSettings() {
    paused++;
    const sh = openSheet({ title: 'Recording', label: 'Recording settings', onClose: () => { paused = Math.max(0, paused - 1); } });
    const save = () => savePrefs(P), restart = () => { save(); startCamera(); };
    // only the rates this camera can film at; 240 where it can
    const rates = frameRates();
    const shownRate = () => (rates.includes(+P.fps) ? +P.fps : (rates.filter((r) => r <= +P.fps).pop() ?? rates[0]));
    sh.body.append(
      rows(monitorRow({ sub: 'Every ball’s numbers beside its swing' })),
      rows(
        pickRow('Catches', { get: () => P.sens, options: [['relaxed', 'Half swings too', 'Keeps more, now and then a practice swing'], ['normal', 'Full swings', 'Right for most'], ['strict', 'Only clear full swings', 'For a busy range']], set: (v) => { P.sens = v; det.set(v); save(); } }),
        pickRow('Runs on after the finish', { get: () => +P.post, options: [[1, '1 second'], [1.5, '1.5 seconds'], [2, '2 seconds'], [3, '3 seconds']], set: (v) => { P.post = v; save(); } }),
        flipRow('Replay every swing', { get: () => P.replay, set: (v) => { P.replay = v; save(); }, sub: 'At speed, then at half speed' })),
      rows(
        pickRow('Frames a second', { get: shownRate, options: rates.map((r) => [r, `${r} fps`]), set: (v) => { P.fps = v; restart(); }, sub: rateNote(rates) }),
        pickRow('Picture', { get: () => P.quality, options: [['720', '720p', 'Smaller videos'], ['1080', '1080p', 'Sharper']], set: (v) => { P.quality = v; restart(); } })),
      h('p', { class: 'note rec-tip' }, 'Stand the phone at hip height. Everything you film stays on this phone.'));
  }

  function frameRates() {
    if (ncam && nRates) {
      // a rate the chosen size cannot reach is filmed at the other size (the native camera picks it)
      const all = [...new Set([...(nRates[720] || []), ...(nRates[1080] || [])])].sort((a, b) => a - b);
      if (all.length) return all;
    }
    let top = 60;
    try { const fr = track?.getCapabilities?.()?.frameRate; if (fr && fr.max) top = Math.round(fr.max); } catch { /* not told */ }
    const r = RATES.filter((x) => x <= top + 1);
    return r.length ? r : [30];
  }
  function rateNote(rates) {
    const top = rates[rates.length - 1];
    if (ncam) return top >= 240 ? '240 shows the club through impact' : `This iPhone films at most ${top}`;
    return top >= 240 ? '240 shows the club through impact' : `This camera gives at most ${top} here. The iPhone app films at 240.`;
  }

  // ------------------------------------------------------------------ start and stop
  drawTray();
  syncBtn();
  const offMon = mon.on(() => { if (!gone) showMonitor(); }); resumeMonitor(); showMonitor();
  requestAnimationFrame(() => { drawGuide(); startCamera(); });
  // away from the app the camera stops: keep what was found, and open it again on the way back
  const onVis = () => {
    if (document.hidden) { stopRecorders(true); if (manualRec) { manualRec = null; syncBtn(); } closeNative(); }
    else if (!gone && !scanning && !ncam && (!track || track.readyState === 'ended')) startCamera();
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    els: [root], clips, root, fps: () => fpsNow, ready: () => !!pose, ghost: showGhost, aim: aimAt, flip: () => { P.facing = P.facing === 'user' ? 'environment' : 'user'; savePrefs(P); startCamera(); }, open: (c) => openClip(c), hold: (on) => { paused = Math.max(0, paused + (on ? 1 : -1)); },
    dispose: () => {
      gone = true; loopId++; offMon(); for (const c of Object.values(ghosts)) c.dispose(); pics.dispose();
      replayStop?.();
      document.removeEventListener('visibilitychange', onVis);
      ro.disconnect();
      stopRecorders(true);
      closeNative();
      stream?.getTracks().forEach((t) => t.stop());
      try { wake?.release(); } catch { /* ignore */ }
      // the clips' links stay valid until the page closes: an analysis may still be reading one
    },
  };
}
