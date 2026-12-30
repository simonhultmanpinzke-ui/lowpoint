// App shell and the flow: home → import → analyse → workspace. A putt is marked before the analysis; in a full swing the club is
// found by itself, and the marks are only there to put it right by hand afterwards.
import { units, setUnits } from './units.js';
import { barsOver } from '../native/bars.js';
import { followTextSize } from '../util/textsize.js';
import { h, clear, svgFrom, icon } from './dom.js';
import { openView, looksLikeSwing, suggestSeed, processSession, VIEW_NAMES } from '../engine/analysis.js';
import { renderWorkspace, disposeWorkspace } from './workspace.js';
import { analysisSize } from '../engine/video.js';
import { toFrame } from '../engine/steady.js';
import { drawScreen } from './selfdraw.js';
import { homeScreen } from './homescreen.js';
import { lessonsScreen } from './lessonstab.js';
import { homeHeader, lessonScreen, legalScreen, tabBar } from './home.js';
import { libraryScreen } from './gallery.js';
import { move, flood } from './moves.js';
import { startGliding } from './glide.js';
import { recordScreen } from './recorder.js';
import { importScreen } from './importer.js';
import { openSample } from './sample.js';
import { clipBlob, asFile, clearAnalyses } from '../store/library.js';
import { openPast } from './past.js';
import { splash, intro, introSeen, wordmark } from './intro.js';
import { renderReveal, remeasureLesson, saveLesson, CLUB_LIST } from './reveal.js';
import { openPlans } from './paywall.js';
import { progressPutt } from './puttscene.js';
import { flame, check, reduced, openSheet } from './sheet.js';
import { soundOn, setSound, play, haptic } from './sound.js';
import { focusStills } from './overlay.js';
import { sides } from '../engine/geometry.js';
import { diagnose } from '../engine/diagnose.js';
import { levelFor } from '../store/rewards.js';
import { liveStreak, connectCloud, onWallet, isPro, activeSub, W, lessons, lessonById, clearHistory } from '../store/wallet.js';
import { startStore, isTestMode } from '../store/purchases.js';
import { lidarAvailable, recordLidar, lidarVideoFile, shareLidar } from '../native/lidar.js';
import { liveTrack } from './livetrack.js';
import { troublePage } from './trouble.js';
import { waitingScreen } from './waiting.js';

const root = () => document.getElementById('app');

const state = {
  kind: null,                    // 'swing' | 'putt'
  name: '', hand: 'right', heightCm: 180, club: '7i', units: 'in',
  capture: 'auto',               // 'auto' | 'slow240' | 'slow120' | 'real'
  sameMoment: false,
  files: {},                     // view -> File
  views: {},                     // view -> view state from openView
  launch: {},
  result: null,
  redo: null,                    // { hand, club, heightM, sameMoment }: the same clips once more, as they were measured then; the lesson stays the one it was
};
try {
  const saved = JSON.parse(localStorage.getItem('tourline:prefs') || '{}');
  Object.assign(state, { name: saved.name || '', hand: saved.hand || state.hand, heightCm: saved.heightCm || state.heightCm, club: saved.club || state.club });
} catch { /* storage may be unavailable */ }
const savePrefs = () => { try { localStorage.setItem('tourline:prefs', JSON.stringify({ name: state.name, hand: state.hand, heightCm: state.heightCm, club: state.club })); } catch { /* ignore */ } };

/** Who the clips are measured as, and with which club: the golfer's settings, or for clips measured before what they were measured as then. */
const who = () => state.redo || { hand: state.hand, club: state.club, heightM: state.heightCm / 100, sameMoment: state.sameMoment };
const as = ({ hand, club, heightM, sameMoment }) => ({ hand, club, heightM, sameMoment: !!sameMoment });

const VIEWS_FOR = { swing: ['fo', 'dtl'], putt: ['fo', 'dtl', 'oh'] };
const VIEW_ORDER = (kind) => VIEWS_FOR[kind];
const CLUBS = CLUB_LIST;

/** The same three on every tab as on Home: the streak, the plan, you. The level is on the Lessons tab. */
function barMe() {
  const st = liveStreak(), sub = activeSub(), initial = state.name.trim().charAt(0).toUpperCase();
  return h('div', { class: 'bar-me' },
    st ? h('button', { class: 'pill streak', onclick: () => go('progress'), 'aria-label': `${st}-day streak. Open your lessons.` }, flame(), h('span', { class: 'num' }, String(st))) : null,
    sub ? h('button', { class: 'pill tier ' + (isPro() ? 'pro' : 'member'), onclick: () => openPlans({ focus: isPro() ? 'pro' : 'member' }) }, isPro() ? 'Pro' : 'Member')
      : h('button', { class: 'pill plans', onclick: () => openPlans({ focus: 'lessons' }) }, 'Plans'),
    h('button', { class: 'avatar', onclick: openMe, 'aria-label': 'You: name, settings and plans' }, initial || personIcon()));
}

const personIcon = () => { const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('aria-hidden', 'true'); sv.innerHTML = '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-4 4-5.6 7.5-5.6s6.3 1.6 7.5 5.6"/>'; return sv; };

// a saved lesson standing under the You sheet is written again in the unit just chosen
document.addEventListener('lowpoint:units', () => { if (document.documentElement.dataset.screen === 'lesson') { const y = window.scrollY; go(...lastTab); window.scrollTo(0, y); } });
/** The last screen with the tab bar: where Back in an analysis goes. */
let lastTab = ['home'];
const TAB_NAMES = { home: 'Home', library: 'Library', progress: 'Lessons', lesson: 'Lessons' };

/** back: { name, go } puts a Back button where the wordmark is, for a page that was opened from another one. */
function topBar(ctx, right, { dark = false, back = null, bare = false } = {}) {
  return h('header', { class: 'bar' + (dark ? ' dark' : '') },
    back ? h('button', { class: 'bar-back', type: 'button', onclick: () => { play('tap'); back.go(); }, 'aria-label': back.label || 'Back to ' + back.name },
      svgFrom('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'), h('span', {}, back.name))
      : h('span', { class: 'bar-slot' }, h('button', { class: 'brand', onclick: () => beside('home'), 'aria-label': 'Lowpoint home' }, wordmark()), h('span', { class: 'bar-name', 'aria-hidden': 'true' })),
    ctx ? h('div', { class: 'ctx' }, ctx) : null,
    h('div', { class: 'spacer' }),
    right || null,
    bare ? null : barMe(),
    // the claude.ai viewer's own Share button (the page claims the platform row); nothing renders in the iPhone app
    window.Capacitor?.isNativePlatform?.() ? null : h('claude-share', { class: 'cl-share' }));
}

