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

  // the two choices, each with a small moving drawing of its own, then the library of your own swings
  const arrow = () => h('span', { class: 'hg-arrow', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 24 24' }, s('path', { d: 'M5 12h13M13 6l6 6-6 6' })));
  const launch = (kind) => (e) => {
    const d = e.currentTarget;
    if (d.classList.contains('launch')) return;
    if (reduced()) return pick(kind);
    d.classList.add('launch');
    setTimeout(() => pick(kind), 170);
  };
  const words = (word, kick, cls = 'hg-word') => h('span', { class: 'hg-t' }, h('b', { class: cls }, word), h('span', { class: 'hg-kick' }, kick));
  // each button its own layout. Swing: the arrow first, the words, and the golfer big on the right, standing on
  // the button's bottom edge with the club swinging up out of the top of it
  const swingBtn = h('button', { class: 'home-go home-go-swing', 'aria-label': 'Analyse a swing', onclick: launch('swing') },
    arrow(), words('Swing', 'AI swing analysis'), swingIcon());
  // Putt: the words on the left, then the green: the ball rolls into the hole where the arrow would be
  const puttBtn = h('button', { class: 'home-go home-go-putt', 'aria-label': 'Analyse a putt', onclick: launch('putt') },
    words('Putt', 'AI putting analysis'), puttScene());
  const goRow = h('div', { class: 'home-go-row' }, swingBtn, puttBtn);

  // draw on a video yourself: picks a video and opens the drawing screen (the library lives in the bar below).
  // The whole button is the camera's frame: corner marks on its corners, the words, the still and the pen
  const pickVideo = h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f) go('draw', { blob: f }); } });
  const lib = h('label', { class: 'home-lib', role: 'button', tabindex: '0', 'aria-label': 'Self analysis: draw on a video', onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickVideo.click(); } } },
    words('Self analysis', 'Draw lines and angles', 'hl-word'), drawIcon(), arrow(), pickVideo);
  goRow.append(lib);

  // the swing score, drawn straight onto the page: the number in orange, its line over the last lessons behind it
  const trend = scoreTrend({ go });

  // (no line under the greeting: the score below has the room, as Simon had it in the preview of 2026-12-17 10:51)
  const main = h('main', { class: 'home' }, h('div', { class: 'home-top' }, date, greet), trend.el, goRow);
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
        .fromTo([...goRow.children], { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: 'expo.out', stagger: 0.08 }, 0.35);
    } else { nameEl.style.setProperty('--hl', 1); goRow.classList.add('live'); greet.classList.add('settled'); }
    trend.start();
  });
  return { els: [hd, main], dispose: () => { gone = true; if (tl) tl.kill(); trend.dispose(); } };
}

/** The swing score on Home, with no box around it: the latest score big, a little see-through and outlined, drawn
 *  over its line of the last eight swing lessons (with Pro), which fills the whole score area, full width. The change since the lesson
 *  before sits along the bottom of the chart. Each point opens its lesson. Without Pro the line is a dashed outline
 *  with a way to Pro; before any lesson, the same outline and no number. The drawing fits whatever height Home has
 *  left, and steps aside on a phone too short for it. Simon's pick (the preview of 2026-12-17 10:51). */
