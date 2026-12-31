// One number of the swing on Home: what it is now, where the tour stands, and the line of it from swing to swing. Also the sheet it opens
// (every swing it was measured in) and the list to choose one from. The numbers themselves: store/measures.js.
import { h, s, fmtVal, fmtRange, clear } from './dom.js';
import { dateLang } from './units.js';
import { play, haptic } from './sound.js';
import { still } from './feel.js';
import { openSheet, lock } from './sheet.js';
import { openPlans } from './paywall.js';
import { clubName } from './reveal.js';
import { curve } from './scoreline.js';
import { parse, follow, catchUp, choices, placeName } from '../store/measures.js';
import { openHome, keepHome, add, bottom } from '../store/homelayout.js';
import { lessons } from '../store/wallet.js';

const isNum = Number.isFinite, day = (iso) => new Date(iso).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' });
const LEVEL = ['In the tour range', 'Just outside the tour', 'Outside the tour range'];
const HOW = { in: ['up', 'Now in range'], still: ['', 'Still in range'], closer: ['up', 'Closer to the tour'], further: ['down', 'Further off'], same: ['', 'About the same'], up: ['up', 'Better'], down: ['down', 'Lower'] };
/** a value in words: the score and a share are whole */
const say = (v, unit) => (unit === '' || unit === '%' ? `${isNum(v) ? Math.round(v) : '–'}${unit}` : fmtVal(v, unit));
/** "41.3°" as a big number with its unit beside it */
const split = (v, unit) => { const m = say(v, unit).match(/^([−\d.]+)(.*)$/), w = m ? m[2].trim() : ''; return [m ? (/\.0$/.test(m[1]) && unit !== 'in' && unit !== 's' && unit !== ': 1' ? m[1].slice(0, -2) : m[1]) : '–', w]; };
const big = (v, unit) => { const [n, u] = split(v, unit), tight = /^[°%×]$/.test(u); return h('b', { class: 'hm-v', style: { '--n': n.replace(/[.−]/g, '').length + (n.length - n.replace(/[.−]/g, '').length) * 0.5 + (u ? 0.25 + u.length * (tight ? 0.4 : 0.32) : 0) } }, n, u ? h('i', { class: tight ? '' : 'w' }, u) : null); };
const sign = (d, v) => { const f = parseFloat(split(v, d.unit)[0].replace('−', '-')); return (f > 0 ? d.pos : f < 0 ? d.neg : '') || ''; };
/** the two lines at the top of the widget, as short as they can be told apart */
const brief = (q) => { const p = place(q); return q.d.label.replace(' (down the line)', '').replace(new RegExp(` at (the )?(${p || '-'}|${q.P})$`, 'i'), ''); };
const moment = (q) => { const p = place(q); return /\(/.test(p) ? `${q.P}, ${p.replace(/ \(.*/, '').toLowerCase()}` : p; };
/** where it is measured, left out where there is only one such place */
const place = (q) => (q.P === 'all' ? '' : placeName(q.kind, q.P));
export const aboutNumber = (m) => parse(m)?.d.def || '';
export const numberName = (m) => { const q = parse(m); return q ? [q.d.label, place(q)].filter(Boolean).join(', ') : 'Your numbers'; };

/** The line of a number with the tour range behind it, stretched to whatever it stands in. pts: [{ v, ref }] */
function plot(pts, unit, { most = 12, marks = false } = {}) {
  const P = pts.slice(-most), n = P.length, ref = P[n - 1].ref, all = [...P.map((p) => p.v), ...(ref ? [ref.lo, ref.hi] : [])]; let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.16 || Math.max(1, Math.abs(hi) * 0.1); lo -= pad; hi += pad;
  const X = (i) => (n > 1 ? 4 + (92 * i) / (n - 1) : 50), Y = (v) => 100 - (100 * (v - lo)) / (hi - lo), xy = P.map((p, i) => [X(i), Y(p.v)]);
  const ln = n > 1 ? s('path', { class: 'hm-line', d: `M${xy[0][0]} ${xy[0][1].toFixed(1)}${curve(xy)}`, 'vector-effect': 'non-scaling-stroke' }) : null;
  const el = h('span', { class: 'hm-plot', 'aria-hidden': 'true' }, ref ? h('i', { class: 'hm-band', style: { top: `${Y(ref.hi)}%`, height: `${Y(ref.lo) - Y(ref.hi)}%` } }) : null,
    s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, ln), xy.map(([x, y], i) => h('i', { class: 'hm-dot' + (i === n - 1 ? ' now' : ''), style: { left: `${x}%`, top: `${y}%` } })),
    marks && ref ? [[ref.hi, 'hi'], [ref.lo, 'lo']].map(([v, c]) => h('span', { class: `hm-mark ${c}`, style: { top: `${Y(v)}%` } }, fmtVal(v, unit).replace(/\.0(?!\d)/, ''))) : null);
  return { el, start() { if (!ln || still()) return; const w = el.querySelector('svg'); w.animate([{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% -5% -20% 0)' }], { duration: 900, delay: 260, easing: 'cubic-bezier(.45,0,.15,1)', fill: 'backwards' }); } };
}

/** The widget. m: which number; without one (in the gallery) the chest turn at the top */
export function measure(size, { go }, m) {
  const q = parse(m) || parse('swing|thoraxRot|P4'), small = size === '2x2', el = h('button', { type: 'button', class: 'hx-card hx-num1' + (small ? ' small' : ''), onclick: () => { play('tap'); haptic('select'); story(q, go); } }); let gone = false, line = null;
  const draw = () => {
    const f = follow(q), { last, how } = f, hd = h('span', { class: 'hm-hd' }, h('b', {}, brief(q)), h('span', {}, moment(q))), v = last?.v; line = null;
    if (!last) { el.classList.add('none'); el.setAttribute('aria-label', numberName(q.m)); el.replaceChildren(hd, h('span', { class: 'hm-say' }, f.locked ? 'Opens with an in-depth lesson.' : `Comes with the next ${q.kind} that shows it.`)); return; }
    el.classList.remove('none'); const chip = !last.sure ? h('span', { class: 'hx-delta' }, h('b', {}, 'An estimate')) : how ? h('span', { class: 'hx-delta ' + HOW[how][0] }, h('b', {}, HOW[how][0] && how !== 'in' && q.d.up ? h('i', { 'aria-hidden': 'true' }) : null, HOW[how][1])) : last.level != null ? h('span', { class: 'hx-delta' + (last.level ? '' : ' up') }, h('b', {}, small ? ['In range', 'Just outside', 'Outside'][last.level] : LEVEL[last.level])) : null;
    const tour = last.ref ? `Tour ${fmtRange(last.ref.lo, last.ref.hi, q.d.unit)}` : sign(q.d, v); line = f.line.length > 1 ? plot(f.line, q.d.unit, { most: small ? 7 : 12 }) : null;
    el.replaceChildren(...(small ? [hd, big(v, q.d.unit), line ? line.el : h('span', { class: 'hm-ft' }, chip || h('span', { class: 'hm-tour' }, tour || day(last.l.at)))]
      : [h('span', { class: 'hm-l' }, hd, big(v, q.d.unit), chip || h('span', { class: 'hm-tour' }, day(last.l.at))), h('span', { class: 'hm-r' }, line ? line.el : (last.ref ? plot(f.line, q.d.unit).el : h('span', { class: 'hm-say' }, 'Your line starts with the next one.')), h('span', { class: 'hm-tour' }, tour))].filter(Boolean)));
    el.setAttribute('aria-label', `${numberName(q.m)}: ${say(v, q.d.unit)}. ${last.sure ? (last.level != null ? LEVEL[last.level] + '. ' : '') : 'An estimate. '}${how ? `${HOW[how][1]}, from ${say(f.was.v, q.d.unit)}. ` : ''}Show every swing`);
  };
  const redraw = () => { if (!gone) draw(); }; draw(); document.addEventListener('lowpoint:units', redraw);
  catchUp().then((had) => { if (had) redraw(); });
  return { el, start(anim = true) { if (anim) line?.start(); }, dispose() { gone = true; document.removeEventListener('lowpoint:units', redraw); } };
}

/** What the number means and every swing it was measured in, newest first; one opens its lesson */
function story(q, go) {
  const f = follow(q); if (!f.last) { if (f.locked) openPlans().then((k) => { if (k) go('home'); }); else go('progress'); return; }
  const sh = openSheet({ title: q.d.label }), { last } = f, line = f.line.length > 1 ? plot(f.line, q.d.unit, { most: 40, marks: true }) : null; sh.el.classList.add('hm-sheet'); play('open');
  const others = f.all.length - f.line.length, row = (x) => h('li', {}, h('button', { type: 'button', onclick: () => { play('tap'); sh.close(); go('lesson', x.l.id); } }, h('span', { class: 'hm-d' }, h('b', {}, day(x.l.at)), h('span', {}, x.l.kind === 'swing' ? clubName(x.l.club) || 'Swing' : 'Putt')), h('span', { class: 'hm-o' }, !x.sure ? 'An estimate' : x.level != null ? LEVEL[x.level] : ''), h('b', { class: 'num' }, say(x.v, q.d.unit))));
  sh.body.append(...[h('p', { class: 'hm-def' }, place(q) ? h('b', {}, `${place(q)}. `) : null, q.d.def || ''),
    h('div', { class: 'hm-top' }, big(last.v, q.d.unit), h('span', {}, sign(q.d, last.v), last.ref ? h('span', {}, `Tour ${fmtRange(last.ref.lo, last.ref.hi, q.d.unit)}`) : null)), line ? h('div', { class: 'hm-chart' }, line.el, h('div', { class: 'hm-x' }, h('span', {}, day(f.line.slice(-40)[0].l.at)), h('span', {}, day(last.l.at)))) : null,
    others > 0 && line ? h('p', { class: 'note' }, `The line has the swings that can be compared with your last one. ${others === 1 ? 'One other was' : `${others} others were`} filmed from other sides${q.kind === 'swing' ? ' or hit with another club' : ''}.`) : null,
    h('ul', { class: 'hm-list' }, [...f.all].reverse().map(row))].filter(Boolean)); line?.start();
}

/** The list of all numbers, to choose one. Puts itself in `host`; done(m) gets the one that was pressed. now: the one that is on */
export function numberList(host, { done, now = null }) {
  const has = (k) => lessons().some((l) => l.kind === k); let kind = parse(now)?.kind || (has('swing') || !has('putt') ? 'swing' : 'putt'), open = null;
  const find = h('input', { type: 'search', placeholder: 'Search numbers', 'aria-label': 'Search numbers', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' }), list = h('div', { class: 'hm-pick' }), tabs = h('div', { class: 'hg-seg hm-seg', role: 'group', 'aria-label': 'Swing or putt' }, [['swing', 'Swing'], ['putt', 'Putt']].map(([k, t]) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (kind === k) return; kind = k; open = null; play('tap'); haptic('select'); draw(); } }, t)));
  const val = (a, u) => (a.locked ? lock() : isNum(a.v) ? say(a.v, u) : '–');
  const take = (a) => { play('tap'); haptic('select'); if (a.locked) openPlans().then((k) => { if (k) draw(); }); else done(a.m); };
  const draw = () => {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.k === kind)); const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = (g, x) => { const t = `${g.name} ${x.d.label} ${x.at.map((a) => placeName(kind, a.P)).join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); };
    const groups = choices(kind).map((g) => ({ ...g, list: g.list.filter((x) => hit(g, x)) })).filter((g) => g.list.length); clear(list);
    if (!groups.length) list.append(h('p', { class: 'hg-none' }, `Nothing called “${find.value.trim()}”.`));
    for (const g of groups) list.append(h('h3', {}, g.name), h('div', { class: 'hm-rows' }, g.list.map((x) => {
      const one = x.at.length === 1, on = x.at.some((a) => a.m === now), key = x.id, fold = one ? null : h('div', { class: 'hm-at' }, x.at.map((a) => h('button', { type: 'button', 'aria-pressed': String(a.m === now), onclick: () => take(a) }, h('span', {}, placeName(kind, a.P)), h('b', { class: 'num' }, val(a, x.d.unit)))));
      const wrap = h('div', { class: 'hm-row' + (on ? ' on' : '') + (open === key ? ' open' : '') }), b = h('button', { type: 'button', class: 'hm-b', ...(one ? {} : { 'aria-expanded': String(open === key) }), onclick: () => { if (one) { take(x.at[0]); return; } const o = open === key; for (const w of list.querySelectorAll('.hm-row.open')) { w.classList.remove('open'); w.querySelector('.hm-b').setAttribute('aria-expanded', 'false'); w.querySelector('.hm-at').hidden = true; } open = o ? null : key; wrap.classList.toggle('open', !o); fold.hidden = o; b.setAttribute('aria-expanded', String(!o)); play('tap'); haptic('select'); if (!o) wrap.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }); } },
        h('span', {}, x.d.label), one ? h('b', { class: 'num' }, val(x.at[0], x.d.unit)) : [h('small', {}, `${x.at.length} moments`), s('svg', { viewBox: '0 0 24 24', class: 'hm-c', 'aria-hidden': 'true' }, s('path', { d: 'M7 10l5 5 5-5' }))]);
      wrap.append(b); if (fold) { fold.hidden = open !== key; wrap.append(fold); } return wrap;
    })));
  };
  find.addEventListener('input', () => { open = null; draw(); }); host.append(h('label', { class: 'hg-find' }, s('svg', { viewBox: '0 0 24 24', class: 'hg-i', 'aria-hidden': 'true' }, s('circle', { cx: 10.5, cy: 10.5, r: 6 }), s('path', { d: 'M15 15l5 5' })), find), tabs, list); draw(); catchUp().then((had) => { if (had && list.isConnected) draw(); });
}
/** The list in a sheet of its own */
export function pickNumber({ now = null, title = 'Choose a number', done }) { const sh = openSheet({ title }); sh.el.classList.add('hg-sheet', 'hm-choose'); play('open'); numberList(sh.body, { now, done: (m) => { sh.close(); done(m); } }); return sh; }

/** From a lesson: this number goes on Home, under what is there */
export function putOnHome(m) { const { items, style } = openHome(), seen = Math.max(8, bottom(items)); keepHome({ items: add(items, 'number', '2x2', bottom(items), seen, m).items, style }); play('drop'); haptic('light'); }
export const onHome = (m) => openHome().items.some((o) => o.m === m);
