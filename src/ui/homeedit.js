// What comes up while Home is changed, in glass as on the iPhone: the two pills at the top, the menu that grows out of the left one (Add Widget,
// Customize, Edit Wallpaper, Reset), the menu of one thing with its sizes, the question before it is taken off, and the gallery of what there is.
import { h, s } from './dom.js';
import { play, haptic } from './sound.js';
import { still, spring } from './feel.js';
import { openSheet } from './sheet.js';
import { widget } from './widgets.js';
import { numberList, numberName, aboutNumber } from './measure.js';
import { paper, photoUrl, takePhoto } from './wallpaper.js';
import { look, setLook } from './theme.js';
import { KINDS, dims, WALLS } from '../store/homelayout.js';

const line = (...d) => s('svg', { viewBox: '0 0 24 24', class: 'hg-i', 'aria-hidden': 'true' }, ...d.map((x) => (typeof x === 'string' ? s('path', { d: x }) : x)));
const IC = {
  edit: () => line('M4.500 19.500l1.200-4.600L15.900 4.700a1.900 1.900 0 0 1 2.700 0l.700.700a1.900 1.900 0 0 1 0 2.700L9.100 18.300z', 'M13.900 6.700l3.400 3.400', 'M13.500 19.500h6'),
  done: () => line('M5 12.800l4.600 4.500L19 7.200'),
  add: () => line('M13 4.500H7A2.500 2.500 0 0 0 4.500 7v10A2.500 2.500 0 0 0 7 19.500h10a2.500 2.500 0 0 0 2.500-2.500v-5', 'M18 3v6M15 6h6'),
  look: () => line(s('circle', { cx: 12, cy: 12, r: 8 }), s('path', { d: 'M12 4a8 8 0 0 1 0 16z', class: 'fill' })),
  wall: () => line(s('rect', { x: 5, y: 3.5, width: 14, height: 17, rx: 3 }), 'M5.500 16l4-4 3.500 3.500 2-2 3.500 3.500', s('circle', { cx: 14.6, cy: 8.4, r: 1.5 })),
  reset: () => line('M5 12a7 7 0 1 1 2.200 5.100', 'M4.500 6.500V11H9'),
  home: () => line(s('rect', { x: 4, y: 4, width: 7, height: 7, rx: 2 }), s('rect', { x: 13, y: 4, width: 7, height: 7, rx: 2 }), s('rect', { x: 4, y: 13, width: 16, height: 7, rx: 2 })),
  num: () => line('M5 19V13M10 19V8M15 19v-8M20 19V5'),
  minus: () => line(s('circle', { cx: 12, cy: 12, r: 8.5 }), 'M8.500 12h7'),
  x: () => line('M6 6l12 12M18 6L6 18'),
  back: () => line('M15 5l-7 7 7 7'),
  search: () => line(s('circle', { cx: 10.5, cy: 10.5, r: 6 }), 'M15 15l5 5'),
};

let open = null; // the glass that is up: { close(now) }
export function closeGlass(now = true) { open?.close(now); }
/** a layer over everything with one pane of glass in it; a press beside the pane closes it. held: it came up under a finger, which must not press
 *  what is there now when it goes up */
function layer(cls, pane, { dim = true, held = false, onClose = () => {} } = {}) {
  closeGlass(true); const el = h('div', { class: `hg-over ${cls}${dim ? ' dim' : ''}` }, pane), was = document.activeElement; let gone = false;
  const me = { el, close(now = false) { if (gone) return; gone = true; if (open === me) open = null; document.removeEventListener('keydown', key, true); el.classList.add('out'); setTimeout(() => el.remove(), now || still() ? 0 : 230); onClose(); if (was?.isConnected && pane.contains(document.activeElement)) was.focus({ preventScroll: true }); } };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); me.close(); } else if (e.key === 'Tab') { const f = [...pane.querySelectorAll('button, input')].filter((x) => x.offsetParent); if (!f.length) return; const at = f.indexOf(document.activeElement), to = e.shiftKey ? (at <= 0 ? f.length - 1 : -1) : at === f.length - 1 || at < 0 ? 0 : -1; if (to >= 0) { e.preventDefault(); f[to].focus(); } } };
  el.addEventListener('pointerdown', (e) => { if (e.target === el) { e.preventDefault(); el.dataset.shut = 1; } }); el.addEventListener('click', (e) => { if (e.target === el && el.dataset.shut) me.close(); }); el.addEventListener('contextmenu', (e) => e.preventDefault());
  if (held) { el.style.pointerEvents = 'none'; const free = () => { window.removeEventListener('pointerup', free, true); window.removeEventListener('pointercancel', free, true); setTimeout(() => { el.style.pointerEvents = ''; }, 80); }; window.addEventListener('pointerup', free, true); window.addEventListener('pointercancel', free, true); }
  document.addEventListener('keydown', key, true); document.body.append(el); open = me; return me;
}
const item = (ic, label, act, cls = '') => h('button', { type: 'button', class: 'hg-item ' + cls, role: 'menuitem', onclick: () => { play('tap'); haptic('select'); act(); } }, ic(), h('span', {}, label));