/** You: name, hand, height, sound, plans, the legal pages, the intro again, and deleting history. */
function openMe() {
  play('tap');
  const sh = openSheet({ title: 'You', label: 'You: settings and plans' });
  const L = levelFor();
  const nameIn = h('input', { class: 'input me-name', type: 'text', value: state.name, maxlength: 24, placeholder: 'Your first name', autocomplete: 'given-name', 'aria-label': 'Your first name' });
  nameIn.addEventListener('change', () => { state.name = nameIn.value.trim().slice(0, 24); savePrefs(); });
  const seg2 = (opts, get, set, label) => {
    const el = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    const draw = () => el.replaceChildren(...opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(get() === v), onclick: () => { set(v); savePrefs(); play('tap'); draw(); } }, t)));
    draw();
    return el;
  };
  const height = h('input', { class: 'input me-h num', type: 'number', min: 120, max: 220, inputmode: 'numeric', value: state.heightCm, 'aria-label': 'Height in centimetres' });
  height.addEventListener('change', () => { const v = +height.value; if (v >= 120 && v <= 220) { state.heightCm = v; savePrefs(); } else height.value = state.heightCm; });
  const sound = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(soundOn()), 'aria-label': 'Sound effects' }, h('i'));
  sound.addEventListener('click', () => { setSound(!soundOn()); sound.setAttribute('aria-checked', String(soundOn())); if (soundOn()) play('tap'); });
  const row = (label, ctl, note) => h('div', { class: 'me-row' }, h('div', { class: 'me-l' }, h('span', {}, label), note ? h('span', { class: 'note' }, note) : null), ctl);
  const link = (label, onclick, cls = '') => h('button', { class: 'me-link ' + cls, onclick }, h('span', {}, label), h('span', { class: 'me-chev', 'aria-hidden': 'true' }, '›'));
  // LiDAR test recorder: only in the iPhone app on a phone with LiDAR, so it stays hidden everywhere else.
  const lidarRow = h('div', { class: 'me-group', hidden: true }, link('LiDAR test recorder', () => { sh.close(); openLidar(); }));
  lidarAvailable().then((ok) => { lidarRow.hidden = !ok; });
  sh.body.append(
    h('div', { class: 'me-hero' },
      h('b', { class: 'me-lvlname' }, L.name), h('span', { class: 'me-lvl num' }, `Level ${L.i + 1} · ${L.xp} XP`)),
    h('div', { class: 'me-group' },
      row('Name', nameIn),
      row('Swing', seg2([['right', 'Right'], ['left', 'Left']], () => state.hand, (v) => { state.hand = v; }, 'Which way you swing')),
      row('Height', h('span', { class: 'me-unit' }, height, 'cm'), 'Scales the 3D model'),
      row('Distances', seg2([['cm', 'cm'], ['in', 'Inches']], units, setUnits, 'Distances in centimetres or inches'), 'In your lessons and numbers'),
      row('Sound', sound)),
    h('div', { class: 'me-group' },
      link('Plans and restore purchases', () => { sh.close(); openPlans({}); }),
      link('Replay the intro', () => { sh.close(); runIntro(); }),
      link('Terms of Use', () => { sh.close(); go('terms'); }),
      link('Privacy Policy', () => { sh.close(); go('privacy'); }),
      link('Credits', () => { sh.close(); openCredits(); })),
    lidarRow,
    lessons().length ? h('div', { class: 'me-group' }, link('Delete lesson history', async () => {
      sh.close();
      const c = openSheet({ title: 'Delete lesson history?' });
      c.body.append(h('p', {}, 'This removes every saved lesson summary, score and practice tick on this device and in your account storage. Purchases, credits and your plan are kept. This cannot be undone.'),
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn', onclick: () => c.close(false) }, 'Cancel'), h('button', { class: 'btn danger', onclick: () => c.close(true) }, 'Delete history')));
      if (await c.done) { clearHistory(); clearAnalyses(); go(root().dataset.screen === 'progress' ? 'progress' : 'home'); }
    }, 'danger')) : '',
    isTestMode() ? h('p', { class: 'note me-foot' }, 'Purchases on this page are in test mode.') : '');
  const was = state.name;
  sh.done.then(() => { if (root().dataset.screen === 'home' && state.name !== was) go('home'); });
}

const lidarNotice = (msg) => { const n = openSheet({ title: 'LiDAR test' }); n.body.append(h('p', {}, msg)); };

/** LiDAR test: film a swing with depth, then share the files or analyse the video as usual. */
async function openLidar() {
  let take;
  try { take = await recordLidar(); } catch (e) { lidarNotice(e.message || 'The LiDAR recorder could not open.'); return; }
  if (!take || take.cancelled || !take.video) return;
  const c = openSheet({ title: 'LiDAR take saved', label: 'LiDAR take saved' });
  const secs = Number(take.seconds || 0).toFixed(1);
  const analyse = (v) => async () => {
    c.close();
    try {
      const f = await lidarVideoFile(take);
      pick('swing');
      state.capture = 'real';
      state.files[v] = f;
      go('import');
    } catch (e) { lidarNotice(e.message || 'Could not open the LiDAR video.'); }
  };
  const share = h('button', { class: 'btn primary', onclick: async () => {
    share.disabled = true;
    try { await shareLidar(take); } catch (e) { lidarNotice(e.message || 'Could not share the files.'); }
    share.disabled = false;
  } }, 'Share test files');
  c.body.append(
    h('p', {}, `${secs} s at ${take.fps || 60} fps, with depth on ${take.depthFrames} of ${take.frames} frames. Send the test files, or analyse this swing as usual.`),
    h('div', { class: 'sheet-actions' }, share),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn', onclick: analyse('fo') }, 'Analyse face on'),
      h('button', { class: 'btn', onclick: analyse('dtl') }, 'Analyse down the line')));
}

