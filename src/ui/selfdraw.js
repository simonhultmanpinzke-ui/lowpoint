// Self analysis: the golfer's own video on a full screen, with everything to look closely at a swing. A film strip with the positions on it,
// a wheel that goes frame by frame, a bag of drawing tools, the body and the club laid over the picture, a second swing beside, across or
// through the first one and in step with it, and a way to take it along: a picture, a sheet of positions or a film with one's own voice.
// The app judges nothing here; the golfer reads the swing. The parts live in src/ui/self/; this file puts them on the screen and keeps them in time.
import { h, s } from './dom.js';
import { openSheet } from './sheet.js';
import { play, haptic } from './sound.js';
import { rolling, notch, holdButton } from './feel.js';
import { inStep } from '../engine/instep.js';
import { asFile, keepSketch, openSketch, keepBody, openBody, saveRecording } from '../store/library.js';
import { openPast } from './past.js';
import { sampleSwing } from './sample.js';
import { makePane } from './self/pane.js';
import { createStrip } from './self/strip.js';
import { createWheel } from './self/wheel.js';
import { createTray, createInkBar, createLevel, TOOLS, WIDTHS, hintOf } from './self/tray.js';
import { createBody, between, placeName } from './self/body.js';
import { fromAnalysis } from './self/known.js';
import { clipTiles } from './self/clips.js';
import { createPanels, svg, tile, row, choice } from './self/panel.js';
import { fig, P_, man, dots } from './self/man.js';
import { guidesFor } from './self/guides.js';
import { lightOf } from './self/light.js';
import { compose, cropOf, sizeFor, sheetOf, filmStage, videoType } from './self/take.js';
import { handOver, onPage } from '../util/handover.js';

const SPEEDS = [[1, '1×'], [0.5, '½×'], [0.25, '¼×'], [0.125, '⅛×']], SHORT = { P1: 'Address', P4: 'Top', P7: 'Impact', P10: 'Finish' }, BUTTER = '#F3EBB2', EMBER = '#FF6A35';
const TIPS = ['Slide a finger over the picture to move through the swing', 'Rest a finger on the picture to see it slowly', 'Tap twice to look closer, two fingers to move it'];
const nameFlag = (f) => ({ ...f, name: f.name || SHORT[f.id] || f.id, long: f.long || placeName(f.id), color: f.mine ? EMBER : BUTTER });
const plain = (q) => ({ ...q, pts: q.pts.map((p) => p.slice()) });

export function drawScreen({ go, clip = null, blob = null, title = null, from = null }) {
  const main = h('main', { class: 'selfdraw', 'aria-label': 'Self analysis' }); let now = null;
  const leave = () => go(from || 'home');
  const show = (make) => { now?.dispose(); main.replaceChildren(); now = make(); main.append(...now.els); now.shown?.(); };
  const open = (c, back) => show(() => studio(main, c, { leave: back || leave, back: !!back, go }));
  const choose = () => show(() => chooser({ leave, go, open: (c) => open(c, choose) }));
  if (clip?.blob) open(clip, from === 'self' ? choose : null); else if (blob) open({ id: null, name: title || 'Your video', view: null, blob, fresh: true }, null); else choose();
  document.documentElement.dataset.sd = '1';
  return { els: [main], dispose: () => { now?.dispose(); delete document.documentElement.dataset.sd; } };
}

// ---------------------------------------------------------------------------------------------- which video
function chooser({ leave, go, open }) {
  const tiles = clipTiles({ onPick: open, onFilm: () => go('record') });
  return {
    els: [h('header', { class: 'sf-pick-top' }, h('button', { type: 'button', class: 'sf-b', 'aria-label': 'Close', onclick: () => { haptic('light'); leave(); } }, svg('M6 6l12 12M18 6L6 18'))),
      h('div', { class: 'sf-pick' }, h('h1', {}, 'Look at it ', h('em', {}, 'yourself')), h('p', {}, 'Draw, measure, slow it down, put two swings together.'), tiles.el)],
    dispose: tiles.dispose,
  };
}