/** The two pills over Home while it is changed */
export function editBar({ menu, done }) {
  const a = h('button', { type: 'button', class: 'he-pill glass', 'aria-label': 'Change Home', 'aria-haspopup': 'menu', onclick: () => { play('tap'); haptic('select'); grow(a, menu); } }, IC.edit());
  return h('div', { class: 'he-bar' }, a, h('button', { type: 'button', class: 'he-pill glass', 'aria-label': 'Done', onclick: done }, IC.done()));
}
function grow(from, m) {
  const r = from.getBoundingClientRect(), pane = h('div', { class: 'hg-menu glass', role: 'menu', 'aria-label': 'Change Home', style: { left: `${Math.max(12, r.left - 6)}px`, top: `${r.top - 2}px` } },
    item(IC.add, 'Add Widget', () => { closeGlass(); gallery(m); }), item(IC.look, 'Customize', () => { closeGlass(); customize(m); }), item(IC.wall, 'Edit Wallpaper', () => { closeGlass(); walls(m); }), item(IC.reset, 'Reset Home', () => { closeGlass(true); ask('Reset Home?', 'Everything goes back to where it was at the start. Your swings and lessons are not touched.', [['Reset Home', m.reset, 'bad'], ['Cancel']]); }));
  from.classList.add('away'); layer('menu', pane, { dim: false, onClose: () => from.classList.remove('away') }); pane.firstChild.focus({ preventScroll: true });
}

