// Sheets (modal panels that rise from the bottom on a phone, centred on a wide screen), the reward toast,
// and small motion helpers shared by the screens.
import { badgeCoin } from './badges.js';
import { h, s, clear } from './dom.js';
import { play, haptic } from './sound.js';
import { levelFor, LEVELS } from '../store/rewards.js';

export const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Open a sheet. Returns { el, body, close, done } where done resolves with the value passed to close(). */
export function openSheet({ title, label, wide = false, onClose } = {}) {
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  const prev = document.activeElement;
  const body = h('div', { class: 'sheet-body' });
  const closeBtn = h('button', { class: 'sheet-x', 'aria-label': 'Close' }, s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, s('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' })));
  const barTitle = h('span', { class: 'sheet-bar-t', 'aria-hidden': 'true' });
  const panel = h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': label || title || 'Dialog', tabindex: '-1' },
    // the bar stays while the sheet scrolls, so the way out is always there and the title never goes missing
    h('div', { class: 'sheet-bar' }, barTitle, closeBtn),
    h('div', { class: 'grabber', 'aria-hidden': 'true' }), title ? h('h2', { class: 'sheet-title' }, title) : null, body);
  panel.addEventListener('scroll', () => {
    const big = panel.querySelector('.sheet-title'), y = panel.scrollTop;
    if (big && barTitle.textContent !== big.textContent) barTitle.textContent = big.textContent;
    panel.classList.toggle('scrolled', y > 6);
    panel.classList.toggle('titled', !!big && y > big.offsetTop + big.offsetHeight - 40);
  }, { passive: true });
  const scrim = h('div', { class: 'scrim' }, panel);
  let closed = false;
  const close = (value) => {
    if (closed) return;
    closed = true;
    scrim.classList.add('out');
    document.removeEventListener('keydown', onKey, true);
    // a sheet opened from this one (a confirm) keeps the page locked and keeps the focus
    const finish = () => {
      scrim.remove();
      if (document.querySelector('.scrim:not(.out)')) return;
      document.body.classList.remove('sheet-open');
      if (prev && prev.focus && prev.isConnected) prev.focus();
    };
    if (reduced()) finish(); else setTimeout(finish, 260);
    onClose?.(value);
    resolve(value);
  };
  const onKey = (e) => {
    // only the sheet on top answers the keys: Escape on a confirm closed the sheet under it as well
    const open = document.querySelectorAll('.scrim:not(.out)');
    if (open.length && open[open.length - 1] !== scrim) return;
    if (e.key === 'Escape') { e.preventDefault(); close(null); return; }
    if (e.key !== 'Tab') return;
    const f = [...panel.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  closeBtn.addEventListener('click', () => close(null));
  scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) close(null); });
  // drag the grabber down to dismiss on touch
  let y0 = null;
  panel.addEventListener('touchstart', (e) => { if (panel.scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
  panel.addEventListener('touchmove', (e) => { if (y0 == null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) panel.style.transform = `translateY(${dy}px)`; }, { passive: true });
  panel.addEventListener('touchend', (e) => {
    if (y0 == null) return;
    const dy = (e.changedTouches[0]?.clientY ?? y0) - y0;
    y0 = null;
    panel.style.transform = '';
    if (dy > 110) close(null);
  });
  document.addEventListener('keydown', onKey, true);
  document.body.append(scrim);
  document.body.classList.add('sheet-open');
  requestAnimationFrame(() => panel.focus({ preventScroll: true }));
  return { el: panel, body, close, done };
}

/** Count a number up inside an element. Returns a promise that resolves at the end. */
export function countUp(el, to, { from = 0, ms = 1100, fmt = (v) => String(Math.round(v)), onTick } = {}) {
  return new Promise((res) => {
    if (reduced() || ms <= 0) { el.textContent = fmt(to); res(); return; }
    const t0 = performance.now();
    let last = null;
    const step = (now) => {
      const u = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - u, 3);
      const v = from + (to - from) * e;
      const txt = fmt(v);
      if (txt !== last) { el.textContent = txt; last = txt; onTick?.(v); }
      if (u < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
}

/** Stagger children in with a rise. */
export function rise(container, { delay = 0, step = 70 } = {}) {
  if (reduced()) return;
  [...container.children].forEach((el, i) => {
    el.classList.add('rise');
    el.style.animationDelay = `${delay + i * step}ms`;
  });
}

/** Split a headline into words that rise one after another. */
export function wordRise(el, text, { delay = 0, step = 55 } = {}) {
  clear(el);
  const words = text.split(' ');
  words.forEach((w, i) => {
    const sp = h('span', { class: 'w' }, h('span', { style: { animationDelay: `${delay + i * step}ms` } }, w));
    el.append(sp, i < words.length - 1 ? ' ' : '');
  });
  el.setAttribute('aria-label', text);
  return el;
}

// ---------------------------------------------------------------------------------------------
// reward toast: XP, streak, level and badges after something worth celebrating

let toastHost = null;
export function celebrate(events, { title } = {}) {
  if (!events?.length) return;
  if (!toastHost) { toastHost = h('div', { class: 'toasts', 'aria-live': 'polite' }); document.body.append(toastHost); }
  const xp = events.filter((e) => e.type === 'xp').reduce((a, e) => a + e.n, 0);
  const streak = events.find((e) => e.type === 'streak');
  const level = events.find((e) => e.type === 'level');
  const badges = events.filter((e) => e.type === 'badge');
  const L = levelFor();
  const before = Math.max(0, L.xp - xp);
  const fromP = L.next ? Math.max(0, (before - L.from) / (L.next.at - L.from)) : 1;
  const xpEl = h('b', { class: 'num' }, '+0');
  const fill = h('i', { style: { width: (level ? 0 : fromP * 100) + '%' } });
  // an everyday tick is one quiet line; a new level is the one that gets the colour and the size
  const card = h('div', { class: 'toast' + (level ? ' big' : ''), role: 'status' },
    h('div', { class: 'toast-hd' },
      h('div', { class: 'toast-t' },
        level ? h('span', { class: 'toast-sub' }, 'New level') : null,
        h('b', {}, level ? level.name : title || L.name),
        level ? null : h('span', { class: 'toast-sub' }, L.next ? `${L.next.at - L.xp} XP to ${L.next.name}` : `${L.xp} XP`)),
      h('span', { class: 'toast-xp' }, xpEl, ' XP')),
    level ? h('div', { class: 'toast-steps', 'aria-hidden': 'true' }, LEVELS.map((_, i) => h('i', { class: i <= L.i ? 'on' : '' }))) : h('div', { class: 'meter' }, fill),
    streak || badges.length ? h('div', { class: 'toast-chips' },
      streak ? h('span', { class: 'chip streak' }, flame(), `${streak.n}-day streak`) : null,
      badges.map((b) => h('span', { class: 'chip badge got' }, badgeCoin(b.id), b.name))) : null);
  toastHost.append(card);
  play(level ? 'levelup' : badges.length ? 'unlock' : 'check');
  haptic(level || badges.length ? 'success' : 'light');
  requestAnimationFrame(() => {
    card.classList.add('in');
    countUp(xpEl, xp, { ms: 700, fmt: (v) => '+' + Math.round(v) });
    setTimeout(() => { fill.style.width = (L.progress * 100) + '%'; }, 220);
  });
  setTimeout(() => { card.classList.add('out'); setTimeout(() => card.remove(), 400); }, level || badges.length ? 4200 : 2600);
}

export const flame = () => s('svg', { viewBox: '0 0 16 16', class: 'ic', 'aria-hidden': 'true' }, s('path', { d: 'M8.2 1.5c.4 2.2 3.8 3.6 3.8 7.4A4 4 0 0 1 8 13a4 4 0 0 1-4-4c0-1.7 1-2.9 1.9-3.5.1 1.2.7 2 1.4 2.3-.4-2.6.2-4.8.9-6.3z', fill: 'currentColor' }));
export const lock = () => s('svg', { viewBox: '0 0 16 16', class: 'ic', 'aria-hidden': 'true' }, s('rect', { x: 3, y: 7, width: 10, height: 7.5, rx: 2, fill: 'currentColor' }), s('path', { d: 'M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }));
export const check = () => s('svg', { viewBox: '0 0 16 16', class: 'ic', 'aria-hidden': 'true' }, s('path', { d: 'm3.5 8.4 2.9 2.8 6.1-6.4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
export const speaker = (on) => s('svg', { viewBox: '0 0 20 20', class: 'ic', 'aria-hidden': 'true' },
  s('path', { d: 'M3.5 7.5h2.8L10 4.2v11.6l-3.7-3.3H3.5z', fill: 'currentColor' }),
  on ? s('path', { d: 'M13 7.2a4 4 0 0 1 0 5.6M15.2 5a7 7 0 0 1 0 10', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round' })
    : s('path', { d: 'm13 7.5 5 5m0-5-5 5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round' }));

/** Score ring: an SVG arc that fills to a score out of 100. Returns { el, run(score) }. */
export function scoreRing(size = 168) {
  const r = 70, C = 2 * Math.PI * r;
  const arc = s('circle', { cx: 80, cy: 80, r, class: 'ring-arc', 'stroke-dasharray': C, 'stroke-dashoffset': C, transform: 'rotate(-90 80 80)' });
  const ticks = s('g', { class: 'ring-ticks' });
  for (let i = 0; i < 50; i++) {
    const a = (i / 50) * Math.PI * 2 - Math.PI / 2;
    ticks.append(s('line', { x1: 80 + Math.cos(a) * 79, y1: 80 + Math.sin(a) * 79, x2: 80 + Math.cos(a) * (i % 5 ? 76.5 : 75), y2: 80 + Math.sin(a) * (i % 5 ? 76.5 : 75) }));
  }
  const num = h('b', { class: 'ring-num num' }, '0');
  const el = h('div', { class: 'ring', style: { width: size + 'px', height: size + 'px' } },
    s('svg', { viewBox: '0 0 160 160', 'aria-hidden': 'true' }, ticks, s('circle', { cx: 80, cy: 80, r, class: 'ring-bg' }), arc),
    h('div', { class: 'ring-mid' }, num, h('span', {}, 'swing score')));
  const run = async (score, { ms = 1500, sound = true } = {}) => {
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `Swing score ${score} out of 100`);
    let lastTick = -1;
    const set = (v) => arc.setAttribute('stroke-dashoffset', String(C * (1 - v / 100)));
    if (reduced()) { set(score); num.textContent = String(score); return; }
    await countUp(num, score, {
      ms,
      onTick: (v) => { set(v); const t = Math.floor(v / 4); if (sound && t !== lastTick) { lastTick = t; play('tick'); } },
    });
    set(score);
  };
  return { el, run, num };
}

/**
 * The score dial: a big condensed numeral inside a ring of 60 ticks and a gold arc. The same markup is
 * used full screen when the score is unlocked and small beside the lesson, so one can fly into the other.
 * Size it with the CSS variable --d. Returns { el, num, set(v), run(score, opts) }.
 */
export function scoreDial({ label = 'Swing score' } = {}) {
  const R = 80, C = 2 * Math.PI * R, N = 60;
  const arc = s('circle', { cx: 100, cy: 100, r: R, class: 'dial-arc', 'stroke-dasharray': C, 'stroke-dashoffset': C, transform: 'rotate(-90 100 100)' });
  const ticks = [];
  const tg = s('g', { class: 'dial-ticks' });
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 - Math.PI / 2, long = i % 5 === 0;
    const t = s('line', { x1: 100 + Math.cos(a) * 97, y1: 100 + Math.sin(a) * 97, x2: 100 + Math.cos(a) * (long ? 89 : 92), y2: 100 + Math.sin(a) * (long ? 89 : 92) });
    ticks.push(t);
    tg.append(t);
  }
  const num = h('b', { class: 'dial-num' }, '0');
  const el = h('div', { class: 'dial', role: 'img', 'aria-label': label },
    s('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, tg, s('circle', { cx: 100, cy: 100, r: R, class: 'dial-track' }), arc),
    num);
  const set = (v) => {
    arc.setAttribute('stroke-dashoffset', String(C * (1 - Math.max(0, Math.min(100, v)) / 100)));
    const lit = Math.round((v / 100) * N);
    ticks.forEach((t, i) => t.classList.toggle('on', i < lit));
    num.textContent = String(Math.round(v));
  };
  /** Charge up to the score: quick at first, slowing into the last few points. */
  const run = (score, { ms = 2300, sound = true, onTick } = {}) => new Promise((res) => {
    el.setAttribute('aria-label', `${label}: ${score} out of 100`);
    if (reduced() || ms <= 0) { set(score); res(); return; }
    const t0 = performance.now();
    let last = -1;
    const step = (now) => {
      const u = Math.min(1, (now - t0) / ms);
      const v = score * (1 - Math.pow(1 - u, 4));
      set(v);
      const n = Math.round(v);
      if (n !== last) { last = n; if (sound && n % 2 === 0) play('tick'); onTick?.(n); }
      if (u < 1 && !el.__skip) requestAnimationFrame(step);
      else { set(score); res(); }
    };
    requestAnimationFrame(step);
  });
  return { el, num, set, run, skip: () => { el.__skip = true; } };
}
