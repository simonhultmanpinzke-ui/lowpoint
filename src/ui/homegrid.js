// Home's grid on the page, and changing it by hand as on the iPhone: hold it until it wiggles, take a thing and put it somewhere else (the others make
// room under the finger), pull its corner for another size, press the minus to take it off. Where things may stand: store/homelayout.js.
import { h, s } from './dom.js';
import { play, haptic } from './sound.js';
import { still, notch } from './feel.js';
import { widget } from './widgets.js';
import { numberName, pickNumber } from './measure.js';
import { COLS, KINDS, dims, place, resize, remove, add, swap, spread, bottom, standard, openHome, keepHome } from '../store/homelayout.js';
import { askRemove, cellMenu, editBar, closeGlass } from './homeedit.js';
import { wallpaper } from './wallpaper.js';

const GAP = 10, HOLD = 460, nameOf = (o) => (o.t === 'number' ? numberName(o.m) : KINDS[o.t].name);

/** c: what the widgets need (widgets.js). again: Home was only left for a moment. header: the bar over it, which makes way while Home is changed. */
export function homeGrid({ c, again, header }) {
  let { items, style } = openHome(), M = null, editing = false, bar = null, gone = false, started = false;
  const cells = new Map(), wall = wallpaper(), grid = h('div', { class: 'hw-grid' }), probe = h('i', { class: 'hw-probe', 'aria-hidden': 'true' }), say = h('p', { class: 'sr', role: 'status' });
  const more = h('button', { type: 'button', class: 'hw-more', onclick: () => { play('tap'); edit(true); } }, 'Edit'), page = h('main', { class: 'hx' + (again || still() ? ' back' : ''), 'aria-label': 'Home' }, probe, grid, more, say);

  // ---- where things are, in points
  const measure = () => {
    const side = !editing && window.innerWidth > window.innerHeight && window.innerHeight <= 500; page.classList.toggle('side', side); // (it has the whole width then)
    const W = grid.clientWidth, H = page.clientHeight; if (!W || !H) return null;
    const top = parseFloat(getComputedStyle(page).paddingTop) || 0, room = H - top - probe.offsetHeight, across = side ? (W - 26) / 2 : W;
    const n = side ? 5 : 9; return { side, cw: (across - (COLS - 1) * GAP) / COLS, u: Math.max(side ? 42 : 50, Math.min(78, (room - (n - 1) * GAP) / n)), over: across + 26 };
  };
  const px = (n, one) => n * one + (n - 1) * GAP;
  const box = (o, m = M) => ({ x: o.x * (m.cw + GAP), y: o.y * (m.u + GAP), w: px(o.w, m.cw), h: px(o.h, m.u) });
  /** all of them where they belong; `skip` is under the finger */
  function lay(skip = null) {
    M = measure(); if (!M) return; let tall = 0;
    if (M.side) {
      const { at, pages } = spread(items), tops = []; let y = 0; for (const [l, r] of pages) { tops.push(y); y += px(Math.max(l, r), M.u) + GAP; } tall = y - GAP;
      for (const o of items) { const a = at[o.id], rows = pages[a.page], most = Math.max(...rows), u = most - rows[a.side] <= 1 ? (px(most, M.u) - (rows[a.side] - 1) * GAP) / rows[a.side] : M.u; put(cells.get(o.id), { x: a.x * (M.cw + GAP) + a.side * M.over, y: tops[a.page] + a.y * (u + GAP), w: px(o.w, M.cw), h: px(o.h, u) }); }
    } else { for (const o of items) if (o.id !== skip) put(cells.get(o.id), box(o)); tall = px(bottom(items), M.u) + (editing ? 2 * (M.u + GAP) : 0); }
    grid.style.height = `${Math.max(0, tall)}px`; page.style.setProperty('--u', `${M.u}px`);
  }
  function put(k, b) { if (!k) return; const st = k.el.style; st.width = `${b.w}px`; st.height = `${b.h}px`; st.translate = `${b.x}px ${b.y}px`; k.at = b; }

  // ---- one of them
  function make(o, pop = false) {
    const el = h('div', { class: `hw hw-${o.t}`, 'data-s': o.s, 'data-id': o.id, style: { '--jd': `${-Math.random().toFixed(2)}s` } }), k = { el, id: o.id, in: null, w: null, at: null }; cells.set(o.id, k); fill(k, o); grid.append(el);
    if (editing) dress(k, o); if (pop) { el.classList.add('fresh'); el.addEventListener('animationend', () => el.classList.remove('fresh'), { once: true }); } return k;
  }
  function fill(k, o) {
    const old = k.in, w = widget(o.t, o.s, c, o.m); k.w?.dispose(); k.w = w; k.el.dataset.s = o.s; k.in = h('div', { class: 'hw-in' }, w.el); k.in.inert = editing; if (old) old.replaceWith(k.in); else k.el.prepend(k.in);
    if (started) requestAnimationFrame(() => { if (!gone && k.w === w) w.start(false); });
  }
  /** what a thing wears while Home is changed */
  function dress(k, o) {
    const name = nameOf(o); k.in.inert = true; k.el.tabIndex = 0; k.el.setAttribute('role', 'button'); k.el.setAttribute('aria-roledescription', 'movable'); k.el.setAttribute('aria-label', `${name}. Arrow keys move it, plus and minus change its size, Delete takes it off.`);
    k.el.append(h('button', { type: 'button', class: 'hw-x', 'aria-label': `Remove ${name}`, onclick: (e) => { e.stopPropagation(); ask(o.id); } }, h('i')));
    if (KINDS[o.t].sizes.length > 1) k.el.append(h('span', { class: 'hw-grip', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 30 30' }, s('path', { d: 'M4 25.500h4.500A17 17 0 0 0 25.500 8.500V4' }))));
  }
  /** the page's own order follows what is seen, for VoiceOver and the Tab key */
  const order = () => items.forEach((o, i) => { const e = cells.get(o.id).el; if (grid.children[i] !== e) grid.insertBefore(e, grid.children[i] || null); });
  const undress = (k) => { k.el.querySelectorAll(':scope > .hw-x, :scope > .hw-grip').forEach((e) => e.remove()); k.in.inert = false; for (const a of ['role', 'tabindex', 'aria-label', 'aria-roledescription']) k.el.removeAttribute(a); };

  // ---- changing it
  const save = () => keepHome({ items, style });
  const look = () => { page.dataset.tiles = style.tiles; page.style.setProperty('--hue', style.hue); wall.set(style.wall, style.blur); };
  function to(list, { skip = null, tell = '' } = {}) { items = list; lay(skip); if (tell) say.textContent = tell; }
  function edit(on) {
    if (on === editing || gone) return; editing = on; closeGlass(); page.classList.toggle('editing', on); page.classList.add('live'); document.documentElement.classList.toggle('home-editing', on);
    if (on) { page.classList.add('back'); haptic('medium'); for (const o of items) dress(cells.get(o.id), o); bar = editBar({ menu, done: () => { play('snap'); edit(false); } }); header().after(bar); say.textContent = 'You can change Home now.'; } else { drop(); for (const k of cells.values()) undress(k); bar?.remove(); bar = null; order(); save(); haptic('light'); clearTimeout(edit.t); edit.t = setTimeout(() => { if (!editing) page.classList.remove('live'); }, 500); }
    lay();
  }
  function take(id) { const k = cells.get(id), name = nameOf(items.find((o) => o.id === id)); cells.delete(id); k.w.dispose(); k.el.classList.add('leaving'); setTimeout(() => k.el.remove(), still() ? 0 : 260); page.classList.add('live'); to(remove(items, id), { tell: `${name} is off Home.` }); save(); play('erase'); haptic('medium'); }
  function ask(id) { const o = items.find((q) => q.id === id); if (o) askRemove(nameOf(o), () => take(id)); }
  function size(id, sz) { page.classList.add('live'); const l = resize(items, id, sz), o = l.find((q) => q.id === id); fill(cells.get(id), o); to(l, { tell: `${nameOf(o)}, ${sz.replace('x', ' by ')}.` }); save(); }
  /** another number in the same place */
  const other = (o) => (o.t !== 'number' ? null : () => pickNumber({ now: o.m, done: (m) => { page.classList.add('live'); const l = swap(items, o.id, m), q = l.find((z) => z.id === o.id), k = cells.get(o.id); fill(k, q); if (editing) k.el.setAttribute('aria-label', `${nameOf(q)}. Arrow keys move it, plus and minus change its size, Delete takes it off.`); to(l, { tell: `${nameOf(q)} is on Home.` }); save(); play('drop'); } }));
  function more1(t, sz, m) {
    const row = Math.max(0, Math.round((page.scrollTop - 6) / (M.u + GAP))), r = add(items, t, sz, row, Math.floor((page.clientHeight - probe.offsetHeight) / (M.u + GAP)), m), o = r.items.find((q) => q.id === r.id); items = r.items; const k = make(o, true); lay(); save(); play('drop'); haptic('light'); say.textContent = `${nameOf(o)} is on Home.`;
    const b = k.at; if (b.y < page.scrollTop || b.y + b.h > page.scrollTop + page.clientHeight - probe.offsetHeight) page.scrollTo({ top: Math.max(0, b.y - 20), behavior: still() ? 'auto' : 'smooth' });
  }
  const again1 = () => { for (const k of cells.values()) { k.w.dispose(); k.el.remove(); } cells.clear(); items = standard(); for (const o of items) make(o, true); lay(); save(); page.scrollTo({ top: 0 }); play('open'); };
  const menu = { add: more1, reset: again1, style: () => style, set: (p) => { style = { ...style, ...p }; look(); save(); }, c, metrics: () => ({ cw: M.cw, u: M.u, gap: GAP }) };

  // ---- the finger. p: what it is doing: held (waiting for the hold), lifted (carrying a thing), sizing (pulling its corner)
  let p = null, swallow = 0, flow = 0; // swallow: until when the click that ends a hold or a carry is not one
  const cellOf = (e) => { const el = e.target.closest?.('.hw'); return el && grid.contains(el) ? cells.get(el.dataset.id) : null; };
  const where = (e) => { const r = grid.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function lift(k, e) {
    const f = where(e); clearTimeout(p.t); Object.assign(p, { k, lifted: true, base: items, ox: f.x - k.at.x, oy: f.y - k.at.y, key: '', since: 0 }); k.el.classList.add('lift'); page.classList.add('carrying'); try { grid.setPointerCapture(p.id); } catch { /* ignore */ } haptic('medium'); play('pick'); if (!flow) flow = requestAnimationFrame(stream);
  }
  function carry() {
    const { k } = p, r = grid.getBoundingClientRect(), x = p.x - r.left - p.ox, y = p.y - r.top - p.oy; k.el.style.translate = `${x}px ${y}px`;
    const l = place(p.base, k.id, x / (M.cw + GAP), y / (M.u + GAP)), key = l.map((o) => `${o.id}${o.x},${o.y}`).join(' '), now = performance.now();
    if (key !== p.key) { p.key = key; p.since = now; p.next = l; } else if (p.next && now - p.since > 75) { const same = p.next.every((o) => { const q = items.find((z) => z.id === o.id); return q.x === o.x && q.y === o.y; }); if (!same) { to(p.next, { skip: k.id }); notch('ratchet', 60); } p.next = null; }
  }
  // near the top and the bottom the page goes along, and what the others do waits until the finger rests on a place
  const stream = () => {
    flow = 0; if (!p?.lifted) return; const r = page.getBoundingClientRect(), hi = r.top + 54, lo = r.bottom - probe.offsetHeight + 40, d = p.y < hi ? p.y - hi : p.y > lo ? p.y - lo : 0; if (d) page.scrollTop += Math.sign(d) * Math.min(14, Math.abs(d) * 0.16);
    carry(); flow = requestAnimationFrame(stream);
  };
  function pull(e) {
    const { k } = p, o = p.base.find((q) => q.id === k.id), f = where(e), b = box(items.find((q) => q.id === k.id)), w = Math.max(M.cw * 1.4, Math.min(px(COLS, M.cw) - b.x + 6, f.x - b.x + p.ox)), t = Math.max(M.u * 0.8, f.y - b.y + p.oy), all = KINDS[o.t].sizes.map((z) => { const [a, r] = dims(z); return [z, Math.abs(px(a, M.cw) - (a > 2 && b.x > 0 ? w * 2 : w)) + Math.abs(px(r, M.u) - t)]; }), best = all.reduce((m, z) => (z[1] < m[1] ? z : m))[0];
    if (best !== p.now) { p.now = best; const l = resize(p.base, k.id, best); fill(k, l.find((q) => q.id === k.id)); to(l, { skip: k.id }); const n = box(items.find((q) => q.id === k.id)); k.el.style.translate = `${n.x}px ${n.y}px`; notch('ratchet', 40); haptic('light'); }
    const n = box(items.find((q) => q.id === k.id)), soft = (v, a) => a + (v - a) * 0.55; k.el.style.width = `${soft(w, n.w)}px`; k.el.style.height = `${soft(t, n.h)}px`;
  }
  function drop() {
    if (!p) return; clearTimeout(p.t); const { k, lifted, sizing } = p; if (lifted && p.next) items = p.next; p = null; cancelAnimationFrame(flow); flow = 0; if (!k) return; k.el.classList.remove('lift', 'sizing', 'pressing'); page.classList.remove('carrying');
    if (lifted || sizing) { k.el.classList.add('landing'); setTimeout(() => k.el.classList.remove('landing'), 420); lay(); save(); play('drop'); haptic('light'); }
  }
  grid.addEventListener('dragstart', (e) => e.preventDefault());
  page.addEventListener('contextmenu', (e) => { if (p || editing || cellOf(e)) e.preventDefault(); });
  page.addEventListener('click', (e) => { const late = performance.now() > swallow; swallow = 0; if (late) return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  page.addEventListener('pointerdown', (e) => {
    swallow = 0; if (e.button || p || !e.isPrimary || e.target.closest('.hw-more')) return; const k = cellOf(e); if (!editing && e.target.closest('.hx-scrub, .hx-row') && e.pointerType === 'mouse') return;
    p = { id: e.pointerId, k, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch: e.pointerType !== 'mouse', at: performance.now(), minus: !!e.target.closest('.hw-x') };
    if (editing) {
      if (!k) return; if (e.target.closest('.hw-grip')) { const f = where(e); Object.assign(p, { sizing: true, base: items, now: k.el.dataset.s, ox: k.at.x + k.at.w - f.x, oy: k.at.y + k.at.h - f.y }); k.el.classList.add('sizing'); try { grid.setPointerCapture(p.id); } catch { /* ignore */ } haptic('light'); return; }
      if (p.touch) p.t = setTimeout(() => { if (p?.k === k && !p.lifted) lift(k, { clientX: p.x, clientY: p.y }); }, 130); return;
    }
    if (e.target.closest('.hx-scrub')) { p = null; return; } // (that finger goes along the line)
    if (k) k.el.classList.add('pressing');
    p.t = setTimeout(() => {
      if (!p) return; swallow = Infinity; k?.el.classList.remove('pressing'); if (!k) { edit(true); p = { ...p, spent: true }; return; }
      const o = items.find((q) => q.id === k.id); p.menu = cellMenu({ cell: k.el, kind: KINDS[o.t], name: nameOf(o), other: other(o), now: o.s, size: (z) => size(o.id, z), edit: () => edit(true), remove: () => ask(o.id) }); haptic('medium'); play('open');
    }, HOLD);
  });
  page.addEventListener('pointermove', (e) => {
    if (!p || e.pointerId !== p.id) return; p.x = e.clientX; p.y = e.clientY; const d = Math.hypot(p.x - p.x0, p.y - p.y0);
    if (p.lifted) return; if (p.sizing) { pull(e); return; }
    if (p.menu) { if (d > 12) { p.menu.close(true); p.menu = null; edit(true); lift(p.k, { clientX: p.x0, clientY: p.y0 }); } return; }
    if (p.spent) return; if (editing) { if (!p.k) { if (d > 10) p.moved = true; } else if (!p.touch && d > 4) lift(p.k, { clientX: p.x0, clientY: p.y0 }); else if (p.touch && d > 9) { clearTimeout(p.t); p.k = null; p.moved = true; } return; }
    if (d > 9) { clearTimeout(p.t); p.k?.el.classList.remove('pressing'); p = null; }
  });
  const up = (e) => {
    if (!p || e.pointerId !== p.id) return; const was = p, tap = editing && e.type === 'pointerup' && !was.minus && !was.lifted && !was.sizing && !was.moved && !was.spent && !was.menu && performance.now() - was.at < 400;
    swallow = was.lifted || was.sizing || was.menu || was.spent ? performance.now() + 350 : 0; drop(); if (tap && !was.k) edit(false); else if (tap) { const o = items.find((q) => q.id === was.k.id); swallow = performance.now() + 350; cellMenu({ cell: was.k.el, kind: KINDS[o.t], name: nameOf(o), other: other(o), now: o.s, size: (z) => size(o.id, z), remove: () => ask(o.id) }); play('open'); }
  };
  for (const ev of ['pointerup', 'pointercancel']) page.addEventListener(ev, up);
  // while something is held or carried the page itself stays where it is
  page.addEventListener('touchmove', (e) => { if (p && (p.lifted || p.sizing || p.menu || p.spent) && e.cancelable) e.preventDefault(); }, { passive: false });
  page.addEventListener('keydown', (e) => {
    if (!editing) return; const k = e.target.classList?.contains('hw') ? cells.get(e.target.dataset.id) : null, o = k && items.find((q) => q.id === k.id), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!o) return;
    if (d) { e.preventDefault(); const step = o.w === 2 ? 2 : 1; for (let n = 1; n <= 6; n++) { const l = place(items, o.id, o.x + d[0] * step, o.y + d[1] * n), q = l.find((z) => z.id === o.id); if (q.x !== o.x || q.y !== o.y) { to(l, { tell: `Row ${q.y + 1}, column ${q.x + 1}.` }); save(); notch('ratchet', 0); break; } if (d[0]) break; } k.el.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === '+' || e.key === '=' || e.key === '-') { const z = [...KINDS[o.t].sizes].sort((a, b) => dims(a)[0] * dims(a)[1] - dims(b)[0] * dims(b)[1]), i = z.indexOf(o.s) + (e.key === '-' ? -1 : 1); if (z[i]) size(o.id, z[i]); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); ask(o.id); } else if (e.key === 'Enter') { e.preventDefault(); }
  });
  const esc = (e) => { if (e.key === 'Escape' && editing && !document.querySelector('.scrim, .hg-over')) edit(false); }; document.addEventListener('keydown', esc);

  for (const o of items) make(o); look();
  const ro = new ResizeObserver(() => { if (!p?.lifted) lay(); if (M && !started) { started = true; if (!gone) for (const k of cells.values()) k.w.start(!again); } }); ro.observe(page);
  return { els: [wall.el, page], edit, refresh: () => { for (const o of items) fill(cells.get(o.id), o); }, dispose() { gone = true; ro.disconnect(); document.removeEventListener('keydown', esc); document.documentElement.classList.remove('home-editing'); clearTimeout(p?.t); cancelAnimationFrame(flow); closeGlass(); if (editing) save(); for (const k of cells.values()) k.w.dispose(); wall.dispose(); } };
}
