// Home, progress and the legal pages.
import { gsap } from 'gsap';
import { h, s, fmtVal, clear } from './dom.js';
import { reduced, flame, medal, lock, check, celebrate, scoreDial, openSheet } from './sheet.js';
import { wordmark, splitWords } from './intro.js';
import { openPlans } from './paywall.js';
import { listClips, clipBlob, deleteClip } from '../store/library.js';
import { play, haptic } from './sound.js';
import { coachNote, clubName } from './reveal.js';
import { lessonById, lessons, liveStreak, W, activeSub, isPro, recheckFor, toggleDrill, todayKey, clearHistory } from '../store/wallet.js';
import { levelFor, BADGES, practicePlan, rewardDrill, LEVELS } from '../store/rewards.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { lineChart, tourBand } from './charts.js';

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

// The home screen: a greeting, the two choices (swing, putt), the library and the last few
// lessons. Nothing else.
const GREET = [
  [0, 4, (n) => n ? ['Up late,', n, '?'] : ['Up', 'late', '?']],
  [5, 8, (n) => n ? ['Early start,', n, '.'] : ['Early', 'start', '.']],
  [9, 11, (n) => n ? ['Morning,', n, '.'] : ['Good', 'morning', '.']],
  [12, 13, (n) => n ? ['Lunch break,', n, '?'] : ['Lunch', 'break', '?']],
  [14, 17, (n) => n ? ['Afternoon,', n, '.'] : ['Good', 'afternoon', '.']],
  [18, 20, (n) => n ? ['Evening,', n, '.'] : ['Good', 'evening', '.']],
  [21, 23, (n) => n ? ['Up late,', n, '?'] : ['Late', 'session', '?']],
];
export function greeting(name, d = new Date()) {
  const hr = d.getHours();
  const [, , f] = GREET.find(([a, b]) => hr >= a && hr <= b);
  return f((name || '').trim());
}

export function todayLine() {
  // with Pro every lesson is in depth already, so the free first one is not news
  if (!W().freeLessonUsed && !isPro()) return [h('b', {}, 'Your first lesson is on us.'), ' The full in‑depth one.'];
  const plan = lessons().find((l) => l.tier === 'indepth' && l.planStart);
  if (plan) {
    const day = Math.min(14, Math.max(1, Math.floor((Date.parse(todayKey()) - Date.parse(plan.planStart)) / 864e5) + 1));
    const d = practicePlan(plan.fixes).find((x) => x.day === day);
    if (d && d.kind === 'practice') {
      const left = d.items.filter((_, i) => !W().drills[`${plan.id}:${day}:${i}`]).length;
      if (left) return [h('b', {}, `Day ${day} of your plan.`), ` ${left} drill${left === 1 ? '' : 's'} to tick off.`];
    }
  }
  const rc = recheckFor('swing') || recheckFor('putt');
  if (rc) return [h('b', {}, 'Free re-check waiting.'), ` Film it again before ${fmtDate(rc.recheckUntil)}.`];
  const st = liveStreak();
  if (st) return [h('b', {}, `${st}-day streak.`), ' Keep it alive today.'];
  if (isPro()) return [h('b', {}, 'Pro.'), ' Every lesson is in‑depth.'];
  return ['Every upload gets a ', h('b', {}, 'free quick check'), '.'];
}

export function homeScreen({ pick, go, name, openMe }) {
  const past = lessons();
  const now = new Date();
  const [lead, who, punct] = greeting(name, now);
  const nameEl = h('mark', { class: 'hl' }, em2(who + punct));
  const greet = h('h1', { class: 'greet' }, lead, ' ', h('br', { class: 'greet-br' }), nameEl);
  const date = h('p', { class: 'home-date' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }),
    now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }));
  const sub = h('p', { class: 'home-sub' }, ...todayLine());

  // the two choices, each with a small moving drawing of its own, then the library of your own swings
  const arrow = () => h('span', { class: 'hg-arrow', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 24 24' }, s('path', { d: 'M5 12h13M13 6l6 6-6 6' })));
  const choice = (kind, word, kick, label) => h('button', { class: 'home-go home-go-' + kind, 'aria-label': label, onclick: (e) => {
      const d = e.currentTarget;
      if (d.classList.contains('launch')) return;
      if (reduced()) return pick(kind);
      d.classList.add('launch');
      setTimeout(() => pick(kind), 170);
    } },
    kind === 'swing' ? swingIcon() : puttIcon(),
    h('span', { class: 'hg-t' }, h('b', { class: 'hg-word' }, word), h('span', { class: 'hg-kick' }, kick)),
    arrow());
  const goRow = h('div', { class: 'home-go-row' },
    choice('swing', 'Swing', 'Face on + down the line', 'Analyse a swing'),
    choice('putt', 'Putt', 'Stroke, face, path', 'Analyse a putt'));

  // draw on a video yourself: picks a video and opens the drawing screen (the library lives in the bar below)
  const pickVideo = h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f) go('draw', { blob: f }); } });
  const lib = h('label', { class: 'home-lib', role: 'button', tabindex: '0', 'aria-label': 'Self analysis: draw on a video', onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickVideo.click(); } } },
    drawIcon(), h('span', { class: 'hg-t' }, h('b', { class: 'hl-word' }, 'Self analysis'), h('span', { class: 'hg-kick' }, 'Draw lines and angles yourself')), arrow(), pickVideo);
  goRow.append(lib);

  // the swing score, drawn straight onto the page: the number in orange, its line over the last lessons behind it
  const trend = scoreTrend({ go });

  const main = h('main', { class: 'home' }, h('div', { class: 'home-top' }, date, greet, sub), trend.el, goRow);
  const hd = homeHeader({ name, openMe, go });
  // entrance: built once the screen is in the document, so GSAP reads the real resting positions
  let tl = null, gone = false;
  queueMicrotask(() => {
    if (gone) return;
    tl = gsap.timeline({ onComplete: () => { goRow.classList.add('live'); greet.classList.add('settled'); gsap.set([...goRow.children], { clearProps: 'transform,opacity' }); } });
    if (!reduced()) {
      const ws = splitWords(greet);
      tl.from(date, { opacity: 0, y: 8, duration: 0.5, ease: 'power2.out' }, 0.05)
        .fromTo(ws, { yPercent: 110, rotate: 3 }, { yPercent: 0, rotate: 0, duration: 0.9, ease: 'expo.out', stagger: 0.07 }, 0.1)
        .fromTo(nameEl, { '--hl': 0 }, { '--hl': 1, duration: 0.55, ease: 'power3.out' }, 0.62)
        .from(sub, { opacity: 0, y: 10, duration: 0.6, ease: 'power2.out' }, 0.5)
        .fromTo([...goRow.children], { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: 'expo.out', stagger: 0.08 }, 0.35);
    } else { nameEl.style.setProperty('--hl', 1); goRow.classList.add('live'); greet.classList.add('settled'); }
    trend.start();
  });
  return { els: [hd, main], dispose: () => { gone = true; if (tl) tl.kill(); trend.dispose(); } };
}