/** A question in the middle: its answers stand under each other. acts: [[label, what it does, 'bad'?]] */
function ask(title, text, acts) {
  const pane = h('div', { class: 'hg-ask glass', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, h('b', {}, title), h('p', {}, text), acts.map(([label, act, cls]) => h('button', { type: 'button', class: cls || '', onclick: () => { play('tap'); L.close(); act?.(); } }, label))), L = layer('ask', pane);
  pane.querySelector('button').focus({ preventScroll: true }); return L;
}
export const askRemove = (name, act) => { play('soft'); haptic('warning'); return ask(`Remove “${name}”?`, 'It only comes off Home. Nothing of yours is deleted, and you can add it again.', [['Remove from Home', act, 'bad'], ['Cancel']]); };

/** a size as a small drawing of itself */
const shape = (z) => { const [w, r] = dims(z); return h('i', { class: 'hg-sz', style: { '--w': w, '--r': r }, 'aria-hidden': 'true' }); };
const SAY = { '1x1': 'Icon', '2x2': 'Small', '4x1': 'One line', '4x2': 'Wide', '4x3': 'Large', '4x4': 'Large', '4x5': 'Large' };

/** The menu of one thing on Home: it stands out from a page gone soft, its menu under it (or over it) */
export function cellMenu({ cell, kind, name = kind.name, other = null, now, size, edit = null, remove }) {
  const r = cell.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, sizes = kind.sizes.length > 1 ? kind.sizes : null, tall = (sizes ? 84 : 0) + (edit ? 48 : 0) + (other ? 48 : 0) + 48 + 14, room = H - tall - 90, k = Math.min(1, room / r.height), hh = r.height * k;
  const x = Math.max(12, Math.min(W - r.width * k - 12, r.left + (r.width * (1 - k)) / 2)), y = Math.max(50, Math.min(H - tall - hh - 34, r.top)), twin = cell.cloneNode(true); twin.classList.remove('pressing', 'lift'); twin.querySelectorAll('.hw-x, .hw-grip').forEach((e) => e.remove()); Object.assign(twin.style, { translate: '0px 0px', width: `${r.width}px`, height: `${r.height}px` });
  const seg = sizes && h('div', { class: 'hg-sizes', role: 'group', 'aria-label': 'Size' }, sizes.map((z) => h('button', { type: 'button', 'aria-pressed': String(z === now), onclick: () => { L.close(); if (z !== now) { play('snap'); haptic('light'); size(z); } } }, shape(z), h('span', {}, SAY[z]))));
  const pane = h('div', { class: 'hg-menu cell glass', role: 'menu', 'aria-label': name, style: { left: `${Math.max(12, Math.min(W - 262, x))}px`, top: `${y + hh + 12}px`, '--ox': `${Math.max(20, Math.min(230, x + (r.width * k) / 2 - Math.max(12, Math.min(W - 262, x))))}px` } }, seg, other ? item(IC.num, 'Change number', () => { L.close(true); other(); }) : null, edit ? item(IC.home, 'Edit Home', () => { L.close(); edit(); }) : null, item(IC.minus, 'Remove', () => { L.close(true); remove(); }, 'bad'));
  const lens = h('div', { class: 'hx back hg-lens', 'aria-hidden': 'true', 'data-tiles': cell.closest('.hx')?.dataset.tiles, style: { left: `${x}px`, top: `${y}px`, '--hue': getComputedStyle(cell).getPropertyValue('--hue'), width: `${r.width}px`, height: `${r.height}px`, scale: k } }, twin); twin.inert = true;
  const L = layer('cell', pane, { held: !!edit, onClose: () => { cell.style.visibility = ''; } }); L.el.prepend(lens); cell.style.visibility = 'hidden';
  if (!still()) lens.animate([{ translate: `${r.left - x}px ${r.top - y}px`, scale: 0.97 }, { translate: '0px 0px', scale: k }], { duration: 420, easing: 'cubic-bezier(.3,1.4,.4,1)' }); return L;
}

// ---------------------------------------------------------------------------------------------
// the gallery

/** a thing as it will look, in the size it will have, made smaller to fit `w` */
function preview(kind, z, m, w, most = 1e3, which = null) {
  const { cw, u, gap } = m.metrics(), [a, b] = dims(z), W = a * cw + (a - 1) * gap, H = b * u + (b - 1) * gap, k = Math.min(1, w / W, most / H), t = widget(kind, z, m.c, which), cell = h('div', { class: `hw hw-${kind}`, 'data-s': z, style: { width: `${W}px`, height: `${H}px`, scale: k } }, h('div', { class: 'hw-in' }, t.el)); cell.inert = true;
  const el = h('span', { class: 'hx back hg-pre', 'aria-hidden': 'true', 'data-tiles': m.style().tiles, style: { '--hue': m.style().hue, width: `${W * k}px`, height: `${H * k}px` } }, cell); requestAnimationFrame(() => t.start(false)); return { el, dispose: t.dispose };
}
function gallery(m) {
  let live = []; const drop = () => { live.forEach((d) => d()); live = []; }, sh = openSheet({ label: 'Add a widget', onClose: drop }); sh.el.classList.add('hg-sheet'); play('open'); const show = (p) => { live.push(p.dispose); return p.el; };
  const find = h('input', { type: 'search', placeholder: 'Search widgets', 'aria-label': 'Search widgets', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' }), list = h('div', { class: 'hg-list' }), bar = h('label', { class: 'hg-find' }, IC.search(), find);
  const put = (t, z, w = null) => { sh.close(); haptic('light'); setTimeout(() => m.add(t, z, w), still() ? 0 : 180); };
  const all = () => {
    drop(); const q = find.value.trim().toLowerCase(), has = (k) => !q || `${k.name} ${k.about || ''}`.toLowerCase().includes(q), W = Math.min(520, sh.el.clientWidth) - 48, big = Object.entries(KINDS).filter(([, k]) => !k.group && has(k)), small = Object.entries(KINDS).filter(([, k]) => k.group && has(k));
    const card = ([t, k]) => { const z = k.sizes.includes('2x2') ? '2x2' : k.sizes[0], wide = dims(z)[0] === 4; return h('button', { type: 'button', class: 'hg-card' + (wide ? ' wide' : ''), 'aria-label': `${k.name}. ${k.about}`, onclick: () => { play('tap'); haptic('select'); if (t === 'number') which(); else one(t); } }, show(preview(t, z, m, wide ? W : (W - 14) / 2, 190)), h('b', {}, k.name)); };
    list.replaceChildren(...[big.length ? h('div', { class: 'hg-cards' }, big.sort((a, b) => a[1].sizes.includes('2x2') - b[1].sizes.includes('2x2') ? (a[1].sizes.includes('2x2') ? -1 : 1) : 0).map(card)) : null, small.length ? h('h3', {}, 'Icons') : null, small.length ? h('div', { class: 'hg-icons' }, small.map(([t, k]) => h('button', { type: 'button', 'aria-label': `Add the ${k.name} icon`, onclick: () => put(t, '1x1') }, show(preview(t, '1x1', m, 90))))) : null, !big.length && !small.length ? h('p', { class: 'hg-none' }, `Nothing called “${find.value.trim()}”.`) : null].filter(Boolean));
  };
  find.addEventListener('input', all);
  /** one thing: its sizes side by side, to slide through */
  const which = (now = null) => { drop(); sh.body.replaceChildren(back(front, 'Back to all widgets'), h('h2', { class: 'hm-h' }, 'Which number?')); numberList(sh.body, { now, done: (w) => one('number', w) }); sh.el.scrollTop = 0; };
  const back = (to, label) => h('button', { type: 'button', class: 'hg-back', 'aria-label': label, onclick: () => { play('tap'); to(); } }, IC.back());
  const one = (t, w = null) => {
    drop(); const k = KINDS[t], W = Math.min(520, sh.el.clientWidth) - 48, H = Math.min(330, window.innerHeight * 0.42); let i = 0;
    const dots = h('div', { class: 'hg-dots', 'aria-hidden': 'true' }, k.sizes.length > 1 ? k.sizes.map(() => h('i')) : null), name = h('span', { class: 'hg-zn', 'aria-live': 'polite' }), rail = h('div', { class: 'hg-rail' }, k.sizes.map((z) => h('div', { class: 'hg-slide', style: { height: `${H}px` } }, show(preview(t, z, m, W, H, w)))));
    const mark = () => { [...dots.children].forEach((d, n) => d.classList.toggle('on', n === i)); name.textContent = SAY[k.sizes[i]]; }; rail.addEventListener('scroll', () => { const n = Math.max(0, Math.min(k.sizes.length - 1, Math.round(rail.scrollLeft / rail.clientWidth))); if (n !== i) { i = n; mark(); haptic('select'); } }, { passive: true }); mark();
    const turn = (d) => rail.scrollTo({ left: (i + d) * rail.clientWidth, behavior: still() ? 'auto' : 'smooth' }); rail.tabIndex = 0; rail.setAttribute('role', 'group'); rail.setAttribute('aria-label', 'Sizes'); rail.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); turn(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); turn(-1); } });
    sh.body.replaceChildren(h('div', { class: 'hg-one' }, w ? back(() => which(w), 'Back to the numbers') : back(front, 'Back to all widgets'), h('h2', {}, w ? numberName(w) : k.name), h('p', {}, (w && aboutNumber(w)) || k.about), rail, h('div', { class: 'hg-zs' }, name, dots), h('button', { type: 'button', class: 'btn primary large hg-add', onclick: () => put(t, k.sizes[i], w) }, 'Add Widget'))); sh.el.scrollTop = 0; dots.querySelectorAll('i').forEach((d, n) => d.addEventListener('click', () => turn(n - i)));
  };
  const front = () => { sh.body.replaceChildren(bar, list); all(); sh.el.scrollTop = 0; }; front();
}

