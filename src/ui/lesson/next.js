// What to do after a lesson, as tiles to press: balls on what it found (practicecard.js), the two weeks of practice in small, filming again while the free re-check is open, and the lesson
// written out.
import { h, s } from '../dom.js';
import { lock } from '../sheet.js';
import { dateLang } from '../units.js';
import { play } from '../sound.js';
import { practiceTile } from '../practicecard.js';
import { practicePlan } from '../../store/rewards.js';
import { W, todayKey } from '../../store/wallet.js';

const arrow = () => s('svg', { class: 'nx-go', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M9 5l7 7-7 7' }));

/** The fourteen days in small: done, today, still to come */
function planTile(lesson, open) {
  const plan = practicePlan(lesson.fixes); if (!plan.length) return null; const T = W();
  const day = lesson.planStart ? Math.floor((Date.parse(todayKey()) - Date.parse(lesson.planStart)) / 864e5) + 1 : null, done = (d) => lesson.id !== 'sample' && d.items.length && d.items.every((_, i) => T.drills[`${lesson.id}:${d.day}:${i}`]);
  const work = plan.filter((d) => d.kind !== 'rest'), n = work.filter(done).length, say = n === work.length ? 'All done' : n ? `${n} of ${work.length} sessions done` : 'Ten minutes a day';
  return h('button', { type: 'button', class: 'nx nx-plan', onclick: () => { play('tap'); open(); } }, h('span', { class: 'nx-t' }, h('b', {}, 'Your two weeks'), h('small', {}, say)), arrow(),
    h('span', { class: 'nx-days', 'aria-hidden': 'true' }, plan.map((d) => h('i', { class: [d.kind, done(d) ? 'done' : '', d.day === day ? 'today' : ''].filter(Boolean).join(' ') }))));
}

/** A ring that empties over the two weeks the re-check is free */
function againTile(lesson, go) {
  const till = lesson.recheckUntil && !lesson.recheckUsed ? Date.parse(lesson.recheckUntil) : 0, left = Math.ceil((till - Date.now()) / 864e5), on = left > 0, C = 2 * Math.PI * 19, q = Math.max(0.04, Math.min(1, left / 14));
  const ring = on ? h('span', { class: 'nx-ring', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 44 44' }, s('circle', { cx: 22, cy: 22, r: 19 }), s('circle', { class: 'on', cx: 22, cy: 22, r: 19, 'stroke-dasharray': C, 'stroke-dashoffset': C * (1 - q), transform: 'rotate(-90 22 22)' })), h('b', { class: 'num' }, String(left)))
    : h('span', { class: 'nx-ring', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 44 44' }, s('circle', { cx: 22, cy: 22, r: 19 }), s('circle', { class: 'rec', cx: 22, cy: 22, r: 8 })));
  return h('button', { type: 'button', class: 'nx nx-again', onclick: () => { play('tap'); go('record'); } }, ring, h('span', { class: 'nx-t' }, h('b', {}, 'Film again'), h('small', {}, on ? `Free re-check until ${new Date(till).toLocaleDateString(dateLang(), { day: 'numeric', month: 'long' })}` : 'From the same spots')));
}

const briefTile = (open, locked) => h('button', { type: 'button', class: 'nx nx-brief brief-row', onclick: () => { play('tap'); open(); } },
  h('span', { class: 'nx-lines', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')), h('span', { class: 'nx-t' }, h('b', {}, 'Briefing', locked ? lock() : null), h('small', {}, 'Your lesson, written out')));

/** @param o { lesson, later: [area], nLater, plan: () => void or null, brief: () => void, briefLocked, go } */
export function nextTiles({ lesson, later, nLater, plan, brief, briefLocked, go }) {
  if (!lesson) return null; const p = plan ? planTile(lesson, plan) : null;
  return h('section', { class: 'nx-sec', 'aria-labelledby': 'next-h' }, h('h2', { id: 'next-h' }, 'What’s next'), h('div', { class: 'nx-tiles' }, practiceTile(lesson, go), p, againTile(lesson, go), briefTile(brief, briefLocked)),
    nLater ? h('p', { class: 'nx-later' }, h('b', {}, nLater === 1 ? 'One more pattern' : `${nLater} more patterns`), ` saved for your next lesson: ${later.join(', ').toLowerCase()}.`) : null);
}
