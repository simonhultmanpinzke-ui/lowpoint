// The numbers under the swing viewer: one tile a number, coloured against the tour at the swing positions, a sheet to pick
// and order them, and a page for each with its course through the swing.
import { h, s, clear } from './dom.js';
import { units, setUnits, shown } from './units.js';
import { openSheet } from './sheet.js';
import { play, haptic } from './sound.js';
import { lineChart } from './charts.js';
import { LIVE, BODY_TEN, PUTT_SET, liveSeries, liveAt, liveRef } from '../engine/live.js';
import { POSITIONS, P_NAMES, notInClip } from '../engine/metrics.js';
import { judge } from '../engine/score.js';

const isNum = Number.isFinite, KEY = 'lowpoint:numbers';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (o) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...o })); } catch { /* private mode */ } };

/** A value as the tiles write it: whole degrees and miles an hour, inches to a tenth, the tempo as a ratio. */
export function say(id, v) {
  if (!isNum(v)) return '–';
  if (id === 'tempo') return `${v.toFixed(2)}:1`;
  const u = LIVE[id].unit, a = Math.abs(v);
  if (u === '°') return `${Math.round(a)}°`;
  if (u === 'mph') return `${Math.round(a)}`;
  return units() === 'cm' ? `${shown(a).toFixed(1)} cm` : `${a.toFixed(1)}″`;
}
const GROUPS = [['body', 'Body'], ['more', 'More of the body'], ['club', 'Club and hands']];
/** The arrow beside a number outside the tour range, so its colour is not the only sign. */
const arrow = (level, more) => (+level > 0 ? h('i', { class: 'lvl-ar' + (more ? '' : ' dn'), 'aria-hidden': 'true' }) : null);
/** where a value stands on a line that has the range in its middle, from 0.3 to 0.7 */
const spotIn = (v, { lo, hi }) => Math.max(0.05, Math.min(0.95, 0.5 + (0.4 * (v - (lo + hi) / 2)) / (hi - lo || 1))).toFixed(3);
const LEVEL = ['In the tour range', 'Just outside', 'Well outside'];

/**
 * @param o { R, clubName, heightCm, go(k): show a frame, free: the numbers shown without Pro (null when all are), onLocked: opens the plans }
 * @returns { el, setFrame(k), setOther(o): the numbers of another swing at the same moment under them, { R, name, frame(k): its frame for one of this swing } or null, refresh, read(): the row as text, ok }
 */
