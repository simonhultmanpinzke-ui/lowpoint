// Home: a greeting, the swing score with its line, the three things to do, and further down what to work on and the last swings.
import { h, s, svgFrom, fmtVal, fmtRange, CAM_DIAGRAM } from './dom.js';
import { play } from './sound.js';
import { still } from './feel.js';
import { flood, tips } from './moves.js';
import { scoreline } from './scoreline.js';
import { drawIcon } from './drawings.js';
import { swingIcon } from './golfer.js';
import { puttScene } from './puttscene.js';
import { clipPics, alive } from './clippics.js';
import { greeting, homeHeader, fmtDate, clipTitle, VIEW_ORDER } from './home.js';
import { listClips } from '../store/library.js';
import { lessons, lessonById } from '../store/wallet.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { clubName } from './reveal.js';
import { tourBand } from './charts.js';

const arrow = () => h('span', { class: 'hx-arrow', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 24 24' }, s('path', { d: 'M5 12h13M13 6l6 6-6 6' })));

/** the greeting, a word at a time; the name on its own row, on butter */
function greet(name) {
  const [lead, who, end] = greeting(name), n = lead.split(' '), word = (w, i, hl) => h('span', { class: 'hx-w', 'aria-hidden': 'true', style: { '--i': i } }, h('span', { class: hl ? 'hx-who' : '' }, w));
  return h('h1', { class: 'hx-greet', 'aria-label': `${lead} ${who}${end}`, style: { '--w': Math.max(lead.length, who.length + 1) * 0.455 } },
    h('span', { class: 'hx-row1' }, n.map((w, i) => [word(w, i), i < n.length - 1 ? ' ' : ''])), h('span', { class: 'hx-row1' }, word(who + end, n.length, true)));
}

/** how wide the longer row of the greeting really is, in ems, so that a long name still fits (until then a careful guess) */
function fitGreeting(el) {
  const fit = () => { const px = parseFloat(getComputedStyle(el).fontSize); if (!el.isConnected || !px) return; const ems = Math.max(...[...el.children].map((r) => r.lastElementChild.getBoundingClientRect().right - r.firstElementChild.getBoundingClientRect().left)) / px; if (ems > 0) el.style.setProperty('--w', (ems + 0.02).toFixed(3)); };
  fit(); document.fonts?.ready.then(fit);
}

let greeted = null; // what Home last showed: the same again is a return, not an arrival
export function homeScreen({ pick, go, name, openMe, sample }) {
  const past = lessons(), pics = clipPics(), clips = listClips().catch(() => []), stamp = `${past.length}:${past[0]?.id || ''}`, again = greeted === stamp; greeted = stamp;
  const score = scoreline({ go, pics, clips });
  const slab = (cls, label, on, ...kids) => tips(h('button', { type: 'button', class: 'hx-go ' + cls, 'aria-label': label, onclick: (e) => { const b = e.currentTarget; if (b.dataset.on) return; b.dataset.on = 1; play('tap'); flood(b, on); } }, ...kids));
  const words = (t, k) => h('span', { class: 'hx-t' }, h('b', {}, t), k ? h('span', {}, k) : null);
  const acts = h('div', { class: 'hx-do' },
    slab('hx-swing', 'Analyse a swing', () => pick('swing'), words('Swing', 'Every position, measured'), swingIcon(), arrow()),
    slab('hx-putt', 'Analyse a putt', () => pick('putt'), words('Putt'), puttScene()),
    slab('hx-self', 'Self analysis: draw on a video, measure it, compare two', () => go('draw'), words('Self analysis'), drawIcon(), arrow()));
  const more = homeMore({ go, pick, sample, pics, clips });
  const hello = greet(name), page = h('main', { class: 'hx' + (again || still() ? ' back' : '') }, h('div', { class: 'hx-one' }, hello, score.el, acts), more.el);
  let gone = false; queueMicrotask(() => { if (gone) return; fitGreeting(hello); score.start(!again); });
  return { els: [homeHeader({ name, openMe, go }), page], dispose: () => { gone = true; more.dispose(); score.dispose(); pics.dispose(); } };
}

/** Home, further down: what to practise today or the last lesson's first fix, then the last few swings. Before the first lesson: a finished
 *  one to look at, and where to put the phone. */
function homeMore({ go, pick, sample, pics, clips }) {
  const el = h('div', { class: 'hx-more' }); let gone = false;
  const all = lessons(), last = all.find((l) => l.kind === 'swing' && l.fixes?.length) || all.find((l) => l.fixes?.length);
  const sec = (title, link, ...body) => h('section', { class: 'hx-sec' }, h('div', { class: 'hx-hd' }, h('h2', {}, title), link), ...body);
  if (last) {
    const f = last.fixes[0], ev = f.ev?.[0], T = LESSON_TIERS[last.tier] || {};
    el.append(sec('Work on this next', null, h('button', { type: 'button', class: 'hx-fix', onclick: () => { play('tap'); go('lesson', last.id); } },
      h('span', { class: 'hx-fix-t' }, h('b', {}, f.title), h('span', {}, `From your ${last.kind === 'swing' ? (clubName(last.club) || 'swing').toLowerCase() : 'putt'}, ${fmtDate(last.at)}`)),
      ev?.ref ? h('span', { class: 'fix-gauge' }, h('span', { class: 'fg-hd' }, h('span', {}, ev.label), h('span', { class: 'num' }, h('b', {}, fmtVal(ev.v, ev.unit)), h('span', { class: 'muted' }, ` · tour ${fmtRange(ev.ref.lo, ev.ref.hi, ev.unit)}`))), tourBand({ v: ev.v, ref: ev.ref, unit: ev.unit, words: true })) : null,
      h('span', { class: 'hx-drill' }, T.drills && f.drill ? f.drill : f.what), arrow())));
  }
  if (!all.length && sample) {
    const v = h('video', { class: 'lib-thumb', muted: true, playsinline: true, loop: true, preload: 'metadata', 'aria-hidden': 'true', src: 'demo/sample-fo.mp4#t=1.27' }); v.muted = true;
    const go1 = h('span', { class: 'hx-pill' }, 'Open the sample'), b = h('button', { type: 'button', class: 'hx-sample', onclick: () => { if (b.disabled) return; b.disabled = true; sample(go1).finally(() => { b.disabled = false; }); } },
      h('span', { class: 'lib-media' }, v), h('span', { class: 'hx-words' }, h('b', {}, 'A swing, taken apart'), h('span', {}, 'Play it frame by frame, turn it in 3D, then read the lesson.'), go1)); alive(b, v);
    el.append(sec('See a finished swing', null, b));
  }
  if (!all.length) el.append(sec('Where to put the phone', null, h('div', { class: 'hx-cams' }, [['fo', 'Face on', 'In front of you, at hip to chest height.'], ['dtl', 'Down the line', 'Behind your hands, pointing at the target.']].map(([v, n, w]) => h('button', { type: 'button', class: 'hx-cam', onclick: () => pick('swing') }, svgFrom(CAM_DIAGRAM[v]), h('b', {}, n), h('span', {}, w))))));
  // the last few videos, once the store has answered; none, no section
  clips.then((list) => {
    if (gone || !list.length) return; const groups = new Map(); for (const c of list) { const g = groups.get(c.lessonId); if (g) g.push(c); else groups.set(c.lessonId, [c]); }
    el.append(sec('Your last swings', h('button', { type: 'button', class: 'hx-all', onclick: () => { play('tap'); go('library'); } }, 'All'), h('div', { class: 'hx-row' }, [...groups.values()].slice(0, 8).map((g) => {
      const c = [...g].sort((a, b) => VIEW_ORDER.indexOf(a.view) - VIEW_ORDER.indexOf(b.view))[0], l = lessonById(c.lessonId), n = clipTitle(c, l), v = pics.of(c);
      const b = h('button', { type: 'button', class: 'hx-clip', 'aria-label': `${n}, ${fmtDate(c.at)}${c.score != null ? ', score ' + c.score : ''}`, onclick: () => { play('tap'); if (l) go('lesson', l.id); else go('library'); } }, h('span', { class: 'lib-media' }, v, c.score != null ? h('span', { class: 'lib-sc num' }, String(c.score)) : null), h('b', {}, n), h('span', {}, fmtDate(c.at)));
      alive(b, v); return b;
    }))));
  }).catch(() => {});
  return { el, dispose() { gone = true; } };
}