/** where the demo swing and the open-source parts come from */
function openCredits() {
  const c = openSheet({ title: 'Credits', label: 'Credits and acknowledgements' });
  c.body.append(
    h('p', {}, h('b', {}, 'The demo swing. '), 'The golfer on the opening screen, in the intro and in the sample swing moves with real motion capture, re-posed to a tour address and tempo, with a modelled 7-iron. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'),
    h('p', {}, h('b', {}, 'The figures. '), 'The golfer in 3D and the one filmed in the sample swing are MakeHuman bodies (CC0).'),
    h('p', {}, h('b', {}, 'Pose tracking. '), 'MediaPipe Pose Landmarker, by Google (Apache License 2.0).'),
    h('p', {}, h('b', {}, '3D. '), 'three.js (MIT License).'),
    h('p', {}, h('b', {}, 'Animation. '), 'GSAP, by GreenSock (Standard No Charge License).'),
    h('p', {}, h('b', {}, 'Type. '), 'Bricolage Grotesque, Fraunces, Instrument Sans and Martian Mono (SIL Open Font License).'));
}

function runIntro() {
  intro(document.body, {
    name: state.name, hand: state.hand,
    onDone: (who) => {
      if (who) { if (who.name) state.name = who.name; state.hand = who.hand || state.hand; savePrefs(); }
      go('home');
    },
  });
}

/** The sections lie side by side: the page slides the way the bar goes. */
const SIDE = ['home', 'library', 'progress'], beside = (s, ...a) => { const at = root().dataset.screen; return move(SIDE.indexOf(s) > SIDE.indexOf(at === 'lesson' ? 'progress' : at) ? 'left' : 'right', () => go(s, ...a)); };
/** go() for a page that lies over the sections (an analysis, the camera, self analysis): back to one of them is a step out */
const away = (s, ...a) => (TAB_NAMES[s] ? move('out', () => go(s, ...a)) : go(s, ...a));

let screenDispose = null;
export function go(screen, arg) {
  disposeWorkspace();
  if (screenDispose) { try { screenDispose(); } catch { /* ignore */ } screenDispose = null; }
  const r = clear(root());
  r.dataset.screen = screen;
  // the page itself knows the screen too: home locks the page so it cannot scroll or bounce
  document.documentElement.dataset.screen = screen;
  barsOver(/^(record|draw|reveal|process)$/.test(screen));
  window.scrollTo(0, 0);
  const want = screen === 'terms' || screen === 'privacy' ? '#' + screen : '';
  if (location.hash !== want && (want || location.hash)) history.replaceState(null, '', want || location.pathname + location.search);
  if (TAB_NAMES[screen]) lastTab = arg === undefined ? [screen] : [screen, arg];
  r.classList.toggle('has-tabs', screen === 'home' || screen === 'progress' || screen === 'lesson' || screen === 'library');
  // each new screen rises into place; the reveal has its own entrance and the flight lands on the lesson as it is
  queueMicrotask(() => watchTitle(r));
  if (!/^(reveal|process|home)$/.test(screen) && !state.revealFly && !document.documentElement.dataset.move) queueMicrotask(() => arrive(r));
  const tabs = (id) => tabBar(id, { go: beside, openMe, plus: openNew });
  if (screen === 'home') { const hs = homeScreen({ pick, go: toPast, name: state.name, openMe, sample: trySample }); screenDispose = hs.dispose; return r.append(...hs.els, tabs('home')); }
  if (screen === 'import') { const is = importer(); screenDispose = is.dispose; return r.append(...is.els); }
  if (screen === 'mark') return markScreen(r, arg || 0);
  if (screen === 'process') return processScreen(r);
  if (screen === 'reveal') return renderReveal(r, state, { topBar, go });
  if (screen === 'workspace') return renderWorkspace(r, state, { go: away, back: { to: lastTab, name: TAB_NAMES[lastTab[0]] }, fixClub: state.kind === 'swing' && !state.sample && VIEWS_FOR.swing.some((v) => state.files[v] && state.views[v]) ? () => { state.redo = state.lessonId ? as(state.result) : null; go('mark', 0); } : null });
  if (screen === 'library') { const ls = libraryScreen({ topBar, go: toPast, analyse: analyseRecording, sample: trySample, pick }); screenDispose = ls.dispose; return r.append(...ls.els, tabs('library')); }
  if (screen === 'record') {
    const rs = recordScreen({ go: away, onAnalyse: analyseRecording, onImport: () => pick('swing'), left: () => state.hand === 'left' });
    screenDispose = rs.dispose;
    return r.append(...rs.els);
  }
  if (screen === 'draw') {
    const ds = drawScreen({ go: away, ...arg }); screenDispose = ds.dispose; // no clip or video: it starts with choosing one
    return r.append(...ds.els);
  }
  if (screen === 'progress') { const ls = lessonsScreen({ topBar, go: toPast, pick }); screenDispose = ls.dispose; return r.append(...ls.els, tabs('lessons')); }
  if (screen === 'lesson') return r.append(...lessonScreen(arg, { topBar, go, measure: measureAgain }), tabs('lessons'));
  if (screen === 'terms' || screen === 'privacy') return r.append(...legalScreen(screen, { topBar, back: { name: TAB_NAMES[lastTab[0]], go: () => go(...lastTab) } }));
}

/** The big title of a page goes up into the bar when it is scrolled away. */
let titles = null;
function watchTitle(r) {
  titles?.disconnect(); titles = null; const bar = r.querySelector(':scope > .bar'), t = r.querySelector(':scope > main h1'), slot = bar?.querySelector('.bar-name'); if (!t || !bar || !slot) return; slot.textContent = t.textContent;
  titles = new IntersectionObserver(([e]) => bar.classList.toggle('titled', !e.isIntersecting && e.boundingClientRect.top < 90), { rootMargin: '-64px 0px 0px 0px' }); titles.observe(t);
}

function arrive(r) {
  const el = r.querySelector(':scope > main') || r.querySelector(':scope > .page');
  if (!el) return;
  el.classList.add('screen-in');
  el.addEventListener('animationend', () => el.classList.remove('screen-in'), { once: true });
}

// a light tap under the finger on the actions that move you forward
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('.btn.primary, .btn.gold, .home-go, .price-btn, .fr-head, .fr-watch')) haptic('light');
}, { passive: true });

/** The plus in the bar: film swings with the camera (src/ui/recorder.js). */
function openNew() {
  play('tap');
  flood(document.querySelector('.tab-plus .tab-ic'), () => go('record'), { round: true });
}