// ---------------------------------------------------------------------------------------------
// the pane at the foot: how it looks, and what lies behind

function foot(title, ...kids) {
  const pane = h('div', { class: 'hg-foot glass', role: 'dialog', 'aria-label': title }, h('div', { class: 'hg-fh' }, h('b', {}, title), h('button', { type: 'button', class: 'hg-fx', 'aria-label': 'Close', onclick: () => { play('tap'); L.close(); } }, IC.x())), ...kids), L = layer('foot', pane, { dim: false });
  // pulled down it goes
  let g = null; const y = spring(0, { k: 380, c: 32, onStep: (v) => { pane.style.translate = `0 ${v}px`; } });
  pane.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, input, .hg-scroll')) { g = { y: e.clientY, id: e.pointerId }; try { pane.setPointerCapture(e.pointerId); } catch { /* ignore */ } } }); pane.addEventListener('pointermove', (e) => { if (g?.id === e.pointerId) y.jump(Math.max(0, e.clientY - g.y)); }); for (const ev of ['pointerup', 'pointercancel']) pane.addEventListener(ev, () => { if (!g) return; g = null; if (y.x > 70) L.close(); else y.set(0); });
  return L;
}
const seg = (label, options, get, set) => { const el = h('div', { class: 'hg-seg', role: 'group', 'aria-label': label }), draw = () => [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get()))); el.append(...options.map(([v, t]) => h('button', { type: 'button', onclick: () => { if (get() === v) return; play('tap'); haptic('select'); set(v); draw(); } }, t))); draw(); return el; };