const scoreDigits = (el, t) => el.replaceChildren(...[...t].map((ch) => h('span', { class: 'ht-dg' }, ch)));
export function scoreTrend({ go }) {
  const all = lessons().filter((l) => l.kind === 'swing' && Number.isFinite(l.score)).slice().reverse();
  const current = all.filter((l) => l.scoreV >= 2);
  const pts = (current.length >= 2 ? current : all).slice(-8);
  const pro = !!activeSub();
  const last = pts[pts.length - 1], prev = pts[pts.length - 2];
  const showLine = pro && pts.length >= 2;

  const num = h('span', { class: 'ht-num ht-num-tall num', 'aria-hidden': 'true' });
  scoreDigits(num, last ? String(last.score) : '');
  let meta = null;
  if (last) {
    const d = prev ? last.score - prev.score : null;
    const delta = d == null ? null : h('span', { class: 'ht-delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') },
      d > 0 ? `▲ ${d} since ${fmtDate(prev.at)}` : d < 0 ? `▼ ${-d} since ${fmtDate(prev.at)}` : `Same as ${fmtDate(prev.at)}`);
    meta = h('span', { class: 'ht-meta ht-meta-low' }, delta, h('span', { class: 'ht-date' }, fmtDate(last.at)));
  }
  const score = last
    ? h('button', { class: 'ht-score', onclick: () => go('lesson', last.id), 'aria-label': `Swing score ${last.score}, ${fmtDate(last.at)}. Open the lesson` }, num)
    : h('div', { class: 'ht-score none' }, h('span', { class: 'ht-none' }, 'No score yet'));
  const right = showLine ? '' : last && !pro ? 'Your line comes with Pro' : last ? 'Your line starts next lesson' : 'After your first swing';
  const hd = h('div', { class: 'ht-hd' }, h('span', {}, 'Swing score'), right ? h('span', { class: 'ht-r' }, right) : null);
  const svg = s('svg', { class: 'ht-plot', 'aria-hidden': 'true' });
  const hits = h('div', { class: 'ht-hits' });
  // the line fills the whole score area and the number is drawn over it; the empty .ht-chart holds the room
  // under the number so the change since the last lesson sits at the foot
  const spacer = h('div', { class: 'ht-chart' });
  const proBtn = last && !pro ? h('button', { class: 'ht-pro', onclick: () => openPlans({ focus: 'pro' }).then((k) => { if (k) go('home'); }) }, 'See your line', h('span', { 'aria-hidden': 'true' }, ' →')) : null;
  // the number's outline: a thin violet ring round each digit (an SVG filter the digits use from CSS)
  const fx = s('svg', { class: 'ht-fx', 'aria-hidden': 'true', width: 0, height: 0, focusable: 'false' },
    s('filter', { id: 'ht-num-ol', x: '-40%', y: '-20%', width: '180%', height: '140%', 'color-interpolation-filters': 'sRGB' },
      s('feComponentTransfer', { in: 'SourceAlpha', result: 'solid' }, s('feFuncA', { type: 'linear', slope: '4', intercept: '0' })),
      s('feMorphology', { in: 'solid', operator: 'erode', radius: '2', result: 'inner' }),
      s('feComposite', { in: 'solid', in2: 'inner', operator: 'out', result: 'ring' }),
      s('feFlood', { class: 'ht-ol-flood', 'flood-color': '#6460D8', result: 'col' }),
      s('feComposite', { in: 'col', in2: 'ring', operator: 'in', result: 'line' }),
      s('feMerge', {}, s('feMergeNode', { in: 'SourceGraphic' }), s('feMergeNode', { in: 'line' }))));
  const el = h('section', { class: 'home-trend' + (last ? '' : ' is-empty'), 'aria-label': 'Swing score' }, svg, hits, h('div', { class: 'ht-top' }, hd, score), spacer, meta, proBtn, fx);

  let ro = null, drawn = false, anim = null, cu = null, W0 = 0, H0 = 0;
  const draw = (animate) => {
    // the change since the last lesson goes back under the chart until the line is drawn
    const delta = el.querySelector('.ht-delta');
    if (delta && meta) { delta.classList.remove('in-chart'); delta.style.left = ''; meta.prepend(delta); }
    const date = el.querySelector('.ht-date');
    if (date) date.hidden = false;
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    W0 = W; H0 = H;
    // too little room for a line: the number alone, and on the shortest phones nothing
    el.classList.toggle('no-plot', H < 72);
    el.classList.toggle('gone', H < 64);
    svg.replaceChildren(); hits.replaceChildren();
    if (H < 72) return;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const band0 = 12, band1 = H - 24;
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
    // the dates under the line's ends; the change since the last lesson sits after the first one
    const firstDate = s('text', { class: 'ht-x', x: P[0][0], y: H - 6, 'text-anchor': 'start' }, fmtDate(pts[0].at));
    svg.append(firstDate);
    if (date) date.hidden = true;
    if (delta) {
      let w = 48;
      try { w = firstDate.getBBox().width; } catch { /* not laid out */ }
      delta.classList.add('in-chart'); delta.style.left = P[0][0] + w + 10 + 'px'; el.append(delta);
    }
    svg.append(s('text', { class: 'ht-x', x: P[P.length - 1][0], y: H - 6, 'text-anchor': 'end' }, fmtDate(last.at)));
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
    cu = gsap.to(o, { v: last.score, duration: 1.1, delay: 0.5, ease: 'power3.out', onUpdate: () => scoreDigits(num, String(Math.round(o.v))) });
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

// The self analysis button's drawing: a still of a golfer at address, down the line, inside a camera's
// corner marks, and a pen drawing the shaft plane on it from the ball up through the hands, an editable line
// with a handle at each end as on the self analysis screen. Then it clears and draws again.
function drawIcon() {
  const F = DTL.f, [bx, by] = DTL.ball, hx = F[0], hy = F[1];
  const golfer = pictogram();
  golfer.set(0, 0, 0, [hx, hy]);
  const club = s('line', { class: 'hgi-dshaft', x1: hx, y1: hy, x2: F[2], y2: F[3] });
  const still = s('g', { class: 'hgi-still', transform: 'translate(-2 -5)' }, golfer.el, club, s('circle', { class: 'hgi-dball', cx: bx, cy: by, r: 1.9 }));
  // the drawn line, in the still's coordinates: from the ball, up past the hands
  const x0 = bx - 2, y0 = by - 5, x1 = x0 + (hx - bx) * 1.85, y1 = y0 + (hy - by) * 1.85, LEN = Math.hypot(x1 - x0, y1 - y0);
  const line = s('line', { class: 'hgi-dline', x1: x0, y1: y0, x2: x1, y2: y1, 'stroke-dasharray': LEN.toFixed(2) });
  const h0 = s('circle', { class: 'hgi-handle', cx: x0, cy: y0, r: 2.3 }), h1 = s('circle', { class: 'hgi-handle', cx: x1, cy: y1, r: 2.3 });
  // a pen, its nib on the end of the line: the body runs up and to the right of the nib
  const dx = 0.62, dy = -0.78, nx = 0.78, ny = 0.62, P = (a, w) => `${(a * dx + w * nx).toFixed(2)} ${(a * dy + w * ny).toFixed(2)}`;
  const pen = s('g', { class: 'hgi-pen' },
    s('path', { class: 'hgi-pbody', d: `M${P(3.6, -1.75)}L${P(14, -1.75)}L${P(14, 1.75)}L${P(3.6, 1.75)}Z` }),
    s('path', { class: 'hgi-pnib', d: `M0 0L${P(3.6, -1.75)}L${P(3.6, 1.75)}Z` }));
  const corners = s('path', { class: 'hgi-frame', d: 'M6 13V6h7M51 6h7v7M58 43v7h-7M13 50H6v-7' });
  const svg = s('svg', { class: 'hg-ic hg-ic-lib hg-ic-draw', viewBox: '10 4 40 48', 'aria-hidden': 'true' }, corners, still, line, h0, h1, pen);
  const at = (u, op = 1) => {
    line.setAttribute('stroke-dashoffset', (LEN * (1 - u)).toFixed(2));
    const px = x0 + (x1 - x0) * u, py = y0 + (y1 - y0) * u;
    pen.setAttribute('transform', `translate(${px.toFixed(2)} ${(py - 0.4).toFixed(2)})`);
    h0.style.opacity = op; line.style.opacity = op;
    h1.style.opacity = u >= 1 ? op : 0;
  };
  if (reduced()) { at(1); pen.style.opacity = 0; return svg; }
  // the pen comes in, draws the line, lifts away; the line holds, then clears for the next one
  const IN = 0.35, DRAW = 1.0, HOLD = 1.9, OUT = 0.35, L = IN + DRAW + HOLD + OUT + 0.3;
  const io = (u) => 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, u))) / 2;
  let t0 = null, seen = false;
  const tick = (now) => {
    if (!svg.isConnected) { if (seen) return; requestAnimationFrame(tick); return; }
    seen = true;
    t0 ??= now;
    const t = ((now - t0) / 1000) % L;
    if (t < IN) { at(0, t < 0.1 ? 0 : 1); pen.style.opacity = io(t / IN); }
    else if (t < IN + DRAW) { at(io((t - IN) / DRAW)); pen.style.opacity = 1; }
    else if (t < IN + DRAW + HOLD) { at(1); pen.style.opacity = 1 - io((t - IN - DRAW) / 0.35); }
    else { at(1, 1 - io((t - IN - DRAW - HOLD) / OUT)); pen.style.opacity = 0; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return svg;
}

// The swing button's drawing: a club swung, seen from down the line (behind the hands, looking at the target,
// a few degrees off the line as a phone on a tripod would be), with the golfer as a faint pictogram behind it.
// It is the intro's motion-capture swing seen from there, address to finish at 60 frames a second
// (scratchpad/r27/dtl.mjs, CAM=-3.4,0.42,1.0,8 BODY=1). f: hands, clubhead and toe (x, y each) per frame;
// b: head, lead and trail shoulder, hip, knee and ankle (x, y each) per frame.
const DTL = { ball: [38.4,51.8], vp: [22.7,32.7], impact: 72,
  f: [30.1,37.6,38.4,51.8,39.6,51,30.1,37.6,38.4,51.8,39.6,51,30.1,37.5,38.4,51.8,39.7,51,30.1,37.6,38.4,51.8,39.6,51,30.1,37.6,38.4,51.7,39.6,51,30.1,37.6,38.3,51.7,39.6,50.9,30,37.6,38.3,51.6,39.5,50.9,29.9,37.6,38.3,51.6,39.5,50.8,29.9,37.6,38.2,51.5,39.4,50.8,29.8,37.6,38.2,51.5,39.4,50.7,29.8,37.7,38.1,51.4,39.3,50.6,29.8,37.7,38,51.3,39.2,50.5,29.7,37.7,37.9,51.2,39.1,50.4,29.6,37.7,37.8,51.1,39,50.3,29.7,37.8,38.3,51.6,39.5,50.8,29.7,37.8,38.4,51.8,39.6,51,29.7,37.9,38.6,52,39.8,51.2,29.8,37.9,38.8,52.2,40,51.4,29.8,38,39,52.5,40.2,51.6,30,38.1,39.2,52.7,40.4,51.8,30.1,38.2,39.3,52.9,40.6,52.1,30.2,38.2,39.6,53.2,40.9,52.3,30.4,38.3,39.9,53.5,41.2,52.6,30.6,38.3,40.2,53.8,41.6,52.9,30.8,38.2,40.5,54,41.9,53.1,31,38,40.7,54,42.2,53,31.2,37.9,40.8,53.6,42.4,52.6,31.3,37.5,40.7,52.4,42.4,51.4,31.4,37,39.9,49.8,41.8,48.8,31.4,36.3,38.4,45.5,40.4,44.4,31.3,35.3,36.1,39.1,38.1,38.1,31.2,34.3,33,31.5,35.2,30.5,31,33.1,29.7,23.7,31.8,22.7,30.8,31.9,26.7,16.8,28.8,15.9,30.6,30.6,24.4,12,26.4,11.3,30.4,29.4,23,9.5,24.9,8.8,30.2,28.1,22.6,8.5,24.4,7.9,30,27,22.6,8.7,24.2,8.1,29.8,26,22.6,9.5,24.2,9,29.5,25.3,22.7,10.5,24.2,10,29.3,24.4,23,11.3,24.5,10.8,29.2,23.6,23.3,11.8,24.7,11.4,29,23,23.6,12.4,24.9,12,29,22.3,23.8,13,25.2,12.6,28.9,21.8,24.1,13.7,25.5,13.3,28.8,21.4,24.5,14.3,25.8,13.9,28.9,21.1,24.8,15,26.1,14.6,28.9,20.7,25.2,15.6,26.5,15.2,29,20.5,25.5,16.2,26.8,15.8,29.1,20.4,25.8,16.7,27.1,16.3,29.2,20.2,26,17.1,27.3,16.8,29.2,20.2,26.2,17.5,27.5,17.1,29.3,20.1,26.4,17.8,27.7,17.4,29.4,20,26.6,18,27.8,17.7,29.5,20,26.7,18.2,28,17.8,29.5,20,26.8,18.2,28,17.9,29.5,20,26.8,18.2,28,17.8,29.6,20.1,26.8,17.9,28,17.6,29.7,20.3,26.7,17.5,28,17.2,29.8,20.5,26.6,17,27.8,16.6,30,20.9,26.5,16.4,27.7,16.1,30.1,21.5,26.3,15.7,27.6,15.4,30.3,22.2,26,15,27.4,14.6,30.4,23,25.8,14.3,27.1,13.9,30.5,24,25.4,13.6,26.8,13.2,30.6,25.1,25.1,13,26.5,12.6,30.9,26.4,24.8,12,26.3,11.6,31.3,27.9,24.9,10.3,26.5,9.8,32,30,26.6,10.8,28.4,10.2,32.7,32.5,31.4,19.9,33.5,19.3,33.1,34.9,37.8,38.2,39.8,37.4,32.9,36.4,40.3,51.1,41.9,50.4,32.1,36.5,38.4,51.8,39.7,51.2,30.8,35.5,35,46.7,36.1,46.1,29.6,34.3,31.6,40.7,32.7,40.2,28.6,33,28.6,35.1,29.6,34.7,28,31.6,26.2,29.9,27.2,29.4,27.7,29.8,24.3,24.5,25.3,24,27.4,27.9,22.9,19.2,24,18.8,27.1,25.9,22.1,14.3,23.2,13.9,26.8,23.9,21.6,10,22.8,9.6,26.6,22,21.6,6.8,22.9,6.3,26.4,20.4,22.1,4.8,23.6,4.4,26.5,19.1,23.3,4.4,24.9,4,26.7,18.1,24.8,5.2,26.4,4.8,26.9,17.4,26.4,7.3,28.1,6.8,27.2,17.1,27.8,9.8,29.6,9.3,27.3,16.8,29,12.6,30.9,12.1,27.4,16.7,30,15.3,31.8,14.8,27.5,16.7,30.8,17.9,32.6,17.3,27.5,16.8,31.4,20.1,33.2,19.6,27.5,16.9,31.8,21.9,33.6,21.4,27.4,17.1,32,23.3,33.8,22.8,27.3,17.1,32.1,24.2,33.9,23.7,27.1,17.2,32.1,24.9,33.8,24.4,26.9,17.2,32,25.3,33.7,24.7,26.7,17.1,31.8,25.5,33.6,24.9,26.4,17.1,31.6,25.5,33.3,24.9,26.2,17,31.3,25.3,33.1,24.7,26,16.9,31.1,25.1,32.8,24.5,25.7,16.9,30.7,24.7,32.5,24.1,25.5,16.8,30.4,24.3,32.1,23.7,25.2,16.7,30,23.8,31.8,23.2],
  b: [34.2,24.1,28.5,26,29.4,26.5,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.1,28.5,26,29.4,26.5,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.1,28.5,26,29.4,26.5,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.1,28.5,26,29.4,26.5,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.1,28.5,26,29.4,26.5,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.1,28.5,26,29.4,26.6,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.1,28.5,26,29.4,26.6,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.2,28.4,26,29.4,26.6,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.2,28.4,26,29.5,26.6,23.7,33.6,23.9,33.5,26.3,41.8,26.7,42.8,23.7,50.2,23.9,53.1,34.2,24.2,28.4,26,29.5,26.6,23.7,33.6,23.9,33.5,26.2,41.8,26.8,42.8,23.7,50.2,23.9,53.1,34.2,24.2,28.4,26,29.5,26.6,23.7,33.6,23.9,33.5,26.2,41.8,26.8,42.8,23.7,50.2,23.9,53.1,34.2,24.2,28.4,26,29.5,26.5,23.7,33.6,23.9,33.5,26.2,41.8,26.8,42.8,23.7,50.2,24,53,34.2,24.2,28.4,26,29.5,26.5,23.8,33.6,23.8,33.5,26.2,41.8,26.8,42.7,23.7,50.2,24,53,34.2,24.2,28.4,26,29.5,26.5,23.8,33.6,23.8,33.5,26.2,41.8,26.8,42.7,23.7,50.2,24,53,34.2,24.1,28.5,26.1,29.5,26.4,23.8,33.6,23.8,33.5,26.2,41.8,26.8,42.7,23.6,50.2,24,53,34.2,24.1,28.5,26.1,29.5,26.4,23.8,33.6,23.7,33.4,26.1,41.9,26.8,42.7,23.6,50.2,24,53,34.2,24.1,28.5,26.2,29.5,26.3,23.9,33.6,23.7,33.4,26.1,41.9,26.8,42.7,23.6,50.2,24,53,34.2,24.1,28.6,26.2,29.4,26.2,23.9,33.6,23.7,33.4,26,42,26.8,42.7,23.5,50.2,24,53,34.2,24.1,28.6,26.4,29.4,26.1,23.9,33.6,23.6,33.4,26,42,26.8,42.7,23.5,50.2,24.1,53.1,34.2,24.1,28.7,26.5,29.3,26,23.9,33.6,23.6,33.4,26,42,26.8,42.7,23.5,50.2,24.1,53,34.2,24.1,28.7,26.6,29.3,25.8,24,33.6,23.6,33.4,25.9,42.1,26.8,42.7,23.4,50.2,24.1,53.1,34.2,24.1,28.8,26.8,29.2,25.7,24,33.6,23.5,33.4,25.8,42.1,26.8,42.7,23.4,50.2,24.1,53.1,34.2,24.1,28.9,27,29.1,25.6,24,33.7,23.5,33.4,25.8,42.2,26.8,42.7,23.4,50.2,24.1,53.1,34.2,24.1,29,27.2,29,25.4,24.1,33.7,23.4,33.4,25.7,42.2,26.8,42.7,23.3,50.2,24.1,53.1,34.2,24.2,29.1,27.3,28.9,25.3,24.1,33.7,23.4,33.3,25.7,42.3,26.8,42.7,23.3,50.2,24.1,53.1,34.2,24.2,29.2,27.5,28.8,25.2,24.1,33.7,23.4,33.3,25.7,42.3,26.8,42.7,23.3,50.2,24.2,53.1,34.2,24.2,29.4,27.8,28.7,25,24.2,33.8,23.4,33.3,25.7,42.4,26.8,42.8,23.3,50.2,24.2,53.1,34.2,24.2,29.5,28,28.6,24.8,24.2,33.8,23.4,33.3,25.7,42.4,26.9,42.8,23.3,50.2,24.2,53.2,34.3,24.3,29.7,28.3,28.4,24.7,24.3,33.9,23.4,33.4,25.7,42.5,26.9,42.8,23.3,50.2,24.2,53.2,34.3,24.3,29.9,28.5,28.3,24.6,24.3,33.9,23.4,33.4,25.6,42.5,27,42.9,23.2,50.2,24.2,53.2,34.3,24.4,30.1,28.7,28.2,24.5,24.4,33.9,23.4,33.4,25.7,42.5,27,42.9,23.3,50.2,24.2,53.2,34.4,24.4,30.3,28.9,28.1,24.4,24.4,34,23.4,33.4,25.7,42.6,27.1,42.9,23.3,50.2,24.3,53.2,34.4,24.4,30.5,29.1,28,24.3,24.5,34,23.4,33.5,25.7,42.6,27.1,42.9,23.3,50.2,24.3,53.2,34.5,24.4,30.7,29.3,27.8,24.3,24.6,34,23.4,33.5,25.7,42.6,27.2,43,23.3,50.2,24.3,53.2,34.5,24.4,30.9,29.4,27.8,24.3,24.6,34.1,23.4,33.5,25.7,42.7,27.3,43,23.2,50.2,24.3,53.2,34.5,24.4,31.1,29.6,27.7,24.2,24.7,34.1,23.4,33.5,25.6,42.8,27.3,43,23.2,50.2,24.3,53.2,34.6,24.5,31.4,29.7,27.5,24.4,24.8,34.2,23.4,33.6,25.6,42.8,27.4,43,23.2,50.2,24.3,53.2,34.6,24.5,31.6,29.8,27.3,24.5,24.8,34.2,23.4,33.6,25.6,42.8,27.4,43.1,23.2,50.2,24.3,53.2,34.6,24.4,31.7,29.9,27.4,24.4,24.9,34.2,23.4,33.6,25.6,42.9,27.4,43.1,23.2,50.2,24.3,53.2,34.6,24.3,31.8,30.1,27.5,24.3,24.9,34.2,23.4,33.6,25.6,42.9,27.5,43.1,23.2,50.2,24.4,53.2,34.6,24.3,31.9,30.2,27.5,24.3,25,34.3,23.4,33.6,25.6,42.9,27.5,43.1,23.2,50.2,24.4,53.2,34.6,24.3,32.1,30.3,27.5,24.3,25,34.3,23.4,33.6,25.6,43,27.5,43.1,23.2,50.2,24.4,53.2,34.6,24.2,32.2,30.3,27.4,24.4,25.1,34.3,23.4,33.7,25.5,43,27.5,43.1,23.1,50.2,24.4,53.2,34.7,24.2,32.3,30.4,27.5,24.4,25.1,34.3,23.4,33.7,25.5,43,27.5,43.2,23.1,50.2,24.4,53.2,34.7,24.2,32.4,30.4,27.5,24.4,25.1,34.3,23.4,33.7,25.4,43,27.5,43.2,23.1,50.1,24.4,53.2,34.7,24.1,32.5,30.4,27.5,24.4,25.2,34.3,23.4,33.7,25.4,43,27.5,43.2,23.1,50.1,24.4,53.2,34.7,24.1,32.5,30.5,27.5,24.5,25.2,34.3,23.3,33.7,25.4,43,27.5,43.2,23.1,50.1,24.4,53.2,34.7,24.1,32.6,30.5,27.5,24.5,25.2,34.3,23.3,33.7,25.4,43,27.5,43.2,23,50.1,24.4,53.2,34.7,24.1,32.7,30.5,27.5,24.5,25.2,34.3,23.3,33.7,25.3,43,27.4,43.2,23,50.1,24.4,53.2,34.7,24.1,32.7,30.5,27.6,24.5,25.2,34.3,23.3,33.7,25.3,43,27.4,43.2,23,50.1,24.4,53.2,34.7,24.1,32.7,30.6,27.6,24.5,25.2,34.3,23.3,33.7,25.3,43,27.4,43.2,23,50.1,24.4,53.2,34.7,24.1,32.7,30.6,27.6,24.5,25.2,34.3,23.2,33.7,25.2,43,27.4,43.2,23,50.1,24.4,53.2,34.7,24.1,32.7,30.6,27.6,24.5,25.2,34.2,23.2,33.7,25.3,42.9,27.3,43.1,23,50.1,24.3,53.2,34.7,24.1,32.8,30.6,27.6,24.5,25.3,34.2,23.2,33.7,25.3,42.9,27.3,43.1,23,50.1,24.3,53.2,34.7,24.1,32.8,30.6,27.6,24.5,25.2,34.2,23.2,33.7,25.3,42.9,27.3,43.1,23,50.1,24.3,53.2,34.7,24.1,32.7,30.6,27.6,24.5,25.2,34.2,23.2,33.6,25.4,42.9,27.2,43.1,23,50.1,24.3,53.2,34.8,24.2,32.7,30.6,27.7,24.5,25.2,34.1,23.1,33.6,25.4,42.9,27.1,43.1,23.1,50.1,24.3,53.2,34.8,24.2,32.7,30.7,27.7,24.5,25.1,34.1,23.1,33.5,25.5,42.9,27,43,23.1,50.1,24.3,53.2,34.9,24.4,32.6,30.7,27.8,24.5,25.1,34.1,23.1,33.5,25.6,42.9,26.9,43,23.1,50.1,24.3,53.2,35,24.5,32.5,30.8,27.9,24.5,25,34.1,23,33.5,25.7,42.8,26.8,42.9,23.2,50.1,24.3,53.2,35,24.7,32.4,30.9,28.1,24.5,24.9,34,23,33.4,25.8,42.8,26.7,42.9,23.3,50.1,24.3,53.2,35.1,24.9,32.3,31,28.3,24.6,24.8,34,22.9,33.3,25.9,42.7,26.5,42.8,23.2,50.1,24.3,53.2,35.2,25.1,32.1,31,28.4,24.7,24.6,34,22.9,33.3,26,42.6,26.4,42.8,23.3,50.1,24.3,53.2,35.2,25.3,32,31,28.5,24.8,24.4,33.9,22.9,33.2,26.1,42.5,26.3,42.7,23.3,50.1,24.2,53.2,35.2,25.4,31.8,30.9,28.7,24.9,24.2,33.8,22.9,33.2,26.2,42.3,26.2,42.7,23.5,50.1,24.2,53.2,35.2,25.4,31.6,30.7,28.7,25.1,24,33.8,22.9,33.2,26.2,42.2,26.1,42.6,23.5,50.1,24.1,53.1,35.1,25.3,31.4,30.3,28.8,25.2,23.8,33.7,23,33.2,26.2,42,26.1,42.5,23.6,50.1,24,53.1,35,25.2,31.1,29.8,28.8,25.3,23.5,33.6,23.2,33.1,26,41.9,26.1,42.5,23.6,50.2,23.9,53,34.9,25.1,30.8,29,28.9,25.6,23.3,33.5,23.5,33.2,25.8,41.7,26.3,42.5,23.6,50.2,23.8,52.9,34.9,24.9,30.5,28.1,29,25.9,23.1,33.4,23.9,33.2,25.5,41.6,26.4,42.5,23.7,50.2,23.7,52.7,34.8,24.7,30.1,26.9,29.1,26.2,23,33.2,24.3,33.1,25.1,41.4,26.6,42.4,23.8,50.2,23.6,52.5,34.8,24.4,29.8,25.8,29.1,26.7,22.9,33,24.6,33.1,24.7,41.4,26.7,42.3,23.8,50.2,23.7,52.1,34.7,24.2,29.5,24.9,29.2,27.2,23,32.9,24.9,33,24.4,41.3,26.8,42.2,23.9,50.2,23.9,51.8,34.8,24,29.1,24,29.6,27.7,23.1,32.8,25.1,32.9,24.2,41.3,27,42.1,23.9,50.1,24,51.5,34.9,24.1,28.8,23.5,30,28.4,23.2,32.7,25.3,32.9,24.1,41.2,27.1,42.1,23.9,50.1,24.2,51.3,34.9,24.2,28.6,23.2,30.2,29,23.1,32.7,25.4,32.9,24.1,41.2,27.2,42,23.9,50.1,24.4,51.2,34.9,24.2,28.5,23,30.5,29.4,23.3,32.7,25.6,32.9,24.3,41.2,27.2,42,23.9,50.1,24.7,51.1,35,24.2,28.4,23,30.9,29.8,23.3,32.8,25.7,32.9,24.4,41.2,27.3,41.9,24,50.1,24.9,51,35,24.2,28.2,23.1,31.2,30.1,23.3,32.8,25.8,32.9,24.6,41.2,27.3,41.9,24,50.1,25,50.9,35,24.2,28.2,23.2,31.3,30.3,23.2,32.9,25.8,32.9,24.7,41.2,27.2,41.8,24,50.1,25.2,50.8,35,24.1,28,23.4,31.6,30.2,23.1,32.9,25.9,32.9,24.7,41.2,27.2,41.8,24,50.1,25.3,50.7,34.9,24,27.9,23.5,31.8,30.1,23.1,33,25.9,32.9,24.7,41.2,27.1,41.8,24,50.1,25.4,50.6,34.7,23.8,27.7,23.7,31.9,30,23,33,25.9,32.9,24.6,41.2,27,41.7,24,50.1,25.5,50.5,34.5,23.7,27.5,23.8,32,29.8,23,33,25.9,32.9,24.6,41.2,26.9,41.7,24.1,50.2,25.6,50.4,34.3,23.3,27.3,23.8,32,29.5,23,32.9,25.9,32.8,24.5,41.1,26.7,41.5,23.9,50,25.6,50.3,34.1,23.1,27.2,23.9,32,29.2,22.9,32.9,26,32.8,24.5,41,26.7,41.4,23.9,50,25.7,50.3,33.8,22.8,27,24,31.9,29,22.9,33,26,32.7,24.5,41.1,26.7,41.3,23.9,50,25.9,50.2,33.6,22.6,26.9,24,31.9,28.8,22.9,33,26,32.7,24.5,41.1,26.6,41.3,23.9,50,26,50.1,33.3,22.4,26.7,24.1,31.8,28.7,22.9,33,26,32.7,24.5,41.1,26.6,41.2,23.9,50,26.2,50,33.1,22.3,26.5,24.1,31.7,28.5,22.9,33,26,32.7,24.4,41.1,26.7,41.2,24,50,26.4,49.9,32.9,22.1,26.4,24.2,31.6,28.3,22.9,33,26,32.7,24.4,41.1,26.7,41.1,23.9,50,26.5,49.9,32.7,22.1,26.2,24.3,31.5,28.2,22.9,33.1,26,32.8,24.4,41.2,26.7,41.2,24,50.1,26.6,49.8,32.5,22,26.1,24.3,31.4,28.1,22.9,33.1,26,32.8,24.4,41.2,26.7,41.2,24,50.1,26.7,49.8,32.4,21.9,26,24.3,31.4,28,22.9,33.1,26,32.8,24.4,41.1,26.7,41.1,24,50,26.8,49.7,32.3,21.8,25.9,24.4,31.3,27.9,22.9,33.1,26,32.8,24.4,41.1,26.7,41.1,23.9,50,26.8,49.7,32.1,21.7,25.8,24.4,31.2,27.8,22.9,33.1,25.9,32.8,24.4,41.1,26.7,41.1,23.9,50,26.8,49.7,32,21.7,25.7,24.4,31.2,27.7,22.9,33.1,25.9,32.8,24.3,41.1,26.7,41.1,23.9,50,26.8,49.7,31.9,21.6,25.6,24.4,31.1,27.6,22.8,33.1,25.9,32.8,24.3,41.1,26.6,41.1,23.9,50,26.8,49.7,31.7,21.5,25.5,24.4,31.1,27.6,22.8,33.1,25.9,32.8,24.2,41.1,26.6,41.1,23.9,50,26.8,49.7,31.6,21.4,25.4,24.4,31,27.5,22.8,33.1,25.9,32.9,24.2,41.1,26.6,41.1,23.9,50,26.8,49.7,31.4,21.3,25.4,24.4,31,27.4,22.8,33.1,25.9,32.8,24.2,41.1,26.6,41.1,23.9,50,26.8,49.7,31.3,21.2,25.3,24.3,30.9,27.3,22.8,33.1,25.9,32.8,24.2,41.1,26.6,41.1,23.9,50,26.9,49.7,31.1,21.1,25.2,24.3,30.9,27.3,22.8,33.1,25.9,32.8,24.2,41.1,26.7,41.2,23.9,50,26.9,49.7] };
// The golfer from the down-the-line data as a pictogram: far arm, legs, torso, neck and head, near arm (back
// to front), in one faint group. set(k, k1, u, hands) poses it between frames k and k1.
function pictogram() {
  const limb = (c) => s('path', { class: 'hgi-b ' + c });
  const farArm = limb('hgi-arm'), legs = limb('hgi-leg'), torso = limb('hgi-torso'), neck = limb('hgi-neck'), nearArm = limb('hgi-arm');
  const bodyHead = s('circle', { class: 'hgi-bhead', r: 3.3 });
  const el = s('g', { class: 'hgi-golfer' }, farArm, legs, torso, neck, bodyHead, nearArm);
  const set = (k, k1, u, H) => {
    // body points: 0 head, 1 lead shoulder, 2 trail shoulder, 3 and 4 hips, 5 and 6 knees, 7 and 8 ankles
    const B = DTL.b, bv = (j, c) => B[k * 18 + j * 2 + c] + (B[k1 * 18 + j * 2 + c] - B[k * 18 + j * 2 + c]) * u;
    const p = (j) => [bv(j, 0), bv(j, 1)], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const S = (q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1);
    const hd = p(0), sh = mid(p(1), p(2)), hp = mid(p(3), p(4));
    farArm.setAttribute('d', `M${S(p(1))}L${S(H)}`);
    nearArm.setAttribute('d', `M${S(p(2))}L${S(H)}`);
    legs.setAttribute('d', `M${S(p(3))}L${S(p(5))}L${S(p(7))}M${S(p(4))}L${S(p(6))}L${S(p(8))}`);
    torso.setAttribute('d', `M${S(hp)}L${S(sh)}`);
    neck.setAttribute('d', `M${S(sh)}L${S([sh[0] + (hd[0] - sh[0]) * 0.55, sh[1] + (hd[1] - sh[1]) * 0.55])}`);
    bodyHead.setAttribute('cx', hd[0]); bodyHead.setAttribute('cy', hd[1]);
  };
  return { el, set };
}

function swingIcon() {
  const F = DTL.f, n = F.length / 6, at = (k, i) => F[k * 6 + i];
  // the shaft plane at address: from the ball up through the hands
  const [bx, by] = DTL.ball, hx = at(0, 0), hy = at(0, 1);
  const plane = s('path', { class: 'hgi-arc', d: `M${bx} ${by} L${bx + (hx - bx) * 1.55} ${by + (hy - by) * 1.55}` });
  const trail = s('polyline', { class: 'hgi-trail', points: '' });
  const ball = s('circle', { class: 'hgi-ball', cx: bx, cy: by, r: 2.2 });
  const shaft = s('line', { class: 'hgi-shaft' });
  const head = s('line', { class: 'hgi-clubhead' });
  const hands = s('circle', { class: 'hgi-hands', r: 2.6 });
  const golfer = pictogram();
  const club = s('g', { class: 'hgi-club' }, golfer.el, trail, shaft, head, hands);
  const svg = s('svg', { class: 'hg-ic hg-ic-swing', viewBox: '15 1 32 54', 'aria-hidden': 'true' }, plane, ball, club);
  const pose = (x) => {
    const k = Math.max(0, Math.min(n - 1, Math.floor(x))), k1 = Math.min(n - 1, k + 1), u = x - k;
    const v = (i) => at(k, i) + (at(k1, i) - at(k, i)) * u;
    hands.setAttribute('cx', v(0)); hands.setAttribute('cy', v(1));
    shaft.setAttribute('x1', v(0)); shaft.setAttribute('y1', v(1)); shaft.setAttribute('x2', v(2)); shaft.setAttribute('y2', v(3));
    head.setAttribute('x1', v(2)); head.setAttribute('y1', v(3)); head.setAttribute('x2', v(4)); head.setAttribute('y2', v(5));
    golfer.set(k, k1, u, [v(0), v(1)]);
    const pts = [];
    for (let j = Math.max(0, k - 4); j <= k; j++) pts.push(at(j, 2) + ',' + at(j, 3));
    pts.push(v(2) + ',' + v(3));
    trail.setAttribute('points', pts.join(' '));
  };
  pose(0);
  if (reduced()) return svg;
  // address, back slowly, through fast (the real tempo, a touch slower), hold the finish, then set up again
  const SLOW = 1.25, HOLD0 = 0.6, SWING = ((n - 1) / 60) * SLOW, HOLD1 = 0.9, RESET = 0.5, LOOP = HOLD0 + SWING + HOLD1 + RESET;
  const tImpact = HOLD0 + (DTL.impact / 60) * SLOW, FLY = 0.45;
  let t0 = null, seen = false;
  const tick = (now) => {
    if (!svg.isConnected) { if (seen) return; requestAnimationFrame(tick); return; }
    seen = true;
    t0 ??= now;
    const t = ((now - t0) / 1000) % LOOP;
    const x = t < HOLD0 ? 0 : t < HOLD0 + SWING ? ((t - HOLD0) / SLOW) * 60 : n - 1;
    pose(t >= HOLD0 + SWING + HOLD1 + RESET / 2 ? 0 : x);
    // the club fades out at the finish and back in at address
    const r = t - (HOLD0 + SWING + HOLD1);
    club.style.opacity = r < 0 ? 1 : String(Math.abs(1 - (2 * r) / RESET));
    // the ball leaves along the target line, smaller as it goes, and is teed up again with the club
    const fly = (t - tImpact) / FLY;
    if (t < tImpact) { ball.setAttribute('cx', bx); ball.setAttribute('cy', by); ball.setAttribute('r', 2.2); ball.style.opacity = r > RESET / 2 ? String((2 * r) / RESET - 1) : 1; }
    else if (fly <= 1) {
      const e = 1 - (1 - fly) ** 2;
      // away down the line and climbing: towards the target's vanishing point across, and well up the frame
      ball.setAttribute('cx', bx + (DTL.vp[0] - bx) * 0.3 * e); ball.setAttribute('cy', by + (4 - by) * e);
      ball.setAttribute('r', 2.2 - 1.6 * e); ball.style.opacity = String(1 - e * 0.6);
    } else if (r < RESET / 2) ball.style.opacity = 0;
    else { ball.setAttribute('cx', bx); ball.setAttribute('cy', by); ball.setAttribute('r', 2.2); ball.style.opacity = String((2 * r) / RESET - 1); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return svg;
}

// The putt button's scene, seen from above as on the putting lab's mat, laid out across the button in its own
// pixels (re-measured when the button changes size): a classic heel-toe blade on the left as you look down on
// it at address (a top line with a black sight line across it, square heel and toe weights round the cavity, a
// rear flange the whole length, a plumber's neck at the heel, satin steel), a ball with a line on it, the start line,
// and the hole on the right, the size of the arrow it replaced. Putt after putt goes in and the cup fills:
// the first seats in the flagstick's socket in the middle, each next one rolls into the lowest open gap, then the
// cup is full and the last balls run up onto the pile, knock off and stop round the rim. Fade, and again.
function puttScene() {
  const svg = s('svg', { class: 'hg-scene hg-scene-putt', 'aria-hidden': 'true' });
  const cupGrad = s('radialGradient', { id: 'hgp-cup', cx: '50%', cy: '50%', r: '50%' },
    s('stop', { offset: '0%', 'stop-color': '#121117' }), s('stop', { offset: '70%', 'stop-color': '#16151c' }),
    s('stop', { offset: '88%', 'stop-color': '#2b2a35' }), s('stop', { offset: '97%', 'stop-color': '#585766' }),
    s('stop', { offset: '100%', 'stop-color': '#6d6c7b' }));
  const aim = s('line', { class: 'hgp-aim' });
  const hole = s('circle', { class: 'hgp-hole', fill: 'url(#hgp-cup)' });
  // the flagstick's socket in the middle of the cup: a white plastic ring round a dark hole
  const ferrule = s('circle', { class: 'hgp-ferrule' });
  const pulse = s('circle', { class: 'hgp-pulse' });
  // satin steel under soft light from above: the top line, the weights and the cavity floor bright, the rear
  // flange sloping away a shade darker, fine lines where the surfaces meet
  const grad = (id, stops, x2 = 1, y2 = 1) => s('linearGradient', { id, x1: 0, y1: 0, x2, y2 },
    ...stops.map(([o, c]) => s('stop', { offset: o, 'stop-color': c })));
  const steel = [grad('hgp-steel', [[0, '#C9CDD0'], [1, '#B9BEC2']], 0, 1),
    grad('hgp-flange', [[0, '#9EA4A9'], [0.6, '#D0D3D6'], [1, '#ECEEEF']], 1, 0),
    grad('hgp-top', [[0, '#DDE0E2'], [0.5, '#ECEEEF'], [1, '#D9DCDF']], 0, 1),
    grad('hgp-bumpg', [[0, '#E3E5E7'], [1, '#CDD1D4']], 1, 0),
    grad('hgp-neckg', [[0, '#EEF0F1'], [1, '#B4B9BE']], 0, 1),
    grad('hgp-chrome', [[0, '#E4E7EA'], [0.35, '#9DA3A9'], [0.5, '#3E4247'], [0.65, '#9DA3A9'], [1, '#E4E7EA']], 1, 0)];
  const P = (cls) => s('path', { class: cls });
  const pShadow = P('hgp-pshadow'), body = P('hgp-body'), flange = P('hgp-flange'), bumps = P('hgp-bump'), walls = P('hgp-walls');
  const topline = P('hgp-topline'), lip = P('hgp-lip'), lines = P('hgp-lines'), outline = P('hgp-outline');
  const edge = s('line', { class: 'hgp-edge' }), sight = s('line', { class: 'hgp-sight' });
  const shaft = P('hgp-shaft'), elbow = s('circle', { class: 'hgp-elbow' });
  const neckUnder = P('hgp-neck-u'), neck = P('hgp-neck'), block = s('rect', { class: 'hgp-nblock' });
  // the sight line goes over the outline and the face's highlight, so it reaches the face
  const putter = s('g', { class: 'hgp-putter' }, pShadow, body, flange, bumps, walls, topline, lip, lines, edge, outline, sight,
    neckUnder, neck, block, shaft, elbow);
  const NB = 9, IN_CUP = 7;
  const balls = Array.from({ length: NB }, () => {
    const shadow = s('ellipse', { class: 'hgp-shadow' }), ball = s('circle', { class: 'hgp-ball' }), line = s('line', { class: 'hgp-line' });
    return { g: s('g', { class: 'hgp-b' }, shadow, ball, line), shadow, ball, line };
  });
  // back to front: the cup, the balls in the order they arrive (later ones lie higher), the putter last
  svg.append(s('defs', {}, cupGrad, ...steel), aim, hole, ferrule, pulse, ...balls.map((b) => b.g), putter);
  let G = null;
  const layout = () => {
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const R = Math.max(19, Math.min(25, H * 0.29)), r = R * 0.41, cy = H / 2, hx = W - R;
    // the head: a little over two balls long heel to toe and four times as long as it is deep, like a 4-inch blade
    const L = Math.min(H - 12, r * 4.9), D = L / 3.95, bx = 7, F = bx + D, top = cy - L / 2, bot = cy + L / 2;
    const x0 = F + 1.5 + r;
    G = { W, H, R, r, cy, hx, x0 };
    aim.setAttribute('x1', x0 + r + 4); aim.setAttribute('x2', hx - R - 4); aim.setAttribute('y1', cy); aim.setAttribute('y2', cy);
    for (const el of [hole, pulse]) { el.setAttribute('cx', hx); el.setAttribute('cy', cy); el.setAttribute('r', R); }
    ferrule.setAttribute('cx', hx); ferrule.setAttribute('cy', cy); ferrule.setAttribute('r', R * 0.3);
    // The blade as you look down on it at address: face to the right, heel at the top (a right-hander stands
    // above the line), toe at the bottom. Front to back: the top line (three tenths of the depth), the heel and
    // toe weights behind it with the cavity floor between them, then the rear flange the whole length. Square
    // ends, crisp corners at the face, round ones at the back.
    const f = (v) => v.toFixed(2);
    const tl = D * 0.3, bwd = D * 0.35, xb = F - tl, xf = xb - bwd, hb = L * 0.26, tb = L * 0.25;
    const rf = D * 0.07, rb = D * 0.24;
    const shape = (dx = 0, dy = 0) => {
      const X = (x) => f(x + dx), Y = (y) => f(y + dy);
      return `M${X(F - rf)} ${Y(top)}Q${X(F)} ${Y(top)} ${X(F)} ${Y(top + rf)}V${Y(bot - rf)}Q${X(F)} ${Y(bot)} ${X(F - rf)} ${Y(bot)}`
        + `H${X(bx + rb)}Q${X(bx)} ${Y(bot)} ${X(bx)} ${Y(bot - rb)}V${Y(top + rb)}Q${X(bx)} ${Y(top)} ${X(bx + rb)} ${Y(top)}Z`;
    };
    pShadow.setAttribute('d', shape(r * 0.14, r * 0.26));
    body.setAttribute('d', shape());
    outline.setAttribute('d', shape());
    flange.setAttribute('d', `M${f(xf)} ${f(top)}H${f(bx + rb)}Q${f(bx)} ${f(top)} ${f(bx)} ${f(top + rb)}V${f(bot - rb)}Q${f(bx)} ${f(bot)} ${f(bx + rb)} ${f(bot)}H${f(xf)}Z`);
    bumps.setAttribute('d', `M${f(xf)} ${f(top)}H${f(xb)}V${f(top + hb)}H${f(xf)}ZM${f(xf)} ${f(bot - tb)}H${f(xb)}V${f(bot)}H${f(xf)}Z`);
    // the weights' inner walls down to the cavity floor, in shadow
    const wh = L * 0.03;
    walls.setAttribute('d', `M${f(xf)} ${f(top + hb)}H${f(xb)}V${f(top + hb + wh)}H${f(xf)}ZM${f(xf)} ${f(bot - tb - wh)}H${f(xb)}V${f(bot - tb)}H${f(xf)}Z`);
    topline.setAttribute('d', `M${f(xb)} ${f(top)}H${f(F - rf)}Q${f(F)} ${f(top)} ${f(F)} ${f(top + rf)}V${f(bot - rf)}Q${f(F)} ${f(bot)} ${f(F - rf)} ${f(bot)}H${f(xb)}Z`);
    // the top line's back edge catching the light along the cavity
    lip.setAttribute('d', `M${f(xb - D * 0.05)} ${f(top + hb)}H${f(xb)}V${f(bot - tb)}H${f(xb - D * 0.05)}Z`);
    // fine lines where the surfaces meet: the top line's back edge, the weights' ends
    lines.setAttribute('d', `M${f(xb)} ${f(top + rf)}V${f(bot - rf)}M${f(xf)} ${f(top + hb)}H${f(xb)}M${f(xf)} ${f(bot - tb)}H${f(xb)}`);
    edge.setAttribute('x1', f(F - 0.5)); edge.setAttribute('x2', f(F - 0.5)); edge.setAttribute('y1', f(top + rf)); edge.setAttribute('y2', f(bot - rf));
    // one black sight line across the whole top line, from its back edge to the face, at the middle of the face
    sight.setAttribute('x1', f(xb - 0.2)); sight.setAttribute('x2', f(F + 0.1)); sight.setAttribute('y1', f(cy)); sight.setAttribute('y2', f(cy));
    sight.style.strokeWidth = f(Math.max(1, L * 0.011));
    // the plumber's neck: a block on the top line by the heel weight, an arm from it towards the heel that reaches
    // past the face, the bend up into the shaft; the chrome shaft runs straight up from there, parallel to the face
    const bw = tl * 1.12, bh = L * 0.15, bcx = F - tl * 0.5, bcy = top + L * 0.18;
    block.setAttribute('x', f(bcx - bw / 2)); block.setAttribute('y', f(bcy - bh / 2)); block.setAttribute('width', f(bw)); block.setAttribute('height', f(bh));
    block.setAttribute('rx', f(D * 0.06));
    const kx = F + D * 0.46, ky = top + L * 0.115, sw = D * 0.3;
    const neckD = `M${f(bcx)} ${f(bcy - bh * 0.25)}L${f(kx)} ${f(ky)}`;
    for (const el of [neckUnder, neck]) el.setAttribute('d', neckD);
    neckUnder.style.strokeWidth = f(sw + 1.1); neck.style.strokeWidth = f(sw);
    elbow.setAttribute('cx', f(kx)); elbow.setAttribute('cy', f(ky)); elbow.setAttribute('r', f(sw * 0.78));
    const sx = kx, sy = -8, nl = Math.hypot(sx - kx, sy - ky), ux = (sx - kx) / nl, uy = (sy - ky) / nl;
    const w0 = sw * 0.66, w1 = sw * 0.8; // the shaft thickens up towards the grip
    shaft.setAttribute('d', `M${f(kx - uy * w0)} ${f(ky + ux * w0)}L${f(sx - uy * w1)} ${f(sy + ux * w1)}L${f(sx + uy * w1)} ${f(sy - ux * w1)}L${f(kx + uy * w0)} ${f(ky - ux * w0)}Z`);
  };
  // one ball: centre, scale k, the line drawn round it (its direction phi on the green, and how far it has
  // turned over, theta), depth 0 (on the green) to 2 (the bottom of the cup), opacity
  const DEPTH = ['#FFFFFF', '#D6D4E2', '#8E8BA8'];
  const put = (b, x, y, k, phi, theta, depth, op) => {
    const rr = G.r * k, dd = Math.max(0, Math.min(2, depth)), d0 = Math.floor(Math.min(1.999, dd));
    b.ball.setAttribute('cx', x); b.ball.setAttribute('cy', y); b.ball.setAttribute('r', rr);
    b.ball.style.fill = mixHex(DEPTH[d0], DEPTH[d0 + 1], dd - d0);
    b.shadow.setAttribute('cx', x + rr * 0.18); b.shadow.setAttribute('cy', y + rr * 0.32); b.shadow.setAttribute('rx', rr * 1.02); b.shadow.setAttribute('ry', rr * 0.9);
    b.shadow.style.opacity = (0.4 * Math.max(0.25, 1 - dd / 2)).toFixed(3);
    // the line is half a ring round the ball: from above only the part on the upper half shows
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 24; i++) {
      const q = -Math.PI / 2 + (Math.PI * i) / 24 + theta;
      if (Math.cos(q) > 0.02) { const px = Math.sin(q); lo = Math.min(lo, px); hi = Math.max(hi, px); }
    }
    const lr = rr * 0.84, ux = Math.cos(phi), uy = Math.sin(phi);
    if (hi > lo + 0.05) {
      b.line.setAttribute('x1', x + lo * lr * ux); b.line.setAttribute('y1', y + lo * lr * uy);
      b.line.setAttribute('x2', x + hi * lr * ux); b.line.setAttribute('y2', y + hi * lr * uy);
      b.line.style.opacity = (1 - 0.35 * Math.max(0, dd - 1)).toFixed(3);
    } else b.line.style.opacity = 0;
    b.g.style.opacity = op;
  };
  // the still picture (reduced motion) is drawn again whenever the button changes size
  let onLayout = null;
  new ResizeObserver(() => { layout(); onLayout?.(); }).observe(svg);

  // ---- the model. Seeded noise so every loop differs a little but never looks broken
  let seed = 1;
  const rnd = () => { const x = Math.sin(seed++ * 127.1) * 43758.5453; return x - Math.floor(x); };
  const span = (a, b) => a + (b - a) * rnd();
  // Where a ball comes to rest in the cup: the lowest open place it can reach, as a real ball finds the gaps.
  // Offsets from the cup's centre in px (the ball's true size; drawn smaller the deeper it lies, as seen down
  // the cup) and its height z: -1 is the bottom, -1.2 seated in the flagstick's socket, and a ball resting on
  // another sits higher by how far over it lies (a ball's diameter is 0.4). Of the lowest places, the one
  // nearest where it fell in.
  const findSpot = (ex, ey) => {
    const { R, r } = G, lim = R - r - 0.6, under = S.B.filter((o) => o.on && o.mode === 'cup' && o.spot);
    const sock = !under.some((o) => o.spot.socket);
    let best = null;
    for (let rad = 0; rad <= lim + 0.01; rad += r * 0.12) {
      const n = rad === 0 ? 1 : Math.max(8, Math.round((2 * Math.PI * rad) / (r * 0.12)));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI, x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        let z = sock && rad === 0 ? -1.2 : -1;
        for (const o of under) {
          const d = Math.hypot(x - o.spot.x, y - o.spot.y);
          if (d < 2 * r) z = Math.max(z, o.spot.z + 0.4 * Math.sqrt(1 - (d / (2 * r)) ** 2));
        }
        const far = Math.hypot(x - ex, y - ey);
        if (!best || z < best.z - 0.03 || (z < best.z + 0.03 && far < best.far)) best = { x, y, z, far };
      }
    }
    return { x: best.x, y: best.y, z: best.z, socket: best.z < -1.1 };
  };
  const scaleAt = (z) => 1 - 0.2 * Math.min(1, Math.max(0, -z)) - (z < -1 ? 0.1 * (-z - 1) / 0.2 : 0);
  let S = null;
  const reset = () => {
    seed = 1 + Math.floor(Math.random() * 1000);
    S = { t: 0, n: 0, next: 0.7, stroking: false, tp: 0, hit: false, done: -1, ring: 0, cup: 0,
      B: balls.map(() => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, phi: 0, theta: 0, w: 0, mode: 'green', spot: null, since: 0, landed: false })) };
  };
  // the putter: address, a slow backswing, through, a held finish, home again (seconds)
  const BACK = 0.95, THRU = 0.45, FOLLOW = 0.55, HOME = 0.75, HIT = BACK + THRU * 0.62;
  const io = (u) => 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, u))) / 2;
  const putterAt = (tp) => {
    const back = -G.r * 1.8, thru = G.r * 1.1;
    if (tp < BACK) return back * io(tp / BACK);
    if (tp < BACK + THRU) { const u = (tp - BACK) / THRU; return back + (thru - back) * (u * u * (3 - 2 * u)); }
    if (tp < BACK + THRU + FOLLOW) return thru;
    return thru * (1 - io((tp - BACK - THRU - FOLLOW) / HOME));
  };
  const GREEN = 30, CUPF = 120;
  const land = (b) => {
    // a ball landing in the cup nudges the ones it lands on; it turns a little as it drops in
    b.landed = true;
    for (const o of S.B) if (o !== b && o.on && o.mode === 'cup' && o.spot && !o.spot.socket && Math.hypot(o.spot.x - b.spot.x, o.spot.y - b.spot.y) < 2.1 * G.r) {
      const a = Math.atan2(o.spot.y - b.spot.y, o.spot.x - b.spot.x), v = span(3, 7); o.vx += Math.cos(a) * v; o.vy += Math.sin(a) * v;
    }
    b.w = 0;
    S.ring = Math.max(S.ring, 0.6);
  };
  const step = (dt) => {
    const { R, r, hx, cy } = G;
    for (const b of S.B) {
      if (!b.on) continue;
      if (b.mode === 'green') {
        const v = Math.hypot(b.vx, b.vy);
        if (v > 0) {
          const dv = Math.min(v, GREEN * dt); b.vx -= (b.vx / v) * dv; b.vy -= (b.vy / v) * dv;
          // the grass: a faint sideways wobble while it rolls
          b.vy += Math.sin(b.theta * 1.7 + b.since * 2.3) * 2.4 * dt * Math.min(1, v / 40);
        }
        b.x += b.vx * dt; b.y += b.vy * dt; b.theta += (Math.hypot(b.vx, b.vy) * dt) / r; b.since += dt;
        b.phi += b.w * dt; b.w *= Math.pow(0.02, dt);
        const top = r + 2, bot = G.H - r - 2;
        if (b.y < top) { b.y = top; b.vy = Math.abs(b.vy) * 0.3; }
        if (b.y > bot) { b.y = bot; b.vy = -Math.abs(b.vy) * 0.3; }
        if (b.x > G.W - r) { b.x = G.W - r; b.vx = -Math.abs(b.vx) * 0.3; }
        const dx = b.x - hx, dy = b.y - cy, d = Math.hypot(dx, dy);
        if (S.cup < IN_CUP && d < R - r * 0.3 && Math.hypot(b.vx, b.vy) < 150) {
          // in: it carries on to the back of the cup as it falls
          b.spot = findSpot(dx + b.vx * 0.12, dy + b.vy * 0.12); b.mode = 'cup'; S.cup++; b.vz = -1.1; b.vx *= 0.7; b.vy *= 0.7; b.since = 0; b.landed = false;
          b.w = 0; b.phi0 = b.phi; b.th0 = b.theta; b.dphi = (rnd() < 0.5 ? -1 : 1) * span(0.45, 1.5); b.dth = span(-0.9, 0.9);
        } else if (S.cup >= IN_CUP && d < R + r * 0.3) {
          // the cup is full: the pile is a dome over the hole that pushes a ball back off it
          // (it climbs the pile, loses its pace on it and rolls back off, not far)
          const push = (R + r * 0.3 - d) * 11; b.vx += (dx / (d || 1)) * push * dt; b.vy += (dy / (d || 1)) * push * dt;
          const v2 = Math.hypot(b.vx, b.vy), dv2 = Math.min(v2, 70 * dt);
          if (v2 > 0) { b.vx -= (b.vx / v2) * dv2; b.vy -= (b.vy / v2) * dv2; }
        }
      } else {
        // in the cup: it falls, bounces lower and lower on the bottom or on the balls below (the size bobbles),
        // rattles off the wall, and is settled into where it lies by the balls round it
        const lim = R - r - 0.6;
        b.since += dt;
        if (b.vz !== 0 || b.z > b.spot.z) {
          b.vz -= 42 * dt; b.z += b.vz * dt;
          if (!b.landed) { const u = io(Math.min(1, Math.max(0, b.z / b.spot.z))); b.phi = b.phi0 + b.dphi * u; b.theta = b.th0 + b.dth * u; }
          if (b.z < b.spot.z) { b.z = b.spot.z; if (!b.landed) land(b); b.vz = Math.abs(b.vz) * 0.36; if (b.vz < 0.3) b.vz = 0; else S.ring = Math.max(S.ring, 0.25); }
        }
        const tx = hx + b.spot.x, ty = cy + b.spot.y;
        // it rolls down into its place: a pull that builds as it falls, damped so it does not swing about
        const pull = Math.min(1, b.since / (b.spot.socket ? 0.25 : 0.5));
        b.vx += ((tx - b.x) * 34 * pull - b.vx * 10 * pull) * dt; b.vy += ((ty - b.y) * 34 * pull - b.vy * 10 * pull) * dt;
        const v = Math.hypot(b.vx, b.vy);
        if (v > 0) { const dv = Math.min(v, CUPF * dt * (1 - pull * 0.8)); b.vx -= (b.vx / v) * dv; b.vy -= (b.vy / v) * dv; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.theta += (v * dt) / r * 0.7; b.phi += b.w * dt; b.w *= Math.pow(0.02, dt);
        const dx = b.x - hx, dy = b.y - cy, d = Math.hypot(dx, dy);
        if (d > lim) {
          const ux = dx / d, uy = dy / d, vn = b.vx * ux + b.vy * uy;
          b.x = hx + ux * lim; b.y = cy + uy * lim;
          if (vn > 0) { b.vx -= 1.45 * vn * ux; b.vy -= 1.45 * vn * uy; b.w += span(-0.5, 0.5); if (vn > 30) S.ring = Math.max(S.ring, 0.35); }
        }
      }
    }
    // ball against ball: green balls with each other; the bottom three with each other
    const on = S.B.filter((b) => b.on && b.mode === 'green');
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = on[i], c = on[j];
      if (a.mode !== c.mode) continue;
      const ka = a.mode === 'green' ? 1 : scaleAt(a.z), kc = c.mode === 'green' ? 1 : scaleAt(c.z);
      const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy), min = G.r * (ka + kc);
      if (d >= min || d === 0) continue;
      const ux = dx / d, uy = dy / d, wa = a.spot?.socket ? 0 : c.spot?.socket ? 1 : 0.5, wc = 1 - wa, over = min - d;
      a.x -= ux * over * wa; a.y -= uy * over * wa; c.x += ux * over * wc; c.y += uy * over * wc;
      const rv = (c.vx - a.vx) * ux + (c.vy - a.vy) * uy;
      if (rv < 0) {
        const J = -(1 + (a.mode === 'green' ? 0.8 : 0.4)) * rv;
        a.vx -= J * ux * wa; a.vy -= J * uy * wa; c.vx += J * ux * wc; c.vy += J * uy * wc;
        a.w += span(-0.25, 0.25); c.w += span(-0.25, 0.25);
        if (-rv > 20) S.ring = Math.max(S.ring, Math.min(0.4, -rv / 120));
      }
    }
  };
  const strike = () => {
    const b = S.B[S.n], D = G.hx - G.x0 - G.R * 0.5;
    // weight: dying into the hole while there is room, firmer once it is full
    const vEnd = S.cup < IN_CUP ? span(16, 28) : span(34, 48);
    const v0 = Math.sqrt(vEnd * vEnd + 2 * GREEN * D), aim = span(-1, 1) * (S.cup < IN_CUP ? 0.012 : 0.05);
    b.vx = v0 * Math.cos(aim); b.vy = v0 * Math.sin(aim);
    S.hit = true; S.lastHit = S.t;
  };
  const settled = () => S.B.every((b) => !b.on || (Math.hypot(b.vx, b.vy) < 2 && b.vz === 0));
  if (reduced()) {
    // a still: three in the cup, the first in the socket, and a ball at the putter
    onLayout = () => {
      if (!G) return;
      reset();
      balls.forEach((b, i) => {
        if (i < 3) { const q = findSpot(-G.R, 0); Object.assign(S.B[i], { on: true, mode: 'cup', spot: q }); const k = scaleAt(q.z); put(b, G.hx + q.x * k, G.cy + q.y * k, k, i * 1.9 + 0.4, i * 0.8 + 0.3, Math.min(2, -q.z * 1.8), 1); }
        else put(b, G.x0, G.cy, 1, 0, 0, 0, i === 3 ? 1 : 0);
      });
    };
    requestAnimationFrame(() => { layout(); onLayout(); });
    return svg;
  }
  let last = null, seen = false;
  const tick = (now) => {
    if (!svg.isConnected) { if (seen) return; requestAnimationFrame(tick); return; }
    seen = true;
    if (!G) { layout(); if (!G) { requestAnimationFrame(tick); return; } }
    if (!S) reset();
    last ??= now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    S.t += dt; S.ring *= Math.pow(0.03, dt);
    // the next putt: once the last stroke is finished and the ball has had time to roll
    if (!S.stroking && S.n < NB && S.t >= S.next) {
      const b = S.B[S.n];
      Object.assign(b, { on: true, x: G.x0, y: G.cy, vx: 0, vy: 0, z: 0, vz: 0, phi: span(-0.04, 0.04), theta: span(-0.1, 0.1), w: 0, mode: 'green', spot: null, since: 0, landed: false });
      S.stroking = true; S.tp = 0; S.hit = false;
    }
    if (S.stroking) {
      S.tp += dt;
      if (!S.hit && S.tp >= HIT) strike();
      if (S.tp >= BACK + THRU + FOLLOW + HOME) { S.stroking = false; S.n += 1; S.next = S.t + 0.25; if (S.n >= NB) S.done = -2; }
    }
    for (let i = 0; i < 4; i++) step(dt / 4);
    // the end: everything still, a moment to look, a fade together, a clean green and again
    if (S.done === -2 && (settled() || S.t - S.lastHit > 6)) S.done = S.t;
    let fade = 1;
    if (S.done >= 0) { const u = (S.t - S.done - 1.4) / 0.7; fade = 1 - Math.max(0, Math.min(1, u)); if (u > 1.6) { reset(); fade = 1; } }
    putter.setAttribute('transform', `translate(${(S.stroking ? putterAt(S.tp) : 0).toFixed(2)} 0)`);
    putter.style.opacity = S.done >= 0 ? fade : 1;
    S.B.forEach((b, i) => {
      if (!b.on) { balls[i].g.style.opacity = 0; return; }
      const appear = i === S.n && S.stroking ? Math.min(1, S.tp / 0.3) : 1;
      const cupd = b.mode === 'cup';
      const k = cupd ? scaleAt(b.z) : 1;
      put(balls[i], cupd ? G.hx + (b.x - G.hx) * k : b.x, cupd ? G.cy + (b.y - G.cy) * k : b.y, k, b.phi, b.theta, cupd ? Math.min(2, -b.z * 1.8) : 0, appear * fade);
    });
    pulse.style.opacity = (Math.min(1, S.ring) * 0.55).toFixed(3);
    pulse.setAttribute('r', (G.R + 4 * Math.min(1, S.ring)).toFixed(2));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return svg;
}
const mixHex = (a, b, f) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * f).toString(16).padStart(2, '0')).join('');
};
const em2 = (t) => h('em', {}, t);