/** A clip filmed in the app goes on to an analysis: one angle, filmed at normal speed. */
function analyseRecording(blob, view = 'dtl') {
  const ext = /webm/.test(blob.type || '') ? 'webm' : 'mp4';
  const f = blob instanceof File ? blob : new File([blob], `Lowpoint ${VIEW_NAMES[view] || 'swing'}.${ext}`, { type: blob.type || 'video/mp4' });
  pick('swing');
  state.capture = 'real';
  state.files[view] = f;
  go('import');
}

/** The sample swing (sample.js), opened as a lesson. `at` is the button that was pressed: it says how it is going. */
async function trySample(at) {
  const was = at?.textContent; play('tap'); haptic('select'); if (at) { at.disabled = true; at.textContent = 'Opening the sample…'; }
  try { disposeViews(); await openSample(state); go('workspace'); } catch (e) { console.warn('sample', e); if (at?.isConnected) { at.disabled = false; at.textContent = 'The sample could not be opened. Try again'; } else if (was) at.textContent = was; }
}

/**
 * A lesson out of the past, from any list of them. Where this phone still has its analysis and its videos the whole swing opens again, as it was
 * right after the analysis: the video with its tracking, the 3D golfer, every number. Otherwise its summary, with the way to measure it again.
 */
let opening = 0;
async function reopen(id, tab = 'lesson') {
  const my = ++opening, note = h('div', { class: 'opening', role: 'status' }), late = setTimeout(() => note.append(h('span', { class: 'spinner' }), 'Opening your swing…'), 250); // (most open before it is worth saying)
  root().append(note);
  const got = lessonById(id) && await openPast(id), gone = my !== opening || !note.isConnected; clearTimeout(late); note.remove();
  if (gone) return got?.close(); // the golfer went somewhere else meanwhile
  if (!got) return go('lesson', id);
  const { R, D, files } = got; disposeViews();
  Object.assign(state, { kind: R.kind, result: R, diag: D, files, views: Object.fromEntries(Object.entries(R.views).map(([v, w]) => [v, w.vs])), launch: R.launch || {}, lessonId: id,
    sample: null, redo: null, stills: null, briefing: null, revealFly: null, ws: { tab, sel: R.kind === 'swing' ? 'P4' : 'top', T: null } });
  move('in', () => go('workspace'));
}
/** go() for the lists of past lessons */
const toPast = (screen, arg, tab) => (screen === 'lesson' ? reopen(arg, tab) : go(screen, arg));

/** A past lesson whose analysis is not on this phone, but whose videos are: they are measured once more, for the same lesson. */
async function measureAgain(l) {
  const files = {}; for (const v of l.views) { const b = await clipBlob(`${l.id}:${v}`); if (!b) return; files[v] = asFile(b, v); }
  disposeViews(); play('tap'); state.redo = null;
  Object.assign(state, { kind: l.kind, result: null, diag: null, briefing: null, ws: null, stills: null, sample: null, files, launch: {}, capture: 'auto', lessonId: l.id, redo: { ...who(), club: l.club || state.club } });
  go(l.kind === 'swing' ? 'process' : 'mark', 0);
}
/** Back from an analysis that was not finished: to the lesson it was for, or to the clips. */
const leave = () => { const again = state.redo; state.redo = null; if (!again) go('import'); else if (state.result) go('workspace'); else go(...lastTab); };

function pick(kind) {
  state.kind = kind; state.files = {}; state.launch = {}; state.capture = 'auto'; disposeViews();
  state.result = null; state.diag = null; state.briefing = null; state.ws = null; state.lessonId = null; state.sample = null; state.redo = null;
  play('tap');
  go('import');
}

// ---------------------------------------------------------------------------------------------

/** Choosing the videos (importer.js), and on from there with what was chosen. */
function importer() {
  if (!state.kind) state.kind = 'swing'; // opened without a choice: a swing, not an error
  const views = VIEWS_FOR[state.kind];
  return importScreen({ state, views, clubs: CLUBS, topBar, save: savePrefs, sample: trySample, back: () => away('home'), again: () => go('import'),
    start(err, tile) {
      if (!views.some((v) => state.files[v])) { err.textContent = 'Add at least one video.'; play('soft'); return; }
      // a camera read before, whose clip has since been removed or swapped, or read under another speed
      // setting, is read again (or left out), so the lesson is never built from the clip that was there before
      for (const [v, vs] of Object.entries(state.views)) {
        if (vs.file === state.files[v] && vs.capture === state.capture) continue;
        try { vs.src.dispose(); } catch { /* ignore */ }
        delete state.views[v];
      }
      state.redo = null;
      // a full swing goes straight to work: the club, the ball and the speed of the clip are found in the pictures
      if (state.kind !== 'swing') return move('in', () => go('mark', 0));
      growFrom = tile; go('process');
    } });
}

function disposeViews() { for (const v of Object.values(state.views)) try { v.src.dispose(); } catch { /* ignore */ } state.views = {}; }

// 'Normal speed' is read like Automatic first, so a clip that cannot be real time can be caught (below)
const captureFps = () => (state.capture === 'auto' || state.capture === 'real' ? 'auto' : state.capture === 'slow120' ? 120 : 240);

/** Goes through a camera's clip once: where the swing is in it, the frame of address, how fast it was filmed. Kept until the clip or its speed setting is changed. */
async function readClip(v, { onProgress, onOpen, onFrame, signal } = {}) {
  if (state.views[v]) return state.views[v];
  const vs = await openView(state.files[v], v, { kind: state.kind, captureFps: captureFps(), onProgress, onOpen, onFrame, signal });
  if (state.capture === 'real') {
    // A full swing comes down in 0.2 to 0.45 s. Set to normal speed, a downswing over 0.6 s means the
    // clip is a slow-motion replay (a broadcast or a phone's slow motion saved at 30 fps), and every
    // speed and time measured on that clock would be wrong: read it as slow motion and say so.
    const down = state.kind !== 'putt' && vs.scan.downFrames > 0 ? vs.scan.downFrames / vs.src.fileFps : null;
    if (down > 0.6 && vs.timeScale < 1) vs.timeReason = `not normal speed: the downswing would take ${down.toFixed(2)} s, slower than any full swing; ${vs.timeReason}`;
    else { vs.timeScale = 1; vs.timeReason = 'set to normal speed'; vs.timeGuessed = false; }
  }
  vs.capture = state.capture;
  return (state.views[v] = vs);
}

