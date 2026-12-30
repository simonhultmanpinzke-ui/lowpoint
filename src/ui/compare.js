// Choosing the swing to put beside the one that is open: the golfer's own, those this phone has in full, and the sample to try it with.
import { h } from './dom.js';
import { openSheet } from './sheet.js';
import { openPast } from './past.js';
import { sampleSwing } from './sample.js';
import { clubName } from './reveal.js';
import { play } from './sound.js';
import { dateLang } from './units.js';
import { listClips } from '../store/library.js';
import { lessonById } from '../store/wallet.js';
import { VIEW_NAMES } from '../engine/analysis.js';

export const dayOf = (t) => new Date(t).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' });
const today = (t) => dayOf(t) === dayOf(Date.now()), clockOf = (t) => new Date(t).toLocaleTimeString(dateLang(), { hour: 'numeric', minute: '2-digit' });
/** What the swing of `at` is called next to the one of `by`: its day, or on the same day the time it was. */
const nameBy = (at, by) => (dayOf(at) === dayOf(by) ? clockOf(at) : today(at) ? 'Today' : dayOf(at));

/** The lessons this phone has in full that can stand beside R (the same kind, filmed from a side R was filmed from), newest first: [{ id, at, score, club, views }] */
export async function besides(R, id = null) {
  const by = new Map(); for (const c of await listClips()) if (c.kept && c.lessonId !== id && c.kind === R.kind) by.set(c.lessonId, [...(by.get(c.lessonId) || []), c]);
  return [...by].filter(([, g]) => g.some((c) => R.views[c.view])).map(([lesson, g]) => { const l = lessonById(lesson); return { id: lesson, at: g[0].at, score: l?.score ?? g[0].score, club: l?.club || null, views: g.map((c) => c.view) }; });
}

/** One of them (its lesson and when that was), opened beside the swing of `mine`: { R, name, mine: what that one is called next to it, close() }, or null */
export async function openBeside(id, at, mine = null) { const got = await openPast(id); return got && { R: got.R, name: mine ? nameBy(at, mine) : dayOf(at), mine: mine ? nameBy(mine, at) : 'This swing', close: got.close }; }

/** @returns what openBeside gives, or null when the golfer chose none. id, at: the lesson that is open, sample: it is the sample itself */
export async function pickBeside(R, { id = null, at = null, sample = false } = {}) {
  const list = await besides(R, id), sh = openSheet({ title: 'Compare with' }); sh.el.classList.add('st-dark', 'cmp'); let got = null;
  const say = h('p', { class: 'error', role: 'alert', hidden: true });
  const take = (b, open) => async () => {
    play('tap'); for (const x of sh.body.querySelectorAll('button')) x.disabled = true; b().classList.add('is-on'); say.hidden = true;
    try { got = await open(); } catch (e) { console.warn('compare', e); }
    if (got && !sh.el.isConnected) { got.close(); got = null; return; } // (closed while it was opening)
    if (got) return sh.close(); for (const x of sh.body.querySelectorAll('button')) x.disabled = false; b().classList.remove('is-on'); say.textContent = 'This one could not be opened. Try another.'; say.hidden = false;
  };
  const row = (score, name, line, right, open) => { const b = h('button', { type: 'button', class: 'lesson-row', onclick: take(() => b, open) }, h('span', { class: 'lr-score num' }, score), h('span', { class: 'lr-main' }, h('b', {}, name), h('span', { class: 'note' }, line)), h('span', { class: 'lr-meta' }, h('span', { class: 'spinner' }), h('span', { class: 'note' }, right))); return b; };
  const angles = (v) => (v.length > 1 ? 'Both angles' : VIEW_NAMES[v[0]]), what = R.kind === 'putt' ? 'stroke' : 'swing';
  sh.body.append(h('p', { class: 'note' }, list.length ? `Both run in step: the same position at the same moment, however fast each ${what} was.` : `Every ${what} you analyse from now on can stand beside another one here, both in step.${sample ? '' : ' Until then, try it with the sample.'}`), say,
    h('div', { class: 'lesson-list' }, list.map((x) => row(String(x.score ?? '–'), R.kind === 'putt' ? 'Putting' : clubName(x.club) || 'Swing', `${angles(x.views)} · ${clockOf(x.at)}`, today(x.at) ? 'Today' : dayOf(x.at), () => openBeside(x.id, x.at, at))),
      sample || R.kind === 'putt' ? null : row('–', 'The sample swing', 'Computer-made, real motion', '', async () => ({ ...(await sampleSwing()), name: 'Sample', mine: 'Your swing' }))));
  await sh.done; return got;
}