/** Customize: how the slabs are coloured, dark or light, and for one colour which */
function customize(m) {
  const hue = h('input', { type: 'range', class: 'hg-hue', min: 0, max: 360, step: 1, value: m.style().hue, 'aria-label': 'Colour', oninput: (e) => { m.set({ hue: +e.target.value }); opts.style.setProperty('--hue', e.target.value); } }), fold = h('div', { class: 'hg-hues' }, h('div', {}, hue));
  const opts = h('div', { class: 'hg-tiles', role: 'group', 'aria-label': 'Style', style: { '--hue': m.style().hue } }, [['colour', 'Default'], ['dark', 'Dark'], ['clear', 'Clear'], ['tinted', 'Tinted']].map(([v, t]) => h('button', { type: 'button', 'data-v': v, onclick: () => { if (m.style().tiles === v) return; play('snap'); haptic('light'); m.set({ tiles: v }); mark(); } }, h('span', { class: 'hg-mini hx', 'data-tiles': v, 'aria-hidden': 'true' }, h('i', { class: 'hx-go hx-swing' }), h('i', { class: 'hx-go hx-putt' }), h('i', { class: 'hx-go hx-self' })), h('span', {}, t))));
  const mark = () => { const v = m.style().tiles; for (const b of opts.children) b.setAttribute('aria-pressed', String(b.dataset.v === v)); fold.classList.toggle('on', v === 'tinted'); fold.inert = v !== 'tinted'; }; mark();
  play('open'); foot('Customize', opts, fold, seg('Dark or light', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], look, setLook));
}
const WALL = { plain: 'None', fairway: 'Fairway', green: 'Green', dusk: 'Dusk', dots: 'Dots', photo: 'Photo' };
function walls(m) {
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return; const u = await takePhoto(f); if (!u) { note.textContent = 'That picture could not be read. Try another.'; play('soft'); return; } note.textContent = ''; m.set({ wall: 'plain' }); m.set({ wall: 'photo' }); await fill(); mark(); play('shutter'); } }), note = h('p', { class: 'hg-note', role: 'status' });
  const strip = h('div', { class: 'hg-walls hg-scroll', role: 'group', 'aria-label': 'Wallpaper' }, WALLS.map((v) => h('button', { type: 'button', 'data-v': v, onclick: () => { if (v === 'photo' && (m.style().wall === 'photo' || !have)) { file.click(); return; } if (m.style().wall === v) return; play('snap'); haptic('light'); m.set({ wall: v }); mark(); } }, h('span', { class: 'hg-wall' }, v === 'photo' ? null : paper(v)), h('span', {}, WALL[v]))));
  let have = false; // (known before the press: iOS opens the photos only straight from one)
  const fill = async () => { const u = await photoUrl(), b = strip.querySelector('[data-v="photo"]'); have = !!u; b.firstChild.replaceChildren(...(u ? [paper('photo', u)] : [IC.add()])); };
  const blur = h('button', { type: 'button', class: 'hg-flip', role: 'switch', onclick: () => { play('tap'); haptic('select'); m.set({ blur: !m.style().blur }); mark(); } }, h('span', {}, 'Blur'), h('i', { class: 'rw-sw', 'aria-hidden': 'true' })), swap = h('button', { type: 'button', class: 'hg-flip', onclick: () => { play('tap'); file.click(); } }, h('span', {}, 'Another photo')), extra = h('div', { class: 'hg-hues two' }, h('div', {}, blur, swap));
  const mark = () => { const st = m.style(); for (const b of strip.children) b.setAttribute('aria-pressed', String(b.dataset.v === st.wall)); blur.setAttribute('aria-checked', String(st.blur)); extra.classList.toggle('on', st.wall === 'photo'); extra.inert = st.wall !== 'photo'; }; fill(); mark();
  play('open'); foot('Wallpaper', strip, extra, note, file); strip.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