/** The swing score on Home, with no box around it: the latest score big in orange and, with Pro, its line over
 *  the last eight swing lessons, full width on the page. Each point opens its lesson. Without Pro the line is a
 *  dashed outline with a way to Pro; before any lesson, the same outline and no number. The drawing fits whatever
 *  height Home has left, and steps aside on a phone too short for it. */
export function scoreTrend({ go }) {
  const all = lessons().filter((l) => l.kind === 'swing' && Number.isFinite(l.score)).slice().reverse();
  const current = all.filter((l) => l.scoreV >= 2);
  const pts = (current.length >= 2 ? current : all).slice(-8);
  const pro = !!activeSub();
  const last = pts[pts.length - 1], prev = pts[pts.length - 2];
  const showLine = pro && pts.length >= 2;

  const num = h('b', { class: 'ht-num num' }, last ? String(last.score) : '');
  let meta = null;
  if (last) {
    const d = prev ? last.score - prev.score : null;
    const delta = d == null ? null : h('span', { class: 'ht-delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') },
      d > 0 ? `▲ ${d} since ${fmtDate(prev.at)}` : d < 0 ? `▼ ${-d} since ${fmtDate(prev.at)}` : `Same as ${fmtDate(prev.at)}`);
    meta = h('span', { class: 'ht-meta' }, delta, h('span', { class: 'ht-date' }, fmtDate(last.at)));
  }
  const score = last
    ? h('button', { class: 'ht-score', onclick: () => go('lesson', last.id), 'aria-label': `Swing score ${last.score}, ${fmtDate(last.at)}. Open the lesson` }, num, meta)
    : h('div', { class: 'ht-score none' }, h('span', { class: 'ht-none' }, 'No score yet'));
  const right = showLine ? `Last ${pts.length} lessons` : last && !pro ? 'Your line comes with Pro' : last ? 'Your line starts next lesson' : 'After your first swing';
  const hd = h('div', { class: 'ht-hd' }, h('span', {}, 'Swing score'), h('span', { class: 'ht-r' }, right));
  const svg = s('svg', { class: 'ht-plot', 'aria-hidden': 'true' });
  const hits = h('div', { class: 'ht-hits' });
  const proBtn = last && !pro ? h('button', { class: 'ht-pro', onclick: () => openPlans({ focus: 'pro' }).then((k) => { if (k) go('home'); }) }, 'See your line', h('span', { 'aria-hidden': 'true' }, ' →')) : null;
  const el = h('section', { class: 'home-trend' + (last ? '' : ' is-empty'), 'aria-label': 'Swing score' }, svg, hits, h('div', { class: 'ht-top' }, hd, score), proBtn);

  let ro = null, drawn = false, anim = null, cu = null, W0 = 0, H0 = 0;
  const draw = (animate) => {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    W0 = W; H0 = H;
    // too little room for a line: the number alone, and on the shortest phones nothing
    el.classList.toggle('no-plot', H < 120);
    el.classList.toggle('gone', H < 64);
    svg.replaceChildren(); hits.replaceChildren();
    if (H < 120) return;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const top = el.querySelector('.ht-top');
    const band0 = Math.max(top.offsetTop + top.offsetHeight + 12, H * 0.38), band1 = H - 24;
    const x0 = 44, x1 = W - 28;
    if (!showLine) {
      // the outline of a line still to come
      const yA = band1 - 6, yB = band0 + 8;
      svg.append(s('path', { class: 'ht-ghost', d: `M0 ${yA + 4} L${x0} ${yA} C ${x0 + (x1 - x0) * 0.35} ${yA - 2}, ${x0 + (x1 - x0) * 0.55} ${(yA + yB) / 2}, ${x1} ${yB}` }));
      if (last) svg.append(s('circle', { class: 'ht-dot last', cx: x1, cy: yB, r: 6 }));
      return;
    }
    const ys = pts.map((l) => l.score);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const pad = Math.max(4, (20 - (hi - lo)) / 2);
    lo = Math.max(0, Math.floor((lo - pad) / 5) * 5); hi = Math.min(100, Math.ceil((hi + pad) / 5) * 5);
    if (hi - lo < 10) hi = Math.min(100, lo + 10);
    const X = (i) => x0 + (i * (x1 - x0)) / (pts.length - 1);
    const Y = (v) => band1 - ((v - lo) / (hi - lo)) * (band1 - band0);
    const step = hi - lo > 30 ? 20 : 10;
    for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      svg.append(s('line', { class: 'ht-grid', x1: 0, x2: W, y1: Y(g), y2: Y(g) }),
        s('text', { class: 'ht-gl', x: 20, y: Y(g) - 4 }, String(g)));
    }
    const P = pts.map((l, i) => [X(i), Y(l.score)]);
    const lineD = `M0 ${P[0][1]} L` + P.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
    const gid = 'htf' + Math.random().toString(36).slice(2, 7);
    svg.append(s('defs', {}, s('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 },
      s('stop', { offset: '0', 'stop-color': 'var(--accent)', 'stop-opacity': '0.2' }),
      s('stop', { offset: '1', 'stop-color': 'var(--accent)', 'stop-opacity': '0' }))));
    const area = s('path', { class: 'ht-area', d: `${lineD} L${P[P.length - 1][0].toFixed(1)} ${H} L0 ${H} Z`, fill: `url(#${gid})` });
    const line = s('path', { class: 'ht-line', d: lineD });
    svg.append(area, line);
    const dots = P.map((p, i) => {
      const lastOne = i === P.length - 1;
      if (lastOne) svg.append(s('circle', { class: 'ht-halo', cx: p[0], cy: p[1], r: 13 }));
      const c = s('circle', { class: 'ht-dot' + (lastOne ? ' last' : ''), cx: p[0], cy: p[1], r: lastOne ? 6 : 3.4 });
      svg.append(c);
      const l = pts[i];
      hits.append(h('button', { class: 'ht-hit', style: { left: p[0] + 'px', top: p[1] + 'px' }, onclick: () => go('lesson', l.id), 'aria-label': `Swing score ${l.score}, ${fmtDate(l.at)}` }));
      return c;
    });
    svg.append(s('text', { class: 'ht-x', x: P[0][0], y: H - 6, 'text-anchor': 'start' }, fmtDate(pts[0].at)),
      s('text', { class: 'ht-x', x: P[P.length - 1][0], y: H - 6, 'text-anchor': 'end' }, fmtDate(last.at)));
    if (animate && !reduced()) {
      const len = line.getTotalLength();
      anim = gsap.timeline()
        .fromTo(line, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.3, ease: 'power2.inOut', clearProps: 'strokeDasharray,strokeDashoffset' }, 0.45)
        .from(area, { opacity: 0, duration: 0.9, ease: 'power1.out' }, 0.9)
        .from(dots, { scale: 0, transformOrigin: '50% 50%', duration: 0.4, ease: 'back.out(2.5)', stagger: 0.07 }, 0.6);
    }
  };
  const countUp = () => {
    if (!last || reduced()) return;
    const o = { v: 0 };
    cu = gsap.to(o, { v: last.score, duration: 1.1, delay: 0.5, ease: 'power3.out', onUpdate: () => { num.textContent = String(Math.round(o.v)); } });
  };
  return {
    el,
    start() {
      ro = new ResizeObserver(() => {
        if (el.clientWidth === W0 && el.clientHeight === H0) return;
        draw(!drawn); drawn = true;
      });
      ro.observe(el);
      countUp();
    },
    dispose() { if (ro) ro.disconnect(); if (anim) anim.kill(); if (cu) cu.kill(); },
  };
}