// ---------------------------------------------------------------------------------------------- the studio
function studio(main, first, { leave, back, go }) {
  let tool = null, here = false, wi = 1, gone = false, raf = 0, speed = 0, playing = false, slow = false, active = null, how = 'beside', wipe = 0.5, blend = 0.5, linked = true, link = null, film = null, making = false;
  const ink = Object.fromEntries(TOOLS.map((t) => [t[0], t[2]])), L = { body: false, head: false, hands: false, spine: false, club: false, grid: false, marks: true }, panes = [], finger = { x: 0, y: 0, a: 0, on: false };

  // ---------- a word over the picture
  const cue = h('p', { class: 'sf-cue', role: 'status' }); let cueT = 0;
  const say = (t, ms = 2600) => { clearTimeout(cueT); if (!t) { cue.classList.remove('on'); return; } cue.textContent = t; cue.classList.add('on'); if (ms) cueT = setTimeout(() => cue.classList.remove('on'), ms); };

  // ---------- the stage
  const stage = h('div', { class: 'sf-stage' }), split = h('div', { class: 'sf-split', role: 'slider', tabindex: '0', 'aria-label': 'Where one swing ends and the other begins', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', {}, svg('M9 8l-4 4 4 4M15 8l4 4-4 4')));
  const chain = h('button', { type: 'button', class: 'sf-chain', 'aria-pressed': 'true', hidden: true, onclick: () => setLinked(!linked) }, svg(['M10.500 13.500a4 4 0 0 0 5.700 0l2.600-2.600a4 4 0 0 0-5.700-5.700l-1.200 1.200', 'M13.500 10.500a4 4 0 0 0-5.700 0l-2.600 2.600a4 4 0 0 0 5.700 5.700l1.200-1.200']));
  const blendIn = h('input', { type: 'range', min: 0, max: 100, value: 50, class: 'sf-blend', 'aria-label': 'How much of each swing shows', oninput: () => { blend = blendIn.value / 100; laySheer(); if (blendIn.value === '50') notch('snap', 60); } });
  const flash = h('i', { class: 'sf-white', 'aria-hidden': 'true' }), glyph = h('i', { class: 'sf-glyph', 'aria-hidden': 'true' }), slowTag = h('b', { class: 'sf-slow', 'aria-hidden': 'true' }, '¼× while you hold');
  const topRoom = () => (top.offsetHeight || 56);
  const laySheer = () => { stage.style.setProperty('--wipe', wipe); stage.style.setProperty('--blend', blend); split.setAttribute('aria-valuenow', String(Math.round(wipe * 100))); };

  function addPane(clip, { twin = null } = {}) {
    const P = makePane(asFile(clip.blob, clip.view || 'dtl'), {
      tool: () => tool, ink: () => ink[tool] || BUTTER, width: () => WIDTHS[wi][1], here: () => here, layers: () => (levelling === P ? { ...L, grid: true } : L),
      insets: () => ({ top: topRoom(), bottom: 0, sight: panes.length > 1 && how === 'beside' ? (P.video.videoWidth > P.video.videoHeight ? 0.42 : 0.62) : 0 }),
      onChange: (why) => changed(P, why), onActive: setActive, onSay: say, onTap: () => { toggle(); wink(); }, onHold: (on) => holdSlow(on), onReady: () => ready(P), onError: () => { P.el.classList.add('broken'); say('This video could not be opened here. Try another one.', 0); },
      onScrub: (Q, dx, phase) => scrubBy(Q, dx, phase), onStep: (Q, d) => goFrame(Q, Q.frame() + d),
    });
    P.clip = clip; P.twin = twin; P.part = [0, Infinity]; P.flags = []; P.tag = h('span', { class: 'sf-who' }, h('i', {}), clip.name || 'Your video'); P.el.append(P.tag);
    P.strip = createStrip({
      duration: P.duration, time: P.now, onPart: (a, b, byApp) => { P.part = [a, P.strip.cut && b < P.duration() - 0.001 ? b : Infinity]; P.trimmed = !!byApp && P.strip.cut; if (!byApp) save(P); }, onFlag: (id) => { const f = P.flags.find((q) => q.id === id); if (f) { goTo(P, f.t); say(f.long, 1400); } },
      onFlagMove: (id, t, done) => { const f = P.flags.find((q) => q.id === id); if (!f) return; f.t = t; P.own = true; goTo(P, t); if (done) { P.flags.sort((a, b) => a.t - b.t); setFlags(P, P.flags); play('snap'); haptic('medium'); save(P); } },
      seek: (t, phase) => { if (phase === 'start') { quiet(); setPlaying(false); } if (t != null) goTo(P, t); if (phase === 'end') save(P); },
    });
    strips.append(P.strip.el); panes.push(P); stage.insertBefore(P.el, split); P.strip.load(P.file); return P;
  }

  // ---------- its positions and its body
  function setFlags(P, list, fresh = false) {
    P.flags = list.map(nameFlag); P.strip.flags(P.flags.map((f, i) => ({ ...f, fresh }))); P.marksAt = null; wheel.paint(true); P.dirty = true; relink();
    if (fresh && P === active && list.length) { list.forEach((_, i) => setTimeout(() => { if (!gone) notch('snap', 0); }, 90 + i * 70)); }
  }
  /** the golfer walking up and picking up the tee is left out: the strip's ends come in to the swing by themselves, and the picture goes to address */
  function toSwing(P) {
    if (P.own || P.strip.cut || P.twin || P.sized) return; P.sized = true; const f = Object.fromEntries(P.flags.map((q) => [q.id, q.t])), d = P.duration(); if (f.P1 == null || f.P7 == null || !d) return;
    const m = 0.4 * (f.P7 - f.P1), a = Math.max(0, f.P1 - m), b = Math.min(d, (f.P10 ?? f.P7 + 1.2 * m) + m); if (P === active && !playing && P.now() < 0.05 && !P.shapes.length) P.seek(f.P1);
    if (b - a > 0.72 * d) return; setTimeout(() => { if (gone || P.strip.cut || P.own) return; P.strip.setPart(a / d, b / d, { glide: true, byApp: true }); if (P === active) { play('snap'); haptic('light'); say('Only the swing plays. Pull the ends for more', 3400); } }, 1100);
  }
  /** the lines golfers check a swing against, from how this one stood at address */
  const hasGuides = () => active.shapes.some((q) => q.guide);
  const checkLines = (P) => { const f = P.flags.find((q) => q.id === 'P1'), v = P.video; return P.body?.known.size && f ? guidesFor({ known: P.body.known, club: P.body.club, i: P.frameAt(f.t), view: viewOf(P), w: v.videoWidth, h: v.videoHeight, tilt: P.flip ? -P.tilt : P.tilt }) : null; };
  function putGuides() {
    const P = active; if (hasGuides()) { P.remember(); P.shapes = P.shapes.filter((q) => !q.guide); P.select(null); P.dirty = true; play('erase'); haptic('light'); changed(P, 'shapes'); return; }
    const f = P.flags.find((q) => q.id === 'P1'); if (!P.body?.known.size || !f) { P.wantGuides = true; say(P.lookSay || 'Finding you in the video first…', 0); return; } P.wantGuides = false;
    const L2 = checkLines(P) || []; if (!L2.length) { say('You could not be seen clearly enough at address', 3000); return; }
    setPlaying(false); goTo(P, f.t); L.marks = true; P.remember(); say(L2.some((q) => q.guide === 'shaft') || viewOf(P) === 'fo' ? 'As you stood at address. Drag any of them' : 'As you stood at address. Lay a line on the shaft yourself', 3600); L2.forEach((q, n) => setTimeout(() => { if (gone || !panes.includes(P)) return; P.add(q); notch('snap', 0); }, 260 + n * 150));
  }
  const markAt = (i) => { const P = active; if (!P) return null; if (!P.marksAt) P.marksAt = new Map(P.flags.map((f) => [P.frameAt(f.t), f.color])); return P.marksAt.get(i) || null; };
  async function ready(P) {
    const c = P.clip; if (P.twin) { P.body = P.twin.body; if (P.twin.flags.length) setFlags(P, P.twin.flags.map((f) => ({ ...f }))); } else if (c.id) { const k = await openSketch(c.id); if (gone) return; if (k) { P.shapes = (k.shapes || []).map(plain); P.tilt = k.tilt || 0; if (k.flags) { P.own = true; setFlags(P, k.flags); } if (k.part) P.strip.setPart(...k.part); if (k.t && c.at == null) P.seek(k.t); P.dirty = true; sync(); if (P.shapes.length) say(P.shapes.length === 1 ? 'Your drawing is still here' : `Your ${P.shapes.length} drawings are still here`); } }
    if (c.at != null && !P.twin) P.seek(c.at); wheel.paint(true); if (panes.length === 1) tip(); if (P.twin) { P.twin.kids = [...(P.twin.kids || []), P]; relink(); return; }
    // analysed already: the body, the club and the positions are known. Else the phone looks for them, out of the golfer's way
    try {
      const got = c.sample ? await sampleSwing() : c.kept && c.lessonId ? await openPast(c.lessonId) : null;
      if (got) { const k = fromAnalysis(got.R, c.view); got.close(); if (gone) return; if (k?.known.size) { P.body = { known: k.known, club: k.club, gap: 12, shown: 0, all: true }; if (!P.own) { setFlags(P, k.flags, true); toSwing(P); } P.dirty = true; relink(); return; } }
    } catch (e) { console.warn('the analysis of it could not be read', e); }
    if (gone || !panes.includes(P)) return;
    // looked for once before: what was found then is here
    const old = c.id && await openBody(c.id); if (gone || !panes.includes(P)) return; if (old?.frames?.length) { const known = new Map(), J = old.joints; old.frames.forEach((f, n) => known.set(f, Array.from({ length: 33 }, (_, j) => [J[(n * 33 + j) * 3], J[(n * 33 + j) * 3 + 1], J[(n * 33 + j) * 3 + 2]]))); P.body = { known, club: null, gap: 12, shown: 0, all: true, kept: true }; if (!P.own && old.flags?.length) { setFlags(P, old.flags, true); toSwing(P); } P.dirty = true; relink(); return; }
    P.finder = createBody(P.file, {
      onFound: () => { P.dirty = true; }, onProgress: (u) => { P.look = u < 1 ? u : null; P.strip.scan(P.look); if (u >= 1) { P.body.all = true; storeBody(P); if (panels.open === 'see') panels.el?.querySelector('.sf-look')?.remove(); } },
      onPlaces: (l) => { P.auto = l; if (!P.own && (!P.flags.length || !P.finder.told)) { P.finder.told = true; setFlags(P, l, true); for (const K of P.kids || []) if (!K.own) setFlags(K, l.map((f) => ({ ...f }))); } else if (!P.own) setFlags(P, l); toSwing(P); if (P.wantGuides && P === active) putGuides(); relink(); }, onSay: (t) => { P.lookSay = t; if (anyBody()) say(t); },
    });
    P.body = { known: P.finder.known, club: null, gap: 40, shown: 0 }; setTimeout(() => { if (!gone) P.finder?.run(() => playing || wheel.busy || panes.some((Q) => Q.gesture()) || !!film || making); }, 900);
  }
  const anyBody = () => L.body || L.head || L.hands || L.spine;

  // ---------- two swings in step
  function relink() {
    const [A, B] = panes; if (!B) { link = null; return; } if (link?.hand) return;
    const at = (P) => ({ kind: 'swing', P: Object.fromEntries(P.flags.filter((f) => !f.mine).map((f) => [f.id, { t: f.t }])) }), fwd = A.flags.length > 1 && B.flags.length > 1 ? inStep(at(A), at(B)) : null, was = !!link?.step;
    if (fwd) { const rev = inStep(at(B), at(A)); link = { step: true, at: fwd.at, back: rev.at }; if (!was && linked) { if (!A.twin && !B.twin) say('In step: both reach every position together', 3000); play('snap'); haptic('medium'); follow(A); if (how !== 'beside') lay(); } } else link = { at: (t) => t, back: (t) => t };
    syncChain();
  }
  function setLinked(on) {
    linked = on; haptic('medium'); play(on ? 'snap' : 'drop'); const [A, B] = panes; if (on && B) {
      // locked again after one was moved by itself: they stay the way they stand now
      const a = A.now(), b = B.now(); if (link?.step && Math.abs(link.at(a) - b) < 0.02) { /* as they were */ } else { const d = b - a; link = { hand: true, at: (t) => t + d, back: (t) => t - d }; } say('Locked together from here');
    } else { if (link?.hand) link = null; say('Move each one by itself, then lock them again'); if (!link) { linked = false; relink(); } } syncChain();
  }
  const syncChain = () => { chain.hidden = panes.length < 2; chain.setAttribute('aria-pressed', String(linked)); chain.setAttribute('aria-label', linked ? 'The two swings move together. Tap to move each by itself' : 'Lock the two swings together from here'); };
  const other = (P) => panes.find((Q) => Q !== P);
  function follow(P) { const Q = other(P); if (Q && linked && link) Q.seek(P === panes[0] ? link.at(P.now()) : link.back(P.now())); }

  // ---------- time
  const goTo = (P, t) => { if (playing) setPlaying(false); P.seek(t); follow(P); };
  const goFrame = (P, i) => goTo(P, P.timeOf(i));
  const partOf = (P) => [P.part[0], Math.min(P.part[1], P.duration() || Infinity)];
  const rate = () => (slow ? 0.25 : SPEEDS[speed][0]);
  function setPlaying(on) {
    if (on === playing) return; playing = on; playBtn.classList.toggle('on', on); playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
    for (const P of panes) { if (!on) { P.video.pause(); continue; } const [a, b] = partOf(P); if (P.now() >= b - 0.03 || P.now() < a - 0.03) P.seek(a); P.video.playbackRate = rate(); P.video.play().catch(() => {}); }
    if (on && linked) follow(panes[0]); if (!on) { for (const P of panes) P.dirty = true; if (linked && panes[1]) follow(panes[0]); }
  }
  const toggle = () => { wheel.stop(); haptic('light'); play('tap'); setPlaying(!playing); };
  const wink = () => { glyph.className = `sf-glyph ${playing ? 'play' : 'pause'}`; void glyph.offsetWidth; glyph.classList.add('on'); };
  const quiet = () => wheel.stop();
  let wasPlaying = false; const holdSlow = (on) => { if (on === slow) return; if (on) wasPlaying = playing; slow = on; stage.classList.toggle('slow', on); if (on) setPlaying(true); else { setPlaying(wasPlaying); } for (const P of panes) P.video.playbackRate = rate(); };
  let sc = null; function scrubBy(P, dx, phase) {
    if (phase === 'start') { quiet(); setPlaying(false); sc = { i: P.frame(), last: P.frame() }; stage.classList.add('scrubbing'); return; } if (phase === 'end') { sc = null; stage.classList.remove('scrubbing'); save(P); return; } if (!sc) return;
    // the width of the picture is a second and a half of film, or all of it when it is shorter
    const [a, b] = partOf(P), fps = P.count() / (P.duration() || 1), n = Math.max(24, Math.min(b - a, 1.5) * fps), i = Math.max(0, Math.min(P.count() - 1, Math.round(sc.i + dx * n))); if (i === sc.last) return; sc.last = i; goFrame(P, i); notch(markAt(i) ? 'snap' : 'ratchet', 24);
  }
  function runOn() {
    // the part that plays goes round and round; the second swing keeps step with the first by its speed, and jumps only when it is far off
    const pair = linked && link && panes[1]; for (const P of pair ? [panes[0]] : panes) { const [a, b] = partOf(P); if (P.video.ended || P.now() >= b - 0.012) { P.seek(a); if (P.video.paused) P.video.play().catch(() => {}); if (pair) follow(P); } }
    if (!pair) return; const [A, B] = panes, t = A.now(), u = link.at(t), sl = (link.at(t + 0.04) - u) / 0.04, err = u - B.now(), end = B.duration() - 0.02; if (u <= 0 || u >= end) { if (!B.video.paused) B.video.pause(); if (Math.abs(err) > 0.04) B.seek(u); return; }
    if (Math.abs(err) > 0.3) B.seek(u); B.video.playbackRate = Math.max(0.07, Math.min(8, rate() * sl * (1 + Math.max(-0.6, Math.min(0.6, err * 6))))); if (B.video.paused) B.video.play().catch(() => {});
  }

  // ---------- which one the tools work on
  function setActive(P) { if (active === P) return; if (levelling) setLevel(null); active = P; for (const Q of panes) { Q.el.classList.toggle('is-on', Q === P && panes.length > 1); Q.strip.el.hidden = Q !== P; if (Q !== P && Q.sel) Q.select(null); } wheel.paint(true); sync(); }
  function changed(P, why) { if (why === 'times') { P.marksAt = null; wheel.paint(true); return; } if (why === 'shapes') save(P); if (why === 'sel' || why === 'shapes') sync(); if (why === 'zoom') sync(); }

  // ---------- the bar along the top
  const b = (label, d, act, cls = '') => h('button', { type: 'button', class: `sf-b ${cls}`, 'aria-label': label, onclick: act }, svg(d));
  const closeB = b(back ? 'Back to your swings' : 'Close', back ? 'M14.500 5.500L8 12l6.500 6.500' : 'M6 6l12 12M18 6L6 18', () => { haptic('light'); leave(); });
  const undoB = b('Undo', 'M8.500 7L4.500 11l4 4M5 11h9a5 5 0 0 1 0 10h-2.500', () => { if (active.undo()) { play('tick'); haptic('select'); } }), redoB = b('Redo', 'M15.500 7l4 4-4 4M19 11h-9a5 5 0 0 0 0 10h2.500', () => { if (active.redo()) { play('tick'); haptic('select'); } });
  const seeB = b('What to show on the picture', ['M12 4.200a2 2 0 1 0 0 4 2 2 0 0 0 0-4', 'M5 11.200h14M12 11.200v4M8.500 20.500l3.500-5.300 3.500 5.300'], () => panels.toggle('see', seeB, seePanel)), vsB = b('Compare with another swing', ['M4.500 6h6.500v12H4.500z', 'M13 6h6.500v12H13z'], () => (panes.length > 1 ? panels.toggle('vs', vsB, vsPanel) : pickSecond())), outB = b('Take it with you', 'M12 15.500V4M7.800 7.800L12 3.600l4.200 4.200M5.500 12.500v5.300A2.200 2.200 0 0 0 7.700 20h8.600a2.200 2.200 0 0 0 2.200-2.200v-5.300', () => panels.toggle('out', outB, outPanel));
  for (const x of [seeB, vsB, outB]) x.setAttribute('aria-expanded', 'false');
  const top = h('header', { class: 'sf-top' }, closeB, h('span', { class: 'sf-gap' }), undoB, redoB, h('span', { class: 'sf-gap' }), seeB, vsB, outB);
  const fitB = h('button', { type: 'button', class: 'sf-fit num', 'aria-label': 'Show the whole picture', onclick: () => { haptic('light'); play('tap'); active.zoomTo(1); setTimeout(sync, 420); } }, '1×');

  // ---------- which position this is, and the way to the one before and the one after
  const hop = (d) => { const P = active, i = P.frame(), L = d > 0 ? P.flags.find((f) => P.frameAt(f.t) > i) : P.flags.findLast((f) => P.frameAt(f.t) < i); quiet(); if (!L) { posEl.classList.remove('no'); void posEl.offsetWidth; posEl.classList.add('no'); haptic('warning'); return; } goTo(P, L.t); play('snap'); haptic('light'); };
  const posT = h('b', { class: 'num' }), prevB = h('button', { type: 'button', 'aria-label': 'The position before', onclick: () => hop(-1) }, svg('M14 6.500L8.500 12l5.500 5.500')), nextB = h('button', { type: 'button', 'aria-label': 'The next position', onclick: () => hop(1) }, svg('M10 6.500l5.500 5.500-5.500 5.500')), posEl = h('div', { class: 'sf-pos', role: 'group', 'aria-label': 'Position' }, prevB, posT, nextB);
  let posWas = ''; function syncPos(f) { const t = f ? f.name : `${active.now().toFixed(2)} s`; if (t === posWas) return; const step = !!f; posWas = t; if (step) posT.replaceChildren(h('span', { class: 'in' }, t)); else if (posT.firstChild?.nodeType === 3) posT.firstChild.data = t; else posT.replaceChildren(t); posT.classList.toggle('at', step); posEl.classList.toggle('bare', !active.flags.length); }

  // ---------- the deck: the strip, the wheel, the bag
  const strips = h('div', { class: 'sf-strips' }), flagB = h('button', { type: 'button', class: 'sf-flagb', onclick: () => markHere() }, svg('M7 20.500V4.500M7 5.200h9.800l-2.300 3.400 2.300 3.400H7'));
  const wheel = createWheel({ count: () => active?.count() || 0, at: () => active?.frame() || 0, to: (i) => goFrame(active, i), start: () => setPlaying(false), end: () => { if (active) save(active); }, mark: markAt });
  const playBtn = h('button', { type: 'button', class: 'sf-play', 'aria-label': 'Play', onclick: toggle }, h('span', { class: 'sf-pp', 'aria-hidden': 'true' }, h('i'), h('i')));
  const speedT = h('span', {}, SPEEDS[0][1]), speedB = h('button', { type: 'button', class: 'sf-speed num', 'aria-label': 'Speed: normal', onclick: () => { speed = (speed + 1) % SPEEDS.length; haptic('select'); play('tick'); speedB.setAttribute('aria-label', `Speed: ${['normal', 'half', 'a quarter', 'an eighth'][speed]}`); speedB.style.setProperty('--turn', speed); const n = h('span', { class: 'in' }, SPEEDS[speed][1]); speedB.replaceChildren(n); for (const P of panes) P.video.playbackRate = rate(); } }, speedT);
  const tray = createTray({ onPick: (id) => setTool(id) }), inkbar = createInkBar({
    onInk: (c) => { const q = picked(); if (q) { active.remember(); q.color = c; active.dirty = true; save(active); ink[q.tool] = c; tray.ink(q.tool, c); } else if (tool) { ink[tool] = c; tray.ink(tool, c); } sync(); },
    onWidth: () => { const q = picked(), at = q ? WIDTHS.findIndex((w) => w[1] === q.w) : wi; wi = (at + 1) % WIDTHS.length; if (q) { active.remember(); q.w = WIDTHS[wi][1]; active.dirty = true; save(active); } sync(); },
    onHere: () => { const q = picked(); if (q) { active.remember(); if (q.at == null) q.at = active.now(); else delete q.at; active.dirty = true; save(active); here = q.at != null; } else here = !here; say(here ? 'Shows only around this moment' : 'Shows all the way through', 1800); sync(); },
    onCopy: () => { const q = picked(); if (!q) return; active.remember(); const c = plain(q); c.pts = c.pts.map((p) => [p[0] + 0.05, p[1] + 0.03]); active.add(c); active.select(c); },
    onDelete: () => { const q = picked(); if (!q) return; active.remember(); active.shapes = active.shapes.filter((x) => x !== q); active.select(null); active.dirty = true; changed(active, 'shapes'); },
  });
  const deck = h('footer', { class: 'sf-deck' }, h('div', { class: 'sf-line' }, strips, flagB), h('div', { class: 'sf-drive' }, playBtn, wheel.el, speedB), tray.el);
  const picked = () => (active?.sel && active.shapes.includes(active.sel) ? active.sel : null);
  // a phone that stood crooked: the picture is turned until the ground lies level, a grid over it
  let levelling = null, stood = 0; const level = createLevel({ onTurn: (v) => { const P = levelling; if (!P) return; P.tilt = v; P.fit(); }, onDone: () => setLevel(null) });
  function setLevel(P) {
    if (P === levelling) return; const was = levelling; levelling = null; if (was) { was.dirty = true; save(was); if (how !== 'beside') lay(); const anew = was.tilt !== stood && was === active && hasGuides(); say(anew ? 'Straight. The check lines are set anew' : was.tilt ? 'Straight. Your drawings turned with it' : ''); if (anew) { was.remember(); was.shapes = was.shapes.filter((q) => !q.guide); const L2 = checkLines(was); if (L2) was.shapes.push(...L2.map((q) => ({ ...q, pts: q.pts.map((x) => x.slice()) }))); changed(was, 'shapes'); } }
    if (P) { setTool(null); setPlaying(false); levelling = P; stood = P.tilt; P.zoomTo(1); P.dirty = true; say('Turn it until the ground lies level', 0); } level.set(P ? P.tilt : null); stage.classList.toggle('levelling', !!P); sync();
  }
  function setTool(id) { if (id && levelling) setLevel(null); tool = id; panels.close(); for (const P of panes) if (P.sel) P.select(null); stage.classList.toggle('drawing', !!id); if (id && !L.marks) { L.marks = true; for (const P of panes) P.dirty = true; } if (id) say(hintOf(id)); else say(''); sync(); }
  function sync() {
    const P = active; if (!P) return; undoB.disabled = !P.back.length; redoB.disabled = !P.ahead.length; const q = picked();
    inkbar.set(q ? { colour: q.color, width: q.w, here: q.at != null, picked: true } : tool ? { colour: ink[tool], width: WIDTHS[wi][1], here, picked: false } : null); stage.classList.toggle('inked', !!(q || tool));
    const z = P.z, on = !P.laid && Math.abs(z - 1) > 0.02; fitB.classList.toggle('on', on); fitB.inert = !on; if (on) fitB.textContent = `${z.toFixed(1)}×`;
  }
  // a flag of the golfer's own on this frame, or the one that stands here taken away
  const flagHere = () => active.flags.find((f) => active.frameAt(f.t) === active.frame());
  function markHere() {
    const P = active, f = flagHere(); haptic('medium'); P.own = true; if (f) { play('erase'); setFlags(P, P.flags.filter((q) => q !== f)); say(`${f.long} taken off`, 1400); } else { play('snap'); let n = 1; while (P.flags.some((q) => q.id === `M${n}`)) n++; const t = P.timeOf(P.frame()); setFlags(P, [...P.flags, { id: `M${n}`, t, name: String(n), long: `Your mark ${n}`, mine: true }].sort((a, b) => a.t - b.t)); say('Marked. Drag a flag to put it right', 2200); } save(P);
  }

  // ---------- the panels
  const panels = createPanels(main, { on: (n) => main.classList.toggle('paneled', !!n) });
  const layer = (k) => (v) => { L[k] = v; for (const P of panes) { P.dirty = true; if (P.body && k === 'body' && v) P.body.shown = performance.now(); } if (v && k !== 'grid' && k !== 'marks' && k !== 'club' && active.body && !active.body.known.size) say(active.lookSay || 'Finding you in the video…', 0); };
  const tempo = () => { const f = Object.fromEntries(active.flags.map((q) => [q.id, q.t])); if (f.P1 == null || f.P4 == null || f.P7 == null || !(f.P7 > f.P4 && f.P4 > f.P1)) return null; const up = f.P4 - f.P1, dn = f.P7 - f.P4; return { up, dn, x: up / dn }; };
  function seePanel(close) {
    const club = panes.some((P) => P.body?.club?.size), t = tempo(), look = active.look != null, roll = t && rolling('0.0', { cls: 'num' }); if (t) setTimeout(() => roll.set(t.x.toFixed(1)), 160);
    return [
      h('div', { class: 'sf-opts' },
        tile('Body', fig(man(1), dots()), L.body, layer('body')),
        tile('Head', fig(man(), s('circle', { class: 'hot', cx: 23.500, cy: 9.500, r: 7 })), L.head, layer('head')),
        tile('Spine', fig(man(), P_('M17.500 25.500L27 5', { class: 'hot v' })), L.spine, layer('spine')),
        tile('Hands', fig(man(), P_('M26.500 24C38 22 39 10 31 5', { class: 'hot b' })), L.hands, layer('hands')),
        club ? tile('Clubhead', fig(man(), P_('M31 38C46 24 38 3 18 4', { class: 'hot' })), L.club, layer('club')) : null,
        tile('Grid', fig(P_('M15 6v32M29 6v32M6 15h32M6 29h32')), L.grid, layer('grid')),
        tile('Mirror', fig(P_('M22 5v34', { 'stroke-dasharray': '3 4' }), P_('M17 12L6 34h11zM27 12l11 22H27z')), active.flip, (v) => { active.flip = v; active.tilt = -active.tilt || 0; active.dirty = true; }),
        tile('Drawings', fig(P_('M9 35l3-10L30 7l7 7-18 18z'), P_('M26 11l7 7')), L.marks, layer('marks'))),
      row(hasGuides() ? 'Take the check lines off' : 'Put the check lines on', hasGuides() ? null : 'Plane, hips and head, from how you stood', 'M5 20L19 6M9 4v16M16.500 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5', () => { close(); putGuides(); }),
      row('Straighten the picture', active.tilt ? `Turned ${Math.abs(active.tilt).toFixed(1)}°` : 'For a phone that stood crooked', 'M3.500 15.500l17-4.500M6 19.500h12M9.500 6.500a3 3 0 0 0 5-1', () => { close(); setLevel(active); }),
      look ? h('p', { class: 'sf-look' }, h('i', {}), 'Still looking at the frames in between') : null,
      t ? h('div', { class: 'sf-tempo' }, h('span', {}, h('small', {}, 'Tempo'), h('b', {}, roll.el, h('i', {}, ' : 1'))), h('div', { class: 'sf-tempo-bar', style: { '--x': t.up / (t.up + t.dn) } }, h('i', {}, `${t.up.toFixed(2)} s back`), h('i', {}, `${t.dn.toFixed(2)} s down`))) : null,
      active.shapes.length ? holdButton(['Rub out the drawing', 'Rub out both drawings'][active.shapes.length - 1] || `Rub out all ${active.shapes.length} drawings`, () => { active.remember(); active.shapes = []; active.select(null); active.dirty = true; changed(active, 'shapes'); close(); say('Rubbed out. Undo brings them back'); }, { cls: 'sf-hold', hint: 'Keep holding' }) : null,
    ].filter(Boolean);
  }
  function vsPanel(close) {
    return [
      choice([['beside', 'Beside'], ['wipe', 'Curtain'], ['blend', 'See-through']], how, setHow, 'How the two are shown'),
      row('Swap sides', null, 'M7 7h12l-3.500-3.500M17 17H5l3.500 3.500', () => { panes.reverse(); stage.insertBefore(panes[0].el, stage.firstChild); if (link?.hand) { const { at, back } = link; link = { hand: true, at: back, back: at }; } else { link = null; relink(); } if (how !== 'beside') lay(); for (const P of panes) P.fit(); }),
      row('Another second swing', null, 'M4 7.500h11M4 12h7M4 16.500h7M15.500 12v7M12 15.500h7', () => { close(); pickSecond(true); }),
      row('Close the second swing', null, 'M6 6l12 12M18 6L6 18', () => { close(); dropSecond(); }),
    ];
  }
  function outPanel(close) {
    const pos = active.flags.length, can = active.body?.known.size && ['P4', 'P7'].every((id) => active.flags.some((q) => q.id === id)); return [
      row('Picture', 'This frame with your drawings', 'M4.500 8h3l1.500-2.200h6L16.500 8h3v10.500h-15zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6', () => { close(); picture(); }),
      pos > 1 ? row('Positions side by side', 'Your swing on one sheet', 'M4 5h4.500v14H4zM9.800 5h4.500v14H9.800zM15.500 5H20v14h-4.500z', () => { close(); positions(); }) : null,
      can ? row('Your swing in light', active.body.club?.size ? 'The whole way of the club in one picture' : 'The whole way of your hands in one picture', 'M12 21L4 9M12 21L8 5.500M12 21l1-17M12 21l6-14.500M12 21l8.500-9', () => { close(); onePicture(); }) : null,
      videoType() ? row('Film with your voice', onPage() ? 'In the app. This preview has no microphone' : 'Play, draw and talk. All of it is filmed', 'M12 14.500a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3M6.500 11.500a5.500 5.500 0 0 0 11 0M12 17v3.500', () => { close(); startFilm(true); }, { disabled: onPage() }) : null,
      videoType() ? row('Film without sound', null, 'M4.500 8.500A2.500 2.500 0 0 1 7 6h5.500A2.500 2.500 0 0 1 15 8.500v7a2.500 2.500 0 0 1-2.500 2.500H7a2.500 2.500 0 0 1-2.500-2.500zM15 11l4.500-3v8L15 13', () => { close(); startFilm(false); }) : null,
    ].filter(Boolean);
  }

  // ---------- a second swing
  function pickSecond(swap = false) {
    setPlaying(false); const sh = openSheet({ title: 'Compare with', wide: true }); sh.el.classList.add('sf-sheet'); const take = (c, o) => { sh.close(); if (swap) dropSecond(true); second(c, o); };
    const tiles = clipTiles({ onPick: (c) => take(c), same: { label: 'This swing again', act: () => take({ ...panes[0].clip, name: 'The same swing' }, { twin: panes[0] }) } }); sh.body.append(tiles.el); sh.done.then(() => tiles.dispose());
  }
  function second(clip, o = {}) {
    link = null; linked = true; const P = addPane(clip, o); stage.classList.add('two'); vsB.setAttribute('aria-pressed', 'true'); setHow(how, true); setActive(P); for (const Q of panes) { Q.unlay(); Q.fit(); } syncChain(); if (o.twin) { say('Move each one by itself, then lock them together', 3600); linked = false; syncChain(); } else say('Lining them up…', 0); play('unlock'); setTimeout(() => { if (cue.textContent === 'Lining them up…') say('Both run together. Mark a position to line them up exactly', 3600); }, 9000);
  }
  function dropSecond(quietly = false) {
    const P = panes.find((Q) => Q.twin) || panes[1]; if (!P) return; store(P); if (!quietly) play('drop'); panes.splice(panes.indexOf(P), 1); setActive(panes[0]); P.finder?.stop(); P.strip.dispose(); P.strip.el.remove(); P.dispose(); link = null; stage.classList.remove('two'); stage.dataset.how = 'beside'; panes[0].el.classList.remove('is-on'); panes[0].unlay(); panes[0].fit(); vsB.setAttribute('aria-pressed', 'false'); syncChain(); sync();
  }
  function setHow(v, first = false) { how = v; stage.dataset.how = v; laySheer(); requestAnimationFrame(() => { for (const P of panes) { P.unlay(); P.fit(); } if (v !== 'beside') { if (!lay() && !first) say('Two fingers move the front swing over the other', 3200); } sync(); }); }
  /** one golfer exactly over the other: ankles on ankles, shoulders on shoulders, as they stood at address */
  function lay() {
    const [A, B] = panes; if (!B || how === 'beside') return false; const at = (P) => { const K = P.body?.known; if (!K?.size) return null; const f = P.flags.find((q) => q.id === 'P1'), q = between(K, f ? P.frameAt(f.t) : Math.min(...K.keys()), 60); return q && [[(q[27][0] + q[28][0]) / 2, (q[27][1] + q[28][1]) / 2], [(q[11][0] + q[12][0]) / 2, (q[11][1] + q[12][1]) / 2]]; }, a = at(A), z = at(B); if (!a || !z) return false;
    const foot = A.px(a[0]), sh = A.px(a[1]), up = Math.hypot(sh[0] - foot[0], sh[1] - foot[1]);
    B.layOn(z[0], z[1], foot, [foot[0], foot[1] - up]); return true;
  }
  { let on = null; const move = (e) => { const r = stage.getBoundingClientRect(), was = wipe; wipe = Math.max(0.03, Math.min(0.97, (e.clientX - r.left) / r.width)); if (Math.abs(wipe - 0.5) < 0.012) { if (was !== 0.5) notch('snap', 60); wipe = 0.5; } laySheer(); };
    split.addEventListener('pointerdown', (e) => { e.preventDefault(); on = e.pointerId; split.setPointerCapture?.(on); split.classList.add('on'); haptic('light'); }); split.addEventListener('pointermove', (e) => { if (on === e.pointerId) move(e); }); for (const ev of ['pointerup', 'pointercancel']) split.addEventListener(ev, () => { on = null; split.classList.remove('on'); }); split.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.04, ArrowRight: 0.04 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); wipe = Math.max(0.03, Math.min(0.97, wipe + d)); laySheer(); } }); }

  // ---------- taking it along
  const sheer = () => (P, n) => (n === 1 && how === 'wipe' ? { from: wipe * stage.clientWidth } : n === 1 && how === 'blend' ? { alpha: blend } : {});
  const blink = () => { flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); play('shutter'); haptic('medium'); };
  function show(blob, name, title, el) { const sh = openSheet({ title, wide: true }); sh.el.classList.add('sf-sheet', 'sf-out'); const url = el.src, share = h('button', { type: 'button', class: 'btn primary', onclick: async () => { haptic('light'); why.hidden = true; try { const r = await handOver(blob, name); if (r) { play('check'); haptic('success'); share.textContent = r === 'shared' ? 'Shared' : 'Saved'; share.classList.add('is-done'); } } catch (e) { why.textContent = e.message; why.hidden = false; haptic('warning'); } } }, onPage() ? 'Save' : 'Share or save'), why = h('p', { class: 'sf-why', role: 'status', hidden: true }); const print = h('div', { class: 'sf-print' }, el); el.addEventListener('load', () => print.classList.toggle('wide', el.naturalWidth > 1.6 * el.naturalHeight)); sh.body.append(print, share, why); sh.done.then(() => URL.revokeObjectURL(url)); }
  const img = (blob) => h('img', { src: URL.createObjectURL(blob), alt: '' });
  async function picture() { setPlaying(false); for (const P of panes) if (P.sel) P.select(null); const cv = document.createElement('canvas'), crop = cropOf(stage, panes); [cv.width, cv.height] = sizeFor(crop, 2000); compose(cv, stage, panes, { sheer: sheer(), crop }); blink(); const out = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.93)); if (out && !gone) setTimeout(() => show(out, 'lowpoint-frame.jpg', 'Your picture', img(out)), 260); else if (!out) say('The picture could not be made here'); }
  /** the picture of a moment, once it is really on the screen: an older wish may still be under way */
  const landed = (P, t) => new Promise((res) => { const v = P.video, x = P.timeOf(P.frameAt(t)), until = performance.now() + 2500, look = () => { if (gone || performance.now() > until || (!v.seeking && P.want == null && Math.abs(v.currentTime - x) < 0.02)) { requestAnimationFrame(() => requestAnimationFrame(res)); return; } if (!v.seeking && P.want == null) P.seek(x); setTimeout(look, 25); }; P.seek(x); setTimeout(look, 25); });
  async function positions() {
    setPlaying(false); const P = active, t0 = P.now(), want = ['P1', 'P3', 'P4', 'P5', 'P7', 'P10'], all = P.flags, list = all.length <= 6 ? all : [...all.filter((f) => f.mine), ...all.filter((f) => want.includes(f.id))].sort((a, b) => a.t - b.t).slice(0, 7); making = true; stage.classList.add('making'); say('Putting your positions together…', 0);
    try { const out = await sheetOf(P, list, { at: (t) => { play('tick'); return landed(P, t); } }); if (gone) return; blink(); say(''); show(out, 'lowpoint-positions.jpg', 'Your positions', img(out)); } catch (e) { console.warn(e); say('The sheet could not be made here'); } finally { making = false; stage.classList.remove('making'); P.seek(t0); }
  }
  async function onePicture() {
    if (making) return; setPlaying(false); const P = active, t0 = P.now(), f = Object.fromEntries(P.flags.map((q) => [q.id, q.t])); making = true; stage.classList.add('making'); say('The shutter stands open…', 0); haptic('light');
    // the swing runs past once while the light is drawn
    try { const end = f.P10 ?? f.P9 ?? f.P7 + 1.6 * (f.P7 - f.P4), start = f.P1 ?? f.P4; for (let n = 0; n <= 9 && !gone; n++) { P.seek(start + ((end - start) * n) / 9); notch('ratchet', 0); await new Promise((r) => setTimeout(r, 90)); } await landed(P, f.P7); if (gone) return; const out = await lightOf(P, { start, top: f.P4, hit: f.P7, end }); if (gone) return; if (!out) { say('Too little of the club could be seen in this video', 3600); return; } blink(); say(''); show(out, 'lowpoint-swing.jpg', 'Your swing, in light', img(out)); } catch (e) { console.warn(e); say('The picture could not be made here'); } finally { making = false; if (!gone) { stage.classList.remove('making'); P.seek(t0); } }
  }
  const recT = rolling('0:00', { cls: 'num' }), recB = h('button', { type: 'button', class: 'sf-rec', 'aria-label': 'Stop filming', onclick: () => stopFilm() }, h('i', { class: 'sf-rec-dot' }), recT.el, h('i', { class: 'sf-rec-lvl', 'aria-hidden': 'true' }), h('b', {}, 'Stop'));
  async function startFilm(voice) {
    if (film) return; const crop = cropOf(stage, panes); try {
      const f = await filmStage({ paint: (cv) => { compose(cv, stage, panes, { sheer: sheer(), crop }); touchOn(cv, crop); }, size: sizeFor(crop, 1280), voice }); if (gone) return f.cancel(); film = { ...f, t0: performance.now(), voice }; main.classList.add('filming'); recT.set('0:00', true); recB.classList.toggle('mute', !voice); play('pick'); haptic('medium'); say(voice ? 'Filming. Play, draw and say what you see' : 'Filming. Play, draw and point with your finger');
    } catch (e) { say(e.message || 'Filming could not start', 4200); haptic('warning'); }
  }
  async function stopFilm() { const f = film; if (!f) return; film = null; main.classList.remove('filming'); setPlaying(false); play('drop'); haptic('medium'); const out = await f.stop(); if (gone || !out.size) return; const v = h('video', { src: URL.createObjectURL(out), playsinline: true, controls: true, preload: 'auto', loop: true }); show(out, `lowpoint-film.${/mp4/.test(out.type) ? 'mp4' : 'webm'}`, 'Your film', v); }
  // in a film, the finger is seen as a soft light on the picture
  const touchOn = (cv, crop) => { finger.a += ((finger.on ? 1 : 0) - finger.a) * 0.25; if (finger.a < 0.02) return; const k = cv.width / crop.w, g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, -crop.x * k, -crop.y * k); g.globalAlpha = finger.a; g.beginPath(); g.arc(finger.x * k, finger.y * k, 20 * k, 0, Math.PI * 2); g.fillStyle = 'rgba(248, 244, 234, 0.35)'; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = 'rgba(248, 244, 234, 0.9)'; g.stroke(); g.globalAlpha = 1; };
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage.addEventListener(ev, (e) => { const r = stage.getBoundingClientRect(); finger.x = e.clientX - r.left; finger.y = e.clientY - r.top; finger.on = ev === 'pointerdown' ? true : ev === 'pointermove' ? finger.on : false; }, true);
  stage.addEventListener('pointerdown', () => { panels.close(); if (cueT || tool) say(''); }, true); deck.addEventListener('pointerdown', () => panels.close(), true);

  // ---------- kept with the clip
  const save = (P) => { if (P.twin) return; clearTimeout(P.saving); P.saving = setTimeout(() => store(P), 800); };
  async function store(P) {
    clearTimeout(P.saving); const c = P.clip; if (P.twin || c.sample || !P.video.videoWidth) return; const cut = P.strip.cut && !P.trimmed, any = P.shapes.length || P.own || cut || P.tilt; if (!any && !P.kept) return;
    const d = { shapes: P.shapes.map(plain), tilt: P.tilt || 0, flags: P.own ? P.flags.map(({ id, t, name, long, mine }) => ({ id, t, name, long, mine })) : null, part: cut ? P.part.map((t, i) => Math.max(0, Math.min(1, t === Infinity ? 1 : t / P.duration()))) : null, t: P.now(), thumb: P.shapes.length ? P.thumb() : null };
    if (!c.id) { if (c.saving) return; c.saving = true; try { c.id = await saveRecording(c.blob, { view: viewOf(P), at: new Date().toISOString() }); c.lessonId = c.id.slice(0, c.id.lastIndexOf(':')); if (!gone) say('Kept in your library, drawings and all'); } catch { c.saving = false; return; } c.saving = false; } P.kept = true; await keepSketch(c.id, d); storeBody(P);
  }
  function storeBody(P) { const c = P.clip, B = P.body; if (!c.id || c.sample || P.twin || !B?.all || B.kept || !B.known.size) return; B.kept = true; const frames = [...B.known.keys()].sort((a, b) => a - b), joints = new Float32Array(frames.length * 99); frames.forEach((f, n) => B.known.get(f).forEach((q, j) => joints.set([q[0], q[1], q[2] ?? 1], (n * 33 + j) * 3))); keepBody(c.id, { frames, joints, flags: (P.auto || []).map(({ id, t }) => ({ id, t })) }); }
  /** from which side it was filmed, by how wide the shoulders stand against the length of the back */
  const viewOf = (P) => { if (P.clip.view) return P.clip.view; const K = P.body?.known; if (!K?.size) return 'dtl'; const w = P.video.videoWidth, ht = P.video.videoHeight, f = K.get(Math.min(...K.keys())), wide = Math.abs(f[11][0] - f[12][0]) * w, long = Math.hypot(((f[11][0] + f[12][0] - f[23][0] - f[24][0]) / 2) * w, ((f[11][1] + f[12][1] - f[23][1] - f[24][1]) / 2) * ht); return wide > 0.45 * long ? 'fo' : 'dtl'; };

  // ---------- one hint each of the first times
  const tip = () => { let n = 0; try { n = +localStorage.getItem('tourline:self-tips') || 0; if (n < TIPS.length) localStorage.setItem('tourline:self-tips', String(n + 1)); } catch { /* ignore */ } if (n < TIPS.length && !active.shapes.length) setTimeout(() => { if (!gone && !cue.classList.contains('on')) say(TIPS[n], 4200); }, 900); };

  // ---------- the loop that keeps it all in time
  let sec = -1; const tick = () => {
    if (gone) return; if (playing) runOn(); for (const P of panes) { if (playing) P.dirty = true; P.paint(); } active.strip.paint(); wheel.paint(); const f = flagHere(); syncPos(f); if (flagB._f !== (f?.id || '')) { flagB._f = f?.id || ''; flagB.setAttribute('aria-pressed', String(!!f)); flagB.setAttribute('aria-label', f ? `Take the flag ${f.long} off this frame` : 'Mark this frame'); }
    if (film) { const t = Math.floor((performance.now() - film.t0) / 1000); if (t !== sec) { sec = t; recT.set(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); } recB.style.setProperty('--lvl', film.level().toFixed(2)); if (t >= 180) stopFilm(); }
    raf = requestAnimationFrame(tick);
  };
  const onKey = (e) => {
    if (e.target.closest?.('.dl')) return; // the ruler has its own arrow keys
    if (e.target.closest?.('input, textarea, .sheet') || document.querySelector('.scrim:not(.out)')) return; const k = e.key, cmd = e.metaKey || e.ctrlKey;
    if (k === ' ') { e.preventDefault(); toggle(); } else if (k === 'ArrowRight' || k === '.') wheel.step(1); else if (k === 'ArrowLeft' || k === ',') wheel.step(-1); else if ((k === 'Delete' || k === 'Backspace') && picked()) { active.remember(); active.shapes = active.shapes.filter((x) => x !== active.sel); active.select(null); play('erase'); changed(active, 'shapes'); active.dirty = true; } else if (cmd && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey ? active.redo() : active.undo()) play('tick'); } else if (cmd) return; else if (k === 'ArrowUp') { e.preventDefault(); hop(-1); } else if (k === 'ArrowDown') { e.preventDefault(); hop(1); } else if (k === 'm' || k === 'M') markHere(); else if (k === 's' || k === 'S') speedB.click(); else if (/^[1-8]$/.test(k)) { const id = TOOLS[k - 1][0], next = tool === id ? null : id; tray.set(next); play(next ? 'pick' : 'drop'); setTool(next); } else if (k === 'Escape') { if (panels.open) panels.close(); else if (picked()) active.select(null); else if (tool) { tray.set(null); setTool(null); } }
  };
  document.addEventListener('keydown', onKey); const ro = new ResizeObserver(() => { for (const P of panes) { P.fit(); } if (how !== 'beside') lay(); wheel.paint(true); }); ro.observe(stage);
  // leaving the app, or the phone locking, keeps what was drawn
  const hide = () => { if (document.hidden) { setPlaying(false); for (const P of panes) store(P); if (film) stopFilm(); } }; document.addEventListener('visibilitychange', hide);

  stage.append(split, blendIn, posEl, glyph, slowTag, flash, chain, fitB); stage.dataset.how = how; laySheer();
  const A = addPane(first); active = null; setActive(A); sync();
  return {
    els: [stage, top, recB, inkbar.el, level.el, cue, deck],
    shown: () => { raf = requestAnimationFrame(tick); main._sd = { panes, get active() { return active; }, get link() { return link; }, get linked() { return linked; }, L, say }; }, // (_sd: read by the walk-throughs)
    dispose: () => { for (const P of panes) store(P); gone = true; cancelAnimationFrame(raf); clearTimeout(cueT); ro.disconnect(); panels.close(); film?.cancel(); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', hide); wheel.dispose(); for (const P of panes) { P.finder?.stop(); P.strip.dispose(); P.dispose(); } delete main._sd; main.className = 'selfdraw'; },
  };
}
