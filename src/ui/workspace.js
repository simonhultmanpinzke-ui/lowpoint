// The lesson: the swing studio (videos, 3D, sequence and live numbers), the score and the fixes, every measurement against the
// tour, the positions table, motion charts and the coaching briefing.
import { h, s, clear, icon, fmtVal, fmtRange } from './dom.js';
import { units, dateLang } from './units.js';
import { createStudio } from './studio.js';
import { focusStills } from './overlay.js';
import { tourBand, lineChart, pathChart } from './charts.js';
import { diagnose } from '../engine/diagnose.js';
import { idealSwing } from '../engine/ideal.js';
import { describeBuild } from '../engine/build.js';
import { frameMetrics, P_NAMES, SWING_METRICS } from '../engine/metrics.js';
import { PHASE_NAMES, PUTT_METRICS } from '../engine/putting.js';
import { VIEW_NAMES, keyFrames } from '../engine/analysis.js';
import { sides } from '../engine/geometry.js';
import { getSample, visualReview, writeBriefing, localBriefing, confirmHint, renderMarkdown, SAMPLE_ERRORS } from '../coach/briefing.js';
import { isNum, M_TO_IN } from '../util/math.js';
import { lessonById } from '../store/wallet.js';
import { LESSON_TIERS, PRODUCTS } from '../store/catalog.js';
import { scoreWord } from '../store/rewards.js';
import { priceOf } from '../store/purchases.js';
import { scoreDial, lock, check, reduced } from './sheet.js';
import { lessonHero } from './lesson/hero.js';
import { swingFrames } from './lesson/frames.js';
import { swingStops, countsAt } from './lesson/stops.js';
import { fixRow } from './lesson/fix.js';
import { nextTiles } from './lesson/next.js';
import { bestUnlock, applyUnlock, purchaseUnlock, coachNote, rescoreLesson, CLUB_LIST, sameScoring } from './reveal.js';
import { scoreDiagnosis, SCORE_MIN_CONF } from '../engine/score.js';
import { planView, sinceCard } from './home.js';
import { pickBeside, openBeside, besides, dayOf } from './compare.js';
import { putOnHome, onHome, pickNumber } from './measure.js';
import { shotCard } from './monitor.js';
import { shotFrom } from '../monitors/shot.js';
import { play, haptic } from './sound.js';
import { barsOver } from '../native/bars.js';

let cleanup = null;
export function disposeWorkspace() { if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; } }

const SWING_GROUPS = ['Setup', 'Rotation', 'Body motion', 'Posture', 'Head', 'Lower body', 'Arms & wrists', 'Club', 'Plane', 'Sequence & tempo'];
const PUTT_GROUPS = ['Shoulders: tilt vs turn', 'Face & path', 'Strike', 'Rhythm', 'Arms & wrists', 'Stability', 'Set-up'];
const STATUS = [
  { cls: 'good', ic: 'good', text: 'Tour range' },
  { cls: 'warn', ic: 'warn', text: 'Just outside' },
  { cls: 'bad', ic: 'bad', text: 'Outside' },
];
// grey in the tables: shown, but too unsure to score or coach on
const LOW_CONF = SCORE_MIN_CONF;