// The library button's drawing: a strip of film with a play mark.
function drawIcon() {
  return s('svg', { class: 'hg-ic hg-ic-lib', viewBox: '0 0 64 56', 'aria-hidden': 'true' },
    s('path', { d: 'M14 44 L34 12' }), s('path', { d: 'M14 44 H46' }),
    s('path', { class: 'hgi-arc', d: 'M30 44 A16 16 0 0 0 22.5 30.5' }),
    s('circle', { class: 'hgi-play', cx: 14, cy: 44, r: 3 }));
}
function libIcon() {
  return s('svg', { class: 'hg-ic hg-ic-lib', viewBox: '0 0 64 56', 'aria-hidden': 'true' },
    s('rect', { x: 12, y: 12, width: 40, height: 32, rx: 3 }),
    s('path', { class: 'hgi-perf', d: 'M12 19h40M12 37h40' }),
    s('path', { class: 'hgi-play', d: 'M28 23.5v9l8-4.5z' }));
}

// The swing button's drawing: a club swinging round the hands, back slowly, through fast, a hold at the finish.
function swingIcon() {
  return s('svg', { class: 'hg-ic hg-ic-swing', viewBox: '0 0 64 56', 'aria-hidden': 'true' },
    s('path', { class: 'hgi-arc', d: 'M9 25 A23 23 0 0 0 55 25' }),
    s('circle', { class: 'hgi-ball', cx: 35, cy: 50, r: 2.6 }),
    s('g', { class: 'hgi-club' },
      s('line', { x1: 32, y1: 22, x2: 32, y2: 47 }),
      s('path', { class: 'hgi-head', d: 'M31 46h6.5a1.5 1.5 0 0 1 0 3H31z' })),
    s('circle', { class: 'hgi-hands', cx: 32, cy: 22, r: 3 }));
}

// The putt button's drawing: a blade putter held at the top of the stroke, then through, and the ball
// rolling end over end with a line on it.
function puttIcon() {
  return s('svg', { class: 'hg-ic hg-ic-putt', viewBox: '0 0 64 56', 'aria-hidden': 'true' },
    s('line', { class: 'hgi-green', x1: 2, y1: 47, x2: 62, y2: 47 }),
    s('g', { class: 'hgi-putter' },
      s('line', { x1: 18, y1: 6, x2: 18, y2: 41 }),
      s('rect', { class: 'hgi-blade', x: 12, y: 40, width: 13, height: 5, rx: 1 })),
    s('g', { class: 'hgi-roll' },
      s('g', { class: 'hgi-spin' },
        s('circle', { class: 'hgi-pball', cx: 30, cy: 42, r: 4.6 }),
        s('line', { class: 'hgi-line', x1: 30, y1: 37.4, x2: 30, y2: 46.6 }))));
}
const em2 = (t) => h('em', {}, t);

