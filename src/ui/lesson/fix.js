// The fixes of a lesson: a row each, one open at a time. The small picture grows into the big one as a row opens, and the number slides out of the
// tour range to where it was measured, so how far off it is can be seen before it is read.
import { h, s, icon, fmtVal, fmtRange } from '../dom.js';
import { lock } from '../sheet.js';
import { play, haptic } from '../sound.js';
import { spring, still } from '../feel.js';

export const firstSentence = (t) => { const m = String(t || '').match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : String(t || ''); };
const EXPO = 'cubic-bezier(.16,1,.3,1)', chev = (cls) => s('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M6 9l6 6 6-6' }));

/** Where a number stands against the tour range. Returns { el, run() }: run lets it slide out from the range. */
export function goalGauge({ v, lo, hi, unit }) {
  const span = Math.max(hi - lo, Math.abs(v < lo ? lo - v : v > hi ? v - hi : 0) * 0.5, 1e-3), a = Math.min(lo, v) - span * 0.34, b = Math.max(hi, v) + span * 0.34, X = (x) => ((x - a) / (b - a)) * 100;
  const edge = v < lo ? lo : v > hi ? hi : v, num = h('b', { class: 'gg-v num' }, fmtVal(v, unit)), you = h('span', { class: 'gg-you' }, num, h('i', { 'aria-hidden': 'true' })), gap = h('i', { class: 'gg-gap', 'aria-hidden': 'true' });
  const put = (x) => { const p = X(x); you.style.left = `${p}%`; const e = X(edge), l = Math.min(p, e), w = Math.abs(p - e); gap.style.left = `${l}%`; gap.style.width = `${w}%`; num.textContent = fmtVal(x, unit); you.style.setProperty('--dx', p < 12 ? '-12%' : p > 88 ? '-88%' : '-50%'); };
  const mid = (X(lo) + X(hi)) / 2;
  const el = h('div', { class: 'gg', role: 'img', 'aria-label': `You ${fmtVal(v, unit)}, tour ${fmtRange(lo, hi, unit)}` }, h('div', { class: 'gg-bar', 'aria-hidden': 'true' }, h('span', { class: 'gg-tour', style: { left: `${X(lo)}%`, width: `${X(hi) - X(lo)}%` } }), gap, you),
    h('span', { class: 'gg-t', 'aria-hidden': 'true', style: { '--x': Math.max(0, Math.min(1, mid / 100)) } }, h('span', {}, `Tour ${fmtRange(lo, hi, unit)}`)));
  put(v); const sp = spring(v, { k: 120, c: 15, onStep: put });
  return { el, run() { if (still()) return; sp.jump((lo + hi) / 2); setTimeout(() => sp.set(v), 260); } };
}

/**
 * @param f a fix of the diagnosis (engine/diagnose.js)
 * @param o { i, locked, swing: is it a full swing, drills: may this lesson show the fix and its drill, watch(P), see3d: () => void or null, posName(P) }
 * @returns the row, with .img (its picture), setOpen(on, quick), isOpen()
 */
