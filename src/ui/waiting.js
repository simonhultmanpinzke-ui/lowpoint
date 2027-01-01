// While a swing is measured: the golfer's own video fills the screen and is read in front of them, and under it a putt rolls to the cup. Then the lesson is
// put together where they can see it: the way of the club, the ten positions one by one, how each stands against the tour. The same picture carries the
// score that comes next (reveal.js) and stands on top of the lesson after it.
import { h, s } from './dom.js';
import { VIEW_NAMES, processSession } from '../engine/analysis.js';
import { diagnose } from '../engine/diagnose.js';
import { sides } from '../engine/geometry.js';
import { toFrame } from '../engine/steady.js';
import { liveTrack } from './livetrack.js';
import { progressPutt } from './puttscene.js';
import { focusStills, seenPath } from './overlay.js';
import { swingFrames } from './lesson/frames.js';
import { swingStops, countsAt } from './lesson/stops.js';
import { remeasureLesson, saveLesson } from './reveal.js';
import { rolling, still } from './feel.js';
import { play, haptic } from './sound.js';
import { isPro } from '../store/wallet.js';

const TIPS = {
  swing: ['Tour players reach the top with the chest turned about 90° and the hips about 45°.', 'At impact, tour players have the hips open about 35° to 45° while the chest is only slightly open.', 'The hands lead the clubhead at impact with irons: about 5° to 10° of forward shaft lean.', 'A good downswing peaks in order: pelvis, then chest, then arms, then the club.', 'Slow motion at 240 fps shows the club at impact that normal video blurs.'],
  // a putt gets putting: a line about the driver's hips has no place over someone's stroke
  putt: ['Tour players take about twice as long going back as coming through, on short putts and long ones.', 'Where the face points at impact decides most of the ball’s start line.', 'The head stays very still until the ball has gone.', 'The shoulders rock and the wrists stay quiet: arms and putter move as one piece.'],
};
// what the engine is doing, in the golfer's words
const DOING = { 'Loading the body model': 'Getting ready', Tracking: 'Following your body', 'Following the club': 'Following the club', 'Finding the positions': 'Finding the positions', 'Building the 3D model': 'Building you in 3D', Measuring: 'Measuring' };
const wait = (ms) => new Promise((res) => setTimeout(res, still() ? 0 : ms));

/** How long it still takes, as one would say it. Not said before the pace is known, and never counted in seconds. */
const left = (sec) => (sec > 100 ? `About ${Math.round(sec / 60)} minutes left` : sec > 50 ? 'About a minute left' : sec > 25 ? 'Half a minute left' : sec > 9 ? 'A few more seconds' : 'Almost there');

/** The row of positions while they are being found: an empty place for each, a picture that lands in it, and a column that grows out from under it. */
function foundRow(stops) {
  const cells = stops.map((q) => { const pic = h('span', { class: 'wt-pic' }), bar = h('span', { class: 'wt-bar' }); return { id: q.id, pic, bar, el: h('span', { class: 'wt-cell' }, pic, h('b', {}, q.short), bar) }; }), of = new Map(cells.map((c) => [c.id, c]));
  return {
    el: h('div', { class: 'wt-row', style: { '--n': stops.length }, 'aria-hidden': 'true' }, cells.map((c) => c.el)),
    land(id, url) { const c = of.get(id); if (!c || c.pic.firstChild) return; c.pic.append(h('img', { src: url, alt: '' })); c.el.classList.add('in'); },
    grow(id, n) { const c = of.get(id); if (!c || !n.some(Boolean)) return false; c.bar.append(...['bad', 'warn', 'good'].map((k, i) => (n[2 - i] ? h('i', { class: k, style: { flexGrow: n[2 - i] } }) : null)).filter(Boolean)); c.el.classList.add('up'); return true; },
    pick(ids) { for (const c of cells) c.el.classList.toggle('pick', ids.includes(c.id)); this.el.classList.add('picked'); },
  };
}

/**
 * @param o { state, views: the cameras in order, who(): who is measured, read(v, hooks): goes through a clip once, from: { rect, pic }: the tile the golfer
 *            came from, leave(), done(): the lesson is ready, trouble(e, v) }
 * @returns { el, run(), dispose() }
 */