// ---------------------------------------------------------------------------------------------
// Mark: the frame of address and the club or putter in it, for each view. For a putt before the analysis; for a full swing only
// when the golfer wants to put the club right by hand (from the lesson).

async function markScreen(r, idx) {
  const views = VIEWS_FOR[state.kind].filter((v) => state.files[v]);
  const v = views[idx];
  // where this camera sits in the flow: one line, not a separate list of steps
  const stepLine = views.length > 1 ? `Camera ${idx + 1} of ${views.length} · ${VIEW_NAMES[v]}` : VIEW_NAMES[v];
  const status = h('div', { class: 'state' }, h('span', { class: 'spinner' }), h('span', {}, 'Reading the video…'));
  const bar = h('div', { class: 'progress' }, h('i'));
  const main = h('main', { class: 'page wide' });
  r.append(topBar(`${state.kind === 'swing' ? 'Full swing' : 'Putting'} · ${VIEW_NAMES[v]}`), main);
  main.append(h('div', { class: 'card pad mark-load' }, h('span', { class: 'eyebrow' }, stepLine), h('h2', {}, `Finding the ${state.kind === 'swing' ? 'swing' : 'stroke'}`), h('p', { class: 'muted' }, 'Scanning the clip for the motion and the address position. The precise body model loads the first time (31 MB).'), status, bar));

  let vs = state.views[v];
  const { hand, club } = who(), guess = async () => { await suggestSeed(vs, state.kind, who()); vs.seedHand = hand; vs.seedClub = club; };
  try {
    if (!vs) vs = await readClip(v, { onProgress: (f) => { bar.firstChild.style.width = Math.round(f * 100) + '%'; } });
    if (!vs.seed) {
      // a swing that was analysed: the club as it was found there. Otherwise it is looked for now
      const tr = state.result?.views?.[v]?.vs === vs && state.result.views[v].tr, got = tr && tr.address;
      const here = (p) => toFrame(tr.cam?.[tr.seedK], p[0], p[1]).map((q) => q / tr.scale); // (a phone held in the hand: where it lies in this very picture)
      if (got) { vs.seed = { kind: 'club', frame: vs.addressFrame, grip: here(got.grip), head: here(got.head), auto: true }; vs.seedHand = hand; vs.seedClub = club; } else await guess();
    } else if (vs.seed.auto && (vs.seedHand !== hand || vs.seedClub !== club)) {
      // the dots were placed for the other hand or another club and not moved since: place them again for this one
      await guess();
    }
  } catch (e) {
    if (e?.name === 'AbortError' || !main.isConnected) return;
    console.error(e);
    showTrouble(main, e, v, () => go('mark', idx));
    return;
  }
  // the golfer may have left while the clip was being read: draw nothing for a screen that is gone
  if (!main.isConnected) return;
  clear(main);
  const isOH = v === 'oh';
  const points = isOH
    ? [['heel', 'Heel', '#ffffff'], ['toe', 'Toe', '#ffffff'], ['ball', 'Ball', '#f2a600'], ['aim', 'Target line', '#9887ef']]
    : [['grip', 'Top of grip', '#ffffff'], ['head', state.kind === 'swing' ? 'Middle of clubhead' : 'Putter head', '#f2a600']];
  const seed = vs.seed || (vs.seed = isOH ? { kind: 'putter-oh', frame: vs.addressFrame } : { kind: 'club', frame: vs.addressFrame });
  if (isOH && !seed.aim) {
    // default target point: straight out from the face, through the ball
    const fc = [(seed.heel[0] + seed.toe[0]) / 2, (seed.heel[1] + seed.toe[1]) / 2];
    const d = [seed.ball[0] - fc[0], seed.ball[1] - fc[1]], L = Math.hypot(...d) || 1;
    const r = 0.3 * Math.min(vs.src.width, vs.src.height);
    seed.aim = [seed.ball[0] + (d[0] / L) * r, seed.ball[1] + (d[1] / L) * r];
  }

  // The club is marked at address, and (full swing, optional) at the top of the backswing too: the top is
  // where the shaft is hardest to see, down the line most of all, and a mark there holds the tracking to it
  const canTop = !isOH && state.kind === 'swing';
  let at = 'address';
  const target = () => (at === 'top' ? seed.top : seed);
  // a dot moved by hand is the golfer's own mark: the end of the shaft is looked for again from it
  const moved = () => { if (at === 'address') { seed.auto = false; seed.hosel = null; } };
  const topDone = () => !!(seed.top && seed.top.grip && seed.top.head);
  const { w, hgt } = (() => { const a = analysisSize(vs.src.width, vs.src.height, 1280); return { w: a.w, hgt: a.h }; })();
  const cv = h('canvas', { width: w, height: hgt });
  const ctx = cv.getContext('2d');
  const stage = h('div', { class: 'stage' }, cv);
  const loupeC = h('canvas', { width: 132, height: 132 });
  const loupe = h('div', { class: 'loupe' }, loupeC);
  stage.append(loupe);
  const handles = {};
  const sx = () => cv.clientWidth / vs.src.width, sy = () => cv.clientHeight / vs.src.height;
  const place = () => {
    const T = target();
    for (const [k] of points) {
      const p = T[k];
      if (handles[k]) handles[k].hidden = !p;
      if (!p || !handles[k]) continue;
      handles[k].style.left = p[0] * sx() + 'px';
      handles[k].style.top = p[1] * sy() + 'px';
      const W = cv.clientWidth, x = p[0] * sx(); handles[k].classList.toggle('flip', x > W - 150 && x > W / 2); // the name on the side with room; a narrow picture lets it hang outside
    }
    drawLines();
  };
  const overlay = h('canvas', { style: { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' } });
  stage.append(overlay);
  const drawLines = () => {
    overlay.width = cv.clientWidth * devicePixelRatio; overlay.height = cv.clientHeight * devicePixelRatio;
    const o = overlay.getContext('2d');
    o.scale(devicePixelRatio, devicePixelRatio);
    o.lineWidth = 2; o.strokeStyle = 'rgba(255,255,255,0.9)'; o.setLineDash([]);
    const T = target();
    const P = (k) => [T[k][0] * sx(), T[k][1] * sy()];
    if (!isOH && T.grip && T.head) { o.beginPath(); o.moveTo(...P('grip')); o.lineTo(...P('head')); o.stroke(); }
    if (isOH && seed.heel && seed.toe) { o.beginPath(); o.moveTo(...P('heel')); o.lineTo(...P('toe')); o.stroke(); }
    if (isOH && seed.ball && seed.aim) { o.setLineDash([6, 5]); o.strokeStyle = 'rgba(152,135,239,0.95)'; o.beginPath(); o.moveTo(...P('ball')); o.lineTo(...P('aim')); o.stroke(); }
  };
  // one reader of the video at a time: the picture on show, and the search for the club when the address picture is changed
  let line = Promise.resolve();
  const turn = (fn) => (line = line.then(fn, fn));
  const drawFrame = (i) => turn(async () => {
    await vs.src.drawFrame(i, ctx, w, hgt);
    place();
  });
  // another address picture: dots that we placed are placed again in it, the golfer's own stay put
  let asked = 0, wait = 0;
  const again = () => {
    if (isOH || at !== 'address' || !seed.auto) return;
    clearTimeout(wait);
    wait = setTimeout(() => {
      const my = ++asked, i = vs.addressFrame, { top } = seed;
      turn(async () => {
        if (my !== asked || !main.isConnected) return;
        await guess();
        const got = vs.seed; vs.seed = seed;
        if (my === asked && seed.auto && got && i === vs.addressFrame) { Object.assign(seed, got, { top }); place(); }
      });
    }, 250);
  };
  for (const [k, label, color] of points) {
    const el = h('div', { class: 'handle', role: 'slider', tabindex: 0, 'aria-label': label + ' marker. Arrow keys move it.', style: { '--hc': color } }, h('span', { class: 'tag' }, label));
    handles[k] = el;
    stage.append(el);
    let drag = false;
    const move = (e) => {
      const rect = cv.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left)), y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      target()[k] = [x / sx(), y / sy()];
      moved(); place(); syncAt();
      // loupe
      loupe.style.display = 'block';
      loupe.style.left = Math.min(rect.width - 140, x + 24) + 'px';
      loupe.style.top = Math.max(0, y - 150) + 'px';
      const lc = loupeC.getContext('2d');
      const zoom = 4, r = 132 / zoom / 2;
      const px = x * (cv.width / rect.width), py = y * (cv.height / rect.height);
      lc.imageSmoothingEnabled = false;
      lc.clearRect(0, 0, 132, 132);
      lc.drawImage(cv, px - r, py - r, 2 * r, 2 * r, 0, 0, 132, 132);
      lc.strokeStyle = '#fff'; lc.lineWidth = 1;
      lc.beginPath(); lc.moveTo(66, 56); lc.lineTo(66, 76); lc.moveTo(56, 66); lc.lineTo(76, 66); lc.stroke();
    };
    el.addEventListener('pointerdown', (e) => { drag = true; el.setPointerCapture(e.pointerId); move(e); });
    el.addEventListener('pointermove', (e) => { if (drag) move(e); });
    const lift = () => { drag = false; loupe.style.display = 'none'; };
    el.addEventListener('pointerup', lift);
    el.addEventListener('pointercancel', lift);
    el.addEventListener('keydown', (e) => {
      const d = e.shiftKey ? 10 : 1;
      const m = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
      if (!m) return;
      e.preventDefault();
      const T = target();
      T[k] = [Math.max(0, Math.min(vs.src.width, T[k][0] + m[0] / sx())), Math.max(0, Math.min(vs.src.height, T[k][1] + m[1] / sy()))];
      moved(); place();
    });
  }
  // click on the stage moves the nearest unplaced or nearest handle
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.handle')) return;
    const rect = cv.getBoundingClientRect();
    const x = (e.clientX - rect.left) / sx(), y = (e.clientY - rect.top) / sy();
    const T = target();
    let best = null, bd = Infinity;
    for (const [k] of points) { const p = T[k]; if (!p) { best = k; break; } const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = k; } }
    T[best] = [x, y];
    moved(); place(); syncAt();
  });
  // fit the frame inside the column and the window height, keeping its shape
  const fit = () => {
    const col = stage.parentElement;
    if (!col) return;
    // on a phone the title sits above the frame and the button under it
    const narrow = window.innerWidth <= 960;
    const low = window.innerHeight < 500 && window.innerWidth > window.innerHeight; // on its side: the frame and its slider above the edge
    const maxW = col.clientWidth;
    let maxH = low ? Math.max(200, window.innerHeight - 142) : Math.max(320, window.innerHeight * (narrow ? 0.54 : 0.74));
    // upright, a tall phone video would push its own slider under the button: the frame takes what is left
    const go = stage.closest('.prep')?.querySelector('.mark-go');
    if (narrow && !low && go) maxH = Math.max(230, Math.min(maxH, window.innerHeight - (stage.getBoundingClientRect().top + window.scrollY) - go.offsetHeight - 62));
    const k = Math.min(maxW / w, maxH / hgt);
    cv.style.width = Math.floor(w * k) + 'px';
    cv.style.height = Math.floor(hgt * k) + 'px';
    place();
  };
  const fitRO = new ResizeObserver(fit);
  fitRO.observe(document.body);
  screenDispose = () => fitRO.disconnect();

  // scrubber for the address frame: the whole clip, so address can always be reached even when the
  // motion search got it wrong; the analysis window grows to take in whatever frame is chosen
  const win = vs.window;
  const range = h('input', { type: 'range', min: 0, max: vs.src.frameCount - 1, value: vs.addressFrame, 'aria-label': 'Address frame' });
  const fLabel = h('span', { class: 'small muted num' });
  const setLabel = () => { fLabel.textContent = `Frame ${range.value}`; };
  const scrubL = h('span', { class: 'small muted scrub-l' }, 'Address');
  const lead = Math.max(0, vs.addressFrame - win.start); // frames tracked before address
  let pend = null;
  range.addEventListener('input', () => {
    setLabel();
    const i = +range.value;
    if (at === 'top') {
      seed.top.frame = i;
      // the top must be inside the stretch that is tracked
      if (i >= win.end) win.end = Math.min(vs.src.frameCount - 1, i + Math.max(lead, 1));
      if (i < win.start) win.start = i;
    } else {
      vs.addressFrame = i; seed.frame = i;
      win.start = Math.min(win.start, Math.max(0, i - lead));
      if (i >= win.end) win.end = Math.min(vs.src.frameCount - 1, i + Math.max(lead, 1));
    }
    if (pend) return;
    pend = drawFrame(i).finally(() => { pend = null; if (+range.value !== i) range.dispatchEvent(new Event('input')); });
  });
  range.addEventListener('change', again);
  const nudge = (d) => { range.value = String(Math.max(0, Math.min(vs.src.frameCount - 1, +range.value + d))); range.dispatchEvent(new Event('input')); again(); };
  const prevF = h('button', { class: 'btn icon ghost', type: 'button', 'aria-label': 'Previous frame', onclick: () => nudge(-1) }, icon('prev'));
  const nextF = h('button', { class: 'btn icon ghost', type: 'button', 'aria-label': 'Next frame', onclick: () => nudge(1) }, icon('next'));
  setLabel();

  const timeSel = h('select', { class: 'input', id: 'ts' },
    h('option', { value: 'auto' }, state.kind === 'putt' ? 'Automatic (read from the stroke)' : 'Automatic (read from the swing)'),
    h('option', { value: '1' }, 'Real time (file plays at normal speed)'),
    h('option', { value: String(vs.src.fileFps / 480) }, `480 fps capture played at ${Math.round(vs.src.fileFps)} fps`),
    h('option', { value: String(vs.src.fileFps / 240) }, `240 fps capture played at ${Math.round(vs.src.fileFps)} fps`),
    h('option', { value: String(vs.src.fileFps / 120) }, `120 fps capture played at ${Math.round(vs.src.fileFps)} fps`));
  // the automatic reading is kept from the first visit, and a rate picked by hand is shown again on the
  // way back to this camera (it used to show Automatic while the picked rate stayed in force)
  vs.autoTime ??= { scale: vs.timeScale, guessed: !!vs.timeGuessed };
  const autoScale = vs.autoTime.scale, autoGuessed = vs.autoTime.guessed;
  if (vs.timePick && [...timeSel.options].some((o) => o.value === vs.timePick)) timeSel.value = vs.timePick;
  // a rate the golfer picks is known; the automatic one may be a guess read off the swing
  timeSel.addEventListener('change', () => {
    const auto = timeSel.value === 'auto';
    vs.timePick = timeSel.value;
    vs.timeScale = auto ? autoScale : +timeSel.value;
    vs.timeGuessed = auto ? autoGuessed : false;
  });

  // what to do, in the order it is done: find address, then place each dot
  const dot = (c) => h('i', { class: 'mk-dot', style: { '--hc': c }, 'aria-hidden': 'true' });
  const todo = isOH
    ? [[null, 'Slide to the frame where you are set up over the ball.'],
      ['#ffffff', 'Drag the two white dots to the heel and toe ends of the putter face.'],
      ['#f2a600', 'Drag the orange dot to the centre of the ball.'],
      ['#9887ef', 'Drag the purple dot to any point on your target line: the hole, or an alignment stick.']]
    : [[null, 'Slide to the frame where you are set up over the ball.'],
      ['#ffffff', 'Drag the white dot to the top of the grip.'],
      ['#f2a600', state.kind === 'swing' ? 'Drag the orange dot to the middle of the clubhead.' : 'Drag the orange dot to the centre of the putter head.']];
  const todoTop = [[null, 'Slide to the top of your backswing, where the club stops before it comes down.'],
    ['#ffffff', 'Tap the top of the grip.'],
    ['#f2a600', 'Tap the middle of the clubhead. If it is hidden, tap as far along the shaft as you can see.']];
  const todoList = h('ol', { class: 'mark-todo' });
  const drawTodo = () => todoList.replaceChildren(...(at === 'top' ? todoTop : todo).map(([c, t], i) => h('li', {}, c ? dot(c) : h('span', { class: 'mk-n' }, String(i + 1)), h('span', {}, t))));
  const autoNote = seed.auto ? h('p', { class: 'note' }, state.kind === 'swing' ? 'The dots are where we found the club. Move one only if it is off.' : 'We placed the dots for you. Check both ends before you go on.') : null;
  // address, or the top: a switch above the steps
  const atAddr = h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => setAt('address') }, 'Address');
  const atTop = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => setAt('top') }, 'Top of swing');
  const atSeg = canTop ? h('div', { class: 'seg mark-at', role: 'group', 'aria-label': 'Which club position to mark' }, atAddr, atTop) : null;
  const clearTop = h('button', { class: 'btn ghost sm', type: 'button', hidden: true, onclick: () => { seed.top = null; setAt('address'); } }, 'Remove the top mark');
  const topNote = canTop ? h('p', { class: 'note mark-top-note' }) : null;
  function syncAt() {
    if (!canTop) return;
    atAddr.setAttribute('aria-pressed', String(at === 'address'));
    atTop.setAttribute('aria-pressed', String(at === 'top'));
    atTop.textContent = topDone() ? 'Top of swing ✓' : 'Top of swing';
    clearTop.hidden = !(seed.top && (seed.top.grip || seed.top.head));
    topNote.textContent = at === 'top'
      ? (topDone() ? 'Marked. The tracking holds the club to this line at the top.' : 'Optional. Marking the club at the top makes the tracking there much better, down the line most of all.')
      : (topDone() ? 'The club is marked at the top too.' : 'Optional: also mark the club at the top of the swing for better tracking there.');
    if (autoNote) autoNote.hidden = at === 'top';
  }
  async function setAt(which) {
    at = which;
    if (at === 'top' && !seed.top) {
      // start at the top the scan found: the hands' highest point before the downswing
      const f = Number.isFinite(vs.scan?.top) ? vs.scan.top : Math.min(vs.src.frameCount - 1, vs.addressFrame + Math.round(0.9 * vs.src.fileFps * (vs.timeScale ? 1 / vs.timeScale : 1)));
      seed.top = { frame: f, grip: null, head: null };
    }
    range.value = String(target().frame);
    scrubL.textContent = at === 'top' ? 'Top' : 'Address';
    range.setAttribute('aria-label', at === 'top' ? 'Top of swing frame' : 'Address frame');
    setLabel(); drawTodo(); syncAt();
    range.dispatchEvent(new Event('input'));
  }
  drawTodo();
  const head = h('header', { class: 'mark-hd' },
    h('span', { class: 'eyebrow' }, stepLine),
    h('h1', {}, state.kind === 'swing' ? 'Put ' : 'Mark ', h('em', {}, isOH ? 'the putter and the line' : state.kind === 'swing' ? 'the club right' : 'the putter')),
    atSeg, todoList, autoNote, topNote, canTop ? clearTop : null);
  syncAt();
  const next = h('button', { class: 'btn primary large', onclick: () => { vs.seed = seed; if (idx + 1 < views.length) go('mark', idx + 1); else go('process'); } }, idx + 1 < views.length ? `Next: ${VIEW_NAMES[views[idx + 1]].toLowerCase()}` : state.kind === 'swing' ? 'Analyse again' : 'Analyse');
  const back = idx > 0 ? h('button', { class: 'btn', onclick: () => go('mark', idx - 1) }, 'Back') : h('button', { class: 'btn', onclick: () => leave() }, 'Back');
  const speedNow = () => (timeSel.value === 'auto' ? vs.timeReason : timeSel.selectedOptions[0]?.textContent || '');
  const speedSum = h('span', { class: 'note' });
  const drawSpeed = () => { const t = speedNow() || ''; speedSum.textContent = t.charAt(0).toUpperCase() + t.slice(1); };
  timeSel.addEventListener('change', drawSpeed);
  drawSpeed();
  const details = h('details', { class: 'disclose mark-more' },
    h('summary', {}, 'Clip speed and details'),
    h('div', { class: 'stack', style: { marginTop: '12px' } },
      h('div', { class: 'field' }, h('label', { for: 'ts' }, 'Recorded at'), timeSel, speedSum),
      h('p', { class: 'note' }, `File: ${Math.round(vs.src.fileFps)} fps, ${vs.src.width}×${vs.src.height}, ${vs.src.frameCount} frames. Motion found in frames ${win.start}–${win.end}.`)));
  // the wrong button on Home would score a full swing as a stroke: say so before the work, and take the clip along
  const mixUp = state.kind === 'putt' && !isOH && looksLikeSwing(vs.scan)
    ? h('div', { class: 'mix-up', role: 'status' }, h('p', {}, h('b', {}, 'This looks like a full swing. '), 'A putting lesson would score it wrong.'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { play('tap'); disposeViews(); state.kind = 'swing'; delete state.files.oh; state.launch = {}; go('process'); } }, 'Analyse as a swing'))
    : null;
  if (mixUp) { next.classList.remove('primary', 'large'); if (idx + 1 === views.length) next.textContent = 'Analyse as a putt'; }
  if (mixUp) main.append(mixUp);
  main.append(h('div', { class: 'prep mark' },
    head,
    h('div', { class: 'mark-stage' }, stage, h('div', { class: 'scrub' }, scrubL, prevF, range, nextF, fLabel)),
    h('div', { class: 'row mark-go' }, back, next),
    details));
  fit();
  await drawFrame(vs.addressFrame);
}