export function fixRow(f, { i, locked, swing, drills, watch, see3d, posName, toggle }) {
  const ev = f.evidence?.[0], P = ev?.P, quick = f.effort === 'quick', tour = ev?.ref?.tour;
  const img = h('img', { alt: '', decoding: 'async' }), pic = h('span', { class: 'fr-still' }, img);
  const kind = h('p', { class: 'fx-kind' }, quick ? 'Quick fix' : swing ? 'Swing change' : 'Stroke change', h('span', {}, f.area));
  if (locked) { const el = h('article', { class: 'fix-row is-locked' }, h('div', { class: 'fr-head' }, pic, h('span', { class: 'fr-t' }, kind, h('span', { class: 'fix-lock' }, lock(), `Fix ${i + 1} is in your lesson`)))); el.img = img; return el; }
  const meas = ev && tour ? h('span', { class: 'fr-meas' }, h('span', {}, `${ev.label} `, h('b', { class: 'num' }, fmtVal(ev.v, ev.unit))), ' ', h('span', { class: 'nw fr-tour' }, `tour ${fmtRange(tour.lo, tour.hi, ev.unit)}`)) : null;
  const txt = h('span', { class: 'fr-t' }, h('b', { class: 'fr-title' }, f.title), meas), head = h('button', { type: 'button', class: 'fr-head', 'aria-expanded': 'false', 'aria-controls': `fr-${f.id}` }, pic, txt, chev('fr-chev'));
  const gg = ev && tour ? goalGauge({ v: ev.v, lo: tour.lo, hi: tour.hi, unit: ev.unit }) : null, feel = f.feel ? String(f.feel).replace(/^[“"]|[”"]$/g, '') : '';
  const body = h('div', { class: 'fr-body', id: `fr-${f.id}`, hidden: true }, kind);
  if (gg) body.append(h('div', { class: 'fx-num' }, h('span', { class: 'fx-lab' }, `${ev.label}${P ? `, ${posName(P)}` : ''}`), gg.el));
  if (drills) {
    body.append(h('p', { class: 'fix-do' }, firstSentence(f.fix)));
    if (f.drill) { const one = firstSentence(f.drill), rest = String(f.drill).slice(one.length).trim(); body.append(h('div', { class: 'fix-drill' }, h('span', { class: 'fx-lab' }, 'Drill'), h('p', {}, one, rest ? ` ${rest}` : ''), feel ? h('p', { class: 'feel' }, `“${feel}”`) : null)); }
  } else body.append(h('p', { class: 'fix-lock' }, lock(), 'The fix and a drill come with your lesson'));
  const acts = h('div', { class: 'fr-acts' }, P ? h('button', { type: 'button', class: 'btn primary fr-watch', 'aria-label': `Watch ${posName(P)} in the player`, onclick: () => watch(P) }, icon('play'), 'Watch') : null,
    see3d ? h('button', { type: 'button', class: 'btn fr-3d', 'aria-label': 'See the fix on your own swing in 3D', onclick: () => { play('tap'); haptic('select'); see3d(); } }, icon('cube'), 'See it in 3D') : null);
  const in1 = h('div', {}, h('p', {}, f.what), f.why ? h('p', {}, f.why) : null, f.effect ? h('p', {}, h('b', {}, 'The ball: '), f.effect) : null), why = h('div', { class: 'fx-why', id: `fw-${f.id}` }, in1);
  const whyB = h('button', { type: 'button', class: 'fx-whyb', 'aria-expanded': 'false', 'aria-controls': `fw-${f.id}`, onclick: () => { const on = whyB.getAttribute('aria-expanded') !== 'true'; whyB.setAttribute('aria-expanded', String(on)); why.classList.toggle('open', on); in1.inert = !on; play('tap'); haptic('select'); } }, 'Why it matters', chev('fx-chev')); in1.inert = true;
  body.append(acts, h('div', {}, whyB, why));
  const el = h('article', { class: 'fix-row' }, head, body); el.img = img;
  // what moves as a row opens or closes: the picture from its old place and size to the new one, and the row's own height; the words come in where they will stand
  el.setOpen = (on, now = false) => {
    if (on === !body.hidden) return; const go = !now && !still() && el.isConnected, a = go && pic.getBoundingClientRect(), h0 = go && el.offsetHeight, top0 = go && el.getBoundingClientRect().top;
    body.hidden = !on; head.setAttribute('aria-expanded', String(on)); el.classList.toggle('open', on);
    if (!go) { if (on && !now) gg?.run(); return; }
    const b = pic.getBoundingClientRect(), h1 = el.offsetHeight, top1 = el.getBoundingClientRect().top, sc = Math.max(a.width / b.width, a.height / b.height), ix = (b.width - a.width / sc) / 2, iy = (b.height - a.height / sc) / 2, ms = on ? 620 : 460;
    pic.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - b.left - ix * sc}px, ${a.top - top0 - (b.top - top1) - iy * sc}px) scale(${sc})`, clipPath: `inset(${iy}px ${ix}px round ${14 / sc}px)` }, { transformOrigin: '0 0', transform: 'none', clipPath: `inset(0px 0px round ${on ? 20 : 14}px)` }], { duration: ms, easing: EXPO });
    txt.animate([{ opacity: 0, transform: `translateY(${on ? 18 : -10}px)` }, { opacity: 1, transform: 'none' }], { duration: ms * 0.8, delay: ms * 0.16, easing: EXPO, fill: 'backwards' });
    el.animate([{ height: `${h0}px`, overflow: 'hidden' }, { height: `${h1}px`, overflow: 'hidden' }], { duration: ms, easing: EXPO });
    if (on) { [...body.children].forEach((c, k) => c.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 90 + k * 45, easing: EXPO, fill: 'backwards' })); gg?.run(); }
  };
  el.isOpen = () => !body.hidden; pic.addEventListener('click', (e) => { if (!body.hidden && P) { e.stopPropagation(); watch(P); } }); head.addEventListener('click', () => toggle(i));
  return el;
}