export function homeHeader({ name, openMe, go }) {
  const st = liveStreak();
  const L = levelFor();
  const sub = activeSub();
  const initial = (name || '').trim().charAt(0).toUpperCase();
  return h('header', { class: 'home-hd' },
    h('span', { class: 'home-wm' }, wordmark()),
    h('div', { class: 'spacer' }),
    st ? h('button', { class: 'pill streak', onclick: () => go('progress'), 'aria-label': `${st}-day streak` }, flame(), h('span', { class: 'num' }, String(st))) : null,
    h('button', { class: 'pill lvl', onclick: () => go('progress'), 'aria-label': `Level ${L.i + 1}, ${L.name}, ${L.xp} XP` }, h('span', { class: 'lvl-ring', style: { '--p': Math.round(L.progress * 100) } }, h('b', { class: 'num' }, String(L.i + 1))), h('span', { class: 'lvl-txt' }, L.name)),
    sub ? h('button', { class: 'pill tier ' + (isPro() ? 'pro' : 'member'), onclick: () => openPlans({ focus: isPro() ? 'pro' : 'member' }) }, isPro() ? 'Pro' : 'Member')
      : h('button', { class: 'pill plans', onclick: () => openPlans({ focus: 'lessons' }) }, 'Plans'),
    h('button', { class: 'avatar', onclick: openMe, 'aria-label': 'You: name, settings and plans' }, initial || s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 8.5, r: 3.8 }), s('path', { d: 'M4.5 20c1.2-4 4-5.6 7.5-5.6s6.3 1.6 7.5 5.6' }))),
    window.Capacitor?.isNativePlatform?.() ? null : h('claude-share', { class: 'cl-share' }));
}

/** the tab bar, docked to the bottom edge: Home, Lessons, Me. The selected tab's pill slides over from
 *  the tab you came from, so moving between sections feels like one bar, not a new page. */