// ---------------------------------------------------------------------------------------------

/** No lesson can come from this clip: say why in its place, and take the golfer on (trouble.js). */
function showTrouble(main, e, v, again) {
  const gone = screenDispose;
  const t = troublePage(e, {
    kind: state.kind, view: v, viewName: VIEW_NAMES[v], file: state.files[v], free: !W().freeLessonUsed && !isPro(), again,
    choose: () => { play('tap'); delete state.files[v]; const vs = state.views[v]; if (vs) { try { vs.src.dispose(); } catch { /* ignore */ } delete state.views[v]; } go('import'); },
    film: () => { play('tap'); go('record'); },
  });
  screenDispose = () => { gone?.(); t.dispose(); };
  main.className = 'page trouble-page';
  clear(main).append(t.el);
  window.scrollTo(0, 0);
  t.el.querySelector('h1').focus({ preventScroll: true });
}

/** Measuring the swing (waiting.js), and on to its score. */
function processScreen(r) {
  const views = VIEW_ORDER(state.kind).filter((v) => state.files[v]), from = growFrom; growFrom = null;
  const w = waitingScreen({
    state, views, who, from, read: readClip, leave: () => move('out', leave),
    done() { if (state.redo) { state.redo = null; go('workspace'); } else { state.waitedIn = w.el.firstChild.getBoundingClientRect(); go('reveal'); } }, // (a swing measured again keeps the score it was opened with)
    trouble(e, v) { const main = h('main', {}); clear(r).append(topBar(null, null, { bare: true, back: { name: 'Back', label: 'Back to the videos', go: () => move('out', leave) } }), main); r.dataset.screen = document.documentElement.dataset.screen = 'trouble'; barsOver(false); showTrouble(main, e, v, () => go('process')); },
  });
  screenDispose = w.dispose; r.append(w.el); w.run();
}
/** The tile a swing was chosen in, for the picture that grows out of it */
let growFrom = null;