/** fixClub: opens the page where the club can be put right by hand, or null when these clips are not at hand */
export function renderWorkspace(root, state, { go, back, fixClub = null }) {
  disposeWorkspace();
  const R = state.result;
  if (!state.diag) state.diag = diagnose(R, R.launch);
  const D = state.diag;
  const kind = R.kind;
  const S = sides(R.hand);
  const ws = state.ws || (state.ws = {
    tab: state.revealFly ? 'lesson' : 'swing', sel: kind === 'swing' ? 'P4' : 'top', T: null,
  });
  const disposers = [];
  cleanup = () => disposers.forEach((f) => f());
  const lesson = state.sample || (state.lessonId ? lessonById(state.lessonId) : null);
  const tier = lesson?.tier || 'snapshot';
  const T = LESSON_TIERS[tier];
  const full = !!T.positions;
  const views = Object.keys(R.views);
  // in 3D from both cameras, or from one where the body was solved as one moving skeleton (engine/body3d.js)
  const has3D = R.fused?.mode === 'two-view' || !!R.fused?.solved;
  // the fixed swing: the golfer's own 3D swing with the fixes this lesson shows (the free check shows the first)
  let ideal = null;
  if (has3D) {
    try { ideal = idealSwing(R, (D.focus || []).filter((f, i) => !(tier === 'snapshot' && i > 0))); } catch (e) { console.warn('fixed swing skipped', e); }
  }
  const fixed3D = (id) => ideal?.applied?.find((a) => a.id === id) || null;
  let studio = null;

  // ---------- positions ----------
  const posList = swingStops(R);
  const posName = (id) => (kind === 'swing' ? `${id} · ${P_NAMES[id]}` : PHASE_NAMES[id] || id);
  if (!isNum(ws.T)) ws.T = (posList.find((p) => p.id === ws.sel && isNum(p.t)) || posList[0]).t;

  // ---------- frame ----------
  // three sections: the swing by itself on the whole screen, the lesson (the score and the fixes) and every number. The written
  // briefing and the practice plan are pages of the lesson, opened from it.
  const tabs = [['swing', kind === 'swing' ? 'Swing' : 'Stroke'], ['lesson', 'Lesson'], ['numbers', 'Numbers']], pages = ['briefing', ...(T.plan ? ['plan'] : [])];
  const lockedTab = (id) => !full && (id === 'numbers' || id === 'briefing');
  if (!tabs.some(([id]) => id === ws.tab) && !pages.includes(ws.tab)) ws.tab = 'lesson';
  const lit = () => (pages.includes(ws.tab) ? 'lesson' : ws.tab);
  const tabSeg = h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Sections' });
  const panels = {};
  // the selected section sits on a pill that slides to the tab you pick
  const tabBtns = {};
  const segPill = h('span', { class: 'pill', 'aria-hidden': 'true' });
  let pillPlaced = false;
  const placePill = () => {
    const b = tabBtns[lit()];
    if (!b || !b.offsetWidth) return;
    if (!pillPlaced) segPill.style.transition = 'none';
    segPill.style.width = b.offsetWidth + 'px';
    segPill.style.height = b.offsetHeight + 'px'; segPill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
    if (!pillPlaced) { void segPill.offsetWidth; segPill.style.transition = ''; pillPlaced = true; }
  };
  const drawTabs = () => {
    if (!tabSeg.childElementCount) {
      tabSeg.classList.add('has-pill');
      tabSeg.append(segPill);
      for (const [id, label] of tabs) {
        tabBtns[id] = h('button', { role: 'tab', onclick: () => { if (ws.tab === id) { window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); return; } play('tap'); haptic('select'); showTab(id); } }, label, lockedTab(id) ? lock() : null);
        tabSeg.append(tabBtns[id]);
      }
      new ResizeObserver(() => placePill()).observe(tabSeg);
    }
    for (const [id] of tabs) { tabBtns[id].setAttribute('aria-selected', String(lit() === id)); tabBtns[id].setAttribute('aria-pressed', String(lit() === id)); }
    requestAnimationFrame(placePill);
  };
  const body = h('main', { class: 'page wide' });
  // one slim bar: back, the sections, and sharing the picture of the swing
  const backT = h('span', {}), backB = h('button', { type: 'button', class: 'ws-ib', onclick: () => { const to = pages.includes(ws.tab) ? 'lesson' : came; if (to) { play('tap'); showTab(to); } else go(...back.to); } }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M15 5l-7 7 7 7' })), backT);
  const shareB = h('button', { type: 'button', class: 'ws-ib ws-share', 'aria-label': 'Share a picture of this', onclick: () => { play('tap'); studio?.share(); } }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M12 14.5V3.8M8 7.4l4-3.9 4 3.9M7.4 10.8H5.6v9.4h12.8v-9.4h-1.8' })));
  root.append(h('header', { class: 'ws-bar' }, backB, tabSeg, shareB), body);
  const page = document.documentElement, at = {}; let came = null; // the section a tap on a fix or a position left from
  disposers.push(() => { delete page.dataset.tab; delete root.dataset.bare; });
  // inches or centimetres, changed in the player: the pages already written are written again when they are next opened
  const rewrite = () => { for (const id of Object.keys(panels)) if (id !== 'swing') { panels[id].remove(); delete panels[id]; } if (ws.tab !== 'swing') showTab(ws.tab, came); };
  document.addEventListener('lowpoint:units', rewrite); disposers.push(() => document.removeEventListener('lowpoint:units', rewrite));

  function showTab(id, by = null) {
    const from = ws.tab, first = !Object.keys(panels).length; if (!first) at[from] = window.scrollY;
    ws.tab = id; page.dataset.tab = id; barsOver(id === 'swing'); const sub = pages.includes(id); came = by;
    backB.setAttribute('aria-label', `Back to ${sub || came === 'lesson' ? 'the lesson' : came ? 'the numbers' : back.name}`); drawTabs();
    if (!panels[id]) { panels[id] = lockedTab(id) ? lockedPanel(id) : build[id](); body.append(panels[id]); }
    for (const [k, el] of Object.entries(panels)) el.classList.toggle('hidden', k !== id);
    if (id !== 'swing') { stop(); studio?.clean(false); (id === 'lesson' ? hero : numLook)?.more(); } else studio?.place();
    if (!first && id !== 'swing') { const el = panels[id]; el.classList.remove('screen-in'); void el.offsetWidth; el.classList.add('screen-in'); el.addEventListener('animationend', () => el.classList.remove('screen-in'), { once: true }); }
    window.scrollTo(0, sub ? 0 : at[id] || 0); // a section is where you left it
  }

  // =============================================================================================
  // Analysis
  let stop = () => {};
  const build = {};
  build.swing = () => {
    const seen = (D.focus || []).filter((f, i) => !(tier === 'snapshot' && i > 0));
    studio = createStudio({
      R, ws, S, posList, ideal,
      fixes: seen.map((f) => ({ title: f.title, P: f.evidence?.[0]?.P, a: fixed3D(f.id) })),
      clubName: kind === 'swing' ? clubLabel(R.club) : '', counts: (P) => (full ? countsAt(D, P) : [0, 0, 0]),
      onDraw: (view, t) => { const f = R.views[view]?.vs?.src?.file; if (f) go('draw', { from: 'workspace', clip: state.sample ? { id: null, sample: true, name: 'Sample swing', view, blob: f, at: t } : { id: state.lessonId ? `${state.lessonId}:${view}` : null, lessonId: state.lessonId, kept: true, name: 'Your swing', view, blob: f, at: t } }); },
      pickOther: () => pickBeside(R, state.sample ? { sample: true } : { id: lesson?.id, at: lesson?.at }),
      locked: !full, onUnlock: unlock, onFixClub: fixClub, onPos: (id) => { ws.sel = id; }, onClean: (v) => { if (v) root.dataset.bare = '1'; else delete root.dataset.bare; },
    });
    stop = studio.stop;
    disposers.push(() => studio.dispose());
    return h('div', { class: 'swing-page', role: 'tabpanel' }, studio.el);
  };
  // from the lesson and the numbers to the swing: a position, or a fix on the golfer's own swing in 3D
  const land = () => { studio.el.classList.remove('landed'); void studio.el.offsetWidth; studio.el.classList.add('landed'); };
  const jumpTo = (P) => { showTab('swing', ws.tab); ws.sel = P; studio.selectPos(P); land(); };
  const show3D = (a) => { showTab('swing', ws.tab); studio.showFix(a); land(); };

  build.lesson = () => {
    const rest = h('div', { class: 'lw-rest' }), main = h('div', { class: 'lesson-main lw', role: 'tabpanel' });
    const angle = { fo: 'face on', dtl: 'down the line', oh: 'from above' };
    const past = lesson?.at && !state.sample && dayOf(lesson.at) !== dayOf(Date.now()) ? dayOf(lesson.at) : null;
    main.append(h('p', { class: 'ws-what' }, [state.sample ? 'Sample swing' : past || (kind === 'swing' ? 'Full swing' : 'Putting'), ...(kind === 'swing' ? [clubLabel(R.club)] : []), views.length > 1 ? 'both angles' : angle[views[0]]].filter(Boolean).join(', ')));
    if (lesson) main.append(scoreStrip());
    main.append(rest);
    const sn = sinceCard(lesson); if (sn) { rest.append(sn); beside(sn, lesson.since); }
    rest.append(focusSection());
    const more = nextTiles({ lesson, later: [...new Set(D.later.map((f) => f.area))].slice(0, 4), nLater: D.later?.length || 0, plan: T.plan && T.drills && (lesson?.fixes || []).some((f) => f.drill) ? () => showTab('plan') : null, brief: () => showTab('briefing'), briefLocked: lockedTab('briefing'), go });
    if (more) rest.append(more);
    if (state.sample) rest.append(h('p', { class: 'need3d' }, icon('cube'), h('span', {}, h('b', {}, 'A sample swing. '), 'The golfer is computer-made and moves with real motion capture. Try everything on it, then ', h('button', { type: 'button', class: 'linkish', onclick: () => { play('tap'); go('record'); } }, 'film your own'), '.')));
    if (R.fused?.mode !== 'two-view' && kind === 'swing') {
      rest.append(h('p', { class: 'need3d' }, icon('cube'), h('span', {}, h('b', {}, 'One camera sees most of it. '), `Film ${R.views.fo ? 'down the line' : 'face on'} at the same time and every turn and tilt is measured from both sides.`)));
    }

    // the golfer's build, and which tour ranges it moved; then how this analysis was made
    const bd = kind === 'swing' ? describeBuild(R.build) : null;
    rest.append(h('div', { class: 'lw-small' }, bd ? h('details', { class: 'disclose build-note' },
      h('summary', {}, 'Your build', h('span', { class: 'note' }, bd.sure)),
      h('ul', { class: 'build-lines' }, bd.lines.map((l) => h('li', {}, l))),
      h('p', { class: 'note' }, bd.moved.length
        ? `Golfers are built differently, so the tour ranges were adjusted for you: ${bd.moved.join('; ')}. Your score and fixes use the adjusted ranges.`
        : 'Nothing about your build moved the tour ranges in this lesson.')) : null, aboutCard()));
    return main;
  };

  /** under what became of the last lesson's fixes: that swing beside this one, where this phone still has it */
  async function beside(card, was) {
    if (!(await besides(R, lesson.id)).some((x) => x.id === was.id)) return;
    const b = h('button', { type: 'button', class: 'btn sm', onclick: async () => { play('tap'); b.disabled = true; const x = await openBeside(was.id, was.at, lesson.at); b.disabled = false; if (!b.isConnected) { x?.close(); return; } if (x) { showTab('swing', 'lesson'); studio.compare(x); land(); } } }, kind === 'putt' ? 'See both strokes' : 'See both swings');
    card.append(h('p', { class: 'since-see' }, b));
  }

  /** what the studio keeps for Pro: a credit is the golfer's to spend, so it only points at the button for it */
  async function unlock() {
    if (!lesson) return;
    if (bestUnlock(lesson, 'indepth')) { showTab('lesson'); document.querySelector('.strip-actions')?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' }); return; }
    const l = await purchaseUnlock(lesson, 'indepth', { views, reason: 'Pro opens this lesson in full, and every lesson after it.' });
    if (l) setTimeout(() => go('workspace'), reduced() ? 0 : 700);
  }

  // ---------- the score, on the golfer's own swing ----------
  // The picture runs through the swing with the score on it (lesson/hero.js); under it one line says how the measurements sit against
  // the tour, and opens the rest: the counts, where the points went, the club it was judged as. What unlocks more is never folded.
  let hero = null, numLook = null; disposers.push(() => hero?.dispose());
  const counts = (P) => countsAt(D, P);
  const stopsOf = () => posList.map((p) => ({ ...p, name: posName(p.id).replace(' · ', ' '), n: counts(p.id) }));
  function scoreStrip() {
    const label = kind === 'swing' ? 'Swing score' : 'Putting score';
    const dial = scoreDial({ label }); let landed = null;
    dial.set(lesson.score);
    dial.el.setAttribute('aria-label', `${label}: ${lesson.score} out of 100`);
    // the unlock screen's dial flies in and lands here
    if (state.revealFly) {
      dial.el.classList.add('await');
      landed = new Promise((res) => { const land = () => { dial.el.classList.remove('await'); document.removeEventListener('tourline:landed', land); res(); }; document.addEventListener('tourline:landed', land); disposers.push(land); });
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
        h('b', { class: 'num' }, `${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${Math.abs(dv)}`), ` since ${new Date(rc.at).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' })}`);
    }
    const from = { free: 'Your first lesson, on us', recheck: 'Your free re-check', pro: 'Included with Pro', member: 'Member lesson', 'credit-indepth': 'Lesson credit', 'credit-lesson': 'Lesson credit' }[lesson.unlockedBy];
    const more = h('div', { class: 'strip-more', id: 'strip-more', hidden: true }, key, lostBox, clubBox,
      h('div', { class: 'side-tier' }, h('span', { class: 'tier-badge ' + tier }, tier === 'snapshot' ? 'Free quick check' : T.name), from && tier !== 'snapshot' ? h('span', { class: 'note' }, from) : null));
    const head = h('button', { class: 'strip-head', 'aria-expanded': 'false', 'aria-controls': 'strip-more' }, h('span', { class: 'strip-txt' }, line, bar),
      s('svg', { class: 'strip-chev', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M6 9l6 6 6-6' })));
    head.addEventListener('click', () => {
      const open = more.hidden; more.hidden = !open; head.setAttribute('aria-expanded', String(open)); play('tap'); haptic('select');
      if (open && !reduced()) more.animate([{ height: '0px', opacity: 0, overflow: 'hidden' }, { height: `${more.offsetHeight}px`, opacity: 1, overflow: 'hidden' }], { duration: 480, easing: 'cubic-bezier(.16,1,.3,1)' });
    });
    const actions = sideActions(), fix1 = D.focus?.[0]?.evidence?.[0]?.P, stops = stopsOf().filter((p) => isNum(p.t));
    hero = lessonHero({ R, stops, start: stops.some((q) => q.id === fix1) ? fix1 : kind === 'swing' ? 'P7' : 'impact', dial: dial.el, word: h('span', { class: 'side-word' }, scoreWord(lesson.score)), sub: delta, open: jumpTo, may: () => ws.tab !== 'swing', after: landed });
    return h('section', { class: 'score-strip', 'aria-label': 'Your score' }, hero.el, head, more, actions ? h('div', { class: 'strip-actions' }, actions) : null);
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
    const wrap = h('section', { class: 'focus sec', 'aria-labelledby': 'focus-h' },
      h('div', { class: 'focus-hd' },
        h('h2', { id: 'focus-h', class: 'focus-title' }, F.length ? `${['', 'One thing', 'Two things', 'Three things'][F.length]} to work on` : 'Nothing major to fix'),
        F.length ? null : h('p', { class: 'focus-sub' }, 'Every pattern we measure sits close to the tour range.')));
    const imgs = {};
    // the fixes are rows; one is open at a time, the first to begin with
    let rows = [];
    const toggle = (i) => { play('tap'); haptic('select'); rows.forEach((r, j) => r.setOpen?.(j === i ? !r.isOpen() : false)); };
    rows = F.map((f, i) => { const in3d = fixed3D(f.id), r = fixRow(f, { i, locked: tier === 'snapshot' && i > 0, swing: kind === 'swing', drills: T.drills, watch: jumpTo, see3d: in3d ? () => show3D(in3d) : null, posName: (P) => posName(P).replace(' · ', ' '), toggle }); imgs[f.id] = r.img; return r; });
    rows[0]?.setOpen?.(true, true);
    if (F.length) wrap.append(h('div', { class: 'fix-rows' }, rows));
    if (T.coach && lesson && F.length) wrap.append(h('blockquote', { class: 'coach-quote' }, h('span', { class: 'eyebrow' }, 'Coach’s note'), h('p', {}, coachNote(lesson))));
    const shot = R.launch && kind === 'swing' ? { ...R.shot, ...shotFrom(R.launch, { left: R.hand === 'left' }) } : null;
    if (shot && (shot.ballSpeed > 0 || shot.clubSpeed > 0)) wrap.append(h('section', { class: 'ws-shot' }, h('h2', { class: 'focus-title' }, 'Your shot'), shotCard(shot), shot.pretend ? h('p', { class: 'note' }, 'From the made-up launch monitor.') : null));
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
    panel.append(h('h1', {}, 'Two weeks, then film again'),
      h('div', { class: 'plan-view' }, ...planView(lesson || { fixes: [] })));
    return panel;
  };

  function qualityNotes() {
    const out = [...(R.notes || [])];
    for (const [k, v] of Object.entries(R.views)) {
      out.push(`${VIEW_NAMES[k]}: ${v.tr.idx.length} frames tracked at ${Math.round(v.fs)} frames per real second${v.vs.timeReason ? ` (${v.vs.timeReason})` : ''}.`);
      if (v.sync) out.push(v.sync.method === 'offset' ? `${VIEW_NAMES[k]} synced to ${VIEW_NAMES[R.master].toLowerCase()} by motion (offset ${Math.round(v.sync.offset * 1000)} ms).` : `${VIEW_NAMES[k]} matched to ${VIEW_NAMES[R.master].toLowerCase()} position by position (separate recordings).`);
    }
    if (R.fused) out.push(R.fused.mode === 'two-view' ? '3D golfer built from both cameras.' : R.fused.solved ? '3D golfer worked out from one camera: turns and tilts are typically 6 to 8 degrees off. Both cameras together come closer.' : `One camera (${R.fused.mode}): no 3D golfer, and rotation is ${R.series?.foTurn ? 'read from the face-on video, as a guide' : 'the body model’s estimate'}.`);
    if (kind === 'swing') out.push(`The score judges each measurement against the tour range for the club you picked (${clubLabel(R.club || '7i').toLowerCase()}), allowing for what video can measure. Values the camera cannot pin down are shown in grey and left out of the score.`);
    out.push('Tour ranges come from published biomechanics and launch-monitor research; model swing values are estimated from tour footage and are approximate.');
    return out;
  }

  // =============================================================================================
  // Positions table
  // Every number in one place, one way of looking at it at a time: a position, the whole table, or the
  // motion charts
  /** a number of this lesson, to follow on Home */
  const homeBtn = (m) => { const on = onHome(m), b = h('button', { type: 'button', class: 'linkish mx-home', disabled: on || null, onclick: () => { putOnHome(m); b.disabled = true; b.textContent = 'On Home'; } }, on ? 'On Home' : 'Follow it on Home'); return b; };
  build.numbers = () => {
    const wrap = h('div', { class: 'stack numbers', role: 'tabpanel' });
    const ways = [['pos', kind === 'swing' ? 'By position' : 'By phase'], ['table', 'Full table'], ['charts', 'Charts']];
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
    wrap.append(h('div', { class: 'num-hd' }, seg), host);
    if (lesson && lesson.id !== 'sample') wrap.append(h('button', { type: 'button', class: 'btn large num-home', onclick: (e) => { const b = e.currentTarget; play('tap'); pickNumber({ title: 'Which number on Home?', done: (m) => { if (!onHome(m)) putOnHome(m); b.textContent = 'On Home. Add another'; } }); } }, 'Follow a number on Home'));
    return wrap;
  };

  // every measurement as one row with a small column for each position, so the whole swing is on the screen's
  // width. A tap on a number writes it out under its row: the tour range, how sure it is, and the way to the swing.
  function positionsTable() {
    const swing = kind === 'swing';
    const cols = swing ? posList.map((p) => p.id) : ['address', 'top', 'impact', 'finish', 'stroke'];
    const groups = swing ? SWING_GROUPS : PUTT_GROUPS;
    const cat = swing ? SWING_METRICS : PUTT_METRICS;
    const ids = Object.keys(R.metrics).sort((a, b) => {
      const ga = groups.indexOf(R.metrics[a].group ?? cat[a]?.group), gb = groups.indexOf(R.metrics[b].group ?? cat[b]?.group);
      return (ga < 0 ? 99 : ga) - (gb < 0 ? 99 : gb);
    });
    const cell = new Map(D.table.map((r) => [r.id + '|' + r.P, r]));
    const panel = h('section', { class: 'card pad mx', style: { '--n': cols.length } });
    const unitName = (u) => (u === '\u00b0' ? 'degrees' : u === '%' ? 'per cent' : u === '×' || u === ': 1' ? '' : u === 'in' ? units() : u || '');
    // a cell is about 32 px wide: whole numbers from 10 up, the unit once beside the name
    const short = (v, unit) => { const f = parseFloat(fmtVal(v, unit).replace('−', '-')); return !Number.isFinite(f) ? '' : Math.abs(f) >= 10 ? String(Math.round(f)).replace('-', '−') : String(f).replace('-', '−'); };
    const range = (r, unit) => { const T = r.ref?.tour; return T ? `Tour ${fmtRange(T.lo, T.hi, unit)}${r.ref?.build ? ', adjusted for your build' : ''}` : 'No tour range for this one'; };
    const lvl = (r) => (r.conf < LOW_CONF ? 'lc' : r.level === 1 ? 'c1' : r.level === 2 ? 'c2' : '');
    const said = (r) => (r.conf < LOW_CONF ? 'less certain, not scored' : r.ref?.tour ? STATUS[r.level]?.text.toLowerCase() || '' : '');
    let open = null;
    const shut = () => { if (!open) return; open.note.remove(); open.btn.setAttribute('aria-expanded', 'false'); open = null; };
    const pick = (btn, row, m, r, unit) => {
      const same = open?.btn === btn;
      shut();
      play('tap');
      if (same) return;
      const st = r.conf < LOW_CONF || !r.ref?.tour ? null : STATUS[r.level];
      const note = h('div', { class: 'mx-note', role: 'status' },
        h('div', {}, h('b', {}, `${posName(r.P)}: ${fmtVal(r.v, unit)}`), st ? h('span', { class: 'status ' + st.cls }, icon(st.ic), st.text) : null),
        h('p', {}, `${range(r, unit)}. ${Math.round(r.conf * 100)}% sure${r.conf < LOW_CONF ? ', so it is not scored' : ''}.`),
        m.def ? h('p', { class: 'mx-def' }, m.def) : null,
        h('button', { class: 'linkish', onclick: () => jumpTo(r.P) }, 'See it in the swing'), lesson && lesson.id !== 'sample' ? homeBtn(`${kind}|${r.id}|${r.P}`) : null);
      row.append(note);
      btn.setAttribute('aria-expanded', 'true');
      open = { btn, note };
    };
    panel.append(h('div', { class: 'mx-key small' }, h('span', {}, h('i', { class: 'c1' }), 'Just outside the tour range'), h('span', {}, h('i', { class: 'c2' }), 'Outside'), h('span', { class: 'muted' }, D.table.some((r) => r.conf < LOW_CONF) ? 'Grey: not scored. Tap a number for more.' : 'Tap a number for more')),
      ...(!ids.some((id) => cols.filter((c) => cell.has(id + '|' + c)).length > 1) ? [] : [h('div', { class: 'mx-head' }, cols.map((c) => h('button', { onclick: () => jumpTo(c), 'aria-label': `See ${posName(c)} in the swing` }, swing ? c : PHASE_NAMES[c])))]));
    let grp = null;
    for (const id of ids) {
      const m = R.metrics[id], g = m.group ?? cat[id]?.group ?? 'Other', unit = m.unit ?? cat[id]?.unit ?? '';
      const got = cols.map((c) => cell.get(id + '|' + c) || null), n = got.filter(Boolean);
      if (!n.length) continue;
      if (g !== grp) { grp = g; panel.append(h('h3', { class: 'mx-grp' }, g)); }
      const name = m.label || id, u = unitName(unit), one = n.length === 1;
      const row = h('div', { class: 'mx-row' + (one ? ' one' : ''), role: 'group', 'aria-label': name });
      const mk = (r, text) => { const b = h('button', { class: 'mx-c num ' + lvl(r) + (text.length > 3 ? ' long' : ''), 'aria-expanded': 'false', 'aria-label': `${posName(r.P)}, ${fmtVal(r.v, unit)}${said(r) ? ', ' + said(r) : ''}` }, text); b.addEventListener('click', () => pick(b, row, m, r, unit)); return b; };
      row.append(h('div', { class: 'mx-name' }, name, u && !one ? h('span', { class: 'mx-u' }, ` ${u}`) : null, one && swing && !name.endsWith(n[0].P) ? h('span', { class: 'mx-u' }, ` ${n[0].P}`) : null));
      // measured at one position only: the number stands beside its name, not alone in a row of ten
      if (one) row.append(mk(n[0], fmtVal(n[0].v, unit)));
      else row.append(h('div', { class: 'mx-cells' }, got.map((r) => (r ? mk(r, short(r.v, unit)) : h('span', {})))));
      panel.append(row);
    }
    return panel;
  }

  // one position at a time, with its picture: a finger along the row goes through the swing and the numbers follow
  function positionDetail() {
    const rank = (r) => (r.level < 0 || r.conf < LOW_CONF ? -1 : r.level), host = h('div', { class: 'card pad nm-rows' }), made = new Map(); let sel = posList.some((p) => p.id === ws.sel) ? ws.sel : posList[0].id;
    // a stroke measures little at some phases: open on the first one with something to look at
    if (kind !== 'swing' && !D.table.some((r) => r.P === sel && rank(r) > 0)) sel = posList.find((p) => D.table.some((r) => r.P === p.id && rank(r) > 0))?.id || sel;
    const groups = kind === 'swing' ? SWING_GROUPS : PUTT_GROUPS, order = (g) => { const i = groups.indexOf(g); return i < 0 ? 99 : i; };
    const grouped = (list) => {
      const byG = new Map(); for (const r of [...list].sort((a, b) => order(a.group) - order(b.group))) { if (!byG.has(r.group)) byG.set(r.group, []); byG.get(r.group).push(r); }
      return [...byG].map(([g, l]) => h('div', { class: 'mgroup' }, h('h4', {}, g || 'Other'), l.map((r) => metricRow(r, kind))));
    };
    const fold = (title, list, open) => (list.length ? h('details', { class: 'disclose pd-fold', open: open || null }, h('summary', {}, title, h('span', { class: 'muted num' }, list.length)), grouped(list)) : null);
    // what is off the range first, in full; what is fine and what is only an estimate wait behind a tap
    const page = (P) => {
      const rows = D.table.filter((r) => r.P === P), [ok, near, out, rest] = [0, 1, 2, -1].map((k) => rows.filter((r) => rank(r) === k));
      if (!rows.length) return [h('p', { class: 'empty' }, kind === 'swing' ? 'Nothing is measured at this position with the views you gave.' : 'Nothing is measured in this phase with the views you gave. Try “Whole stroke”, “Top” or “Impact”.')];
      const marked = [...out, ...near].some((r) => refOthers(r.ref).length);
      return [out.length + near.length ? h('div', { class: 'mgroup pd-off' }, [...out, ...near].map((r) => metricRow(r, kind))) : null,
        marked ? h('p', { class: 'pd-key small muted' }, h('span', { class: 'k-two' }, h('i', { class: 'k-mark', 'aria-hidden': 'true' }), h('span', {}, kind === 'swing' ? 'Model swings: ' : 'Model strokes: ', h('b', {}, 'P'), ' power, ', h('b', {}, kind === 'swing' ? 'C' : 'A'), kind === 'swing' ? ' classic' : ' arc'))) : null,
        fold('In the tour range', ok, !(out.length + near.length)), fold('Not scored', rest, !(ok.length + near.length + out.length))].filter(Boolean);
    };
    const show = (P) => { if (!made.has(P)) made.set(P, page(P)); host.replaceChildren(...made.get(P)); ws.sel = P; };
    const look = lessonHero({ R, stops: stopsOf(), start: sel, open: (P) => jumpTo(P), may: () => ws.tab !== 'swing', onAt: show, quiet: true, small: true }); disposers.push(() => look.dispose()); numLook = look;
    return h('div', { class: 'nm-pos' }, h('section', { class: 'nm-at', 'aria-label': kind === 'swing' ? 'Position' : 'Phase' }, look.el), host);
  }

  // =============================================================================================
  // Motion charts
  function motionPanel() {
    const panel = h('div', { class: 'motion' });
    // beside every chart over time stands the golfer at that moment: a finger along the lines moves the swing with it
    const F = swingFrames(R, stopsOf().filter((p) => isNum(p.t))); F.run(() => ws.tab !== 'swing');
    const watched = (make, per = 1, at0 = 0) => {
      const im = h('img', { alt: '', class: 'mo-pic', draggable: 'false' }); let at = at0; const put = () => { const p = F.atTime(at); if (p && im.src !== p.url) im.src = p.url; if (p) im.classList.add('on'); };
      const chart = make((x) => { at = x == null ? at0 : x / per; put(); }); disposers.push(F.on(put)); put(); return [chart, im];
    };
    const card = (title, note, chart, caption) => { const [c, im] = Array.isArray(chart) ? chart : [chart]; return h('section', { class: 'card pad mo' }, h('div', { class: 'mo-hd' }, h('div', {}, h('h3', {}, title), note ? h('p', { class: 'note' }, note) : null), im || null), c, caption ? h('p', { class: 'small muted', style: { marginBottom: 0 } }, caption) : null); };
    const timed = (o) => { const per = o.xUnit === 'ms' ? 1000 : 1, x0 = o.read?.x ?? (o.xUnit === 'ms' ? 0 : 0); return watched((onAt) => lineChart({ ...o, onAt }), per, x0 / per); };
    const ms = (t) => t * 1000;
    if (kind === 'swing') {
      const seq = R.sequence;
      const mk = ['P4', 'P5', 'P6', 'P7'].map((P) => ({ x: ms(R.P[P].t), label: P }));
      if (seq) {
        const xMin = ms(R.P.P4.t) - 120, xMax = 80;
        const ser = [['Pelvis', 'var(--s1)', seq.pelvis, 'pelvis'], ['Chest', 'var(--s2)', seq.thorax, 'thorax'], ['Lead arm', 'var(--s3)', seq.arm, 'arm'], ['Club', 'var(--s4)', seq.club, 'club']]
          .filter(([, , y]) => y)
          .map(([name, color, y, key]) => ({ name, color, x: seq.t.map(ms), y, peak: seq.peaks[key] ? { x: seq.peaks[key].tMs, y: seq.peaks[key].v } : null }))
          // the key reads in the order the parts peak
          .sort((a, b) => (a.peak?.x ?? 1e9) - (b.peak?.x ?? 1e9));
        const good = ['pelvis', 'thorax', 'arm', 'club'].filter((k) => seq.peaks[k]).join() === seq.order.join();
        panel.append(card('Kinematic sequence', good ? 'How fast each part turns on the way down. Yours peak in the same order as tour players: pelvis, chest, lead arm, club.' : 'How fast each part turns on the way down, in the order yours peak. Tour players peak pelvis, chest, lead arm, then club.',
          timed({ series: ser, xLabel: 'ms from impact', xUnit: 'ms', unit: '°/s', marks: mk, xMin, xMax, yZero: true, read: { peak: true, label: 'Top speed in °/s, first to last' }, aria: 'Kinematic sequence: rotation speed of pelvis, chest, lead arm and club in the downswing' }),
          null));
      }
      const xr = { xMin: R.P.P1.t - 0.25, xMax: R.P.P10.t + 0.25 };
      if (R.series?.pelvis) {
        const T = R.fused.t;
        panel.append(card('Turn through the swing', 'Pelvis and chest rotation from the target line. Positive is closed (turned away from the target).',
          timed({ series: [{ name: 'Pelvis', color: 'var(--s1)', x: T, y: R.series.pelvis }, { name: 'Chest', color: 'var(--s2)', x: T, y: R.series.thorax }], xLabel: 's from impact', xUnit: 's', unit: '°', marks: ['P1', 'P4', 'P7', 'P10'].map((P) => ({ x: R.P[P].t, label: P })), ...xr, read: { x: R.P.P4.t, label: 'At the top, P4' }, aria: 'Pelvis and chest rotation over time' })));
      }
      if (R.fused) {
        const F = R.fused, kA = R.P.P1.k;
        const fm = F.t.map((_, k) => frameMetrics(F, k, kA, R.hand));
        if (R.views.fo) panel.append(card('Side to side', 'Movement toward (+) and away from the target since address, face on.',
          timed({ series: [{ name: 'Pelvis', color: 'var(--s1)', x: F.t, y: fm.map((m) => m.pelvisSway) }, { name: 'Chest', color: 'var(--s2)', x: F.t, y: fm.map((m) => m.thoraxSway) }, { name: 'Head', color: 'var(--s3)', x: F.t, y: fm.map((m) => m.headSway) }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: ['P4', 'P7'].map((P) => ({ x: R.P[P].t, label: P })), ...xr, read: { x: R.P.P4.t, label: 'At the top, P4' }, aria: 'Pelvis, chest and head sway over time' })));
        if (R.views.dtl) panel.append(card('Toward the ball and up', 'Pelvis movement toward the ball (+) and height change since address. Pelvis moving toward the ball before impact is early extension.',
          timed({ series: [{ name: 'Pelvis thrust', color: 'var(--s1)', x: F.t, y: fm.map((m) => m.pelvisThrust) }, { name: 'Pelvis lift', color: 'var(--s2)', x: F.t, y: fm.map((m) => m.pelvisLift) }, { name: 'Head height', color: 'var(--s3)', x: F.t, y: fm.map((m) => m.headLift) }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: ['P4', 'P7'].map((P) => ({ x: R.P[P].t, label: P })), ...xr, read: { x: R.P.P7.t, label: 'At impact, P7' }, aria: 'Pelvis thrust, pelvis lift and head height over time' })));
      }
      const V = R.views.dtl;
      if (V) {
        const E = V.events.P, k1 = E.P1.k, k4 = E.P4.k, k7 = E.P7.k;
        const hp = (k) => { const f = V.canon[k]; const c = V.club?.[k]; const p = c && c.conf > 0.1 ? c.grip : [(f[S.leadWr][0] + f[S.trailWr][0]) / 2, (f[S.leadWr][1] + f[S.trailWr][1]) / 2]; return [p[0] * M_TO_IN, p[1] * M_TO_IN]; };
        const seg = (a, b) => { const o = []; for (let k = a; k <= b; k++) o.push(hp(k)); return smooth(o); };
        // the wrists are marked frame by frame: a short running mean, ends kept, draws the path and not the marking's shake
        const smooth = (o) => o.map((_, i) => { const n = Math.min(3, i, o.length - 1 - i), w = o.slice(i - n, i + n + 1); return [0, 1].map((j) => w.reduce((q, p) => q + p[j], 0) / w.length); });
        const back = seg(k1, k4), down = seg(k4, k7), ys = [...back, ...down].map((p) => p[1]).filter(Number.isFinite);
        const ref = [];
        if (V.club?.[k1]) {
          const c = V.club[k1];
          const g = [c.grip[0] * M_TO_IN, c.grip[1] * M_TO_IN], hd = [c.head[0] * M_TO_IN, c.head[1] * M_TO_IN];
          // the plane only as tall as the hands' path: drawn from the ground it made the path a small mark in the middle
          const at = (y) => [hd[0] + (g[0] - hd[0]) * (y - hd[1]) / (g[1] - hd[1]), y];
          if (ys.length && Math.abs(g[1] - hd[1]) > 4) ref.push({ name: 'Shaft plane at address', p0: at(Math.min(...ys) - 4), p1: at(Math.max(...ys) + 4), color: 'var(--ink-3)' });
        }
        panel.append(card('Hand path, down the line', 'Where your hands travel going back and coming down. Coming down above the backswing path is over the top; well below it is stuck.',
          pathChart({ paths: [{ name: 'Backswing (P1–P4)', color: 'var(--s1)', pts: back }, { name: 'Downswing (P4–P7)', color: 'var(--s2)', pts: down }], refLines: ref, xLabel: 'toward the ball (in)', yLabel: 'height (in)', unit: 'in', height: 340 })));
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
        timed({ series: [{ name: 'Shoulder tilt', color: 'var(--s1)', x: se.tiltFO.t, y: se.tiltFO.v }], xLabel: 's from impact', xUnit: 's', unit: '°', yZero: true, marks: marks(se.tiltFO.phases), read: se.tiltFO.phases.impact ? { x: se.tiltFO.phases.impact.t, label: 'At impact' } : null, aria: 'Shoulder tilt over time' })));
      if (se.putterX) panel.append(card('Stroke profile', 'Putter head position along the target line, from address. Backstroke is negative.',
        timed({ series: [{ name: 'Putter head', color: 'var(--s1)', x: se.putterX.t, y: se.putterX.x }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: marks(se.putterX.phases), read: se.putterX.phases.top ? { x: se.putterX.phases.top.t, label: 'At the top of the backstroke' } : null, aria: 'Putter head position over time' })));
      if (se.overhead) {
        const o = se.overhead, kA = o.phases.address.k, kF = o.phases.finish?.k ?? o.cx.length - 1;
        const pts = []; for (let k = kA; k <= kF; k++) pts.push([o.cx[k], o.cy[k]]);
        const xs = pts.map((p) => p[0]);
        panel.append(card('Putter path from above', 'Centre of the putter face seen from overhead. The dashed line is the target line through the ball; positive is away from you.',
          pathChart({ paths: [{ name: 'Putter path', color: 'var(--s1)', pts }], refLines: [{ name: 'Target line', p0: [Math.min(...xs), 0], p1: [Math.max(...xs), 0], color: 'var(--ink-3)' }], xLabel: 'along the target line (in)', yLabel: 'across (in)', unit: 'in', height: 260 })));
        panel.append(card('Face angle', 'Putter face relative to the target line, from overhead. Positive is open.',
          timed({ series: [{ name: 'Face angle', color: 'var(--s2)', x: o.t, y: o.face }], xLabel: 's from impact', xUnit: 's', unit: '°', yZero: true, marks: marks(o.phases), read: o.phases.impact ? { x: o.phases.impact.t, label: 'At impact' } : null, aria: 'Face angle over time' })));
      }
      if (se.headFO) panel.append(card('Head movement, face on', 'Head position since address. Tour putters keep it within about 0.3 in until well after impact.',
        timed({ series: [{ name: 'Side to side', color: 'var(--s1)', x: se.headFO.t, y: se.headFO.lat }, { name: 'Up and down', color: 'var(--s2)', x: se.headFO.t, y: se.headFO.ver }], xLabel: 's from impact', xUnit: 's', unit: 'in', yZero: true, marks: marks(se.headFO.phases), read: se.headFO.phases.impact ? { x: se.headFO.phases.impact.t, label: 'At impact' } : null, aria: 'Head movement over time' })));
      if (se.wristFO) panel.append(card('Lead wrist, face on', 'Change in the angle between the lead forearm and the shaft. Flat means arms and putter moved as one.',
        timed({ series: [{ name: 'Wrist angle', color: 'var(--s1)', x: se.wristFO.t, y: se.wristFO.v }], xLabel: 's from impact', xUnit: 's', unit: '°', yZero: true, marks: marks(se.wristFO.phases), read: se.wristFO.phases.impact ? { x: se.wristFO.phases.impact.t, label: 'At impact' } : null, aria: 'Lead wrist angle over time' })));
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
    // the frames are named only when they were looked at: a briefing made on the phone comes from the numbers alone
    const lede = h('p', { class: 'lede', style: { marginBottom: '8px' } });
    const from = (looked) => {
      const cams = Object.keys(R.views).length > 1 ? 'every camera angle' : 'your video', nums = kind === 'swing' ? 'every measurement at P1 to P10' : 'every measurement of the stroke';
      lede.textContent = looked ? `Written from ${cams}, ${nums} and a look at the frames themselves.` : `Written from ${cams} and ${nums}.`;
    };
    from(false);
    panel.append(h('h1', {}, 'Coaching ', h('em', {}, 'briefing')), lede, actions, stateEl, doc, seen);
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
      details.append(fold(`Readings that were unclear (${D.unconfirmed.length})`, `Measured with low confidence, so they are left out of the priorities. ${confirmHint(R)}`, ucard));
    }
    panel.append(details);

    let ctl = null;
    const setState = (spin, text) => { clear(stateEl); if (spin) stateEl.append(h('span', { class: 'spinner' })); if (text) stateEl.append(h('span', {}, text)); };
    const showLocal = (why) => {
      const md = localBriefing(R, D);
      from(false);
      renderMarkdown(doc, md); cards();
      state.briefing = { md, local: true, why };
      setState(false, why);
    };
    // written out it is thirteen screens of text: the short version stays open, and each heading after it is a
    // card that opens. While Claude is still writing it stays as plain text.
    const cards = () => {
      const heads = [...doc.querySelectorAll(':scope > h3')];
      if (heads.length < 3) return;
      heads.slice(1).forEach((hd) => {
        const pr = /^Priority (\d+):\s*(.+)$/.exec(hd.textContent);
        const inner = h('div', { class: 'bc-in' }), card = h('details', { class: 'bc' }, h('summary', {}, pr ? h('span', { class: 'pd-l', 'aria-hidden': 'true' }, pr[1]) : null, h('span', { class: 'bc-t', role: 'heading', 'aria-level': '2' }, pr ? pr[2] : hd.textContent)), inner);
        let e = hd.nextElementSibling;
        while (e && e.tagName !== 'H3') { const nx = e.nextElementSibling; inner.append(e); e = nx; }
        hd.replaceWith(card);
        // "What is happening." opening a paragraph is that paragraph's label
        inner.querySelectorAll('p > strong:first-child').forEach((b) => { if (!b.previousSibling && /[.:]$/.test(b.textContent) && b.textContent.length < 40) { b.classList.add('bc-k'); b.textContent = b.textContent.replace(/[.:]$/, ''); } });
      });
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
        renderMarkdown(doc, state.briefing.md); cards();
        if (state.briefing.why) setState(false, state.briefing.why); else setState(false, '');
        showSeen(state.briefing.visual); from(!!state.briefing.visual);
        drawActions(false);
        return;
      }
      setState(true, 'Connecting to Claude');
      const sample = await getSample();
      if (!sample) { showLocal(''); drawActions(false); return; }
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
        showSeen(visual); from(!!visual);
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
        renderMarkdown(doc, md); cards();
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


function metricRow(r, kind) {
  const unit = r.unit || '';
  const ref = r.ref;
  const others = refOthers(ref);
  const cat = (kind === 'swing' ? SWING_METRICS : PUTT_METRICS)[r.id] || {};
  // what this number's own sign means, not a key to both signs
  const shown = parseFloat(fmtVal(r.v, unit).replace('−', '-')), signs = (shown > 0 ? cat.pos : shown < 0 ? cat.neg : '') || '';
  const low = r.conf < LOW_CONF;
  // a value the video cannot pin down is shown, but its status is grey: it is not scored or coached on
  const st = r.level < 0 ? h('span', { class: 'note' }, 'No tour data')
    : low ? h('span', { class: 'note' }, `${['Tour range', 'Just outside', 'Outside'][r.level] || 'Outside'} · not scored`)
      // judged with what video can measure taken into account: a dot a hair outside the band still counts, and says so
      : statusTag(r.level, r.level === 0 && ref?.tour && (r.v < ref.tour.lo || r.v > ref.tour.hi) ? 'On the edge' : undefined);
  return h('div', { class: 'mrow' + (low ? ' lowconf' : ''), title: cat.def || '' },
    h('div', { class: 'nm' }, r.label, h('small', {}, [signs, low ? 'estimate' : ''].filter(Boolean).join(' · ') || ' ')),
    h('div', { class: 'val' }, fmtVal(r.v, unit), h('small', {}, st)),
    ref?.tour || others.length ? tourBand({ v: r.v, ref: ref?.tour || null, unit, others, tight: true, tone: low || r.level < 1 ? 'var(--ink)' : r.level === 1 ? 'var(--warn)' : 'var(--bad)' }) : null);
}

function findingCard(f, i) {
  const dl = h('dl', {});
  const add = (k, v) => { if (v) dl.append(h('dt', {}, k), h('dd', {}, v)); };
  add('Why', f.why); add('Ball flight', f.effect); add('Common cause', f.cause); add('The fix', f.fix); add('Drill', f.drill); add('Feel', f.feel); add('Model', f.model);
  return h('article', { class: 'finding' },
    h('div', { class: 'hd' }, h('span', { class: 'rank' }, i >= 0 ? `${i + 1} · ${f.area}` : f.area), h('span', { class: 'conf' }, `${Math.round(f.confidence * 100)}% confidence`)),
    h('h3', { style: { marginTop: '4px' } }, f.title),
    h('p', {}, f.what),
    h('div', { class: 'ev' }, f.evidence.map((e) => h('span', { class: 'chip', title: e.ref?.tour ? `Tour ${fmtRange(e.ref.tour.lo, e.ref.tour.hi, e.unit)}` : '' }, `${e.label} ${/^P\d/.test(e.P) ? e.P : PHASE_NAMES[e.P] || e.P}: ${fmtVal(e.v, e.unit)}${e.source ? ' (launch monitor)' : ''}`))),
    dl);
}