export function homeHeader({ name, openMe, go }) {
  const st = liveStreak();
  const sub = activeSub();
  const initial = (name || '').trim().charAt(0).toUpperCase();
  return h('header', { class: 'home-hd' },
    h('span', { class: 'home-wm' }, wordmark()),
    h('div', { class: 'spacer' }),
    st ? h('button', { class: 'pill streak', onclick: () => go('progress'), 'aria-label': `${st}-day streak` }, flame(), h('span', { class: 'num' }, String(st))) : null,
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
  const tabs = [tab('home', 'Home', () => go('home')), tab('library', 'Library', () => go('library')), tab('plus', 'Film a swing', () => plus && plus()), tab('lessons', 'Lessons', () => go('progress')), tab('me', 'Me', openMe)];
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
export function libraryScreen({ topBar, go, analyse }) {
  const urls = [];
  const url = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const grid = h('div', { class: 'lib-grid' });
  const head = h('div', { class: 'lib-hd' }, h('span', { class: 'eyebrow' }, 'Library'), h('h1', { class: 'shout' }, 'Your ', h('em', {}, 'swings')),
    h('p', { class: 'note' }, 'Every swing you film or analyse is kept here, on this phone only, with the lesson it made.'),
    h('label', { class: 'btn lib-draw' }, 'Draw on any video',
      h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f && /^video\//.test(f.type || 'video/')) go('draw', { blob: f, title: 'Draw on your swing', from: 'library' }); } })));
  const main = h('main', { class: 'page library' }, head, grid);
  let gone = false;
  const draw = async () => {
    const clips = await listClips();
    if (gone) return;
    clear(grid);
    if (!clips.length) {
      grid.append(h('div', { class: 'lib-empty' }, h('b', { class: 'lib-empty-hd' }, 'Nothing here yet'), h('p', {}, 'Film a swing with the plus below, or analyse one, and its video lands here.'),
        h('button', { class: 'btn primary', onclick: () => go('home') }, 'Analyse a swing')));
      return;
    }
    for (const c of clips) {
      const thumb = h('video', { class: 'lib-thumb', muted: true, playsinline: true, preload: 'metadata', 'aria-hidden': 'true' });
      thumb.muted = true;
      clipBlob(c.id).then((b) => { if (b && !gone) thumb.src = url(b) + `#t=${c.recorded ? (c.swingAt || 0) + 0.6 : 0.1}`; });
      const card = h('button', { class: 'lib-card', 'aria-label': `${c.kind === 'putt' ? 'Putt' : 'Swing'}, ${VIEW_NAME[c.view] || c.view}, ${fmtDate(c.at)}${c.score != null ? ', score ' + c.score : ''}`, onclick: () => openClip(c) },
        h('span', { class: 'lib-media' }, thumb, c.score != null ? h('span', { class: 'lib-sc num' }, String(c.score)) : null),
        h('span', { class: 'lib-t' }, h('b', {}, fmtDate(c.at)), h('span', {}, `${c.recorded ? 'Filmed' : c.kind === 'putt' ? 'Putt' : 'Swing'} · ${VIEW_NAME[c.view] || c.view}`)));
      grid.append(card);
    }
  };
  const openClip = async (c) => {
    const b = await clipBlob(c.id);
    if (!b) return;
    const sh = openSheet({ title: `${c.kind === 'putt' ? 'Putt' : 'Swing'} · ${fmtDate(c.at)}`, label: 'Your video' });
    const v = h('video', { class: 'lib-player', controls: true, playsinline: true, loop: true, autoplay: true, muted: true, src: url(b) });
    v.muted = true;
    if (c.recorded) v.addEventListener('loadedmetadata', () => { try { v.currentTime = Math.max(0, (c.swingAt || 0) - 0.3); } catch { /* ignore */ } }, { once: true });
    const hasLesson = !!lessonById(c.lessonId);
    sh.body.append(v, h('p', { class: 'note' }, VIEW_NAME[c.view] || c.view),
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn ghost', onclick: async () => { await deleteClip(c.id); sh.close(); draw(); } }, 'Delete video'),
        h('button', { class: 'btn', onclick: () => { sh.close(); go('draw', { blob: b, title: `${c.kind === 'putt' ? 'Putt' : 'Swing'} · ${fmtDate(c.at)}`, from: 'library' }); } }, 'Draw on it'),
        hasLesson ? h('button', { class: 'btn primary', onclick: () => { sh.close(); go('lesson', c.lessonId); } }, 'Open the lesson')
          : c.recorded && analyse ? h('button', { class: 'btn primary', onclick: () => { sh.close(); analyse(b, c.view); } }, 'Analyse this swing') : null));
  };
  draw();
  return { els: [topBar('Library'), main], dispose: () => { gone = true; urls.forEach((u) => URL.revokeObjectURL(u)); } };
}
