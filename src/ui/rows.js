// Settings, everywhere the same: rows on one slab. A row says what is set; a press opens what sets it, flips it, or goes there.
import { h, s } from './dom.js';
import { popMenu } from './menu.js';
import { play, haptic } from './sound.js';

const ic = (d) => s('svg', { viewBox: '0 0 24 24', class: 'rw-c', 'aria-hidden': 'true' }, s('path', { d }));
const CHEV = 'M9 5l7 7-7 7', BOTH = 'M8 9.500l4-4 4 4M8 14.500l4 4 4-4';
const words = (name, sub) => h('span', { class: 'rw-n' }, h('b', {}, name), sub ? h('small', {}, sub) : null);

export const rows = (...kids) => h('div', { class: 'rw-list' }, kids.flat().filter(Boolean));

/** One of a few: a menu grows out of the row. options: [[value, label, what it means]] */
export function pickRow(name, { get, options, set, sub = null }) {
  const val = h('span', { class: 'rw-v' }), say = () => { const o = options.find(([v]) => v === get()); val.textContent = o ? o[1] : ''; }; say();
  return h('button', { type: 'button', class: 'rw', 'aria-haspopup': 'menu', onclick: (e) => popMenu(e.currentTarget, options.map(([v, label, more]) => ({ label, sub: more, on: v === get(), act: () => { set(v); say(); } })), { label: name }) }, words(name, sub), val, ic(BOTH));
}
/** On or off */
export function flipRow(name, { get, set, sub = null }) {
  const el = h('button', { type: 'button', class: 'rw', role: 'switch', 'aria-checked': String(!!get()), onclick: () => { set(!get()); el.setAttribute('aria-checked', String(!!get())); play('tap'); haptic('select'); } }, words(name, sub), h('i', { class: 'rw-sw', 'aria-hidden': 'true' }));
  return el;
}
/** On to something else. value: said on the right */
export const goRow = (name, act, { value = null, sub = null, cls = '' } = {}) => h('button', { type: 'button', class: 'rw ' + cls, onclick: (e) => { play('tap'); haptic('select'); act(e.currentTarget); } }, words(name, sub), value != null ? h('span', { class: 'rw-v' }, value) : null, ic(CHEV));
/** Something to fill in: the control stands on the right */
export const fieldRow = (name, control, { sub = null } = {}) => h('div', { class: 'rw' }, words(name, sub), control);