export function createNumbers({ R, clubName = '', heightCm = 0, go, free = null, onLocked }) {
  const L = liveSeries(R), putt = R.kind === 'putt', el = h('div', { class: 'st-nums', role: 'group', 'aria-label': 'Numbers at this frame' });
  if (!L) return { el, setFrame() {}, setOther() {}, refresh() {}, read: () => [], ok: false };
  const has = (id) => LIVE[id] && L.m[id]?.some(isNum), all = Object.keys(LIVE).filter((id) => (putt ? PUTT_SET.includes(id) : LIVE[id].group !== 'putt') && has(id));
  const saved = putt ? null : read().show, base = putt ? PUTT_SET : BODY_TEN.concat('clubSpeed');
  let show = (free || (Array.isArray(saved) && saved.length ? saved : base)).filter((id) => all.includes(id)), ranges = read().ranges !== false, tiles = [], k0 = -1, other = null;

  const draw = () => {
    clear(el); tiles = show.map((id) => {
      const v = h('b', {}), g = h('i', { class: 'st-gauge', 'aria-hidden': 'true' }, h('i')), w = h('span', { class: 'w' }), x = other ? h('span', { class: 'x' }) : null, b = h('button', { type: 'button', class: 'st-num', onclick: () => { play('tap'); haptic('select'); openOne(id); } }, h('span', { class: 'n' }, LIVE[id].short || LIVE[id].label), v, w, x, g);
      el.append(b); return { id, b, v, g, w, x, last: '' };
    });
    if (free) {
      const left = all.length - show.length;
      if (left > 0) el.append(h('button', { type: 'button', class: 'st-num st-more', onclick: () => { play('tap'); onLocked?.(); } }, h('span', { class: 'n' }, 'With Pro'), h('b', {}, `+${left}`), h('span', { class: 'w' }, 'numbers')));
    } else el.append(h('button', { type: 'button', class: 'st-num st-edit', 'aria-label': 'Choose the numbers', onclick: () => { play('tap'); openPick(); } }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M5 8h9M18 8h1M5 16h1M10 16h9M16 5.8v4.4M8 13.8v4.4' })), h('span', { class: 'w' }, 'Edit')));
    const k = k0; k0 = -1; setFrame(k < 0 ? L.kA : k);
  };
  const setFrame = (k) => {
    if (k === k0) return; k0 = k;
    for (const q of tiles) {
      const a = liveAt(L, R, q.id, k), lv = ranges && a.level != null ? String(a.level) : '', str = say(q.id, a.v), word = q.id === 'clubSpeed' || q.id === 'handSpeed' ? 'mph' : q.id === 'tempo' ? 'back to down' : a.word, o = other && liveAt(other.L, other.R, q.id, other.frame(k)), was = o ? say(q.id, o.v) + (o.word && o.word !== a.word && /°|″|cm/.test(say(q.id, o.v)) ? ` ${o.word}` : '') : '', key = `${str}|${word}|${lv}|${a.more}|${was}`;
      if (q.last === key) continue; q.last = key; q.v.textContent = str; if (lv > 0) q.v.append(arrow(lv, a.more)); q.w.textContent = word || ' '; q.b.dataset.level = lv; if (lv) q.g.style.setProperty('--x', spotIn(a.v, a.ref));
      if (q.x) q.x.textContent = was;
      q.b.setAttribute('aria-label', `${LIVE[q.id].label}: ${str} ${word}${lv ? `, ${LEVEL[lv].toLowerCase()}${lv > 0 ? (a.more ? ', too much' : ', too little') : ''}` : ''}${was ? `. ${other.name}: ${was}` : ''}`);
    }
  };

  const setOther = (o) => { const B = o && liveSeries(o.R); other = B ? { ...o, L: B } : null; el.classList.toggle('two', !!other); draw(); };

  // ---------- one number through the swing ----------
  function openOne(id) {
    const d = LIVE[id], sh = openSheet({ title: d.label }); sh.el.classList.add('st-dark');
    const cm = d.unit === 'in' && units() === 'cm', f = cm ? 2.54 : 1, unit = d.unit === 'in' ? units() : d.unit;
    const rows = putt ? [] : POSITIONS.filter((p) => isNum(R.P[p]?.k) && !notInClip(R.P).includes(p)).map((p) => { const k = Math.round(R.P[p].k), v = L.m[id][k], ref = liveRef(R, id, p); return { p, k, v, ref, lv: ref && isNum(v) ? judge(v, ref, d.ref) : null }; }).filter((r) => isNum(r.v) && (id !== 'tempo' || r.p === 'P7'));
    const num = (v) => (d.unit === '°' ? `${Math.round(v)}°` : id === 'tempo' ? v.toFixed(1) : d.unit === 'mph' ? `${Math.round(v)}` : `${(v * f).toFixed(1)}`), u = d.unit === '°' || id === 'tempo' ? '' : ` ${unit}`;
    // a range in the words the values use: '17° to 33° open', '6° open to 4° closed'
    const two = d.neg && id !== 'xFactor', range = ({ lo, hi }) => (!two ? `${num(lo)} to ${num(hi)}${u}`.replace(/-/g, '−') : lo >= 0 ? `${num(lo)} to ${num(hi)}${u} ${d.pos}` : hi <= 0 ? `${num(-hi)} to ${num(-lo)}${u} ${d.neg}` : `${num(-lo)}${u} ${d.neg} to ${num(hi)}${u} ${d.pos}`);
    const wordOf = (r) => (d.neg && isNum(r.v) ? (r.v >= 0 ? d.pos : d.neg) : d.unit === 'mph' ? 'mph' : '');
    const from = R.fused.mode === 'two-view' ? 'Measured from both cameras.' : /Turn$|xFactor|Bend$|Side$|Knee$|Arm$|lag/.test(id) ? 'Worked out from one camera: typically 6 to 8 degrees off. Film face on and down the line together to come closer.' : 'Read from your video.';
    const tSec = L.t.map((x) => x), P = R.P || {};
    sh.body.append(h('p', { class: 'st-def' }, d.def),
      id === 'tempo' ? null : h('div', { class: 'st-chart' }, lineChart({ series: [{ name: d.label, color: '#F8C93F', x: tSec, y: L.m[id].map((v) => v * f) }], xLabel: 's from impact', xUnit: 's', unit, height: 210, yZero: true, marks: ['P1', 'P4', 'P7', 'P10'].filter((p) => P[p]).map((p) => ({ x: P[p].t, label: p })), xMin: P.P1 ? P.P1.t - 0.1 : undefined, xMax: P.P10 ? P.P10.t + 0.1 : undefined, aria: `${d.label} through the swing` })),
      rows.length ? h('ul', { class: 'st-at' }, rows.map((r) => h('li', {}, h('button', { type: 'button', onclick: () => { sh.close(); go?.(r.k); } }, h('b', {}, r.p), h('span', { class: 'nm' }, P_NAMES[r.p]), h('span', { class: 'v', 'data-level': r.lv ?? '' }, say(id, r.v), r.lv ? arrow(r.lv, (r.v > (r.ref.lo + r.ref.hi) / 2) === (r.v >= 0)) : null, h('i', {}, wordOf(r))), h('span', { class: 'tr' }, r.ref ? `Tour ${range(r.ref)}` : ''))))) : null,
      h('p', { class: 'note' }, from));
  }

  // ---------- choosing them ----------
  function openPick() {
    const sh = openSheet({ label: 'Choose the numbers', wide: true }); sh.el.classList.add('st-dark', 'st-pick'); let pick = show.slice();
    const strip = h('div', { class: 'st-chosen' }), list = h('div', { class: 'st-choices' }), note = h('p', { class: 'st-hold' });
    const tile = (id) => { const a = liveAt(L, R, id, Math.max(0, k0)), lv = ranges && a.level != null ? String(a.level) : ''; return h('div', { class: 'st-num st-card', 'data-id': id, 'data-level': lv }, h('span', { class: 'n' }, LIVE[id].short || LIVE[id].label), h('b', {}, say(id, a.v), arrow(lv, a.more)), h('span', { class: 'w' }, a.word || LIVE[id].unit || ' '), h('i', { class: 'grip', 'aria-hidden': 'true' })); };
    const redraw = () => {
      clear(strip); for (const id of pick) strip.append(tile(id)); note.textContent = pick.length ? 'Hold and drag to change the order' : 'Tap a number below to show it';
      clear(list); for (const [g, name] of putt ? [['putt', 'Stroke'], ['more', 'Head'], ['body', 'Body']] : GROUPS) {
        const ids = all.filter((id) => LIVE[id].group === g); if (!ids.length) continue;
        list.append(h('h3', {}, name), h('div', { class: 'st-grid' }, ids.map((id) => h('button', { type: 'button', class: 'st-choice', 'aria-pressed': String(pick.includes(id)), onclick: () => { play('tap'); haptic('select'); pick = pick.includes(id) ? pick.filter((z) => z !== id) : [...pick, id]; const y = sh.el.scrollTop; redraw(); sh.el.scrollTop = y; } }, h('span', {}, h('b', {}, LIVE[id].label), h('small', {}, LIVE[id].sub)), h('i', { class: 'st-tick', 'aria-hidden': 'true' })))));
      }
    };
    // hold a chosen number, then drag it along the row
    let held = null, timer = 0, x0 = 0;
    strip.addEventListener('pointerdown', (e) => { const c = e.target.closest('.st-card'); if (!c) return; x0 = e.clientX; clearTimeout(timer); timer = setTimeout(() => { held = c; c.classList.add('held'); haptic('select'); strip.setPointerCapture?.(e.pointerId); strip.style.touchAction = 'none'; }, 180); });
    strip.addEventListener('pointermove', (e) => {
      if (!held) { if (Math.abs(e.clientX - x0) > 8) clearTimeout(timer); return; } e.preventDefault();
      const o = [...strip.children].find((c) => { if (c === held) return false; const r = c.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right; });
      if (o) { const r = o.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2; if (after ? o.nextSibling !== held : o.previousSibling !== held) strip.insertBefore(held, after ? o.nextSibling : o); }
      const b = strip.getBoundingClientRect(); if (e.clientX > b.right - 36) strip.scrollLeft += 8; else if (e.clientX < b.left + 36) strip.scrollLeft -= 8;
    });
    strip.addEventListener('touchmove', (e) => { if (held) e.preventDefault(); }, { passive: false });
    const drop = () => { clearTimeout(timer); if (!held) return; held.classList.remove('held'); held = null; strip.style.touchAction = ''; pick = [...strip.children].map((c) => c.dataset.id); };
    for (const n of ['pointerup', 'pointercancel']) strip.addEventListener(n, drop);
    const unitBtn = h('button', { type: 'button', class: 'st-chip', onclick: () => { setUnits(units() === 'in' ? 'cm' : 'in'); unitBtn.textContent = unitText(); const p = pick; redraw(); pick = p; } }), unitText = () => `Units: ${units() === 'in' ? 'inches' : 'centimetres'}`; unitBtn.textContent = unitText();
    const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(ranges), 'aria-label': 'Show the tour ranges', onclick: () => { ranges = !ranges; write({ ranges }); sw.setAttribute('aria-checked', String(ranges)); redraw(); } }, h('i'));
    const done = () => { show = pick.slice(); if (!putt) write({ show }); draw(); sh.close(); };
    sh.body.append(
      h('div', { class: 'st-pick-top' }, h('button', { type: 'button', class: 'st-pill', onclick: () => { sh.close(); draw(); } }, 'Cancel'), h('h2', {}, 'Numbers'), h('button', { type: 'button', class: 'st-pill st-done', onclick: done }, 'Done')),
      strip, note,
      h('div', { class: 'st-pick-sub' }, h('button', { type: 'button', class: 'st-link', onclick: () => { gloss.hidden = !gloss.hidden; } }, 'Glossary'), h('span', { class: 'sp' }), clubName || heightCm ? h('span', { class: 'st-chip' }, [clubName, heightCm ? `${heightCm} cm` : ''].filter(Boolean).join(' · ')) : null, unitBtn));
    const gloss = h('dl', { class: 'st-gloss', hidden: true }, all.flatMap((id) => [h('dt', {}, LIVE[id].label), h('dd', {}, LIVE[id].def)]));
    sh.body.append(gloss, list, putt ? null : h('div', { class: 'st-pick-foot' }, h('div', { class: 'rr' }, h('b', {}, 'Tour ranges'), sw), h('div', { class: 'key' }, LEVEL.map((x, i) => h('span', {}, h('i', { 'data-level': i }), x))), h('p', { class: 'note' }, 'Coloured at the swing positions where tour players have been measured. An arrow up means more than the tour range, an arrow down means less. Turns are counted from the line through your ankles at address, everything else from where you stood.')));
    redraw();
  }

  draw();
  return { el, setFrame, setOther, refresh: draw, ok: true, pick: free ? onLocked : openPick, read: () => tiles.map((q) => ({ name: LIVE[q.id].short || LIVE[q.id].label, value: q.v.textContent, word: q.w.textContent.trim(), other: q.x?.textContent || '', level: q.b.dataset.level })) };
}