export function waitingScreen({ state, views, who, read, from = null, leave, done, trouble }) {
  const swing = state.kind === 'swing', ctl = new AbortController(), live = liveTrack(), roll = progressPutt(), dead = () => ctl.signal.aborted;
  let wake = null, tipT = 0, cur = null;
  const cams = Object.fromEntries(views.map((v) => [v, h('span', { class: 'wt-cam' }, VIEW_NAMES[v])]));
  const x = h('button', { type: 'button', class: 'wt-x', 'aria-label': 'Cancel the analysis', onclick: () => { play('soft'); leave(); } }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M6 6l12 12M18 6L6 18' })));
  const stage = h('div', { class: 'wt-stage' }, live.el, h('div', { class: 'wt-top' }, x, views.length > 1 ? h('div', { class: 'wt-cams' }, Object.values(cams)) : null));
  const title = h('h1', { class: 'wt-h', role: 'status' }, swing ? 'Finding your swing' : 'Finding your stroke'), pct = rolling('0', { cls: 'num' }), num = h('span', { class: 'wt-pct', 'aria-hidden': 'true' }, pct.el, h('small', {}, '%'));
  const green = h('div', { class: 'green', role: 'progressbar', 'aria-label': 'Analysis progress', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, roll.el);
  const eta = h('p', { class: 'wt-eta' }, 'Keep this screen open'), tip = h('p', { class: 'wt-tip' }), low = h('div', { class: 'wt-low' }, green, eta);
  const dock = h('div', { class: 'wt-dock' }, h('div', { class: 'wt-hd' }, title, num), low, tip);
  const el = h('main', { class: 'wt' + (from ? ' grown' : '') }, stage, dock);

  const say = (t) => { if (title.textContent === t) return; title.textContent = t; if (!still()) title.animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' }); };
  const list = TIPS[swing ? 'swing' : 'putt']; let tipI = Math.floor(Math.random() * list.length);
  const nextTip = () => { tip.classList.remove('in'); setTimeout(() => { tip.textContent = list[tipI++ % list.length]; tip.classList.add('in'); }, still() ? 0 : 260); };
  let t0 = 0, p0 = 0;
  const total = (f) => {
    const p = Math.max(0, Math.min(1, f)), n = Math.round(p * 100); roll.set(p); green.setAttribute('aria-valuenow', String(n)); pct.set(String(n), true);
    const now = performance.now(); if (!t0 && p > 0) { t0 = now; p0 = p; } if (t0 && p - p0 > 0.12 && now - t0 > 3000) { const w = left(((now - t0) / 1000 / (p - p0)) * (1 - p)); if (eta.textContent !== w) eta.textContent = w; }
  };
  const camera = (v) => { cur = v; for (const k of views) cams[k].classList.toggle('on', k === v); };
  /** a clip's picture on the page before anything is read from it */
  const show = async (src, i) => { try { const k = Math.min(1, 960 / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); await src.drawFrame(i, c.getContext('2d'), c.width, c.height); if (!dead()) live.frame(c, c.width, c.height, null, { force: true }); } catch { /* it comes with the tracking */ } };

  /** The tile the golfer chose grows until it is the screen: the same picture, the same size to the pixel at the start. */
  function grow() {
    if (!from?.pic?.width) return; live.frame(from.pic, from.pic.width, from.pic.height, null, { force: true });
    if (still() || !stage.animate) return; const b = stage.getBoundingClientRect(), r = from.rect, w = from.pic.width, hg = from.pic.height; if (!b.width || !r.width) return;
    const k = Math.max(r.width / w, r.height / hg) / Math.max(b.width / w, b.height / hg), ix = Math.max(0, (b.width - r.width / k) / 2), iy = Math.max(0, (b.height - r.height / k) / 2), rad = 26 / k;
    const o = { duration: 640, easing: 'cubic-bezier(.32,.72,.1,1)' };
    stage.animate([{ transform: `translate(${r.left + r.width / 2 - b.left - b.width / 2}px, ${r.top + r.height / 2 - b.top - b.height / 2}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${rad}px)` }, { transform: 'none', clipPath: 'inset(0px 0px round 0px)' }], o);
    el.animate([{ backgroundColor: getComputedStyle(document.body).backgroundColor }, { backgroundColor: getComputedStyle(el).backgroundColor }], { duration: 420 });
    dock.animate([{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], { ...o, delay: 160, fill: 'backwards' });
  }

  async function run() {
    grow(); nextTip(); tipT = setInterval(nextTip, 7000); try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
    try {
      // each clip is gone through once, quickly: where the swing is in it, and how fast it was filmed
      const unread = views.filter((v) => !state.views[v]), SCAN = unread.length ? 0.16 : 0;
      for (const [i, v] of unread.entries()) { camera(v); say(swing ? 'Finding your swing' : 'Finding your stroke'); await read(v, { signal: ctl.signal, onOpen: (src) => (i || !from?.pic ? show(src, 0) : null), onFrame: live.frame, onProgress: (f) => total((SCAN * (i + f)) / unread.length) }); if (dead()) return; live.clear(); }
      cur = null; const session = { kind: state.kind, ...who(), views: Object.fromEntries(views.map((v) => [v, state.views[v]])) };
      if (!unread.length) await show(state.views[views[0]].src, state.views[views[0]].addressFrame); // their own setup from the start, while the body model loads
      let tracking = false;
      const R = await processSession(session, {
        signal: ctl.signal, onFrame: live.frame,
        onStage: (name, v) => { say(DOING[name] || name); if (v) { if (cur && cur !== v) live.clear(); tracking = true; camera(v); } else if (tracking) total(0.95); },
        onProgress: (f) => { if (tracking) total(SCAN + f * (0.95 - SCAN)); },
      });
      if (dead()) return; total(1); eta.textContent = ''; roll.hole(() => { play('cup'); haptic('success'); });
      Object.assign(state, { result: R, diag: null, briefing: null, ws: null, stills: null }); R.launch = isPro() && Object.keys(state.launch).length ? { ...state.launch } : null; R.shot = R.launch && state.shot ? { ...state.shot } : null;
      await wait(900); await build(R); if (!dead()) done();
    } catch (e) {
      if (dead() || e?.name === 'AbortError') return; console.error(e); trouble(e, cur || views[0]);
    }
  }

  /** The lesson being put together: every step is real work, and shows what it found. One that takes no time stays long enough to be read. */
  async function build(R) {
    clearInterval(tipT); const v = R.views[R.master] || Object.values(R.views)[0], stops = swingStops(R), F = swingFrames(R, stops), row = foundRow(stops.filter((q) => F.ids.includes(q.id)));
    const count = h('span', { class: 'wt-found num' }), found = (t) => { count.textContent = t; if (!still()) count.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.16,1,.3,1)' }); };
    const tall = dock.offsetHeight; dock.classList.add('build'); num.replaceWith(count); low.replaceWith(row.el); tip.remove(); camera(null);
    if (!still()) dock.animate([{ height: `${tall}px` }, { height: `${dock.offsetHeight}px` }], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' });
    const step = async (words, work, min = 900) => { if (dead()) return; say(words); const t = performance.now(); await work(); const rest = min - (performance.now() - t); if (rest > 0) await wait(rest); };

    await step(swing ? 'There is your club' : 'There is your putter', () => trace(R, v, found), 1500);
    // the pictures of the lesson are cut now, while there is something to look at in it: each one shows large and lands in its place
    await step(swing ? 'Your positions' : 'Your stroke', async () => {
      const big = h('div', { class: 'wt-big' }); stage.append(big); let n = 0, last = null;
      const put = (p) => { if (!p?.id || dead()) return; const im = h('img', { src: p.url, alt: '' }); big.append(im); last?.classList.add('old'); last = im; row.land(p.id, p.url); play('snap'); haptic('light'); found(`${++n} of ${F.n}`); };
      const go = F.run(() => !dead()), t = performance.now(); for (const id of F.ids) { const p = await F.of(id); if (dead()) return; const due = t + n * 150; if (due > performance.now()) await wait(due - performance.now()); put(p); } await Promise.race([go, wait(500)]);
      const hit = await F.of(F.ids.includes('P7') ? 'P7' : F.ids.includes('impact') ? 'impact' : F.ids.at(-1)); if (hit && !dead()) { await wait(260); const im = h('img', { src: hit.url, alt: '' }); big.append(im); last?.classList.add('old'); } // (the score will stand on this one)
    }, 1500);
    if (R.fused?.mode === 'two-view') await step('You in 3D', () => found('from both cameras'), 1000);
    await step('Against the tour', async () => {
      state.diag ??= diagnose(R, R.launch); const D = state.diag, scored = D.table.filter((r) => r.level >= 0).length;
      try { if (!(state.redo && remeasureLesson(state))) saveLesson(state); } catch (e) { console.warn(e); } // (the lesson page saves it again if this fails)
      for (const q of stops) { if (dead()) return; if (row.grow(q.id, countsAt(D, q.id))) { play('tick'); haptic('select'); await wait(90); } } found(`${scored} checks`);
    }, 1500);
    const focus = state.diag.focus;
    await step(focus.length ? 'What to work on' : 'Nothing major to fix', async () => {
      if (focus.length) { row.pick([...new Set(focus.map((f) => f.evidence?.[0]?.P).filter(Boolean))]); play('open'); found(`${focus.length} ${focus.length === 1 ? 'thing' : 'things'}`); } else found('');
      try { await focusStills(state, sides(R.hand)); } catch (e) { console.warn(e); }
    }, 1300);
  }

  /** the way of the clubhead over a picture of the golfer, in the pixels the tracker worked in */
  async function trace(R, v, found) {
    const tr = v.tr, n = tr.idx.length, heads = tr.club && v.view !== 'oh' ? seenPath(v) : null, ev = v.events?.P || {}, k0 = Math.max(0, ev.P1?.k ?? v.events?.phases?.address?.k ?? 0), kT = ev.P4?.k ?? v.events?.phases?.top?.k ?? n;
    const seen = (tr.club || []).filter((c) => c && !c.lost && (c.conf ?? 1) >= 0.3).length; found(seen ? `${seen} of ${n} frames` : `${n} frames`);
    const pts = []; heads?.forEach((q, k) => { const p = q?.head || (Array.isArray(q) ? q : null); if (p && k >= k0) pts.push({ p: toFrame(tr.cam?.[k0], p[0], p[1]), down: k > kT }); });
    const c = document.createElement('canvas'); c.width = tr.W; c.height = tr.H; await v.vs.src.drawFrame(tr.idx[Math.round(k0)], c.getContext('2d'), tr.W, tr.H); if (dead()) return;
    play('whoosh'); await live.trace(c, tr.W, tr.H, pts, { ms: 1200, body: tr.lm?.[Math.round(k0)] || null });
  }

  return { el, run, dispose() { ctl.abort(); clearInterval(tipT); live.dispose(); wake?.release?.().catch(() => {}); } };
}