const TAB_ORDER = ['home', 'library', 'plus', 'lessons', 'me'];
let lastTab = null;
export function tabBar(active, { go, openMe, plus }) {
  const ic = {
    library: [s('rect', { x: 4, y: 6, width: 16, height: 12, rx: 1.5 }), s('path', { class: 'ic-in', d: 'M10.5 9.8v4.4l3.8-2.2z' })],
    plus: [s('path', { d: 'M12 6v12M6 12h12' })],
    home: [s('path', { d: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z' })],
    lessons: [s('path', { d: 'M6 4h9l4 4v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z' }), s('path', { class: 'ic-in', d: 'M15 4v4h4M8.5 12.5h7M8.5 16h5' })],
    me: [s('circle', { cx: 12, cy: 8.4, r: 3.9 }), s('path', { d: 'M4.6 20c1.1-3.9 3.9-5.7 7.4-5.7s6.3 1.8 7.4 5.7z' })],
  };
  const idx = Math.max(0, TAB_ORDER.indexOf(active));
  const from = lastTab != null && lastTab !== idx && !reduced() ? lastTab : idx;
  lastTab = idx;
  const ind = h('span', { class: 'tab-ind', 'aria-hidden': 'true' });
  ind.style.setProperty('--i', from);
  // icons only: the name is the button's accessible label (and a tooltip on desktop)
  let dragged = false;
  const tab = (id, label, onclick) => {
    const b = h('button', { class: 'tab' + (id === 'plus' ? ' tab-plus' : '') + (active === id && from !== idx ? ' just' : ''), 'aria-current': active === id ? 'page' : null, 'aria-label': label, title: label },
      h('span', { class: 'tab-ic' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ...ic[id])));
    b.go = () => {
      if (active === id && id !== 'me' && id !== 'plus') { window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); return; }
      haptic('select');
      onclick();
    };
    b.addEventListener('click', () => { if (dragged) { dragged = false; return; } b.go(); });
    return b;
  };
  const tabs = [tab('home', 'Home', () => go('home')), tab('library', 'Library', () => go('library')), tab('plus', 'New analysis', () => plus && plus()), tab('lessons', 'Lessons', () => go('progress')), tab('me', 'Me', openMe)];
  const inner = h('div', { class: 'tabbar-in' }, ind, ...tabs);
  const nav = h('nav', { class: 'tabbar', 'aria-label': 'Main' }, inner);
  // hold and slide along the bar: the marker follows the finger tab by tab, with a tick at each, and
  // letting go opens the tab under the finger
  let down = null, over = idx;
  const tabAt = (x) => { const r = inner.getBoundingClientRect(); return Math.max(0, Math.min(tabs.length - 1, Math.floor(((x - r.left) / r.width) * tabs.length))); };
  const mark = (i) => { tabs.forEach((t, k) => t.classList.toggle('hover', k === i && k !== idx)); ind.style.setProperty('--i', i); };
  inner.addEventListener('pointerdown', (e) => { down = { x: e.clientX, id: e.pointerId }; over = tabAt(e.clientX); dragged = false; });
  inner.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    if (!dragged && Math.abs(e.clientX - down.x) > 8) { dragged = true; inner.classList.add('dragging'); try { inner.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    if (!dragged) return;
    const i = tabAt(e.clientX);
    if (i !== over) { over = i; haptic('select'); }
    mark(i);
  });
  const end = (e, commit) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    inner.classList.remove('dragging');
    if (!dragged) return;
    tabs.forEach((t) => t.classList.remove('hover'));
    if (commit && over !== idx) tabs[over].go();
    else ind.style.setProperty('--i', idx);
    // the click that follows a drag is swallowed in the button's handler; clear it if none comes
    setTimeout(() => { dragged = false; }, 0);
  };
  inner.addEventListener('pointerup', (e) => end(e, true));
  inner.addEventListener('pointercancel', (e) => end(e, false));
  // slide the pill from the last tab once the bar is on screen
  if (from !== idx) requestAnimationFrame(() => requestAnimationFrame(() => ind.style.setProperty('--i', idx)));
  return nav;
}

const DRILL_L = ['A', 'B', 'C'];

/**
 * The two-week plan, organised: each drill written out once, then the two weeks as short lists of which
 * drill to do and how many. Used by the lesson's Plan tab and by a saved lesson.
 */
export function planView(lesson, { drillsAbove = false } = {}) {
  const plan = practicePlan(lesson.fixes);
  if (!plan.length) return [h('p', { class: 'empty' }, 'Nothing to practise: no fault was clear enough to build a plan on.')];
  const fixes = (lesson.fixes || []).filter((x) => x && x.drill).slice(0, 3);
  const today = lesson.planStart ? Math.floor((Date.parse(todayKey()) - Date.parse(lesson.planStart)) / 864e5) + 1 : null;
  const drills = h('section', { class: 'plan-drills' },
    h('h2', {}, fixes.length > 1 ? 'Your drills' : 'Your drill'),
    h('div', { class: 'pd-list' }, fixes.map((f, i) => {
      const feel = f.feel ? String(f.feel).replace(/^[“"]|[”"]$/g, '') : '';
      return h('article', { class: 'pd' }, h('span', { class: 'pd-l', 'aria-hidden': 'true' }, DRILL_L[i]),
        h('div', {}, h('h3', {}, f.title), h('p', {}, f.drill), feel ? h('p', { class: 'note' }, `Feel: “${feel}”`) : null));
    })));
  const more = fixes.length > 2 ? 'the other two drills join in' : fixes.length > 1 ? 'drill B joins in every day' : 'the same drill at full speed';
  const week = (n) => h('section', { class: 'plan-week' },
    h('div', { class: 'pw-hd' }, h('h2', {}, `Week ${n}`),
      h('p', { class: 'note' }, n === 1 ? `Drill A, slow, building to half speed${fixes.length > 1 ? ', with B every other day' : ''}. Day 4 is rest; film a check swing on day 7.` : `Drill A at full speed, and ${more}. Day 11 is rest; day 14 is your free re-check.`)),
    h('div', { class: 'plan-days' }, plan.filter((d) => (n === 1 ? d.day <= 7 : d.day > 7)).map((d) => planDay(lesson, d, { brief: true, today: d.day === today }))));
  // where the drills are already written out on the page (a saved lesson's fix cards), the plan does not repeat them
  return drillsAbove ? [week(1), week(2)] : [drills, week(1), week(2)];
}

/** One day of the practice plan, with tick boxes that count toward the streak. */
export function planDay(lesson, d, { compact = false, title, brief = false, today = false } = {}) {
  const wrap = h('div', { class: 'planday' + (compact ? ' compact' : '') + (brief ? ' brief' : '') + (today ? ' is-today' : '') + (d.kind !== 'practice' ? ' ' + d.kind : '') });
  wrap.append(h('div', { class: 'planday-hd' }, h('b', {}, title || `Day ${d.day}`), today ? h('span', { class: 'chip today-chip' }, 'Today') : d.kind === 'film' ? h('span', { class: 'chip' }, 'Film day') : d.kind === 'rest' ? h('span', { class: 'chip' }, 'Rest') : null));
  d.items.forEach((it, i) => {
    const key = `${lesson.id}:${d.day}:${i}`;
    const done = () => !!W().drills[key];
    const box = h('button', { class: 'tick' + (done() ? ' on' : ''), role: 'checkbox', 'aria-checked': String(done()), 'aria-label': `${it.title}: done` }, check());
    box.addEventListener('click', () => {
      const on = toggleDrill(key);
      box.classList.toggle('on', on);
      box.setAttribute('aria-checked', String(on));
      if (on) { box.classList.add('pop'); setTimeout(() => box.classList.remove('pop'), 500); celebrate(rewardDrill(), { title: 'Drill done' }); }
      else play('tap');
    });
    // in the organised plan a practice item names its drill and the reps; the drill itself is written out above
    const brieflyDrill = brief && d.kind === 'practice' && it.reps;
    const letter = brieflyDrill && Number.isInteger(it.fix) && it.fix >= 0 ? DRILL_L[it.fix] : null;
    wrap.append(h('div', { class: 'planitem' + (letter ? ' by-drill' : '') }, box, letter
      ? h('div', {}, h('div', { class: 'planitem-t' }, h('span', { class: 'pd-l sm', 'aria-hidden': 'true' }, letter), `Drill ${letter} · ${it.reps}`),
        h('div', { class: 'note pi-for' }, it.title))
      : h('div', {}, h('div', { class: 'planitem-t' }, it.title), h('div', { class: 'note' }, it.detail))));
  });
  return wrap;
}

// ---------------------------------------------------------------------------------------------
// progress

export function progressScreen({ topBar, go }) {
  const all = lessons();
  const L = levelFor();
  const tracking = !!activeSub();
  const main = h('main', { class: 'page lessons-tab' },
    h('span', { class: 'eyebrow' }, `Level ${L.i + 1} of ${LEVELS.length}`),
    h('h1', { class: 'shout prog-title' }, L.name),
    h('div', { class: 'meter gold big' }, h('i', { style: { width: L.progress * 100 + '%' } })),
    h('p', { class: 'note num' }, L.next ? `${L.xp} XP · ${L.next.at - L.xp} XP to ${L.next.name}` : `${L.xp} XP`),
    h('ol', { class: 'ladder' }, LEVELS.map(([n, at], i) => h('li', { class: i < L.i ? 'past' : i === L.i ? 'now' : '' }, h('span', {}, n), h('span', { class: 'num note' }, String(at))))));

  // score over time (members and Pro)
  // scores from the old way of scoring (stricter, every value against the 7-iron range) are not mixed in
  // with today's once there are enough of today's to draw a trend
  const allSwings = all.filter((l) => l.kind === 'swing').slice().reverse();
  const current = allSwings.filter((l) => l.scoreV >= 2);
  const swings = current.length >= 2 ? current : allSwings;
  const mixed = swings.some((l) => !(l.scoreV >= 2)) && swings.some((l) => l.scoreV >= 2);
  const chartBox = h('section', { class: 'sec' }, h('span', { class: 'sec-tab' }, h('b', {}, '01'), 'Progress'), h('h2', {}, 'Score ', h('em', {}, 'over time')));
  if (tracking && swings.length >= 2) {
    const x = swings.map((_, i) => i + 1);
    chartBox.append(lineChart({ series: [{ name: 'Swing score', color: 'var(--accent)', x, y: swings.map((l) => l.score) }], xLabel: 'lesson', xUnit: '', unit: '', aria: 'Swing score by lesson', height: 220 }));
    if (mixed) chartBox.append(h('p', { class: 'note' }, 'Earlier lessons were scored the old, stricter way, so the jump after them is the new scoring, not your swing.'));
  } else if (tracking) {
    chartBox.append(h('p', { class: 'muted' }, 'Your trend appears after your second swing lesson.'));
  } else {
    chartBox.append(h('div', { class: 'locked' }, lock(), h('p', {}, 'Progress tracking comes with Pro: your score and your fixes over time, side by side.'),
      h('button', { class: 'btn primary', onclick: () => openPlans({ focus: 'pro' }).then((k) => { if (k) go('progress'); }) }, 'See Pro')));
  }

  const badges = h('section', { class: 'sec' }, h('span', { class: 'sec-tab' }, h('b', {}, '02'), 'Earned'), h('h2', {}, 'Badges'),
    h('div', { class: 'badges' }, Object.entries(BADGES).map(([id, b]) => {
      const got = W().badges[id];
      return h('div', { class: 'badge-tile' + (got ? ' got' : '') }, h('span', { class: 'badge-ic' }, got ? medal() : lock()), h('b', {}, b.name), h('span', { class: 'note' }, got ? `Earned ${fmtDate(got)}` : b.how));
    })));

  const rows = h('div', { class: 'lesson-list' });
  const list = h('section', { class: 'sec' }, h('span', { class: 'sec-tab' }, h('b', {}, '03'), 'Saved'), h('h2', {}, 'Your ', h('em', {}, 'lessons')), rows);
  if (!all.length) rows.append(h('p', { class: 'empty' }, 'No lessons yet. Analyse a swing or a stroke from Home and it is saved here.'));
  for (const l of all) {
    rows.append(h('button', { class: 'lesson-row', onclick: () => go('lesson', l.id) },
      h('span', { class: 'score-chip num' }, String(l.score)),
      h('span', { class: 'lr-main' }, h('b', {}, l.kind === 'swing' ? `Swing · ${clubName(l.club)}` : 'Putting'), h('span', { class: 'note' }, l.fixes?.[0]?.title || 'No major faults')),
      h('span', { class: 'lr-meta' }, h('span', { class: 'tier-chip ' + l.tier }, LESSON_TIERS[l.tier].name), h('span', { class: 'note' }, fmtDate(l.at)))));
  }
  main.append(h('div', { class: 'prog-cols' }, chartBox, badges), list);
  if (all.length) {
    main.append(h('div', { class: 'danger-row' }, h('button', { class: 'linkish', onclick: async () => {
      const sh = openSheet({ title: 'Delete lesson history?' });
      sh.body.append(h('p', {}, 'This removes every saved lesson summary, score and practice tick on this device and in your account storage. Purchases, credits and your plan are kept. This cannot be undone.'),
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn', onclick: () => sh.close(false) }, 'Cancel'), h('button', { class: 'btn danger', onclick: () => sh.close(true) }, 'Delete history')));
      if (await sh.done) { clearHistory(); go('progress'); }
    } }, 'Delete lesson history')));
  }
  return [topBar('Progress'), main];
}

/** A saved lesson from the history: its summary, fixes and practice plan. The video stays on the device it was filmed on. */
export function lessonScreen(id, { topBar, go }) {
  const l = lessons().find((x) => x.id === id);
  if (!l) { go('progress'); return []; }
  const T = LESSON_TIERS[l.tier];
  const dial = scoreDial({ label: l.kind === 'swing' ? 'Swing score' : 'Putting score' });
  dial.set(l.score);
  dial.el.setAttribute('aria-label', `Score ${l.score} out of 100`);
  const main = h('main', { class: 'page narrow' },
    h('div', { class: 'lesson-hd' }, dial.el, h('div', {},
      h('span', { class: 'eyebrow' }, `${T.name} · ${fmtDate(l.at)}`),
      h('h1', {}, l.kind === 'swing' ? ['Swing ', h('em', {}, clubName(l.club))] : 'Putting'),
      h('p', { class: 'muted' }, `${l.inRange} of ${l.measured} measurements in the tour range.`))));
  const fixes = (l.fixes || []).slice(0, T.fixes);
  // the plan letters its drills in this order (the fixes that have one, up to three)
  const withDrill = (l.fixes || []).filter((x) => x && x.drill).slice(0, 3);
  // the same cards as the lesson, without the video still (the video stays on the device it was filmed on)
  if (fixes.length) main.append(h('div', { class: 'sec saved-sec' }, h('span', { class: 'sec-tab' }, h('b', {}, '01'), 'Your focus')));
  if (fixes.length) main.append(h('div', { class: 'fix-cards saved' }, fixes.map((f) => {
    const ev = f.ev?.[0];
    const quick = f.effort === 'quick';
    return h('article', { class: 'fix-card no-still' }, h('div', { class: 'fix-body' },
      h('div', { class: 'fix-meta' },
        f.effort ? h('span', { class: 'effort ' + (quick ? 'quick' : 'change') }, h('span', { class: 'bars', 'aria-hidden': 'true' }, h('i', { class: 'on' }), h('i', { class: quick ? '' : 'on' }), h('i')), quick ? 'Quick fix' : l.kind === 'swing' ? 'Swing change' : 'Stroke change') : null,
        h('span', { class: 'fix-area' }, f.area)),
      h('h3', { class: 'fix-title' }, f.title),
      ev?.ref ? h('div', { class: 'fix-gauge' }, h('div', { class: 'fg-hd' }, h('span', {}, ev.label), h('span', { class: 'num' }, h('b', {}, fmtVal(ev.v, ev.unit)), h('span', { class: 'muted' }, ` · tour ${fmtVal(ev.ref.lo, ev.unit)} to ${fmtVal(ev.ref.hi, ev.unit)}`))), tourBand({ v: ev.v, ref: ev.ref, unit: ev.unit })) : h('p', { class: 'small' }, f.what),
      T.drills && f.fix ? h('p', { class: 'fix-do' }, h('b', {}, 'Fix '), f.fix) : null,
      T.drills && f.drill ? h('div', { class: 'fix-drill' }, h('span', { class: 'eyebrow' }, T.plan && DRILL_L[withDrill.indexOf(f)] ? `Drill ${DRILL_L[withDrill.indexOf(f)]}` : 'Drill'), h('p', {}, f.drill), f.retest ? h('p', { class: 'note' }, f.retest) : null) : null));
  })));
  // the same order as the lesson: the fixes and the coach's word on them, the plan, then what waits
  if (T.coach) main.append(h('section', { class: 'coachnote' }, h('span', { class: 'eyebrow' }, 'Coach’s note'), h('p', {}, coachNote(l))));
  if (T.plan) {
    main.append(h('div', { class: 'sec saved-sec' }, h('span', { class: 'sec-tab' }, h('b', {}, fixes.length ? '02' : '01'), 'Your 2-week plan')), h('div', { class: 'plan-view' }, ...planView(l, { drillsAbove: true })));
  }
  if (l.later) main.append(h('p', { class: 'note', style: { marginTop: '20px' } }, `${l.later} more ${l.later === 1 ? 'pattern was' : 'patterns were'} saved for the next lesson.`));
  // the video is in the Library on the phone that analysed it; elsewhere the lesson shows its summary
  const vidNote = h('p', { class: 'note', style: { marginTop: '28px' } }, 'Videos stay on the device you filmed them on, so past lessons show their summary and plan.');
  const actions = h('div', { class: 'row lesson-acts' }, h('button', { class: 'btn', onclick: () => go('progress') }, 'All lessons'));
  main.append(vidNote, actions);
  listClips().then((all) => {
    const mine = all.filter((c) => c.lessonId === l.id);
    if (!mine.length || !main.isConnected) return;
    vidNote.textContent = mine.length > 1 ? 'The videos this lesson was made from are in your Library, on this phone.' : 'The video this lesson was made from is in your Library, on this phone.';
    actions.prepend(h('button', { class: 'btn primary', onclick: async () => {
      const b = await clipBlob(mine[0].id);
      if (!b) return;
      const sh = openSheet({ title: `${l.kind === 'putt' ? 'Putt' : 'Swing'} · ${fmtDate(l.at)}`, label: 'Your video' });
      const u = URL.createObjectURL(b);
      const v = h('video', { class: 'lib-player', controls: true, playsinline: true, loop: true, autoplay: true, muted: true, src: u });
      v.muted = true;
      sh.body.append(v, mine.length > 1 ? h('p', { class: 'note' }, `${VIEW_NAME[mine[0].view] || mine[0].view}. The other camera is in your Library.`) : h('p', { class: 'note' }, VIEW_NAME[mine[0].view] || mine[0].view));
      sh.done.then(() => { URL.revokeObjectURL(u); });
    } }, 'Watch the video'));
  });
  return [topBar('Lesson'), main];
}

// ---------------------------------------------------------------------------------------------
// legal

export function legalScreen(which, { topBar }) {
  const doc = which === 'terms' ? TERMS : PRIVACY;
  const main = h('main', { class: 'page narrow legal' }, h('h1', {}, doc.title), h('p', { class: 'note' }, 'Last updated 9 December 2026'));
  for (const [hd, ...ps] of doc.sections) { main.append(h('h2', {}, hd)); for (const p of ps) main.append(h('p', {}, p)); }
  return [topBar(doc.title), main];
}

const TERMS = {
  title: 'Terms of Use',
  sections: [
    ['The service', 'Lowpoint analyses golf swing and putting videos you choose and shows measurements, a score, suggested fixes, drills and practice plans. It is coaching information, not medical advice. Warm up, practise within your physical limits and stop if anything hurts.'],
    ['Accuracy', 'Measurements come from video and are estimates. Each value shows how confident the analysis is. Tour ranges and the model swing values are approximate and are used for comparison only. Lowpoint is not affiliated with or endorsed by any player.'],
    ['Free and Pro', 'Every upload gets a free quick check: your score, your biggest fault and one drill. Pro opens every lesson in full. The free re-check that comes with an in-depth lesson must be used within 14 days.'],
    ['Subscriptions', 'Pro is an auto-renewing subscription, monthly or yearly. Payment is charged to your Apple ID at confirmation of purchase, or when a free trial ends. A subscription renews automatically unless it is cancelled at least 24 hours before the end of the current period, and your account is charged for renewal within 24 hours before that. You can manage and cancel subscriptions in your Apple ID account settings. Any unused portion of a free trial is forfeited when you buy a subscription.', 'Pro includes unlimited in-depth lessons, the putting lab and launch-monitor data.'],
    ['Refunds', 'Purchases are processed by Apple. Refund requests are handled by Apple under its own terms.'],
    ['Your content', 'Your videos are yours. You give Lowpoint permission to process them only to provide the analysis you ask for.'],
    ['Apple’s standard terms', 'Your use of the app is also governed by Apple’s Licensed Application End User License Agreement.'],
  ],
};
const PRIVACY = {
  title: 'Privacy Policy',
  sections: [
    ['Your videos', 'Videos are analysed on your device and are not uploaded to Lowpoint’s servers. Each video you analyse is kept in your Library, on this device only, until you delete it there or delete the app. Lowpoint keeps your 30 most recent lessons’ videos.'],
    ['The coaching briefing', 'When you open the written briefing of an in-depth lesson, a small set of still frames from your video and the measurements are sent to Anthropic’s Claude model to write it. They are used to produce your briefing and are not used by Lowpoint for anything else.'],
    ['What is stored', 'Lowpoint keeps a summary of each lesson (date, score, fixes and practice plan), your level, streak, badges and which lessons and plans you have bought. This stays on your device and, where you are signed in, in your private account storage so it follows you between devices.'],
    ['Purchases', 'Payments are handled by Apple. Lowpoint never sees your card details; it receives only confirmation of what you bought.'],
    ['Camera and photos', 'Lowpoint asks for access to your camera to film a swing, and to your photo library to choose a video. You can change this at any time in Settings.'],
    ['No tracking', 'Lowpoint does not track you across other apps or websites and does not sell your data.'],
    ['Deleting your data', 'Deleting the app removes the data on your device. To remove data in your account storage, use “Delete lesson history” under You in the app.'],
  ],
};

// ---------------------------------------------------------------------------------------------
// The library: your own swing and putt videos, newest first, kept on this phone with the lesson each made.
const VIEW_NAME = { fo: 'Face on', dtl: 'Down the line', oh: 'Overhead' };
export function libraryScreen({ topBar, go }) {
  const urls = [];
  const url = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const grid = h('div', { class: 'lib-grid' });
  const head = h('div', { class: 'lib-hd' }, h('span', { class: 'eyebrow' }, 'Library'), h('h1', { class: 'shout' }, 'Your ', h('em', {}, 'swings')),
    h('p', { class: 'note' }, 'Every video you analyse is kept here, on this phone only, with the lesson it made.'),
    h('label', { class: 'btn lib-draw' }, 'Draw on any video',
      h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f && /^video\//.test(f.type || 'video/')) go('draw', { blob: f, title: 'Draw on your swing', from: 'library' }); } })));
  const main = h('main', { class: 'page library' }, head, grid);
  let gone = false;
  const draw = async () => {
    const clips = await listClips();
    if (gone) return;
    clear(grid);
    if (!clips.length) {
      grid.append(h('div', { class: 'lib-empty' }, h('p', {}, 'Nothing here yet. Analyse a swing or a putt and its video lands here.'),
        h('button', { class: 'btn primary', onclick: () => go('home') }, 'Analyse a swing')));
      return;
    }
    for (const c of clips) {
      const thumb = h('video', { class: 'lib-thumb', muted: true, playsinline: true, preload: 'metadata', 'aria-hidden': 'true' });
      thumb.muted = true;
      clipBlob(c.id).then((b) => { if (b && !gone) thumb.src = url(b) + '#t=0.1'; });
      const card = h('button', { class: 'lib-card', 'aria-label': `${c.kind === 'putt' ? 'Putt' : 'Swing'}, ${VIEW_NAME[c.view] || c.view}, ${fmtDate(c.at)}${c.score != null ? ', score ' + c.score : ''}`, onclick: () => openClip(c) },
        h('span', { class: 'lib-media' }, thumb, c.score != null ? h('span', { class: 'lib-sc num' }, String(c.score)) : null),
        h('span', { class: 'lib-t' }, h('b', {}, fmtDate(c.at)), h('span', {}, `${c.kind === 'putt' ? 'Putt' : 'Swing'} · ${VIEW_NAME[c.view] || c.view}`)));
      grid.append(card);
    }
  };
  const openClip = async (c) => {
    const b = await clipBlob(c.id);
    if (!b) return;
    const sh = openSheet({ title: `${c.kind === 'putt' ? 'Putt' : 'Swing'} · ${fmtDate(c.at)}`, label: 'Your video' });
    const v = h('video', { class: 'lib-player', controls: true, playsinline: true, loop: true, autoplay: true, muted: true, src: url(b) });
    v.muted = true;
    const hasLesson = !!lessonById(c.lessonId);
    sh.body.append(v, h('p', { class: 'note' }, VIEW_NAME[c.view] || c.view),
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn ghost', onclick: async () => { await deleteClip(c.id); sh.close(); draw(); } }, 'Delete video'),
        h('button', { class: 'btn', onclick: () => { sh.close(); go('draw', { blob: b, title: `${c.kind === 'putt' ? 'Putt' : 'Swing'} · ${fmtDate(c.at)}`, from: 'library' }); } }, 'Draw on it'),
        hasLesson ? h('button', { class: 'btn primary', onclick: () => { sh.close(); go('lesson', c.lessonId); } }, 'Open the lesson') : null));
  };
  draw();
  return { els: [topBar('Library'), main], dispose: () => { gone = true; urls.forEach((u) => URL.revokeObjectURL(u)); } };
}
