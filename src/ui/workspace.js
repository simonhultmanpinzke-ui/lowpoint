// The analysis workspace: synced videos with tracking overlays, the 3D model, live values, every
// measurement against the tour, the positions table, motion charts and the coaching briefing.
import { h, s, clear, icon, fmtVal } from './dom.js';
import { Viewer3D } from './viewer3d.js';
import { drawOverlay, startIndex, focusStills } from './overlay.js';
import { tourBand, lineChart, pathChart } from './charts.js';
import { diagnose } from '../engine/diagnose.js';
import { keyChecks, CHECK_STATUS } from '../engine/checks.js';
import { idealSwing } from '../engine/ideal.js';
import { describeBuild } from '../engine/build.js';
import { frameMetrics, POSITIONS, P_NAMES, SWING_METRICS } from '../engine/metrics.js';
import { PHASE_NAMES, PUTT_METRICS } from '../engine/putting.js';
import { VIEW_NAMES, keyFrames } from '../engine/analysis.js';
import { sides } from '../engine/geometry.js';
import { LM } from '../engine/landmarks.js';
import { getSample, visualReview, writeBriefing, localBriefing, confirmHint, renderMarkdown, SAMPLE_ERRORS } from '../coach/briefing.js';
import { nearestIndex, isNum, M_TO_IN, DEG, clamp } from '../util/math.js';
import { lessonById } from '../store/wallet.js';
import { LESSON_TIERS, PRODUCTS } from '../store/catalog.js';
import { scoreWord } from '../store/rewards.js';
import { priceOf } from '../store/purchases.js';
import { openPlans } from './paywall.js';
import { scoreDial, lock, check, reduced } from './sheet.js';
import { bestUnlock, applyUnlock, purchaseUnlock, coachNote, rescoreLesson, CLUB_LIST, sameScoring } from './reveal.js';
import { scoreDiagnosis, SCORE_MIN_CONF } from '../engine/score.js';
import { planView } from './home.js';
import { play, play as sfx, haptic } from './sound.js';

let cleanup = null;
export function disposeWorkspace() { if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; } }

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SWING_GROUPS = ['Setup', 'Rotation', 'Body motion', 'Posture', 'Head', 'Lower body', 'Arms & wrists', 'Club', 'Plane', 'Sequence & tempo'];
const PUTT_GROUPS = ['Shoulders: tilt vs turn', 'Face & path', 'Strike', 'Rhythm', 'Arms & wrists', 'Stability', 'Set-up'];
const STATUS = [
  { cls: 'good', ic: 'good', text: 'Tour range' },
  { cls: 'warn', ic: 'warn', text: 'Just outside' },
  { cls: 'bad', ic: 'bad', text: 'Outside' },
];
// grey in the tables: shown, but too unsure to score or coach on
const LOW_CONF = SCORE_MIN_CONF;