export function boot() {
  followTextSize(); startGliding();
  const q = location.search;
  if (/[?&]debug\b/.test(q)) { window.__tl = state; window.__tlgo = go; window.__tlw = W; } // test hooks for the e2e scripts
  const route = () => {
    const hsh = location.hash.replace('#', '');
    if (hsh === 'terms' || hsh === 'privacy') go(hsh);
    else if (!root().dataset.screen) go('home');
    else if (root().dataset.screen === 'terms' || root().dataset.screen === 'privacy') go('home');
  };
  window.addEventListener('hashchange', route);
  // the opening screen on every launch, then the intro the first time, else home
  const legal = /^#(terms|privacy)$/.test(location.hash);
  const first = () => { if (!legal && (/[?&]intro\b/.test(q) || !introSeen())) runIntro(); else route(); };
  if (legal || /[?&]nosplash\b/.test(q)) first();
  else splash(document.body, { onDone: first });
  // keep the bar's level, streak and plan current after purchases and rewards
  onWallet(() => {
    const el = document.querySelector('.bar-me'); if (el) el.replaceWith(barMe());
    const hd = root().dataset.screen === 'home' && document.querySelector('.home-hd');
    if (hd) hd.replaceWith(homeHeader({ name: state.name, openMe, go }));
  });
  connectCloud();
  startStore();
}
export { state };
