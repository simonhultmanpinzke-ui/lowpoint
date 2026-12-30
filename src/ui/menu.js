// A small glass menu beside the button that opened it: the studio's overlays, layouts, figure styles and cameras.
import { h, s } from './dom.js';
import { play, haptic } from './sound.js';

let shut = null, from = null;
export function closeMenu() { shut?.(); }

/** items: { label, sub, icon (a node), on (ticked), off (greyed out), act } or '-' for a dividing line. A second press on the button closes it. */
export function popMenu(anchor, items, { label = 'Menu' } = {}) {
  const again = from === anchor; closeMenu(); if (again) return;
  play('tap'); haptic('select');
  const some = items.some((i) => i && i.on !== undefined), rows = items.filter(Boolean).map((i) => (i === '-' ? h('hr') : h('button', { type: 'button', class: 'st-item', role: i.on === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': i.on === undefined ? null : String(!!i.on), disabled: i.off || null, onclick: () => { closeMenu(); play('tap'); haptic('select'); i.act?.(); } },
    some ? h('i', { class: 'st-tick', 'aria-hidden': 'true' }, i.on ? s('svg', { viewBox: '0 0 16 16' }, s('path', { d: 'M3 8.5l3.2 3.2L13 4.8' })) : null) : null, i.icon || null, h('span', {}, i.label, i.sub ? h('small', {}, i.sub) : null))));
  // dark over a video, light on a light page or in a light sheet
  const lite = anchor.closest('.sheet') ? !anchor.closest('.st-dark') : !document.documentElement.matches('[data-tab="swing"], [data-sd], [data-screen="record"]');
  const list = h('div', { class: 'st-menu' + (lite ? ' lite' : ''), role: 'menu', 'aria-label': label }, rows), back = h('div', { class: 'st-menu-back' }, list);
  document.body.append(back);
  // too long for a phone on its side: the parts stand beside each other, so nothing is under the fold
  const cut = rows.findIndex((r) => r.tagName === 'HR');
  if (cut > 0 && list.scrollHeight > window.innerHeight - 16) { list.classList.add('cols'); list.replaceChildren(h('div', {}, rows.slice(0, cut)), h('div', {}, rows.slice(cut + 1))); }
  const a = anchor.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, w = list.offsetWidth, ht = list.offsetHeight, below = H - a.bottom - 14 >= ht || a.top < H - a.bottom;
  const side = a.left < 60 && a.height > 34 && a.top > 120 && W - a.right > w + 20; // a button on the left edge opens its menu to the right
  const x = side ? a.right + 8 : a.left + a.width / 2 < W / 2 ? a.left : a.right - w, y = side ? a.top + a.height / 2 - ht / 2 : below ? a.bottom + 8 : a.top - ht - 8;
  Object.assign(list.style, { left: `${Math.max(8, Math.min(W - w - 8, x))}px`, top: `${Math.max(8, Math.min(H - ht - 8, y))}px`, transformOrigin: side ? '0 50%' : `${a.left + a.width / 2 < W / 2 ? '0' : '100%'} ${below ? '0' : '100%'}` });
  anchor.setAttribute('aria-expanded', 'true'); from = anchor;
  const key = (e) => {
    const f = [...list.querySelectorAll('button:not(:disabled)')], i = f.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); anchor.focus?.(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); f[(i + (e.key === 'ArrowDown' ? 1 : -1) + f.length) % f.length]?.focus(); }
  };
  shut = () => { document.removeEventListener('keydown', key, true); anchor.removeAttribute('aria-expanded'); back.classList.add('out'); setTimeout(() => back.remove(), 140); shut = from = null; };
  back.addEventListener('pointerdown', (e) => { if (e.target === back) { e.preventDefault(); const at = from; closeMenu(); from = at; setTimeout(() => { from = null; }, 60); } });
  document.addEventListener('keydown', key, true);
}