export function renderWorkspace(root, state, { topBar, go }) {
  disposeWorkspace();
  const R = state.result;
  if (!state.diag) state.diag = diagnose(R, R.launch);
  const D = state.diag;
  const kind = R.kind;
  const M = R.views[R.master];
  const S = sides(R.hand);
  const ws = state.ws || (state.ws = {
    tab: 'analysis', sel: kind === 'swing' ? 'P4' : 'stroke', speed: 0.125, T: null,
    layers: { body: true, skeleton: true, club: true, plane: true, hands: true, clubPath: true, torso: false },
  });
  if (ws.layers.body === undefined) ws.layers.body = true;
  const disposers = [];
  cleanup = () => disposers.forEach((f) => f());
  const lesson = state.lessonId ? lessonById(state.lessonId) : null;
  const tier = lesson?.tier || 'snapshot';
  const T = LESSON_TIERS[tier];
  const full = !!T.positions;
  const views = Object.keys(R.views);
  // the 3D model is only shown when both cameras saw the swing: from one camera its depth is a guess that
  // can drift well off the real motion
  const has3D = R.fused?.mode === 'two-view';
  // the fixed swing: the golfer's own 3D swing with the fixes this lesson shows (the free check shows the first)
  let ideal = null;
  if (has3D) {
    try { ideal = idealSwing(R, (D.focus || []).filter((f, i) => !(tier === 'snapshot' && i > 0))); } catch (e) { console.warn('fixed swing skipped', e); }
  }
  const fixed3D = (id) => ideal?.applied?.find((a) => a.id === id) || null;
  let show3D = () => {};

  // ---------- positions ----------
  const posList = kind === 'swing'
    ? POSITIONS.map((P) => ({ id: P, short: P, name: P_NAMES[P], t: R.P[P].t, est: !!R.P[P].estimated }))
    : [['address', 'Address'], ['top', 'Top'], ['impact', 'Impact'], ['finish', 'Finish']]
      .filter(([id]) => R.phases[id])
      .map(([id, short]) => ({ id, short, name: PHASE_NAMES[id], t: R.phases[id].t }))
      .concat([{ id: 'stroke', short: 'Stroke', name: 'Whole stroke', t: null }]);
  const posName = (id) => (kind === 'swing' ? `${id} · ${P_NAMES[id]}` : PHASE_NAMES[id] || id);
  const t0 = M.t[0], t1 = M.t[M.t.length - 1];
  if (!isNum(ws.T)) ws.T = (posList.find((p) => p.id === ws.sel && isNum(p.t)) || posList[0]).t;

  // ---------- frame ----------
  // four sections with short names, so they fit a phone: the lesson, every number (positions, the full
  // table and the motion charts), the written briefing and the practice plan
  const tabs = [['analysis', 'Lesson'], ['numbers', 'Numbers'], ['briefing', 'Briefing']].concat(T.plan ? [['plan', 'Plan']] : []);
  const lockedTab = (id) => !full && (id === 'numbers' || id === 'briefing');
  if (!tabs.some(([id]) => id === ws.tab)) ws.tab = 'analysis';
  const tabSeg = h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Sections' });
  const panels = {};
  // the selected section sits on a pill that slides to the tab you pick
  const tabBtns = {};
  const segPill = h('span', { class: 'pill', 'aria-hidden': 'true' });
  let pillPlaced = false;
  const placePill = () => {
    const b = tabBtns[ws.tab];
    if (!b || !b.offsetWidth) return;
    if (!pillPlaced) segPill.style.transition = 'none';
    segPill.style.width = b.offsetWidth + 'px';
    segPill.style.transform = `translateX(${b.offsetLeft}px)`;
    if (!pillPlaced) { void segPill.offsetWidth; segPill.style.transition = ''; pillPlaced = true; }
  };
  const drawTabs = () => {
    if (!tabSeg.childElementCount) {
      tabSeg.classList.add('has-pill');
      tabSeg.append(segPill);
      for (const [id, label] of tabs) {
        tabBtns[id] = h('button', { role: 'tab', onclick: () => { if (ws.tab === id) return; play('tap'); haptic('select'); showTab(id); } }, label, lockedTab(id) ? lock() : null);
        tabSeg.append(tabBtns[id]);
      }
      new ResizeObserver(() => placePill()).observe(tabSeg);
    }
    for (const [id] of tabs) { tabBtns[id].setAttribute('aria-selected', String(ws.tab === id)); tabBtns[id].setAttribute('aria-pressed', String(ws.tab === id)); }
    requestAnimationFrame(placePill);
  };
  const body = h('main', { class: 'page wide' });
  const title = kind === 'swing' ? `Full swing · ${clubLabel(R.club)}` : 'Putting';
  root.append(topBar(title), h('div', { class: 'ws-tabs' }, tabSeg, h('button', { class: 'btn ws-new', 'aria-label': 'New analysis', title: 'New analysis', onclick: () => go('home') }, icon('plus'), h('span', {}, 'New analysis'))), body);

  function showTab(id) {
    ws.tab = id;
    drawTabs();
    const first = !Object.keys(panels).length;
    if (!panels[id]) { panels[id] = lockedTab(id) ? lockedPanel(id) : build[id](); body.append(panels[id]); }
    for (const [k, el] of Object.entries(panels)) el.classList.toggle('hidden', k !== id);
    if (!first) { const el = panels[id]; el.classList.remove('screen-in'); void el.offsetWidth; el.classList.add('screen-in'); el.addEventListener('animationend', () => el.classList.remove('screen-in'), { once: true }); }
    if (id !== 'analysis') stop();
    window.scrollTo(0, 0);
  }

  // =============================================================================================
  // Analysis
  let stop = () => {};
  const build = {};
  build.analysis = () => {
    // video first: the player has its own column (sticky beside the lesson on a computer), and the lesson
    // reads beside it or under it: the score strip, the fixes, the body numbers and what to do next
    const panel = h('div', { class: 'lesson-page', role: 'tabpanel' });
    const videoCol = h('div', { class: 'lesson-video' });
    const main = h('div', { class: 'ws lesson-main' });
    panel.append(videoCol, main);
    main.append(lowPointFig());
    if (lesson) main.append(scoreStrip());
    main.append(focusSection());
    const ck = kind === 'swing' ? checksSection() : null;
    if (ck) main.append(ck);
    const viewKeys = ['fo', 'dtl', 'oh'].filter((k) => R.views[k]);
    // One player: a switch picks what fills the stage (each camera, the 3D model, or all side by side),
    // and the slider sits right under it, so the video and its controls are always on screen together.
    const panes = viewKeys.map((k) => ({ id: k, label: VIEW_NAMES[k], short: { fo: 'Face on', dtl: 'Down line', oh: 'Overhead' }[k] }))
      .concat(has3D ? [{ id: '3d', label: '3D model', short: '3D' }] : []);
    const multi = panes.length > 1;
    if (multi) panes.push({ id: 'all', label: 'Side by side', short: 'All' });
    let pref = null;
    try { pref = localStorage.getItem('tourline:player'); } catch { /* ignore */ }
    if (!panes.some((p) => p.id === ws.view)) ws.view = pref === 'all' && multi ? 'all' : panes[0].id;
    const media = h('div', { class: 'media' });
    const shows = (id) => ws.view === 'all' || ws.view === id;

    // video boxes
    const drawers = viewKeys.map((key) => {
      const v = R.views[key];
      const cv = h('canvas', { class: 'ov', width: v.tr.W, height: v.tr.H, role: 'img', 'aria-label': `${VIEW_NAMES[key]} video with tracking` });
      const grow = h('button', { class: 'vb-grow', 'aria-label': `Show ${VIEW_NAMES[key].toLowerCase()} on its own`, title: 'Show on its own', onclick: (e) => { e.stopPropagation(); pickView(key); } }, icon('expand'));
      const box = h('div', { class: 'vbox', 'data-pane': key }, cv, h('span', { class: 'lbl' }, VIEW_NAMES[key]), grow);
      box.style.aspectRatio = `${v.tr.W} / ${v.tr.H}`;
      media.append(box);
      return { key, v, cv, box, ctx: cv.getContext('2d'), busy: false, want: -1, shown: -1, k0: startIndex(v) };
    });

    // 3D
    let viewer = null, v3 = null;
    let drawLegend = () => {}, drawCmp = () => {}, setCompare = () => {};
    // under the player while the 3D model shows: your swing, the fixed swing over it, or the fixed swing alone
    // (the switch lives here, not on the picture, where a phone has no room beside the time label), then what
    // each fix changes and what it cannot show
    const fixNote = h('div', { class: 'fix3d', hidden: true });
    // the changes themselves go under the controls, so the timeline stays in view on a laptop screen
    const fixList = h('div', { class: 'fix3d fx-list', hidden: true });
    const cmpSeg = h('div', { class: 'seg cmp', role: 'group', 'aria-label': 'Your swing or the fixed swing' });
    const CAPTION = {
      you: 'Your swing as filmed. Tap Both to see it with the fix.',
      both: 'Orange is your own swing with the fix. The lines show where each part moves.',
      fixed: 'Your own swing with the fix, at your own speed.',
    };
    const drawFixNote = () => {
      clear(fixNote); clear(fixList);
      const on = !!(viewer && !viewer.failed && ideal?.applied?.length && shows('3d'));
      fixNote.hidden = fixList.hidden = !on;
      if (!on) return;
      const mode = viewer.compare in CAPTION ? viewer.compare : 'you';
      fixNote.append(h('div', { class: 'fx-top' }, cmpSeg, h('p', { class: 'fx-h' }, mode === 'you' ? null : h('i', { class: mode === 'both' ? 'fx-sw' : 'fx-sw solid', 'aria-hidden': 'true' }), CAPTION[mode])));
      for (const a of ideal.applied) fixList.append(h('button', { class: 'fx-row', title: `Show at ${posName(a.at)}`, onclick: () => show3D(a) }, h('b', { class: 'num' }, a.at.length > 3 ? (posList.find((p) => p.id === a.at)?.short || a.at) : a.at), h('span', {}, a.label)));
      for (const x of ideal.notShown || []) fixList.append(h('p', { class: 'fx-not' }, h('b', {}, x.title.replace(/\s*\(.*\)$/, '') + '. '), x.why));
    };
    if (has3D) {
      v3 = h('div', { class: 'v3d', 'data-pane': '3d' });
      const first = drawers[0]?.v.tr;
      if (first) v3.style.aspectRatio = `${first.W} / ${first.H}`;
      media.append(v3);
      viewer = new Viewer3D(v3, { hand: R.hand, kind, heightM: R.heightM });
      if (!viewer.failed) {
        viewer.setData(R);
        viewer.setLayers(ws.layers);
        if (ideal?.applied?.length) {
          viewer.setIdeal(ideal);
          viewer.setCompare(ws.compare || (ws.compare = 'both'));
        }
        const camSeg = h('div', { class: 'seg cams', role: 'group', 'aria-label': '3D camera' });
        const cams = [['dtl', 'DL', 'Down the line'], ['fo', 'FO', 'Face on'], ['top', 'OH', 'Overhead'], ['tgt', 'TG', 'From the target']];
        const drawCams = () => {
          clear(camSeg);
          for (const [id, short, full] of cams) camSeg.append(h('button', { 'aria-pressed': String(viewer.preset === id), 'aria-label': full, title: full, onclick: () => { viewer.setPreset(id); drawCams(); } }, short));
        };
        drawCams();
        // your swing, the fixed swing over it, or the fixed swing alone
        const legend = h('div', { class: 'legend' });
        const item = (color, label) => h('span', {}, h('i', { style: { background: color } }), label);
        drawLegend = () => {
          clear(legend);
          const clubPath = R.club3d ? (R.club3d[0]?.approx ? 'Club path (approx.)' : 'Club path') : null;
          if (viewer.compare === 'both') legend.append(item('#d9d3c7', 'Your swing'), item('#FF5A1F', 'Fixed swing'), clubPath ? item('var(--stage-ink-2)', 'Your club path') : null);
          else if (viewer.compare === 'fixed') legend.append(item('#FF5A1F', 'Showing the fixed swing'), item('var(--hand)', 'Hand path'), clubPath ? item('var(--tracer)', clubPath) : null);
          else legend.append(item('var(--lead)', 'Lead side'), item('var(--trail)', 'Trail side'), item('var(--plane)', 'Shaft plane'), item('var(--hand)', 'Hand path'), clubPath ? item('var(--ink-2)', clubPath) : null);
        };
        drawLegend();
        if (ideal?.applied?.length) {
          drawCmp = () => {
            clear(cmpSeg);
            for (const [id, label, full] of [['you', 'Yours', 'Your swing'], ['both', 'Both', 'The fixed swing over yours'], ['fixed', 'Fixed', 'The fixed swing on its own']]) {
              cmpSeg.append(h('button', { 'aria-pressed': String(viewer.compare === id), 'aria-label': full, title: full, onclick: () => { if (viewer.compare !== id) { sfx('tap'); haptic('select'); setCompare(id); } } }, label));
            }
          };
          setCompare = (id) => { ws.compare = id; viewer.setCompare(id); drawCmp(); drawLegend(); drawFixNote(); };
          drawCmp();
          // from a fix in the lesson: the 3D model, the fixed swing over yours, from the side that shows it, at its position
          show3D = (a) => {
            showTab('analysis');
            if (!shows('3d')) pickView('3d');
            setCompare('both');
            viewer.setPreset(a.cam); drawCams();
            jumpTo(a.at);
          };
        }
        v3.append(camSeg, legend,
          h('button', { class: 'vb-grow', 'aria-label': 'Show the 3D model on its own', title: 'Show on its own', onclick: () => pickView('3d') }, icon('expand')));
      }
      disposers.push(() => viewer.dispose());
    }

    // the view switch
    const viewSeg = h('div', { class: 'seg pl-views', role: 'tablist', 'aria-label': 'What the player shows' });
    const drawViews = () => {
      clear(viewSeg);
      for (const p of panes) {
        viewSeg.append(h('button', { role: 'tab', 'aria-selected': String(ws.view === p.id), 'aria-pressed': String(ws.view === p.id), onclick: () => pickView(p.id) },
          h('span', { class: 'pv-l' }, p.label), h('span', { class: 'pv-s' }, p.short)));
      }
    };
    function pickView(id) {
      if (ws.view === id) return;
      ws.view = id;
      try { localStorage.setItem('tourline:player', id === 'all' ? 'all' : 'one'); } catch { /* ignore */ }
      sfx('tap'); haptic('select'); // (play, in here, is the player's own play)
      applyView();
    }
    function applyView() {
      drawViews();
      drawFixNote();
      media.classList.toggle('all', ws.view === 'all');
      for (const el of media.children) if (el.dataset.pane) el.hidden = !shows(el.dataset.pane);
      fitMedia();
      for (const d of drawers) { d.shown = -1; request(d, d.want >= 0 ? d.want : nearestIndex(d.v.t, d.v.tmap ? d.v.tmap(ws.T) : ws.T)); }
    }

    // Size the shown panels so they share one height and sit side by side, and leave room under them
    // for the controls inside the window; wrap into rows only when that shows them larger.
    // everything in the player card but the video: the head, the controls, the 3D note and the padding
    const controlsH = () => (player.offsetHeight && media.offsetHeight ? player.offsetHeight - media.offsetHeight : (ctlBox.offsetHeight || 150) + (plHead ? plHead.offsetHeight || 44 : 0) + 48);
    const fitMedia = () => {
      const items = [...media.children].filter((el) => el.dataset.pane && !el.hidden);
      media.querySelectorAll('.brk').forEach((el) => el.remove());
      const Wt = media.clientWidth;
      if (!Wt || !items.length) return;
      const gap = 10;
      const Hmax = Math.max(260, Math.min(window.innerHeight - controlsH() - 96, 820));
      const ratios = items.map((el) => { const [a, b] = (el.style.aspectRatio || '3 / 4').split('/').map(Number); return a / b || 0.75; });
      const sum = (a) => a.reduce((x, y) => x + y, 0);
      let best = null;
      for (let n = 1; n <= items.length; n++) {
        const per = Math.ceil(items.length / n), rows = [];
        for (let i = 0; i < items.length; i += per) rows.push(ratios.slice(i, i + per));
        const h0 = Math.min(Hmax / rows.length, (Wt - gap * (rows[0].length - 1)) / sum(rows[0]));
        const hs = rows.map((r) => Math.min(h0, (Wt - gap * (r.length - 1)) / sum(r)));
        const area = sum(rows.map((r, i) => hs[i] * hs[i] * sum(r)));
        if (!best || area > best.area * 1.15) best = { per, hs, area };
      }
      items.forEach((el, i) => {
        const ht = Math.floor(best.hs[Math.floor(i / best.per)]);
        el.style.height = ht + 'px';
        el.style.width = Math.floor(ht * ratios[i]) + 'px';
        // a small 3D panel keeps its camera switch and drops the legend, which would cover it
        el.classList.toggle('small', ht * ratios[i] < 300);
        if (i > 0 && i % best.per === 0) media.insertBefore(h('i', { class: 'brk', 'aria-hidden': 'true' }), el);
      });
    };

    // transport
    const playBtn = h('button', { class: 'btn icon', 'aria-label': 'Play' }, icon('play'));
    const prevBtn = h('button', { class: 'btn icon ghost', 'aria-label': 'Previous frame', title: 'Previous frame (←)' }, icon('prev'));
    const nextBtn = h('button', { class: 'btn icon ghost', 'aria-label': 'Next frame', title: 'Next frame (→)' }, icon('next'));
    const range = h('input', { type: 'range', min: t0, max: t1, step: 'any', value: ws.T, 'aria-label': 'Time' });
    const fillbar = h('div', { class: 'fillbar' }), thumb = h('div', { class: 'thumb' });
    const tl = h('div', { class: 'timeline' }, h('div', { class: 'track' }), fillbar);
    const pct = (t) => ((t - t0) / (t1 - t0 || 1)) * 100;
    // a label needs about 26 px; the ticks stay for every position, labels only where they fit
    const marks = posList.filter((p) => isNum(p.t)).map((p) => ({ p, x: pct(p.t), el: h('span', { class: 'mk', style: { left: pct(p.t) + '%' } }) }));
    for (const m of marks) tl.append(m.el);
    const labelMarks = () => {
      const minGap = (26 / Math.max(120, tl.clientWidth || 300)) * 100;
      let last = -100;
      for (const m of marks) { const fit = m.x - last >= minGap; m.el.textContent = fit ? m.p.short : ''; if (fit) last = m.x; }
    };
    const tlRO = new ResizeObserver(labelMarks);
    tlRO.observe(tl);
    disposers.push(() => tlRO.disconnect());
    tl.append(thumb, range);
    const speedSel = h('select', { class: 'input speed', 'aria-label': 'Playback speed' },
      [[1 / 16, '1/16×'], [1 / 8, '1/8×'], [1 / 4, '1/4×'], [1 / 2, '1/2×'], [1, '1×']].map(([v, l]) => h('option', { value: v, selected: Math.abs(v - ws.speed) < 1e-9 }, l)));
    speedSel.addEventListener('change', () => { ws.speed = +speedSel.value; });
    const tLabel = h('span', { class: 'tlabel num' });

    // position rail: the position you are at is marked as you scrub
    const rail = h('div', { class: 'prail', role: 'group', 'aria-label': kind === 'swing' ? 'Swing positions' : 'Stroke phases' });
    let atPos = null;
    const drawRail = () => {
      clear(rail);
      for (const p of posList) {
        rail.append(h('button', {
          'aria-pressed': String(ws.sel === p.id), class: atPos === p.id ? 'at' : '', title: p.name,
          onclick: () => { selectPos(p.id); },
        }, h('b', {}, p.short), h('span', {}, p.name), p.est ? h('span', { class: 'est' }, ' · est.') : null));
      }
    };

    // layer toggles, folded away behind one button
    const layerDefs = [['skeleton', 'Skeleton', 'var(--lead)'], ['club', kind === 'swing' ? 'Club' : 'Putter', 'var(--ink-2)'], ['plane', 'Plane lines', 'var(--plane)'], ['hands', 'Hand path', 'var(--hand)'], ['clubPath', kind === 'swing' ? 'Club path' : 'Putter path', 'var(--ink-3)']].concat(has3D ? [['body', '3D body', '#d9d3c7'], ['torso', 'Torso box', '#f2a600']] : []);
    const toggles = h('div', { class: 'toggles', role: 'group', 'aria-label': 'Layers', hidden: true });
    const drawToggles = () => {
      clear(toggles);
      for (const [id, label, color] of layerDefs) {
        toggles.append(h('button', { class: 'toggle', 'aria-pressed': String(ws.layers[id]), onclick: () => { ws.layers[id] = !ws.layers[id]; drawToggles(); if (viewer) viewer.setLayers(ws.layers); for (const d of drawers) { d.shown = -1; request(d, d.want); } } }, h('i', { style: { background: color } }), label));
      }
    };
    const layersBtn = h('button', { class: 'btn ghost sm layers-btn', title: 'Layers', 'aria-expanded': 'false', onclick: () => {
      toggles.hidden = !toggles.hidden;
      layersBtn.setAttribute('aria-expanded', String(!toggles.hidden));
      fitMedia();
    } }, icon('layers'), h('span', { class: 'vh' }, 'Layers'));
    drawRail();
    drawToggles();
    tLabel.classList.add('vread');
    const ctlBox = h('div', { class: 'pl-ctl' },
      rail,
      h('div', { class: 'transport' }, prevBtn, playBtn, nextBtn, tl, speedSel),
      h('div', { class: 'pl-foot' }, h('span', { class: 'pl-hint' }, kind === 'swing' ? 'Drag across the video to scrub. ← → step one frame.' : 'Drag across the video to scrub.')),
      toggles);
    // one camera: no view switch, so the Layers button sits on the video and the head row goes
    let plHead = null;
    if (multi) plHead = h('div', { class: 'pl-head' }, viewSeg, h('span', { class: 'pl-sp' }), layersBtn);
    else { layersBtn.classList.add('on-video'); layersBtn.addEventListener('pointerdown', (e) => e.stopPropagation()); (drawers[0]?.box || media).append(layersBtn); }
    const player = h('section', { class: 'player card', id: 'player', 'aria-label': kind === 'swing' ? 'Your swing' : 'Your stroke' },
      plHead, h('div', { class: 'pl-stage' }, media, tLabel), fixNote, ctlBox, fixList);
    if (!has3D && kind === 'swing') {
      player.append(h('p', { class: 'need3d' }, icon('cube'), h('span', {}, h('b', {}, '3D needs both angles. '), 'Film face on and down the line together to see this swing in 3D, with your fix shown on your own swing.')));
    }
    drawFixNote();
    videoCol.append(player);
    const mediaRO = new ResizeObserver(() => fitMedia());
    mediaRO.observe(media);
    // the body values re-balance their rows when the window changes width (a phone turned)
    const onResize = () => { fitMedia(); if (strip && R.fused) drawStrip(nearestIndex(R.fused.t, ws.T)); };
    window.addEventListener('resize', onResize);
    disposers.push(() => { mediaRO.disconnect(); window.removeEventListener('resize', onResize); });

    // drag across a video to scrub: a full width of the box moves through half of the swing
    for (const d of drawers) {
      let x0 = null, T0 = 0, moved = false;
      d.box.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button')) return; x0 = e.clientX; T0 = ws.T; moved = false; stop(); d.box.setPointerCapture(e.pointerId); });
      d.box.addEventListener('pointermove', (e) => {
        if (x0 == null) return;
        const dx = e.clientX - x0;
        if (Math.abs(dx) > 4) moved = true;
        if (moved) setT(T0 + (dx / (d.box.clientWidth || 300)) * (t1 - t0) * 0.5);
      });
      const end = () => {
        if (x0 != null && !moved && ws.view === 'all') pickView(d.key);
        x0 = null;
      };
      d.box.addEventListener('pointerup', end);
      d.box.addEventListener('pointercancel', () => { x0 = null; });
    }
    drawViews();
    requestAnimationFrame(applyView);

    // live strip
    const strip = R.fused && full ? h('div', { class: 'strip', role: 'group', 'aria-label': 'Body values at this frame' }) : null;
    const stripNote = h('p', { class: 'note strip-note' });
    if (strip) {
      const open = window.innerWidth > 960;
      main.append(h('details', { class: 'disclose body-now', open },
        h('summary', {}, 'Your body at this frame', h('span', { class: 'note' }, 'follows the player')),
        strip, stripNote));
    }

    // the golfer's build, and which tour ranges it moved
    const bd = kind === 'swing' ? describeBuild(R.build) : null;
    if (bd) {
      main.append(h('details', { class: 'disclose build-note' },
        h('summary', {}, 'Your build', h('span', { class: 'note' }, bd.sure)),
        h('ul', { class: 'build-lines' }, bd.lines.map((l) => h('li', {}, l))),
        h('p', { class: 'note' }, bd.moved.length
          ? `Golfers are built differently, so the tour ranges were adjusted for you: ${bd.moved.join('; ')}. Your score and fixes use the adjusted ranges.`
          : 'Nothing about your build moved the tour ranges in this lesson.')));
    }

    // what to do next, then how this analysis was made
    main.append(...[nextCard(), aboutCard()].filter(Boolean));

    // ---------- drawing ----------
    function request(d, k) {
      if (k < 0) return;
      d.want = k;
      // a hidden camera keeps its place but draws nothing until it is shown
      if (d.busy || d.box.hidden) return;
      d.busy = true;
      (async () => {
        while (d.want !== d.shown) {
          const kk = d.want;
          try { await d.v.vs.src.drawFrame(d.v.tr.idx[kk], d.ctx, d.v.tr.W, d.v.tr.H); } catch { /* keep the last frame */ }
          d.shown = kk;
          overlay(d, kk);
        }
        d.busy = false;
      })();
    }

    const overlay = (d, k) => drawOverlay(d, k, { layers: ws.layers, S, kind, shownW: d.cv.clientWidth });

    // ---------- time ----------
    function setT(T) {
      ws.T = clamp(T, t0, t1);
      range.value = ws.T;
      const x = pct(ws.T);
      fillbar.style.width = x + '%';
      thumb.style.left = x + '%';
      const near = posList.filter((p) => isNum(p.t)).reduce((a, p) => (Math.abs(p.t - ws.T) < Math.abs((a?.t ?? Infinity) - ws.T) ? p : a), null);
      const hit = near && Math.abs(near.t - ws.T) < 0.004 ? near : null;
      tLabel.textContent = `${ws.T >= 0 ? '+' : '−'}${Math.abs(Math.round(ws.T * 1000))} ms${hit ? ` · ${hit.short}` : ''}`;
      // the rail marks the position the frame is in (the last one passed), so you can see where you are
      const passed = posList.filter((p) => isNum(p.t) && p.t <= ws.T + 0.002).pop()?.id || null;
      if (passed !== atPos) { atPos = passed; drawRail(); }
      for (const d of drawers) {
        const tv = d.v.tmap ? d.v.tmap(ws.T) : ws.T;
        request(d, nearestIndex(d.v.t, tv));
      }
      if (R.fused) {
        const kf = nearestIndex(R.fused.t, ws.T);
        if (viewer) viewer.setFrame(kf);
        if (strip) drawStrip(kf);
      }
    }
    const stepFrame = (dir) => { stop(); const k = nearestIndex(M.t, ws.T); setT(M.t[clamp(k + dir, 0, M.t.length - 1)]); };
    function selectPos(id) {
      ws.sel = id;
      drawRail();
      const p = posList.find((q) => q.id === id);
      if (p && isNum(p.t)) { stop(); setT(p.t); }
    }
    // jump target for the findings list
    jumpTo = (P) => {
      showTab('analysis');
      selectPos(P);
      const pl = document.getElementById('player');
      if (pl && getComputedStyle(pl.parentElement).position !== 'sticky') pl.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
      // a gold ring breathes once round the video when you arrive, so the eye lands where the tap took it
      setTimeout(() => { media.classList.remove('landed'); void media.offsetWidth; media.classList.add('landed'); }, reduced() ? 0 : 450);
    };

    let playing = false, raf = 0, last = 0;
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const T = ws.T + dt * ws.speed;
      if (T >= t1) { setT(t1); stop(); return; }
      setT(T);
      raf = requestAnimationFrame(tick);
    };
    const play = () => {
      if (playing) return;
      if (ws.T >= t1 - 1e-6) ws.T = t0;
      playing = true;
      playBtn.replaceChildren(icon('pause')); playBtn.setAttribute('aria-label', 'Pause');
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    stop = () => {
      if (!playing) return;
      playing = false;
      cancelAnimationFrame(raf);
      playBtn.replaceChildren(icon('play')); playBtn.setAttribute('aria-label', 'Play');
    };
    playBtn.addEventListener('click', () => (playing ? stop() : play()));
    prevBtn.addEventListener('click', () => stepFrame(-1));
    nextBtn.addEventListener('click', () => stepFrame(+1));
    range.addEventListener('input', () => { stop(); setT(+range.value); });
    const onKey = (e) => {
      if (ws.tab !== 'analysis' || e.target.closest('input, select, textarea, [contenteditable]')) return;
      if (e.key === ' ') { e.preventDefault(); playing ? stop() : play(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepFrame(e.shiftKey ? -10 : -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepFrame(e.shiftKey ? 10 : 1); }
    };
    document.addEventListener('keydown', onKey);
    disposers.push(() => { document.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); });
    const ro = new ResizeObserver(() => { for (const d of drawers) { d.shown = -1; request(d, d.want); } });
    for (const d of drawers) ro.observe(d.cv);
    disposers.push(() => ro.disconnect());

    // ---------- live strip ----------
    const kAf = kind === 'swing' ? R.P.P1.k : (R.phases.address?.k ?? 0);
    function drawStrip(k) {
      const m = frameMetrics(R.fused, k, kAf, R.hand);
      const f = R.fused.frames[k], a = R.fused.frames[kAf];
      const items = [];
      const dir = (v, pos, neg, eps = 0.05) => (Math.abs(v) < eps ? '' : v > 0 ? pos : neg);
      // one camera cannot see movement along its own line of sight: the body model is centred on the hips
      const noFO = !R.views.fo, noDTL = !R.views.dtl;
      const na = (need) => [NaN, '', need];
      const missing = [];
      if (kind === 'swing') {
        items.push(['X-factor', m.xFactor, '°', ''],
          ['Pelvis turn', m.pelvisRot, '°', dir(m.pelvisRot, 'closed', 'open', 0.5)],
          ['Pelvis sway', ...(noFO ? na('needs face on') : [m.pelvisSway, 'in', dir(m.pelvisSway, 'to target', 'away')])],
          ['Pelvis thrust', ...(noDTL ? na('needs down the line') : [m.pelvisThrust, 'in', dir(m.pelvisThrust, 'to ball', 'away')])],
          ['Pelvis lift', m.pelvisLift, 'in', dir(m.pelvisLift, 'up', 'down')],
          ['Chest turn', m.thoraxRot, '°', dir(m.thoraxRot, 'closed', 'open', 0.5)],
          ['Chest sway', ...(noFO ? na('needs face on') : [m.thoraxSway, 'in', dir(m.thoraxSway, 'to target', 'away')])],
          ['Chest thrust', ...(noDTL ? na('needs down the line') : [m.thoraxThrust, 'in', dir(m.thoraxThrust, 'to ball', 'away')])],
          ['Chest lift', m.thoraxLift, 'in', dir(m.thoraxLift, 'up', 'down')],
          ['Forward bend', m.thoraxBend, '°', ''],
          ['Side bend', m.spineTilt, '°', dir(m.spineTilt, 'to trail', 'to lead', 0.5)]);
      } else {
        const tilt = (F) => Math.atan2(F[S.leadSh][2] - F[S.trailSh][2], Math.hypot(F[S.leadSh][0] - F[S.trailSh][0], F[S.leadSh][1] - F[S.trailSh][1])) * DEG;
        const dTilt = -(tilt(f) - tilt(a));
        const dTurn = m.thoraxRot - frameMetrics(R.fused, kAf, kAf, R.hand).thoraxRot;
        items.push(['Shoulder tilt', dTilt, '°', dir(dTilt, 'lead down', 'lead up', 0.2)],
          ['Shoulder turn', dTurn, '°', dir(dTurn, 'closed', 'open', 0.2)],
          ['Head sway', ...(noFO ? na('needs face on') : [m.headSway, 'in', dir(m.headSway, 'to target', 'away')])],
          ['Head height', m.headLift, 'in', dir(m.headLift, 'up', 'down')],
          ['Pelvis sway', ...(noFO ? na('needs face on') : [m.pelvisSway, 'in', dir(m.pelvisSway, 'to target', 'away')])],
          ['Pelvis turn', m.pelvisRot - frameMetrics(R.fused, kAf, kAf, R.hand).pelvisRot, '°', ''],
          ['Forward bend', m.thoraxBend, '°', '']);
      }
      clear(strip);
      // a value this video cannot measure is named once below, not shown as a dash
      for (const [k2, v, u, d2] of items) {
        if (!Number.isFinite(v) && /^needs /.test(d2)) { missing.push(k2.toLowerCase()); continue; }
        strip.append(h('div', {}, h('div', { class: 'k' }, k2), h('div', { class: 'v' }, fmtVal(v, u)), h('div', { class: 'd' }, d2 || ' ')));
      }
      // balanced rows: as many columns as fit, then spread so the last row is not one value on its own
      const nItems = strip.childElementCount;
      const rowsN = Math.ceil(nItems / Math.max(2, Math.floor((main.clientWidth || 600) / 112)));
      strip.style.setProperty('--cols', String(Math.max(1, Math.ceil(nItems / rowsN))));
      const parts = [];
      if (missing.length) parts.push(`${missing.join(', ').replace(/^./, (c) => c.toUpperCase())} need${missing.length === 1 ? 's' : ''} the ${noFO ? 'face-on' : 'down-the-line'} camera too.`);
      if (!has3D) parts.push('With one camera, turn and bend are the body model’s estimate.');
      stripNote.textContent = parts.join(' ');
      stripNote.hidden = !parts.length;
    }

    // first paint once layout exists
    requestAnimationFrame(() => setT(ws.T));
    return panel;
  };

  let jumpTo = () => {};

  // ---------- the score strip ----------
  // One line under the video: the dial, a word for it and how the measurements sit against the tour. A tap
  // opens the rest (the counts, where the points went, the club it was judged as, the lesson's tier). What
  // unlocks more stays in view under it, never folded.
  // The low-point drawing that leads every result: the ground, the ball, the club's arc and where it
  // bottoms out (orange), against the target zone for this club. Values in inches, ahead of the ball +.
  function lowPointFig() {
    const P = kind === 'swing' ? 'P7' : 'impact';
    const row = D.table.find((r) => r.id === 'lowPoint' && r.P === P);
    const ok = row && isNum(row.v) && row.conf >= LOW_CONF;
    const tour = row?.ref?.tour || (kind === 'swing' ? { lo: 2, hi: 5 } : { lo: -2.5, hi: 0.3 });
    const W = 600, G = 140, BX = 300, K = 18;
    const X = (v) => BX + clamp(v, -14, 14) * K;
    const v = ok ? row.v : (tour.lo + tour.hi) / 2;
    const lx = X(v);
    const kids = [
      s('rect', { class: 'lp-turf', x: 0, y: G + 4, width: W, height: 10 }),
      s('rect', { class: 'lp-turf', x: 0, y: G + 24, width: W, height: 10 }),
      s('path', { class: 'lp-arc' + (ok ? ' solid' : ''), d: `M${lx - 250} 8 Q${lx} ${2 * G - 8} ${lx + 250} 8` }),
      s('line', { class: 'lp-ground', x1: 0, y1: G, x2: W, y2: G }),
      s('rect', { class: 'lp-zone', x: X(tour.lo), y: G + 2, width: Math.max(4, X(tour.hi) - X(tour.lo)), height: 8 }),
      s('text', { class: 'lp-txt', x: X(tour.hi) + 8, y: G + 12 }, 'target zone'),
      s('circle', { class: 'lp-ball', cx: BX, cy: G - 11, r: 11 }),
    ];
    if (ok) {
      const y = G + 22, a = Math.min(BX, lx), b = Math.max(BX, lx);
      kids.push(s('rect', { class: 'lp-mark', x: lx - 13, y: G - 1, width: 26, height: 8 }));
      if (b - a > 6) kids.push(s('path', { class: 'lp-ground', d: `M${a} ${y - 5}V${y + 5}M${a} ${y}H${b}M${b} ${y - 5}V${y + 5}`, style: 'stroke-width:1' }));
      kids.push(s('text', { class: 'lp-num', x: (a + b) / 2, y: y + 20, 'text-anchor': 'middle' }, `${Math.abs(v).toFixed(1)} in`));
    }
    const svg = s('svg', { viewBox: `0 0 ${W} 200`, role: 'img', 'aria-label': ok ? `Low point ${Math.abs(v).toFixed(1)} inches ${v >= 0 ? 'ahead of' : 'behind'} the ball; target ${tour.lo} to ${tour.hi}` : 'Low point drawing: not measured in this video' }, ...kids);
    let say, sub;
    const side = (x) => `${Math.abs(x).toFixed(1)} in ${x >= 0 ? 'ahead of' : 'behind'} the ball`;
    const zone = `The target for this club is ${side(tour.lo)} to ${side(tour.hi)}.`;
    if (!ok) { say = [kind === 'swing' ? 'Where your club ' : 'Where your putter ', h('em', {}, 'bottoms out'), '.']; sub = 'Film face on with the whole club in view and Lowpoint marks the low point here.'; }
    else if (v < tour.lo) { say = ['You bottom out ', h('em', {}, 'early'), '.']; sub = `Your ${kind === 'swing' ? 'club' : 'putter'} bottoms out ${side(v)}. ${zone}`; }
    else if (v > tour.hi) { say = ['You bottom out ', h('em', {}, 'late'), '.']; sub = `Your ${kind === 'swing' ? 'club' : 'putter'} bottoms out ${side(v)}. ${zone}`; }
    else { say = ['Your low point is ', h('em', {}, 'on target'), '.']; sub = `It sits ${side(v)}. ${zone}`; }
    const club = CLUB_LIST.find(([id]) => id === R.club)?.[1];
    return h('figure', { class: 'lp-fig' },
      h('figcaption', { class: 'lp-cap' }, h('span', {}, 'Fig. 1 · Low point' + (club ? ` · ${club}` : '')), h('span', {}, ok ? `Confidence ${Math.round(row.conf * 100)}%` : 'Not measured')),
      svg, h('p', { class: 'lp-say' }, ...say), h('p', { class: 'lp-sub' }, sub));
  }

  function scoreStrip() {
    const label = kind === 'swing' ? 'Swing score' : 'Putting score';
    const dial = scoreDial({ label });
    dial.set(lesson.score);
    dial.el.setAttribute('aria-label', `${label}: ${lesson.score} out of 100`);
    // the unlock screen's dial flies in and lands here
    if (state.revealFly) {
      dial.el.classList.add('await');
      const land = () => { dial.el.classList.remove('await'); document.removeEventListener('tourline:landed', land); };
      document.addEventListener('tourline:landed', land);
      disposers.push(land);
    }
    // one count per metric, judged as the score judges it: against the club's tour range, with room
    // for what the video can measure
    const SR = scoreDiagnosis(D, kind);
    const n = [0, 1, 2].map((l) => SR.metrics.filter((m) => m.level === l).length);
    const words = ['tour level', 'close', 'off the range'];
    const nAll = n[0] + n[1] + n[2];
    const line = h('span', { class: 'tr-line' }, h('b', { class: 'num' }, `${n[0]} of ${nAll}`), ' measurements at tour level');
    const bar = h('span', { class: 'tr-bar', role: 'img', 'aria-label': n.map((c, i) => `${c} ${words[i]}`).join(', ') },
      n.map((c, i) => (c ? h('i', { class: STATUS[i].cls, style: { flexGrow: c } }) : null)));
    const key = h('ul', { class: 'tr-key' }, n.map((c, i) => h('li', {}, h('i', { class: STATUS[i].cls }), h('b', { class: 'num' }, String(c)), ` ${words[i]}`)));
    // where the points went: the metrics furthest from the tour, weighted by how much they matter
    const lost = (SR.lost || []).slice(0, 3);
    const lostBox = lost.length ? h('div', { class: 'side-lost' },
      h('p', { class: 'side-lost-hd' }, 'Where the points went'),
      h('ul', {}, lost.map((x) => h('li', {}, h('span', {}, x.label, x.P && kind === 'swing' ? h('span', { class: 'muted' }, ` · ${x.P}`) : null), h('b', { class: 'num' }, `−${Math.max(1, Math.round(x.points))}`)))),
      h('p', { class: 'note' }, `Video measures to about ±${SR.band} points.`)) : null;
    // the club the swing was hit with sets the tour ranges; a wrong pick here moves the score
    const clubBox = kind === 'swing' ? clubPicker() : null;
    const rc0 = lesson.recheckOf ? lessonById(lesson.recheckOf) : null;
    const rc = rc0 && sameScoring(rc0, lesson) ? rc0 : null;
    let delta = null;
    if (rc) {
      const dv = lesson.score - rc.score;
      delta = h('span', { class: 'side-delta' + (dv > 0 ? ' up' : dv < 0 ? ' down' : '') },
        h('b', { class: 'num' }, `${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${Math.abs(dv)}`), ` since ${new Date(rc.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`);
    }
    const from = { free: 'Your first lesson, on us', recheck: 'Your free re-check', pro: 'Included with Pro', member: 'Member lesson', 'credit-indepth': 'Lesson credit', 'credit-lesson': 'Lesson credit' }[lesson.unlockedBy];
    const more = h('div', { class: 'strip-more', id: 'strip-more', hidden: true }, key, lostBox, clubBox,
      h('div', { class: 'side-tier' }, h('span', { class: 'tier-badge ' + tier }, tier === 'snapshot' ? 'Free snapshot' : T.name), from && tier !== 'snapshot' ? h('span', { class: 'note' }, from) : null));
    const head = h('button', { class: 'strip-head', 'aria-expanded': 'false', 'aria-controls': 'strip-more' },
      dial.el,
      h('span', { class: 'strip-txt' }, h('span', { class: 'side-word' }, scoreWord(lesson.score)), line, bar, delta),
      s('svg', { class: 'strip-chev', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M6 9l6 6 6-6' })));
    head.addEventListener('click', () => {
      const open = more.hidden;
      more.hidden = !open;
      head.setAttribute('aria-expanded', String(open));
      play('tap'); haptic('select');
    });
    const actions = sideActions();
    return h('section', { class: 'score-strip', 'aria-label': 'Your score' }, head, more, actions ? h('div', { class: 'strip-actions' }, actions) : null);
  }

  function clubPicker() {
    const sel = h('select', { class: 'input', id: 'ws-club', 'aria-describedby': 'ws-club-note' },
      CLUB_LIST.map(([v, l]) => h('option', { value: v, selected: (R.club || '7i') === v }, l)));
    sel.addEventListener('change', () => {
      play('tap');
      rescoreLesson(state, sel.value);
      go('workspace');
    });
    return h('div', { class: 'side-club' }, h('label', { for: 'ws-club' }, 'Judged as'), sel,
      h('p', { class: 'note', id: 'ws-club-note' }, 'The tour ranges and the score are for this club. Change it if the swing was hit with another.'));
  }

  function sideActions() {
    const box = h('div', { class: 'side-actions' });
    const reopen = (l) => { if (l) setTimeout(() => go('workspace'), reduced() ? 0 : 700); };
    // an in-depth lesson has nothing left to unlock; its plan and briefing are tabs, and the lesson ends on what to do next
    if (tier === 'indepth') return null;
    const u = bestUnlock(lesson, 'indepth');
    if (u) {
      // a credit or a member lesson: the golfer's to spend, so it waits for a tap
      const b = h('button', { class: 'btn gold' }, tier === 'snapshot' ? `Open your ${LESSON_TIERS[u.tier].name.toLowerCase()}` : 'Go in-depth');
      b.addEventListener('click', () => { b.disabled = true; reopen(applyUnlock(lesson, u, { views })); });
      box.append(b, h('p', { class: 'note' }, u.label));
      return box;
    }
    if (tier === 'snapshot') {
      const b = h('button', { class: 'btn gold price-btn' }, h('span', {}, 'Unlock with Pro'), h('span', { class: 'price num' }, `${priceOf('proYearly')} / year`));
      b.addEventListener('click', async () => { b.disabled = true; const l = await purchaseUnlock(lesson, 'indepth', { views, reason: 'Pro opens this lesson in full, and every lesson after it.' }); b.disabled = false; reopen(l); });
      box.append(h('p', { class: 'side-pitch' }, 'All your fixes, a drill for each, every position against the tour and a 2-week plan.'), h('div', { class: 'price-row' }, b),
        h('p', { class: 'note' }, `Or ${priceOf('proMonthly')} a month. ${PRODUCTS.proYearly.trialDays}-day free trial on yearly.`));
      return box;
    }
    box.append(upgradeButton(), h('p', { class: 'note' }, 'Every position against the tour, the full briefing and a 2-week plan.'));
    return box;
  }

  function upgradeButton() {
    if (!lesson) return null;
    const want = 'indepth';
    const u = bestUnlock(lesson, want);
    const label = tier === 'snapshot'
      ? (u ? `Open your ${LESSON_TIERS[u.tier].name.toLowerCase()}` : 'Unlock the full lesson')
      : (u ? `Upgrade: ${u.label}` : 'Go in-depth with Pro');
    const b = h('button', { class: 'btn gold' }, label);
    b.addEventListener('click', async () => {
      b.disabled = true;
      let l = null;
      if (u) l = applyUnlock(lesson, u, { views });
      else l = await purchaseUnlock(lesson, want, { views, sheet: tier === 'snapshot', reason: 'Pro opens this lesson in full, and every lesson after it.' });
      b.disabled = false;
      if (l) setTimeout(() => go('workspace'), 700);
    });
    return b;
  }

  // ---------- the focus: one to three fixes ----------
  function focusSection() {
    const F = D.focus || [];
    const nQuick = F.filter((f) => f.effort === 'quick').length, nChange = F.length - nQuick;
    const count = ['', 'one', 'two', 'three'];
    const mix = [nChange ? `${count[nChange]} ${kind === 'swing' ? 'swing' : 'stroke'} change` : '', nQuick ? `${count[nQuick]} quick fix${nQuick > 1 ? 'es' : ''}` : '']
      .filter(Boolean).join(' and ');
    const wrap = h('section', { class: 'focus sec', 'aria-labelledby': 'focus-h' },
      h('div', { class: 'focus-hd' },
        h('span', { class: 'sec-tab' }, h('b', {}, '01'), 'Your focus'),
        h('h2', { id: 'focus-h', class: 'focus-title' }, F.length ? `${['', 'One thing', 'Two things', 'Three things'][F.length]} to work on` : 'Nothing major to fix'),
        h('p', { class: 'focus-sub' }, F.length ? mix.charAt(0).toUpperCase() + mix.slice(1) + '.' : 'Every pattern we measure sits close to the tour range.')));
    const imgs = {};
    // the fixes are rows; one is open at a time, the first to begin with
    let rows = [];
    const toggle = (i) => { play('tap'); haptic('select'); rows.forEach((r, j) => r.setOpen?.(j === i ? !r.isOpen() : false)); };
    rows = F.map((f, i) => fixRow(f, i, tier === 'snapshot' && i > 0, imgs, toggle));
    rows[0]?.setOpen?.(true);
    wrap.append(h('div', { class: 'fix-rows' }, rows));
    if (T.coach && lesson && F.length) wrap.append(h('blockquote', { class: 'coach-quote' }, h('span', { class: 'eyebrow' }, 'Coach’s note'), h('p', {}, coachNote(lesson))));
    if (D.flight?.lines?.length) {
      wrap.append(h('div', { class: 'flight card pad' }, h('span', { class: 'eyebrow' }, 'Ball flight from your launch data'), D.flight.lines.map((l) => h('p', { class: 'small' }, l.text))));
    }
    // the stills are the golfer's own frames, drawn once (usually while the lesson was being built)
    focusStills(state, S).then((st) => {
      for (const [id, img] of Object.entries(imgs)) {
        if (st[id]?.url) { img.src = st[id].url; img.closest('.fr-still')?.classList.add('ready'); }
      }
    });
    return wrap;
  }

  // ---------- the key checks: head, toward the ball and target, arm structure, rotation ----------
  // Read out on every swing lesson, the free check too: each says what was measured and how it compares,
  // and a check this video cannot make says which camera would.
  function checksSection() {
    let C = D.checks;
    if (C === undefined) { try { C = D.checks = keyChecks(R, D.findings); } catch (e) { console.warn('key checks skipped', e); C = null; } }
    if (!C?.groups?.length) return null;
    const all = C.groups.flatMap((g) => g.items);
    const n = (st) => all.filter((i) => i.status === st).length;
    const nOff = n('off'), nWatch = n('watch'), nGood = n('good'), nUnseen = n('unseen');
    const word = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    const sub = [nOff ? word(nOff, 'to work on', 'to work on') : '', nWatch ? word(nWatch, 'to watch', 'to watch') : '', nGood ? word(nGood, 'looks good', 'look good') : '']
      .filter(Boolean).join(', ');
    const focusIdx = (id) => (D.focus || []).findIndex((f) => f.id === id);
    const statusChip = (st) => h('span', { class: 'ck-st ' + st }, h('i', { 'aria-hidden': 'true' }), CHECK_STATUS[st].text);
    const card = (gr) => {
      const list = h('ul', { class: 'ck-list' });
      // a group this video cannot see at all is one line, not a column of grey rows
      if (gr.status === 'unseen') {
        // one plain line: the camera that would show these (a check needing both is covered by either missing one)
        const need = gr.items.some((i) => i.needs === 'fo') ? 'Needs the face-on video.' : gr.items.some((i) => i.needs === 'dtl') ? 'Needs the down-the-line video.' : gr.items[0]?.text || '';
        return h('article', { class: 'ck-card unseen', 'aria-label': gr.title },
          h('header', { class: 'ck-hd' }, h('h3', {}, gr.title), statusChip('unseen')),
          h('p', { class: 'ck-q' }, gr.question), h('p', { class: 'ck-all' }, gr.items.map((i) => i.label).join(', ') + '. ', h('b', {}, need)));
      }
      for (const it of gr.items) {
        if (it.status === 'unseen') {
          list.append(h('li', { class: 'ck-item unseen' }, h('div', { class: 'ck-row' }, h('i', { class: 'ck-dot', 'aria-hidden': 'true' }), h('span', { class: 'ck-l' }, it.label), h('span', { class: 'ck-v' }, CHECK_STATUS.unseen.text)), h('p', { class: 'ck-need' }, it.text)));
          continue;
        }
        const fi = it.finding ? focusIdx(it.finding) : -1;
        const acts = h('div', { class: 'ck-acts' },
          it.P ? h('button', { class: 'btn ghost ck-watch', 'aria-label': `Watch ${posName(it.P)} in the player`, onclick: () => { play('tap'); haptic('select'); jumpTo(it.P); } }, icon('play'), `Watch ${it.P}`) : null,
          fi >= 0 ? h('span', { class: 'ck-fix' }, `Fix ${fi + 1} in your focus`) : null);
        const det = h('details', { class: 'ck-det' },
          h('summary', { class: 'ck-row' }, h('i', { class: 'ck-dot', 'aria-hidden': 'true' }), h('span', { class: 'ck-l' }, it.label), h('span', { class: 'ck-v num' }, it.value || CHECK_STATUS[it.status].text)),
          h('div', { class: 'ck-body' }, h('p', {}, it.text),
            it.ref || it.rough ? h('p', { class: 'ck-ref' }, [it.ref, it.rough ? 'estimate' : ''].filter(Boolean).join(' · ')) : null, acts));
        // what needs attention is open; what looks good is a tap away
        if (it.status !== 'good') det.open = true;
        list.append(h('li', { class: 'ck-item ' + it.status }, det));
      }
      return h('article', { class: 'ck-card ' + gr.status, 'aria-label': gr.title },
        h('header', { class: 'ck-hd' }, h('h3', {}, gr.title), statusChip(gr.status)),
        h('p', { class: 'ck-q' }, gr.question), list);
    };
    const cams = !C.two ? (R.views.fo ? 'Add a down-the-line video to see the rest.' : R.views.dtl ? 'Add a face-on video to see the rest.' : '') : '';
    return h('section', { class: 'checks sec', 'aria-labelledby': 'checks-h' },
      h('div', { class: 'focus-hd' },
        h('span', { class: 'sec-tab' }, h('b', {}, '02'), 'Key checks'),
        h('h2', { id: 'checks-h', class: 'checks-title' }, 'Head, hips, arms, ', h('em', {}, 'turn')),
        h('p', { class: 'focus-sub' }, (sub ? sub.charAt(0).toUpperCase() + sub.slice(1) + '.' : '') + (nUnseen ? ` ${word(nUnseen, 'check needs', 'checks need')} another camera angle. ${cams}` : ''))),
      h('div', { class: 'ck-grid' }, C.groups.map(card)));
  }

  function fixRow(f, i, locked, imgs, onToggle) {
    const ev = f.evidence?.[0];
    const P = ev?.P;
    const img = h('img', { alt: '', decoding: 'async' });
    imgs[f.id] = img;
    const still = h('span', { class: 'fr-still' }, img);
    const quick = f.effort === 'quick';
    const meta = h('div', { class: 'fix-meta' },
      h('span', { class: 'effort ' + (quick ? 'quick' : 'change') },
        h('span', { class: 'bars', 'aria-hidden': 'true' }, h('i', { class: 'on' }), h('i', { class: quick ? '' : 'on' }), h('i')),
        quick ? 'Quick fix' : kind === 'swing' ? 'Swing change' : 'Stroke change'),
      h('span', { class: 'fix-area' }, f.area));
    const chev = () => s('svg', { class: 'fr-chev', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M6 9l6 6 6-6' }));
    if (locked) {
      return h('article', { class: 'fix-row is-locked' },
        h('div', { class: 'fr-head' }, still, h('span', { class: 'fr-t' }, meta, h('span', { class: 'fix-lock' }, lock(), `Fix ${i + 1} is in your lesson`))));
    }
    const tour = ev?.ref?.tour;
    const meas = ev && tour ? h('span', { class: 'fr-meas' }, `${ev.label} `, h('b', { class: 'num' }, fmtVal(ev.v, ev.unit)), ` · tour ${fmtVal(tour.lo, ev.unit)} to ${fmtVal(tour.hi, ev.unit)}`) : null;
    const head = h('button', { class: 'fr-head', 'aria-expanded': 'false', 'aria-controls': `fr-${f.id}` },
      still, h('span', { class: 'fr-t' }, h('b', { class: 'fr-title' }, f.title), meas), chev());
    const gauge = ev && tour ? h('div', { class: 'fix-gauge' }, tourBand({ v: ev.v, ref: tour, unit: ev.unit, others: refOthers(ev.ref), W: window.innerWidth < 700 ? 300 : 460 })) : null;
    const feel = f.feel ? String(f.feel).replace(/^[“"]|[”"]$/g, '') : '';
    const body = h('div', { class: 'fr-body', id: `fr-${f.id}`, hidden: true }, meta);
    if (T.drills) {
      body.append(h('p', { class: 'fix-do' }, h('b', {}, 'Fix '), firstSentence(f.fix)), gauge);
      if (f.drill) {
        // the drill's first sentence is the drill; the set-up and reps fold away
        const one = firstSentence(f.drill), rest = String(f.drill).slice(one.length).trim();
        body.append(h('div', { class: 'fix-drill' }, h('span', { class: 'eyebrow' }, 'Drill'), h('p', {}, one),
          rest ? h('details', { class: 'drill-more' }, h('summary', {}, 'More on this drill'), h('p', {}, rest)) : null,
          feel ? h('p', { class: 'feel' }, `Feel: “${feel}”`) : null));
      }
    } else {
      body.append(gauge, h('p', { class: 'fix-lock' }, lock(), 'The fix and a drill come with your lesson'));
    }
    const why = h('div', { class: 'fr-why-text', hidden: true },
      h('p', {}, f.what), f.why ? h('p', {}, f.why) : null, f.effect ? h('p', { class: 'muted' }, `What it does to the ball: ${f.effect}`) : null);
    const whyBtn = h('button', { class: 'btn fr-why', 'aria-expanded': 'false', onclick: () => {
      why.hidden = !why.hidden;
      whyBtn.setAttribute('aria-expanded', String(!why.hidden));
    } }, 'Why it matters');
    const watch = P ? h('button', { class: 'btn primary fr-watch', 'aria-label': `Watch ${posName(P)} in the player`, onclick: () => jumpTo(P) }, icon('play'), 'Watch') : null;
    const in3d = fixed3D(f.id);
    const see3d = in3d ? h('button', { class: 'btn fr-3d', 'aria-label': `See the fix on your own swing in 3D, at ${posName(in3d.at)}`, onclick: () => { play('tap'); haptic('select'); show3D(in3d); } }, icon('cube'), 'See it in 3D') : null;
    body.append(h('div', { class: 'fr-acts' }, watch, see3d, whyBtn), why);
    const el = h('article', { class: 'fix-row' }, head, body);
    el.setOpen = (o) => { body.hidden = !o; head.setAttribute('aria-expanded', String(o)); el.classList.toggle('open', o); };
    el.isOpen = () => !body.hidden;
    head.addEventListener('click', () => onToggle(i));
    return el;
  }

  // ---------- what to do next: practise, film again, and what the next lesson picks up ----------
  function nextCard() {
    if (!lesson) return null;
    const nLater = D.later?.length || 0;
    const hasDrills = T.drills && (lesson.fixes || []).some((f) => f.drill);
    const steps = [];
    if (T.plan && hasDrills) steps.push(['Practise', 'Two weeks of short daily sessions on your drills. Ticking one off keeps your streak going.', h('button', { class: 'btn primary', onclick: () => { play('tap'); showTab('plan'); } }, 'Open your plan')]);
    else if (hasDrills) steps.push(['Practise', `Work the drill on ${D.focus.length > 1 ? 'each fix' : 'your fix'} above on your next range sessions.`, null]);
    const rcOpen = lesson.recheckUntil && !lesson.recheckUsed && Date.parse(lesson.recheckUntil) > Date.now();
    const when = D.focus.length ? 'once the fixes feel natural' : 'whenever you want a fresh read';
    steps.push(['Film again', rcOpen
      ? `From the same camera spots ${when}. Your free re-check is open until ${new Date(lesson.recheckUntil).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`
      : `From the same camera spots ${when}, to see what changed.`, null]);
    if (nLater) {
      const areas = [...new Set(D.later.map((f) => f.area))].slice(0, 4);
      steps.push(['Your next lesson', `${nLater === 1 ? 'One more pattern was' : `${nLater} more patterns were`} spotted and saved. Your next lesson picks up from here.`,
        h('div', { class: 'later-areas' }, areas.map((a) => h('span', { class: 'chip' }, lock(), a)))]);
    }
    return h('section', { class: 'next-card sec', 'aria-labelledby': 'next-h' },
      h('span', { class: 'sec-tab' }, h('b', {}, kind === 'swing' && D.checks?.groups?.length ? '03' : '02'), 'Then'),
      h('h2', { id: 'next-h' }, 'What’s ', h('em', {}, 'next')),
      h('ol', { class: 'next-steps' }, steps.map(([t, p, x], i) => h('li', {},
        h('span', { class: 'ns-n num', 'aria-hidden': 'true' }, String(i + 1)),
        h('div', {}, h('h3', {}, t), h('p', {}, p), x)))));
  }

  function aboutCard() {
    const notes = qualityNotes();
    if (D.unconfirmed?.length) notes.push(`Measured with low confidence, so not coached on: ${D.unconfirmed.map((f) => f.title.toLowerCase()).join('; ')}. ${confirmHint(R)}`);
    return h('details', { class: 'disclose about' }, h('summary', {}, 'About this analysis'),
      h('ul', { class: 'small muted' }, notes.map((x) => h('li', {}, x))));
  }

  function lockedPanel(id) {
    const what = {
      numbers: ['Every number', `All ${D.table.length} measurements, position by position, against the tour range, ${kind === 'swing' ? 'the power and classic model swings' : 'the model strokes'}; and the motion charts: ${kind === 'swing' ? 'your kinematic sequence, turn, sway and hand path' : 'shoulder plane, stroke profile, face angle and head movement'}.`],
      briefing: ['The coaching briefing', 'A full written lesson from your coach, built from every measurement and a look at the key frames themselves.'],
    }[id];
    return h('section', { class: 'card pad locked-panel', role: 'tabpanel' },
      h('span', { class: 'lock-badge' }, lock()),
      h('span', { class: 'eyebrow gold' }, 'In-depth lesson'),
      h('h2', {}, what[0]),
      h('p', { class: 'muted' }, what[1]),
      h('ul', { class: 'feat' }, ['All ten positions against tour players', 'Every measurement and motion chart', 'The full written briefing', 'A 2-week practice plan', 'A free re-check swing'].map((x) => h('li', {}, check(), h('span', {}, x)))),
      upgradeButton());
  }

  // =============================================================================================
  // Practice plan (in-depth)
  build.plan = () => {
    const panel = h('div', { class: 'reading', role: 'tabpanel' });
    panel.append(h('span', { class: 'eyebrow' }, 'Your 2-week plan'), h('h1', {}, 'Two weeks, ', h('em', {}, 'then film again')),
      h('p', { class: 'lede' }, 'Short daily sessions on the fixes from this lesson. Ticking off a drill keeps your streak going.'),
      h('div', { class: 'plan-view' }, ...planView(lesson || { fixes: [] })));
    return panel;
  };

  function qualityNotes() {
    const out = [...(R.notes || [])];
    for (const [k, v] of Object.entries(R.views)) {
      out.push(`${VIEW_NAMES[k]}: ${v.tr.idx.length} frames tracked at ${Math.round(v.fs)} frames per real second${v.vs.timeReason ? ` (${v.vs.timeReason})` : ''}.`);
      if (v.sync) out.push(v.sync.method === 'offset' ? `${VIEW_NAMES[k]} synced to ${VIEW_NAMES[R.master].toLowerCase()} by motion (offset ${Math.round(v.sync.offset * 1000)} ms).` : `${VIEW_NAMES[k]} matched to ${VIEW_NAMES[R.master].toLowerCase()} position by position (separate recordings).`);
    }
    if (R.fused) out.push(has3D ? '3D model built from both cameras.' : `One camera (${R.fused.mode}): no 3D model, and rotation is the body model’s estimate.`);
    if (kind === 'swing') out.push(`The score judges each measurement against the tour range for the club you picked (${clubLabel(R.club || '7i').toLowerCase()}), allowing for what video can measure. Values the camera cannot pin down are shown in grey and left out of the score.`);
    out.push('Tour ranges come from published biomechanics and launch-monitor research; model swing values are estimated from tour footage and are approximate.');
    return out;
  }

  // =============================================================================================
  // Positions table
  // Every number in one place, one way of looking at it at a time: a position, the whole table, or the
  // motion charts
  build.numbers = () => {
    const wrap = h('div', { class: 'stack numbers', role: 'tabpanel' });
    const ways = [['pos', kind === 'swing' ? 'By position' : 'By phase'], ['table', 'Full table'], ['charts', 'Motion charts']];
    if (!ways.some(([id]) => id === ws.num)) ws.num = 'pos';
    const seg = h('div', { class: 'seg num-seg', role: 'tablist', 'aria-label': 'How to look at the numbers' });
    const host = h('div', {});
    const built = {};
    const draw = () => {
      clear(seg);
      for (const [id, label] of ways) seg.append(h('button', { role: 'tab', 'aria-selected': String(ws.num === id), 'aria-pressed': String(ws.num === id), onclick: () => { if (ws.num === id) return; ws.num = id; play('tap'); draw(); } }, label));
      if (!built[ws.num]) built[ws.num] = ws.num === 'pos' ? positionDetail() : ws.num === 'table' ? positionsTable() : motionPanel();
      host.replaceChildren(built[ws.num]);
    };
    draw();
    wrap.append(h('div', { class: 'num-hd' }, h('p', { class: 'note' }, `${D.table.length} measurements, each against the tour range for the club. Grey values are ones this video cannot pin down; they are shown but not scored.`), seg), host);
    return wrap;
  };

  function positionsTable() {
    const panel = h('section', { class: 'card pad' });
    const cols = kind === 'swing' ? POSITIONS : ['address', 'top', 'impact', 'finish', 'stroke'];
    const groups = kind === 'swing' ? SWING_GROUPS : PUTT_GROUPS;
    const cat = kind === 'swing' ? SWING_METRICS : PUTT_METRICS;
    const ids = Object.keys(R.metrics).sort((a, b) => {
      const ga = groups.indexOf(R.metrics[a].group ?? cat[a]?.group), gb = groups.indexOf(R.metrics[b].group ?? cat[b]?.group);
      return (ga < 0 ? 99 : ga) - (gb < 0 ? 99 : gb);
    });
    const cell = new Map(D.table.map((r) => [r.id + '|' + r.P, r]));
    const thead = h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Measurement'), cols.map((c) => h('th', { scope: 'col' },
      h('button', { class: 'btn ghost', style: { minHeight: '28px', padding: '2px 8px' }, onclick: () => jumpTo(c), title: `Open ${posName(c)}` }, kind === 'swing' ? c : PHASE_NAMES[c])))));
    const tb = h('tbody');
    let grp = null;
    for (const id of ids) {
      const m = R.metrics[id];
      const g = m.group ?? cat[id]?.group ?? 'Other';
      if (g !== grp) { grp = g; tb.append(h('tr', { class: 'grp' }, h('td', { colspan: cols.length + 1 }, g))); }
      const unit = m.unit ?? cat[id]?.unit ?? '';
      tb.append(h('tr', {}, h('td', { title: m.def || '' }, m.label || id), cols.map((c) => {
        const r = cell.get(id + '|' + c);
        if (!r) return h('td', { class: 'lc' }, '');
        const cls = [r.level === 1 ? 'c1' : r.level === 2 ? 'c2' : '', r.conf < LOW_CONF ? 'lc' : ''].join(' ').trim();
        const tour = r.ref?.tour;
        return h('td', { class: cls || null, title: `${m.label}: ${fmtVal(r.v, unit)}${tour ? `; tour ${fmtVal(tour.lo, unit)} to ${fmtVal(tour.hi, unit)}${r.ref?.build ? ' (adjusted for your build)' : ''}` : ''}; confidence ${Math.round(r.conf * 100)}%` },
          r.level >= 1 ? h('span', { class: 'status ' + STATUS[r.level].cls, style: { marginRight: '4px', verticalAlign: '-1px' } }, icon(STATUS[r.level].ic)) : null,
          fmtVal(r.v, unit),
          tour ? h('span', { class: 'ref' }, `${fmtVal(tour.lo, unit)} to ${fmtVal(tour.hi, unit)}`) : null);
      })));
    }
    panel.append(
      h('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '12px' } },
        h('h2', {}, kind === 'swing' ? 'Every position, P1 to P10' : 'Every phase of the stroke'),
        h('div', { class: 'row small muted' },
          h('span', { class: 'status warn' }, icon('warn'), 'Just outside tour range'),
          h('span', { class: 'status bad' }, icon('bad'), 'Outside tour range'),
          h('span', {}, 'Grey: low confidence, not scored'))),
      h('div', { class: 'ptable-wrap' }, h('table', { class: 'ptable' }, thead, tb)));
    return panel;
  }

  // one position at a time: every measurement against the tour range, the model swings
  function positionDetail() {
    const card = h('section', { class: 'card pad' });
    const seg = h('div', { class: 'seg pseg', role: 'group', 'aria-label': kind === 'swing' ? 'Position' : 'Phase' });
    const rowsBox = h('div', {});
    let sel = posList.some((p) => p.id === ws.sel) ? ws.sel : posList[0].id;
    const draw = () => {
      clear(seg);
      for (const p of posList) seg.append(h('button', { 'aria-pressed': String(sel === p.id), onclick: () => { sel = p.id; draw(); } }, p.short));
      clear(rowsBox);
      const rows = D.table.filter((r) => r.P === sel);
      rowsBox.append(h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'baseline', margin: '14px 0 4px' } },
        h('h2', {}, posName(sel)),
        h('button', { class: 'btn ghost', onclick: () => jumpTo(sel) }, icon('play'), 'Show in the player')));
      rowsBox.append(h('p', { class: 'note' }, kind === 'swing' ? 'Tour range, ▲ P power model, ▲ C classic model' : 'Tour range, ▲ P power model, ▲ A arc model'));
      if (!rows.length) {
        rowsBox.append(h('p', { class: 'empty' }, kind === 'swing' ? 'Nothing is measured at this position with the views you gave.' : 'Nothing is measured in this phase with the views you gave. Try “Whole stroke”, “Top” or “Impact”.'));
        return;
      }
      const groups = kind === 'swing' ? SWING_GROUPS : PUTT_GROUPS;
      const order = (g) => { const i = groups.indexOf(g); return i < 0 ? 99 : i; };
      const byG = new Map();
      for (const r of [...rows].sort((a, b) => order(a.group) - order(b.group))) { if (!byG.has(r.group)) byG.set(r.group, []); byG.get(r.group).push(r); }
      for (const [g, list] of byG) rowsBox.append(h('div', { class: 'mgroup' }, h('h4', {}, g || 'Other'), list.map((r) => metricRow(r, kind))));
    };
    draw();
    card.append(seg, rowsBox);
    return card;
  }

  // =============================================================================================
  // Motion charts
  function motionPanel() {
    const panel = h('div', { class: 'motion' });
    const card = (title, note, chart, caption) => h('section', { class: 'card pad' }, h('h3', {}, title), note ? h('p', { class: 'note', style: { margin: '0 0 12px' } }, note) : null, chart, caption ? h('p', { class: 'small muted', style: { marginBottom: 0 } }, caption) : null);
    const ms = (t) => t * 1000;
    if (kind === 'swing') {
      const seq = R.sequence;
      const mk = ['P4', 'P5', 'P6', 'P7'].map((P) => ({ x: ms(R.P[P].t), label: P }));
      if (seq) {
        const xMin = ms(R.P.P4.t) - 120, xMax = 80;
        const ser = [['Pelvis', 'var(--s1)', seq.pelvis, 'pelvis'], ['Chest', 'var(--s2)', seq.thorax, 'thorax'], ['Lead arm', 'var(--s3)', seq.arm, 'arm'], ['Club', 'var(--s4)', seq.club, 'club']]
          .filter(([, , y]) => y)
          .map(([name, color, y, key]) => ({ name, color, x: seq.t.map(ms), y, peak: seq.peaks[key] ? { x: seq.peaks[key].tMs, y: seq.peaks[key].v } : null }));
        const good = ['pelvis', 'thorax', 'arm', 'club'].filter((k) => seq.peaks[k]).join() === seq.order.join();
        panel.append(card('Kinematic sequence', 'Rotation speed of each segment in the downswing. Efficient swings peak in order: pelvis, chest, arm, club.',
          lineChart({ series: ser, xLabel: 'ms from impact', xUnit: 'ms', unit: '°/s', marks: mk, xMin, xMax, yZero: true, aria: 'Kinematic sequence: rotation speed of pelvis, chest, lead arm and club in the downswing' }),
          `Peak order: ${seq.order.map((k) => ({ pelvis: 'pelvis', thorax: 'chest', arm: 'lead arm', club: 'club' })[k]).join(' → ')}${good ? ', the same order as tour players.' : '. Tour players peak pelvis, chest, arm, then club.'}`));
      }
      const xr = { xMin: R.P.P1.t - 0.25, xMax: R.P.P10.t + 0.25 };
      if (R.series?.pelvis) {
        const T = R.fused.t;
        panel.append(card('Turn through the swing', 'Pelvis and chest rotation from the target line. Positive is closed (turned away from the target).',
          lineChart({ series: [{ name: 'Pelvis', color: 'var(--s1)', x: T, y: R.series.pelvis }, { name: 'Chest', color: 'var(--s2)', x: T, y: R.series.thorax }], xLabel: 's from impact', xUnit: 's', unit: '°', marks: ['P1', 'P4', 'P7', 'P10'].map((P) => ({ x: R.P[P].t, label: P })), ...xr, aria: 'Pelvis and chest rotation over time' })));
      }
      if (R.fused) {
        const F = R.fused, kA = R.P.P1.k;
        const fm = F.t.map((_, k) => frameMetrics(F, k, kA, R.hand));
        if (R.views.fo) panel.append(card('Side to side', 'Movement toward (+) and away from the target since address, face on.',
          lineChart({ series: [{ name: 'Pelvis', color: 'var(--s1)', x: F.t, y: fm.map((m) => m.pelvisSway) }, { name: 'Chest', color: 'var(--s2)', x: F.t, y: fm.map((m) => m.thoraxSway) }, { name: 'Head', color: 'var(--s3)', x: F.t, y: fm.map((m) => m.headSway) }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: ['P4', 'P7'].map((P) => ({ x: R.P[P].t, label: P })), ...xr, aria: 'Pelvis, chest and head sway over time' })));
        if (R.views.dtl) panel.append(card('Toward the ball and up', 'Pelvis movement toward the ball (+) and height change since address. Pelvis moving toward the ball before impact is early extension.',
          lineChart({ series: [{ name: 'Pelvis thrust', color: 'var(--s1)', x: F.t, y: fm.map((m) => m.pelvisThrust) }, { name: 'Pelvis lift', color: 'var(--s2)', x: F.t, y: fm.map((m) => m.pelvisLift) }, { name: 'Head height', color: 'var(--s3)', x: F.t, y: fm.map((m) => m.headLift) }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: ['P4', 'P7'].map((P) => ({ x: R.P[P].t, label: P })), ...xr, aria: 'Pelvis thrust, pelvis lift and head height over time' })));
      }
      const V = R.views.dtl;
      if (V) {
        const E = V.events.P, k1 = E.P1.k, k4 = E.P4.k, k7 = E.P7.k;
        const hp = (k) => { const f = V.canon[k]; const c = V.club?.[k]; const p = c && c.conf > 0.1 ? c.grip : [(f[S.leadWr][0] + f[S.trailWr][0]) / 2, (f[S.leadWr][1] + f[S.trailWr][1]) / 2]; return [p[0] * M_TO_IN, p[1] * M_TO_IN]; };
        const seg = (a, b) => { const o = []; for (let k = a; k <= b; k++) o.push(hp(k)); return o; };
        const ref = [];
        if (V.club?.[k1]) {
          const c = V.club[k1];
          const g = [c.grip[0] * M_TO_IN, c.grip[1] * M_TO_IN], hd = [c.head[0] * M_TO_IN, c.head[1] * M_TO_IN];
          ref.push({ name: 'Shaft plane at address', p0: hd, p1: [hd[0] + (g[0] - hd[0]) * 2.6, hd[1] + (g[1] - hd[1]) * 2.6], color: 'var(--plane)' });
        }
        panel.append(card('Hand path, down the line', 'Where your hands travel going back and coming down. Coming down above the backswing path is over the top; well below it is stuck.',
          pathChart({ paths: [{ name: 'Backswing (P1–P4)', color: 'var(--s1)', pts: seg(k1, k4) }, { name: 'Downswing (P4–P7)', color: 'var(--s2)', pts: seg(k4, k7) }], refLines: ref, xLabel: 'toward the ball (in)', yLabel: 'height (in)', unit: 'in', height: 340 })));
      }
    } else {
      const se = R.series || {};
      const marks = (ph) => (ph ? ['top', 'impact'].filter((p) => ph[p]).map((p) => ({ x: ph[p].t, label: p === 'top' ? 'Top' : 'Impact' })) : []);
      if (se.shoulderDTL && (se.shoulderDTL.back.length || se.shoulderDTL.fwd.length)) {
        const sd = se.shoulderDTL;
        const toIn = (pts) => pts.map((p) => [p[0] * M_TO_IN, p[1] * M_TO_IN]);
        const all = [...sd.back, ...sd.fwd];
        const ext = Math.max(0.03, ...all.map((p) => Math.hypot(p[0], p[1]))) * M_TO_IN;
        const b = sd.beta * Math.PI / 180;
        const mb = R.metrics.shoulderPlaneBack?.values.stroke, mf = R.metrics.shoulderPlaneFwd?.values.stroke;
        const say = (m, part) => (m ? `${part}: ${Math.abs(m.v) < 1.5 ? 'on the reference' : `${fmtVal(Math.abs(m.v), '°')} ${m.v > 0 ? 'steeper (more tilt)' : 'flatter (more turn)'}`}` : null);
        panel.append(card('Shoulder plane, down the line', 'Path of your trail shoulder. The dashed line is a rock exactly perpendicular to your spine angle: above it in the backstroke is tilt, below it is turn.',
          pathChart({ paths: [{ name: 'Backstroke', color: 'var(--s1)', pts: toIn(sd.back) }, { name: 'Forward stroke', color: 'var(--s2)', pts: toIn(sd.fwd) }], refLines: [{ name: 'Perpendicular to spine', p0: [Math.cos(b) * ext, -Math.sin(b) * ext], p1: [-Math.cos(b) * ext, Math.sin(b) * ext], color: 'var(--ink-3)' }], xLabel: 'toward the ball (in)', yLabel: 'up (in)', unit: 'in', height: 320 }),
          [say(mb, 'Backstroke'), say(mf, 'Forward stroke')].filter(Boolean).join('. ') + '.'));
      }
      if (se.tiltFO) panel.append(card('Shoulder tilt, face on', 'Change in the angle of your shoulder line since address. Positive: lead shoulder lower.',
        lineChart({ series: [{ name: 'Shoulder tilt', color: 'var(--s1)', x: se.tiltFO.t, y: se.tiltFO.v }], xLabel: 's from impact', xUnit: 's', unit: '°', yZero: true, marks: marks(se.tiltFO.phases), aria: 'Shoulder tilt over time' })));
      if (se.putterX) panel.append(card('Stroke profile', 'Putter head position along the target line, from address. Backstroke is negative.',
        lineChart({ series: [{ name: 'Putter head', color: 'var(--s1)', x: se.putterX.t, y: se.putterX.x }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: marks(se.putterX.phases), aria: 'Putter head position over time' })));
      if (se.overhead) {
        const o = se.overhead, kA = o.phases.address.k, kF = o.phases.finish?.k ?? o.cx.length - 1;
        const pts = []; for (let k = kA; k <= kF; k++) pts.push([o.cx[k], o.cy[k]]);
        const xs = pts.map((p) => p[0]);
        panel.append(card('Putter path from above', 'Centre of the putter face seen from overhead. The dashed line is the target line through the ball; positive is away from you.',
          pathChart({ paths: [{ name: 'Putter path', color: 'var(--s1)', pts }], refLines: [{ name: 'Target line', p0: [Math.min(...xs), 0], p1: [Math.max(...xs), 0], color: 'var(--plane)' }], xLabel: 'along the target line (in)', yLabel: 'across (in)', unit: 'in', height: 260 })));
        panel.append(card('Face angle', 'Putter face relative to the target line, from overhead. Positive is open.',
          lineChart({ series: [{ name: 'Face angle', color: 'var(--s2)', x: o.t, y: o.face }], xLabel: 's from impact', xUnit: 's', unit: '°', yZero: true, marks: marks(o.phases), aria: 'Face angle over time' })));
      }
      if (se.headFO) panel.append(card('Head movement, face on', 'Head position since address. Tour putters keep it within about 0.3 in until well after impact.',
        lineChart({ series: [{ name: 'Side to side', color: 'var(--s1)', x: se.headFO.t, y: se.headFO.lat }, { name: 'Up and down', color: 'var(--s2)', x: se.headFO.t, y: se.headFO.ver }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: marks(se.headFO.phases), aria: 'Head movement over time' })));
      if (se.wristFO) panel.append(card('Lead wrist, face on', 'Change in the angle between the lead forearm and the shaft. Flat means arms and putter moved as one.',
        lineChart({ series: [{ name: 'Wrist angle', color: 'var(--s1)', x: se.wristFO.t, y: se.wristFO.v }], xLabel: 's from impact', xUnit: 's', unit: '°', yZero: true, marks: marks(se.wristFO.phases), aria: 'Lead wrist angle over time' })));
    }
    if (!panel.children.length) panel.append(h('div', { class: 'card empty' }, 'No motion charts are available for the views you gave.'));
    return panel;
  }

  // =============================================================================================
  // Briefing
  build.briefing = () => {
    const panel = h('div', { class: 'reading', role: 'tabpanel' });
    const stateEl = h('div', { class: 'state', role: 'status' });
    const doc = h('div', { class: 'doc' });
    const actions = h('div', { class: 'row' });
    const seen = h('div');
    panel.append(h('h1', {}, 'Coaching ', h('em', {}, 'briefing')), h('p', { class: 'lede', style: { marginBottom: '8px' } }, kind === 'swing'
      ? `Written from ${Object.keys(R.views).length === 2 ? 'both camera angles' : 'your video'}, every measurement at P1 to P10 and a look at the frames themselves.`
      : 'Written from every camera angle you gave, the stroke measurements and a look at the frames themselves.'), actions, stateEl, doc, seen);
    // the written briefing reads first; the diagnosis behind it folds away in three parts, so the page is
    // the briefing and not the same fixes twice
    const fold = (title, note, card) => h('details', { class: 'disclose brief-fold' }, h('summary', {}, title), note ? h('p', { class: 'note' }, note) : null, card);
    const details = h('section', { class: 'brief-behind' }, h('h2', {}, 'Behind the briefing'));
    const fcard = h('div', { class: 'card' });
    if (!D.focus.length) fcard.append(h('p', { class: 'empty' }, 'No fault patterns were triggered.'));
    D.focus.forEach((f, i) => fcard.append(findingCard(f, i)));
    details.append(fold(`The numbers behind your fixes (${D.focus.length})`, 'The diagnosis this lesson is built on, with the measurements behind each fix.', fcard));
    if (D.later.length) {
      // seen, but held back so the lesson stays on a few things at a time
      const lcard = h('div', { class: 'card' });
      D.later.forEach((f) => lcard.append(findingCard(f, -1)));
      details.append(fold(`Spotted for your next lesson (${D.later.length})`, 'Lower priority than your fixes. Work on those first: some of these often clear up with them.', lcard));
    }
    if (D.unconfirmed?.length) {
      const ucard = h('div', { class: 'card' });
      D.unconfirmed.forEach((f) => ucard.append(findingCard(f, -1)));
      details.append(fold(`Not confirmed by this video (${D.unconfirmed.length})`, `Measured with low confidence, so they are left out of the priorities. ${confirmHint(R)}`, ucard));
    }
    panel.append(details);

    let ctl = null;
    const setState = (spin, text) => { clear(stateEl); if (spin) stateEl.append(h('span', { class: 'spinner' })); if (text) stateEl.append(h('span', {}, text)); };
    const showLocal = (why) => {
      const md = localBriefing(R, D);
      renderMarkdown(doc, md);
      state.briefing = { md, local: true, why };
      setState(false, why);
    };
    const drawActions = (running) => {
      clear(actions);
      if (running) actions.append(h('button', { class: 'btn', onclick: () => ctl && ctl.abort() }, 'Stop'));
      else if (state.briefing && !state.briefing.local) actions.append(h('button', { class: 'btn', onclick: () => run(true) }, 'Write it again'));
      else if (state.briefing && state.briefing.retry) actions.append(h('button', { class: 'btn', onclick: () => run(true) }, 'Try Claude again'));
    };
    const showSeen = (vis) => {
      clear(seen);
      if (!vis) return;
      const li = [];
      if (vis.tracking && vis.tracking.issues?.length) li.push(...vis.tracking.issues.map((x) => ['Tracking', x]));
      for (const k of ['face', 'grip', 'setup']) if (typeof vis[k] === 'string' && vis[k]) li.push([{ face: kind === 'swing' ? 'Clubface' : 'Putter face', grip: 'Grip', setup: 'Set-up' }[k], vis[k]]);
      for (const o of vis.observations || []) if (o && o.note) li.push([`${VIEW_NAMES[o.view] || ''} ${o.position || ''}`.trim(), o.note]);
      for (const x of vis.extra || []) if (x && x.title) li.push([x.title, x.evidence || '']);
      if (!li.length) return;
      seen.append(h('details', { class: 'disclose', style: { marginTop: '28px' } }, h('summary', {}, 'What Claude saw in the frames'),
        h('dl', { class: 'small', style: { display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px 14px', marginTop: '12px' } }, li.flatMap(([a, b]) => [h('dt', { class: 'muted' }, String(a)), h('dd', { style: { margin: 0 } }, String(b))]))));
    };

    async function run(force) {
      if (state.briefing && !force) {
        renderMarkdown(doc, state.briefing.md);
        if (state.briefing.why) setState(false, state.briefing.why); else setState(false, '');
        showSeen(state.briefing.visual);
        drawActions(false);
        return;
      }
      setState(true, 'Connecting to Claude');
      const sample = await getSample();
      if (!sample) { showLocal('Claude is not available on this page, so this briefing is built from the measurement rules.'); drawActions(false); return; }
      ctl = new AbortController();
      disposers.push(() => ctl && ctl.abort());
      drawActions(true);
      clear(doc); clear(seen);
      let visual = null;
      try {
        setState(true, 'Collecting the key frames');
        const frames = await keyFrames(R, { maxSide: 900 });
        setState(true, `Looking at ${Math.min(frames.length, 20)} frames from your ${kind === 'swing' ? 'swing' : 'stroke'}`);
        try { visual = await visualReview(sample, R, D, frames, { signal: ctl.signal, onStatus: (t) => setState(true, t) }); } catch (e) {
          if (e && (e.name === 'AbortError' || e.code === 'aborted')) throw e;
          if (e && (e.code === 'not_granted' || e.code === 'sampling_disabled' || e.code === 'rate_limited' || e.code === 'session_expired')) throw e;
          visual = null; // the written briefing still works from the numbers
        }
        showSeen(visual);
        setState(true, 'Writing the briefing. This takes a minute or two.');
        let md = '';
        let pending = false;
        const res = await writeBriefing(sample, R, D, visual, R.launch, {
          signal: ctl.signal,
          onText: ({ text }) => {
            md = text;
            if (pending) return;
            pending = true;
            requestAnimationFrame(() => { pending = false; renderMarkdown(doc, md); });
          },
        });
        md = res && res.text ? res.text : md;
        renderMarkdown(doc, md);
        state.briefing = { md, local: false, visual, why: res && res.truncated ? 'The briefing was cut short by the length limit.' : '' };
        setState(false, state.briefing.why);
      } catch (e) {
        if (e && (e.name === 'AbortError' || e.code === 'aborted')) {
          const partial = doc.textContent.trim();
          setState(false, partial ? 'Stopped. What was written so far is below.' : 'Stopped.');
          if (!partial) showLocal('Stopped. The rule-based briefing is below.');
        } else {
          const msg = (e && SAMPLE_ERRORS[e.code]) || 'Something went wrong while writing the briefing. The rule-based briefing is below.';
          showLocal(msg);
          state.briefing.retry = e && (e.code === 'rate_limited' || e.code === 'upstream_error' || !e.code);
        }
      } finally {
        ctl = null;
        drawActions(false);
      }
    }
    run(false);
    return panel;
  };

  drawTabs();
  showTab(ws.tab);
}

// ---------------------------------------------------------------------------------------------

function clubLabel(c) {
  return ({ driver: 'Driver', '3w': '3 wood', '5w': '5 wood', hybrid: 'Hybrid', pw: 'Pitching wedge', gw: 'Gap wedge', sw: 'Sand wedge', lw: 'Lob wedge' })[c] || (/^\di$/.test(c || '') ? `${c[0]} iron` : c || '');
}

function confWord(c) {
  return c >= 0.7 ? 'High confidence' : c >= LOW_CONF ? 'Medium confidence' : 'Low confidence: estimate';
}

function statusTag(level, text) {
  const s = STATUS[level];
  return h('span', { class: 'status ' + s.cls }, icon(s.ic), text || s.text);
}

/** The model players marked on a tour band: power and classic swings, and the arc stroke for putting. */
function refOthers(ref) {
  const others = [];
  if (ref?.power && isNum(ref.power.mean)) others.push({ v: ref.power.mean, name: 'Power model', short: 'P' });
  if (ref?.classic && isNum(ref.classic.mean)) others.push({ v: ref.classic.mean, name: 'Classic model', short: 'C' });
  if (ref?.arc && isNum(ref.arc.mean)) others.push({ v: ref.arc.mean, name: 'Arc model', short: 'A' });
  return others;
}

const firstSentence = (t) => { const m = String(t || '').match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : String(t || ''); };

function metricRow(r, kind) {
  const unit = r.unit || '';
  const ref = r.ref;
  const others = refOthers(ref);
  const cat = (kind === 'swing' ? SWING_METRICS : PUTT_METRICS)[r.id] || {};
  const signs = [cat.pos ? `+ ${cat.pos}` : '', cat.neg ? `− ${cat.neg}` : ''].filter(Boolean).join(' · ');
  const low = r.conf < LOW_CONF;
  // a value the video cannot pin down is shown, but its status is grey: it is not scored or coached on
  const st = r.level < 0 ? h('span', { class: 'note' }, 'No tour data')
    : low ? h('span', { class: 'note' }, `${['Tour range', 'Just outside', 'Outside'][r.level] || 'Outside'} · not scored`)
      : statusTag(r.level);
  return h('div', { class: 'mrow' + (low ? ' lowconf' : ''), title: cat.def || '' },
    h('div', { class: 'nm' }, r.label, h('small', {}, [signs, low ? 'estimate' : ''].filter(Boolean).join(' · ') || ' ')),
    h('div', { class: 'val' }, fmtVal(r.v, unit), h('small', {}, st)),
    tourBand({ v: r.v, ref: ref?.tour || null, unit, others }));
}

function findingCard(f, i) {
  const dl = h('dl', {});
  const add = (k, v) => { if (v) dl.append(h('dt', {}, k), h('dd', {}, v)); };
  add('Why', f.why); add('Ball flight', f.effect); add('Common cause', f.cause); add('The fix', f.fix); add('Drill', f.drill); add('Feel', f.feel); add('Model', f.model);
  return h('article', { class: 'finding' },
    h('div', { class: 'hd' }, h('span', { class: 'rank' }, i >= 0 ? `${i + 1} · ${f.area}` : f.area), h('span', { class: 'conf' }, `${Math.round(f.confidence * 100)}% confidence`)),
    h('h3', { style: { marginTop: '4px' } }, f.title),
    h('p', {}, f.what),
    h('div', { class: 'ev' }, f.evidence.map((e) => h('span', { class: 'chip', title: e.ref?.tour ? `Tour ${fmtVal(e.ref.tour.lo, e.unit)} to ${fmtVal(e.ref.tour.hi, e.unit)}` : '' }, `${e.label} ${/^P\d/.test(e.P) ? e.P : PHASE_NAMES[e.P] || e.P}: ${fmtVal(e.v, e.unit)}${e.source ? ' (launch monitor)' : ''}`))),
    dl);
}
