// The ways into practice mode: its card on Home and its tile at the end of a lesson. The screens are in practice.js.
import { h, s } from './dom.js';
import { play } from './sound.js';
import { item } from '../practice/fixes.js';
import { LESSON_TIERS } from '../store/catalog.js';
import { book } from '../practice/book.js';
import { fmtDate } from './home.js';

/** Three levels: a ball starts out of each and settles in it */
export const levelsArt = () => s('svg', { class: 'hx-levels', viewBox: '0 0 120 84', 'aria-hidden': 'true' }, [[12, 34, 46, 60], [42, 22, 52, 88], [72, 44, 40, 24]].map(([y, x, w, from], i) => s('g', { style: `--i:${i};--from:${from - (x + w / 2)}px` }, s('rect', { class: 't', x: 4, y: y - 9, width: 112, height: 18, rx: 9 }), s('rect', { class: 'z', x, y: y - 9, width: w, height: 18, rx: 9 }), s('circle', { cx: x + w / 2, cy: y, r: 6.5 }))));
/** What the card says: how the last session went */
export function practiceWords() { const l = book().sessions[0], f = l?.fixes.find((x) => x.seen); return f ? `${f.in} of ${f.seen} balls in, ${fmtDate(l.at)}` : 'Feedback after every ball'; }
/** At the end of a swing lesson: straight to hitting balls on what it found. Null when no phone on its own can tell any of it ball by ball */
export function practiceTile(lesson, go) {
  if (lesson?.kind !== 'swing' || lesson.id === 'sample') return null; const its = (lesson.fixes || []).slice(0, LESSON_TIERS[lesson.tier]?.fixes ?? 1).map((f) => item(f, { club: lesson.club })).filter(Boolean); if (!its.length) return null;
  return h('button', { type: 'button', class: 'nx nx-prac', onclick: () => { play('tap'); go('practice', { lesson: lesson.id }); } }, h('span', { class: 'nx-t' }, h('b', {}, 'Practise it now'), h('small', {}, its.length > 1 ? `${its[0].name} and ${its.length - 1} more. Feedback after every ball.` : `${its[0].name}. Feedback after every ball.`)), levelsArt());
}
