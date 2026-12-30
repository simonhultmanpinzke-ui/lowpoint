// The small panels of the studio: they grow out of the button that opened them and go back into it. One is open at a time.
import { h, s } from '../dom.js';
import { play, haptic } from '../sound.js';

export const svg = (d, cls = '') => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: cls }, [].concat(d).map((q) => (typeof q === 'string' ? s('path', { d: q }) : q)));

/** @returns { toggle(name, button, build), close(), get open } on: called with the name that is open, or null */
export function createPanels(host, { on = () => {} } = {}) {
  let el = null, name = null, from = null;
  const close = () => {
    if (!el) return; const was = el, btn = from; el = null; name = null; from = null; btn?.setAttribute('aria-expanded', 'false'); was.classList.add('out'); was.inert = true; setTimeout(() => was.remove(), 200); on(null);
    if (was.contains(document.activeElement)) btn?.focus({ preventScroll: true });
  };
  function toggle(next, btn, build) {
    const same = name === next; close(); if (same) return; play('open'); haptic('light');
    el = h('div', { class: `sf-panel p-${next}`, role: 'dialog', 'aria-label': btn.getAttribute('aria-label') }, build(close)); name = next; from = btn; btn.setAttribute('aria-expanded', 'true'); host.append(el);
    // out of the button: the corner it grows from is the button's middle
    const r = btn.getBoundingClientRect(), p = host.getBoundingClientRect(), w = el.offsetWidth, ht = el.offsetHeight, cx = r.left + r.width / 2 - p.left, x = Math.max(10, Math.min(p.width - w - 10, cx - w / 2)), below = r.bottom - p.top + 8 + ht < p.height, y = below ? r.bottom - p.top + 8 : Math.max(10, r.top - p.top - 8 - ht);
    el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.transformOrigin = `${cx - x}px ${below ? -20 : ht + 20}px`; on(next);
  }
  return { toggle, close, get open() { return name; }, get el() { return el; } };
}

/** A tile that is on or off, with a drawing of what it shows. */
export function tile(label, art, on, act, { off = false, note = null } = {}) {
  const b = h('button', { type: 'button', class: 'sf-opt', role: 'switch', 'aria-checked': String(!!on), disabled: off, onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); play(v ? 'pick' : 'drop'); haptic('light'); act(v); } }, h('span', { class: 'sf-opt-art' }, art), h('b', {}, label), note ? h('small', {}, note) : null); return b;
}
/** A row that does something. */
export const row = (label, note, d, act, more = {}) => h('button', { type: 'button', class: 'sf-row', ...more, onclick: (e) => { play('tap'); haptic('light'); act(e); } }, h('span', { class: 'sf-row-ic' }, svg(d)), h('span', { class: 'sf-row-t' }, h('b', {}, label), note ? h('small', {}, note) : null));
/** One of a few. list: [[id, label]] */
export function choice(list, now, act, label) {
  const el = h('div', { class: 'sf-choice', role: 'radiogroup', 'aria-label': label, style: { '--n': list.length } }), put = (id) => { el.style.setProperty('--at', Math.max(0, list.findIndex((q) => q[0] === id))); for (const b of el.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.id === id)); };
  el.append(h('i', { 'aria-hidden': 'true' }), ...list.map(([id, t]) => h('button', { type: 'button', role: 'radio', 'data-id': id, onclick: () => { put(id); play('snap'); haptic('select'); act(id); } }, t))); put(now); return el;
}
