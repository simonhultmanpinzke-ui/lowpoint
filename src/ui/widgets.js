// What stands on Home, one builder for each kind (store/homelayout.js names them and their sizes): widget(kind, size, c) gives { el, start(), dispose() }.
// c: { go, pick, film, sample, name, pics, clips }. Every one of them fills the place it is given; home.css looks at how big that is.
import { h, s, svgFrom, fmtVal, fmtRange, CAM_DIAGRAM } from './dom.js';
import { play } from './sound.js';
import { flood, tips } from './moves.js';
import { scoreline } from './scoreline.js';
import { drawIcon } from './drawings.js';
import { swingIcon } from './golfer.js';
import { puttScene } from './puttscene.js';
import { flame, check, celebrate } from './sheet.js';
import { greeting, fmtDate, clipTitle, VIEW_ORDER } from './home.js';
import { lessons, lessonById, liveStreak, W, toggleDrill, todayKey } from '../store/wallet.js';
import { levelFor, LEVELS, practicePlan, rewardDrill } from '../store/rewards.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { clubName } from './reveal.js';
import { measure } from './measure.js';
import { tourBand } from './charts.js';
import { levelsArt, practiceWords } from './practicecard.js';

const arrow = () => h('span', { class: 'hx-arrow', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 24 24' }, s('path', { d: 'M5 12h13M13 6l6 6-6 6' })));
const button = (cls, label, act, ...kids) => h('button', { type: 'button', class: cls, 'aria-label': label, onclick: () => { play('tap'); act(); } }, ...kids);
const words = (t, k) => h('span', { class: 'hx-t' }, h('b', {}, t), k ? h('span', {}, k) : null);
/** a coloured slab that floods the screen on its way to what it opens */
const slab = (cls, label, on, ...kids) => tips(h('button', { type: 'button', class: 'hx-go ' + cls, 'aria-label': label, onclick: (e) => { const b = e.currentTarget; if (b.dataset.on) return; b.dataset.on = 1; play('tap'); flood(b, on); } }, ...kids));
const titled = (title, link, body) => h('section', { class: 'hx-sec' }, h('div', { class: 'hx-hd' }, h('h2', {}, title), link), body);
const quiet = (title, text) => h('div', { class: 'hx-quiet' }, h('b', {}, title), h('span', {}, text));

/** the greeting, a word at a time; the name on its own row (or all of it on one), on butter */
function greet(name, one) {
  const [lead, who, end] = greeting(name), n = lead.split(' '), word = (w, i, hl) => h('span', { class: 'hx-w', 'aria-hidden': 'true', style: { '--i': i } }, h('span', { class: hl ? 'hx-who' : '' }, w));
  const row = n.map((w, i) => [word(w, i), i < n.length - 1 || one ? ' ' : '']), last = word(who + end, n.length, true), long = one ? lead.length + who.length + 2 : Math.max(lead.length, who.length + 1);
  const el = h('h1', { class: 'hx-greet' + (one ? ' one' : ''), 'aria-label': `${lead} ${who}${end}`, style: { '--w': long * 0.455 } }, one ? h('span', { class: 'hx-row1' }, row, last) : [h('span', { class: 'hx-row1' }, row), h('span', { class: 'hx-row1' }, last)]);
  // how wide the longer row really is, in ems, so that a long name still fits (until then a careful guess)
  const fit = () => { const px = parseFloat(getComputedStyle(el).fontSize); if (!el.isConnected || !px) return; const k = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1, ems = Math.max(...[...el.children].map((r) => r.lastElementChild.getBoundingClientRect().right - r.firstElementChild.getBoundingClientRect().left)) / px / k; if (ems > 0) el.style.setProperty('--w', (ems + 0.02).toFixed(3)); };
  return { el, start() { fit(); document.fonts?.ready.then(fit); } };
}

/** What to practise: the first fix of the last lesson. Before the first lesson a finished one to look at. */
function next(size, { go, sample }) {
  const all = lessons(), last = all.find((l) => l.kind === 'swing' && l.fixes?.length) || all.find((l) => l.fixes?.length), small = size === '4x2';
  if (last) {
    const f = last.fixes[0], ev = f.ev?.[0], T = LESSON_TIERS[last.tier] || {}, from = `From your ${last.kind === 'swing' ? (clubName(last.club) || 'swing').toLowerCase() : 'putt'}, ${fmtDate(last.at)}`, open = () => go('lesson', last.id);
    if (small) return { el: button('hx-fix small', `Work on this next: ${f.title}`, open, h('span', { class: 'hx-fix-t' }, h('span', {}, 'Work on this next'), h('b', {}, f.title)), arrow()) };
    return { el: titled('Work on this next', null, button('hx-fix', `${f.title}. ${from}`, open, h('span', { class: 'hx-fix-t' }, h('b', {}, f.title), h('span', {}, from)),
      ev?.ref ? h('span', { class: 'fix-gauge' }, h('span', { class: 'fg-hd' }, h('span', {}, ev.label), h('span', { class: 'num' }, h('b', {}, fmtVal(ev.v, ev.unit)), h('span', { class: 'muted' }, ` · tour ${fmtRange(ev.ref.lo, ev.ref.hi, ev.unit)}`))), tourBand({ v: ev.v, ref: ev.ref, unit: ev.unit, words: true })) : null,
      h('span', { class: 'hx-drill' }, T.drills && f.drill ? f.drill : f.what), arrow())) };
  }
  if (all.length || !sample) return { el: small ? quiet('Nothing to fix right now', 'Your last swings are close to the tour.') : titled('Work on this next', null, quiet('Nothing to fix right now', 'Your last swings are close to the tour range everywhere we measure. Film a few more and see if it holds.')) };
  const v = h('video', { class: 'lib-thumb', muted: true, playsinline: true, loop: true, preload: 'metadata', 'aria-hidden': 'true', src: 'demo/sample-fo.mp4#t=1.27' }); v.muted = true;
  const go1 = h('span', { class: 'hx-pill' }, 'Open the sample'), b = h('button', { type: 'button', class: 'hx-sample', onclick: () => { if (b.disabled) return; b.disabled = true; sample(go1).finally(() => { b.disabled = false; }); } },
    h('span', { class: 'lib-media' }, v), h('span', { class: 'hx-words' }, h('b', {}, 'A swing, taken apart'), small ? null : h('span', {}, 'Play it frame by frame, turn it in 3D, then read the lesson.'), go1));
  return { el: small ? b : titled('See a finished swing', null, b) };
}

/** The last few videos, once the store has answered; before there are any, where to put the phone. */
function swings(size, { go, pick, pics, clips }) {
  const small = size === '2x2', box = h('div', { class: small ? 'hx-lastone' : 'hx-lasts' }); let gone = false;
  const cams = () => titled('Where to put the phone', null, h('div', { class: 'hx-cams' }, [['fo', 'Face on', 'In front of you, at hip to chest height.'], ['dtl', 'Down the line', 'Behind your hands, pointing at the target.']].map(([v, n, w]) => h('button', { type: 'button', class: 'hx-cam', onclick: () => pick('swing') }, svgFrom(CAM_DIAGRAM[v]), h('b', {}, n), h('span', {}, w)))));
  const tile = (g, cls) => {
    const c = [...g].sort((a, b) => VIEW_ORDER.indexOf(a.view) - VIEW_ORDER.indexOf(b.view))[0], l = lessonById(c.lessonId), n = clipTitle(c, l), v = pics.of(c), b = button(cls, `${n}, ${fmtDate(c.at)}${c.score != null ? ', score ' + c.score : ''}`, () => (l ? go('lesson', l.id) : go('library')), h('span', { class: 'lib-media' }, v, c.score != null ? h('span', { class: 'lib-sc num' }, String(c.score)) : null), h('b', {}, n), h('span', {}, fmtDate(c.at)));
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') v.ready?.then(() => v.play().catch(() => {})); }); b.addEventListener('pointerleave', () => v.pause()); return b;
  };
  clips.then((list) => {
    if (gone) return; const groups = new Map(); for (const c of list) { const g = groups.get(c.lessonId); if (g) g.push(c); else groups.set(c.lessonId, [c]); } const G = [...groups.values()];
    if (small) box.append(G.length ? tile(G[0], 'hx-one1') : quiet('No swings yet', 'The last one you film shows here.'));
    else box.append(G.length ? titled('Your last swings', button('hx-all', 'All your swings', () => go('library'), 'All'), h('div', { class: 'hx-row' }, G.slice(0, 8).map((g) => tile(g, 'hx-clip')))) : cams());
  }).catch(() => {});
  return { el: box, dispose() { gone = true; } };
}

/** Today in the two weeks after the last lesson that has a plan, with its boxes to tick. */
function practice(size, { go }) {
  const l = lessons().find((x) => x.planStart && LESSON_TIERS[x.tier]?.plan && practicePlan(x.fixes).length), plan = l ? practicePlan(l.fixes) : [], day = l ? Math.floor((Date.parse(todayKey()) - Date.parse(l.planStart)) / 864e5) + 1 : 0, d = plan[day - 1];
  if (!d) return { el: quiet('Practice', l ? 'Your two weeks are up. Film again to see what changed.' : 'Your two-week plan comes with your next lesson.') };
  const small = size === '2x2', key = (i) => `${l.id}:${day}:${i}`, open = () => go('lesson', l.id), el = h('div', { class: 'hx-prac' + (small ? ' small' : '') });
  const draw = () => {
    const done = d.items.filter((_, i) => W().drills[key(i)]).length;
    const box = (it, i) => { const on = !!W().drills[key(i)], b = h('button', { type: 'button', class: 'tick' + (on ? ' on' : ''), role: 'checkbox', 'aria-checked': String(on), 'aria-label': `${it.title}: done`, onclick: () => { if (toggleDrill(key(i))) celebrate(rewardDrill(), { title: 'Drill done' }); else play('tap'); draw(); el.querySelectorAll('.tick')[i]?.focus({ preventScroll: true }); } }, check()); return b; };
    el.replaceChildren(button('hx-prac-hd', `Practice, day ${day} of 14. Open the plan`, open, h('b', {}, small ? `Day ${day}` : 'Practice today'), h('span', { class: 'hx-days', 'aria-hidden': 'true' }, plan.map((p) => h('i', { class: p.day < day ? 'past' : p.day === day ? 'now' : '' })))),
      h('div', { class: 'hx-prac-l' }, d.items.slice(0, small ? 1 : 2).map((it, i) => h('div', { class: 'hx-prac-i' }, box(it, i), h('span', {}, h('b', {}, it.title), small ? null : h('small', {}, it.reps || (d.kind === 'film' ? 'Same camera spots as your lesson' : 'Two minutes, no ball')))))), ...(done === d.items.length ? [h('i', { class: 'sr' }, 'All done today')] : []));
  };
  draw(); return { el };
}

function streak({ go }) {
  const n = liveStreak() || 0, best = Math.max(n, W().streak?.best || 0);
  return { el: button('hx-card hx-streak', `${n} days in a row`, () => go('progress'), h('span', { class: 'hx-fl' }, flame()), h('b', { class: 'num' }, String(n)), h('span', {}, n === 1 ? 'day in a row' : 'days in a row'), h('i', { class: 'hx-wk', role: 'img', 'aria-label': `Best ${best}` }, Array.from({ length: 7 }, (_, i) => h('i', { class: i < Math.min(7, n) ? 'on' : '' })))) };
}
function level(size, { go }) {
  const L = levelFor(), wide = size === '4x2', say = L.next ? `${L.next.at - L.xp} XP to ${L.next.name}` : 'The top. Nothing above it.';
  const bar = h('span', { class: 'hx-steps', 'aria-hidden': 'true' }, wide ? LEVELS.map((_, i) => h('i', { style: { '--p': i < L.i ? 1 : i === L.i ? Math.max(0.06, L.progress) : 0 } })) : h('i', { style: { '--p': Math.max(0.04, L.progress) } }));
  return { el: button('hx-card hx-level', `Level: ${L.name}. ${say}`, () => go('progress'), h('span', {}, `Level ${L.i + 1}`), h('b', {}, L.name), bar, h('span', {}, say)) };
}
const lens = () => h('span', { class: 'hx-lens', 'aria-hidden': 'true' }, h('i'));

const P = (d, more = {}) => s('path', { d, ...more }), C = (cx, cy, r, more = {}) => s('circle', { cx, cy, r, ...more });
const GLYPH = {
  swing: () => [P('M6.500 5.500a11 11 0 0 1 11.500 12.500'), P('M6.500 5.500l3.700 12.300'), C(10.4, 19, 1.7, { class: 'fill' }), C(19.200, 19.400, 1.200, { class: 'fill' })],
  train: () => [s('rect', { x: 3.5, y: 5, width: 17, height: 5.4, rx: 2.7 }), C(13.6, 7.7, 1.5, { class: 'fill' }), s('rect', { x: 3.5, y: 13.6, width: 17, height: 5.4, rx: 2.7 }), C(9.4, 16.3, 1.5, { class: 'fill' })],
  putt: () => [P('M12.500 3.500v13'), P('M12.500 3.800l6 2.700-6 2.700z', { class: 'fill' }), P('M5 17.500c0-1.700 3.200-3 7.500-3s7.500 1.300 7.500 3-3.200 3-7.500 3-7.500-1.300-7.500-3z')],
  film: () => [C(12, 12, 8.2), C(12, 12, 4.300, { class: 'fill' })],
  draw: () => [P('M5 19l1-4.200L16.300 4.500a1.700 1.700 0 0 1 2.400 0l.8.8a1.700 1.700 0 0 1 0 2.400L9.200 18z'), P('M14.300 6.500l3.200 3.200')],
  library: () => [s('rect', { x: 4, y: 6, width: 16, height: 12, rx: 2.2 }), P('M10.500 9.600v4.800l4-2.400z', { class: 'fill' })],
  lessons: () => [P('M6 4h9l4 4v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z'), P('M8.500 12.500h7M8.500 16h5')],
};
const icon = (id, name, act) => ({ el: button('hx-icon', name, act, h('span', { class: `hx-ic ${id}`, 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 24 24' }, ...GLYPH[id]())), h('span', {}, name)) });

const swing = () => swingIcon();
const MAKE = {
  greet: (size, c) => greet(c.name, size === '4x1'),
  score: (size, c) => { if (size === '2x2' && !lessons().some((l) => l.kind === 'swing' && Number.isFinite(l.score))) return { el: quiet('Swing score', 'Comes with your first swing.') }; const w = scoreline({ ...c, small: size === '2x2' }); return size === '2x2' ? { ...w, el: h('div', { class: 'hx-card hx-sc' }, w.el) } : w; },
  swing: (size, c) => ({ el: slab('hx-swing', 'Analyse a swing', () => c.pick('swing'), words('Swing', size === '4x2' ? 'Every position, measured' : null), swing(), arrow()) }),
  putt: (size, c) => ({ el: slab('hx-putt', 'Analyse a putt', () => c.pick('putt'), words('Putt', size === '4x2' ? 'Stroke, face and path' : null), puttScene(), size === '4x2' ? arrow() : null) }),
  self: (size, c) => ({ el: slab('hx-self', 'Self analysis: draw on a video, measure it, compare two', () => c.go('draw'), words('Self analysis', size === '4x2' ? 'Draw, measure, compare' : null), drawIcon(), arrow()) }),
  train: (size, c) => ({ el: slab('hx-train', `Practice. ${practiceWords()}`, () => c.go('practice'), words('Practice', size === '4x2' ? practiceWords() : null), levelsArt(), size === '4x2' ? arrow() : null) }),
  next: (size, c) => next(size, c), swings: (size, c) => swings(size, c), practice: (size, c) => practice(size, c), streak: (_, c) => streak(c), level: (size, c) => level(size, c), number: (size, c, m) => measure(size, c, m),
  film: (size, c) => ({ el: slab('hx-film', 'Film a swing', () => c.film(), words('Film', size === '4x2' ? 'Hit balls. Each swing is kept.' : null), lens()) }),
  'i-swing': (_, c) => icon('swing', 'Swing', () => c.pick('swing')), 'i-train': (_, c) => icon('train', 'Practice', () => c.go('practice')), 'i-putt': (_, c) => icon('putt', 'Putt', () => c.pick('putt')), 'i-film': (_, c) => icon('film', 'Film', () => c.film()),
  'i-draw': (_, c) => icon('draw', 'Draw', () => c.go('draw')), 'i-library': (_, c) => icon('library', 'Library', () => c.go('library')), 'i-lessons': (_, c) => icon('lessons', 'Lessons', () => c.go('progress')),
};
/** m: which number, for the kind that shows one */
export function widget(kind, size, c, m) { const w = MAKE[kind](size, c, m); return { el: w.el, start: w.start || (() => {}), dispose: w.dispose || (() => {}) }; }
