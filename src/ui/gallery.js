// The library: the golfer's own swings, newest first, by the day they were hit. A tile grows into the swing itself, full screen; from there a finger goes
// sideways to the next swing, down to put it back where it came from, along the wheel through the frames.
import { h, s, clear } from './dom.js';
import { dateLang } from './units.js';
import { play, haptic } from './sound.js';
import { spring, rubber, notch, holdButton, still } from './feel.js';
import { createWheel } from './self/wheel.js';
import { nameOf } from './self/clips.js';
import { clipPics, alive } from './clippics.js';
import { swingIcon } from './golfer.js';
import { clipTitle, VIEW_ORDER } from './home.js';
import { listClips, clipBlob, deleteClip, listSketches } from '../store/library.js';
import { lessonById } from '../store/wallet.js';
import { handOver, onPage } from '../util/handover.js';
import { shotLine, openShot } from './monitor.js';

export const VIEW_NAME = { fo: 'Face on', dtl: 'Down the line', oh: 'Overhead' };
const svg = (...d) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, d.map((p) => s('path', { d: p })));
const X = 'M6.500 6.500l11 11M17.500 6.500l-11 11', PEN = 'M4.500 19.500l1-4L16.800 4.200a1.700 1.700 0 0 1 2.400 0l.6.6a1.700 1.700 0 0 1 0 2.400L8.500 18.500z', SHARE = 'M12 15V4.500M8 8l4-4 4 4M6 12.500V18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-5.500', BIN = 'M5 7h14M10 7V5h4v2M7 7l.8 12h8.400L17 7';
const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** The day a swing was hit, as one says it */
function dayName(iso) { const d = new Date(iso), n = new Date(), k = Math.round((start(n) - start(d)) / 864e5); return k <= 0 ? 'Today' : k === 1 ? 'Yesterday' : k < 7 ? d.toLocaleDateString(dateLang(), { weekday: 'long' }) : d.toLocaleDateString(dateLang(), { day: 'numeric', month: 'long', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }); }
const clock = (iso) => new Date(iso).toLocaleTimeString(dateLang(), { hour: 'numeric', minute: '2-digit' });

/** What the launch monitor saw of that ball, if one was on */
const shotOf = (q) => q.clips.find((c) => c.shot)?.shot || null;
/** clips as swings: one filmed from two sides is one swing. [{ id, clips, at, name, lesson, score }] */
export function swingsOf(clips) {
  const m = new Map(); for (const c of clips) { const g = m.get(c.lessonId); if (g) g.push(c); else m.set(c.lessonId, [c]); }
  return [...m.entries()].map(([id, g]) => { g.sort((a, b) => VIEW_ORDER.indexOf(a.view) - VIEW_ORDER.indexOf(b.view)); const l = lessonById(id); return { id, clips: g, at: g[0].at, name: clipTitle(g[0], l), lesson: l, score: g[0].score, kind: g[0].kind, fresh: !!g[0].recorded && !l }; });
}

export function libraryScreen({ topBar, go, analyse, sample, pick }) {
  const pics = clipPics(), list = h('div', { class: 'lx-list' }), kinds = h('div', { class: 'seg lx-kinds', role: 'group', 'aria-label': 'Which swings', hidden: true }), count = h('p', { class: 'lx-count' }, ' '); let gone = false, all = [], kind = 'all', view = null;
  const main = h('main', { class: 'page lx' }, h('div', { class: 'lx-top' }, h('h1', {}, 'Your swings'), count), kinds, list);
  const KINDS = [['all', 'All', () => true], ['swing', 'Swings', (g) => g.kind !== 'putt' && !g.fresh], ['putt', 'Putts', (g) => g.kind === 'putt'], ['new', 'Not analysed', (g) => g.fresh], ['drawn', 'Drawn on', (g) => g.drawn]];

  const tile = (g, i) => {
    const vids = g.clips.map((c) => pics.of(c)), two = vids.length > 1, media = h('span', { class: 'lib-media lx-media' + (two ? ' two' : '') }, vids, g.score != null ? h('span', { class: 'lib-sc num' }, String(g.score)) : g.fresh ? h('span', { class: 'lib-new' }, 'Not analysed') : null, g.drawn ? h('span', { class: 'lx-pen', 'aria-hidden': 'true' }, svg(PEN)) : null);
    const b = h('button', { type: 'button', class: 'lib-card lx-tile', 'data-id': g.id, style: { '--i': Math.min(i, 9) }, 'aria-label': `${g.name}, ${two ? 'both angles' : VIEW_NAME[g.clips[0].view] || ''}, ${dayName(g.at)}${g.score != null ? ', score ' + g.score : g.fresh ? ', not analysed yet' : ''}`, onclick: () => { play('open'); haptic('light'); show(g); } }, media, h('span', { class: 'lx-t' }, h('b', {}, g.name), h('span', {}, clock(g.at))));
    alive(b, vids, { onHold: () => { haptic('medium'); play('soft'); } }); return b;
  };
  const shown = () => all.filter(KINDS.find((k) => k[0] === kind)[2]);
  const paint = (settle) => {
    const L = shown(); clear(list); kinds.hidden = true;
    if (!all.length) { count.textContent = 'Every swing you film or analyse lands here, on this phone only.'; list.append(empty()); return; }
    count.textContent = `${all.length} ${all.length === 1 ? 'swing' : 'swings'}, on this phone only`;
    const have = KINDS.filter((k) => k[0] === 'all' || (all.some(k[2]) && !all.every(k[2]))); kinds.hidden = have.length < 2;
    if (kinds.children.length !== have.length + (kinds.querySelector('.pill') ? 1 : 0)) kinds.replaceChildren(...have.map(([id, t]) => h('button', { type: 'button', 'aria-pressed': String(id === kind), onclick: (e) => { if (kind === id) return; kind = id; play('tap'); haptic('select'); for (const b of kinds.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget)); paint(true); } }, t)));
    let day = null, grid = null, n = 0; for (const g of L) { const d = dayName(g.at); if (d !== day) { day = d; grid = h('div', { class: 'lx-grid' }); list.append(h('section', { class: 'lx-day' }, h('h2', {}, d), grid)); } grid.append(tile(g, n++)); }
    list.classList.toggle('settle', !!settle);
    list.append(h('div', { class: 'lx-foot' }, sample ? h('button', { type: 'button', class: 'btn', onclick: (e) => sample(e.currentTarget) }, 'Open the sample swing') : null));
  };
  const empty = () => h('div', { class: 'lx-empty' }, swingIcon(), h('b', {}, 'Nothing here yet'), h('div', { class: 'lx-empty-do' }, h('button', { type: 'button', class: 'btn primary', onclick: () => (pick ? pick('swing') : go('home')) }, 'Analyse a swing'), sample ? h('button', { type: 'button', class: 'btn', onclick: (e) => sample(e.currentTarget) }, 'Sample swing') : null));
  const load = async () => { const [c, pads] = await Promise.all([listClips(), listSketches()]); if (gone) return; const drawn = new Set(pads.filter((p) => p.shapes?.length).map((p) => p.id)); all = swingsOf(c); for (const g of all) g.drawn = g.clips.some((k) => drawn.has(k.id)); if (!shown().length) kind = 'all'; paint(false); };
  const show = (g) => { view = openViewer(shown(), g, { pics, from: (id) => list.querySelector(`[data-id="${CSS.escape(id)}"] .lx-media`), go, analyse, onDelete: load, onClose: () => { view = null; } }); };
  load();
  return { els: [topBar(), main], dispose: () => { gone = true; view?.drop(); pics.dispose(); } };
}

/**
 * One swing full screen, its neighbours beside it. from(id): the picture on the page it grew out of (and goes back to), or null.
 * A clip may bring its `blob` when it is not in the library (yet). origin: where self analysis goes back to
 * @returns { close(), drop(): away at once, done }
 */
export function openViewer(swings, first, { pics, from = () => null, go, analyse = null, onDelete = () => {}, onClose = () => {}, own = false, origin = 'library' }) {
  let i = Math.max(0, swings.indexOf(first)), g = null, shut = false, raf = 0, cam = {}, dur = 0; const prev = document.activeElement;
  const back = h('div', { class: 'gv-back' }), rail = h('div', { class: 'gv-rail' }), name = h('b', {}), when = h('span', {}), dots = h('span', { class: 'gv-n num' });
  const b = (label, icon, on, cls = '') => h('button', { type: 'button', class: 'gv-b ' + cls, 'aria-label': label, onclick: on }, icon);
  const cams = h('div', { class: 'seg gv-cams', role: 'group', 'aria-label': 'Camera' }), acts = h('div', { class: 'gv-acts' });
  const FPS = 30, fps = () => cur().clips[camOf(cur())]?.fps || FPS, frames = () => (dur ? Math.max(1, Math.floor(dur * fps())) : 0), at = () => Math.min(Math.max(0, frames() - 1), Math.round((vid()?.currentTime || 0) * fps()));
  const wheel = createWheel({ count: frames, at, to: (f) => seek((f + 0.5) / fps()), start: () => vid()?.pause(), end: () => {}, label: 'Turn to go through the swing' });
  const playB = h('button', { type: 'button', class: 'gv-play', 'aria-label': 'Play', onclick: () => toggle() }), head = h('i', { class: 'gv-bar', 'aria-hidden': 'true' }, h('i'));
  const nums = h('button', { type: 'button', class: 'gv-shot', 'aria-label': 'Everything the launch monitor saw', onclick: () => openShot(shotOf(cur())) }), chrome = h('div', { class: 'gv-low' }, nums, head, h('div', { class: 'gv-row' }, playB, wheel.el), cams, acts), top = h('div', { class: 'gv-top' }, b('Close', svg(X), () => close()), h('div', { class: 'gv-who' }, name, when), dots);
  const el = h('div', { class: 'gv', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Your swing', tabindex: '-1' }, back, h('div', { class: 'gv-stage' }, rail), top, chrome), stage = el.children[1];
  const blobOf = (c) => (c.blob ? Promise.resolve(c.blob) : clipBlob(c.id)); // (one filmed a moment ago is still at hand)
  const cur = () => swings[i], camOf = (q) => Math.min(cam[q.id] || 0, q.clips.length - 1), pages = new Map(), vid = () => pages.get(cur().id)?.v;

  // ---------- the pages: this swing, the one before and the one after
  const run = (v) => v?.ready.then(() => { if (v === vid()) v.play().catch(() => {}); });
  const page = (q) => { let p = pages.get(q.id); if (p) return p; const box = h('div', { class: 'gv-page' }), v = pics.of(q.clips[camOf(q)], 'gv-v', { now: true }); box.append(v); p = { box, v, q }; pages.set(q.id, p); arm(p); return p; };
  const arm = (p) => { p.v.addEventListener('loadedmetadata', () => { if (cur() === p.q) { dur = p.v.duration || 0; wheel.paint(true); } }); p.v.addEventListener('click', (e) => e.preventDefault()); };
  const lay = () => { const near = [i - 1, i, i + 1].filter((k) => swings[k]); for (const [id, p] of pages) if (!near.some((k) => swings[k].id === id)) { p.v.pause(); p.box.remove(); pages.delete(id); } for (const k of near) { const p = page(swings[k]); p.box.style.setProperty('--at', k); p.box.classList.toggle('now', k === i); if (!p.box.isConnected) rail.append(p.box); if (k !== i) p.v.pause(); } };
  const W = () => stage.clientWidth || window.innerWidth, GAP = 18;
  const slide = spring(i, { k: 260, c: 30, onStep: (x) => rail.style.setProperty('--x', x.toFixed(4)) });
  const seek = (t) => { const v = vid(); if (!v) return; const d = v.duration || dur; v.currentTime = Math.max(0, Math.min(d - 0.01, t)); };
  const toggle = () => { const v = vid(); if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); play('tap'); haptic('light'); };
  const say = () => {
    const q = cur(), l = q.lesson, c = q.clips[camOf(q)]; name.textContent = q.name; when.textContent = `${dayName(q.at)}, ${clock(q.at)}`; dots.replaceChildren(q.score != null ? h('b', {}, String(q.score)) : ''); dots.hidden = q.score == null; dur = vid()?.duration || 0; const shot = shotOf(q); nums.hidden = !shot; if (shot) nums.replaceChildren(shotLine(shot, 3));
    cams.hidden = q.clips.length < 2; cams.replaceChildren(...q.clips.map((x, k) => h('button', { type: 'button', 'aria-pressed': String(k === camOf(q)), onclick: () => turn(k) }, VIEW_NAME[x.view] || x.view)));
    acts.replaceChildren(...[
      l && go ? h('button', { type: 'button', class: 'btn primary', onclick: () => leave(() => go('lesson', q.id, 'swing')) }, !c.kept ? 'Open the lesson' : q.kind === 'putt' ? 'Open the stroke' : 'Open the swing') : q.fresh && analyse ? h('button', { type: 'button', class: 'btn primary', onclick: async () => { const bl = await blobOf(c); if (bl) leave(() => analyse(bl, c.view, shotOf(q))); } }, 'Analyse') : null,
      go ? h('button', { type: 'button', class: 'gv-a', onclick: async () => { const bl = await blobOf(c); if (bl) leave(() => go('draw', { clip: { id: c.id, lessonId: c.lessonId, kept: c.kept, view: c.view, name: nameOf(c), blob: bl }, from: origin })); } }, svg(PEN), h('span', {}, 'Self analysis')) : null,
      h('button', { type: 'button', class: 'gv-a', onclick: (e) => send(c, e.currentTarget) }, svg(SHARE), h('span', {}, onPage() ? 'Save' : 'Share')),
      own ? null : h('button', { type: 'button', class: 'gv-a gv-del', onclick: () => ask(q, c) }, svg(BIN), h('span', {}, 'Delete')),
    ].filter(Boolean)); wheel.paint(true);
  };
  /** the other camera, at the same moment of the swing as near as the two videos' lengths tell */
  const turn = (k) => { const q = cur(), p = pages.get(q.id); if (k === camOf(q)) return; cam[q.id] = k; play('tap'); haptic('select'); const u = p.v.duration ? p.v.currentTime / p.v.duration : 0, on = !p.v.paused, v = pics.of(q.clips[k], 'gv-v in', { now: true }); v.addEventListener('loadedmetadata', () => { v.currentTime = u * v.duration; if (on) v.play().catch(() => {}); }, { once: true }); p.v.pause(); p.v.replaceWith(v); p.v = v; arm(p); say(); };
  const send = async (c, btn) => { const bl = await blobOf(c); if (!bl) return; try { if (!(await handOver(bl, `Lowpoint ${cur().name}.${/webm/.test(bl.type) ? 'webm' : 'mp4'}`))) return; btn.classList.add('did'); setTimeout(() => btn.classList.remove('did'), 1400); play('check'); } catch (e) { when.textContent = e.message; haptic('warning'); setTimeout(() => { if (when.textContent === e.message) say(); }, 3600); } };
  // a deleted video cannot be brought back: the row of buttons turns into the question, and the answer is held down
  const ask = (q, c) => { play('soft'); haptic('medium'); const two = q.clips.length > 1; acts.replaceChildren(h('button', { type: 'button', class: 'btn on-dark-btn', onclick: () => { play('tap'); say(); } }, 'Keep it'), holdButton(two ? `Delete ${VIEW_NAME[c.view].toLowerCase()}` : 'Delete the video', async () => { await deleteClip(c.id); const p = pages.get(q.id); p?.box.animate?.([{ transform: 'none', opacity: 1 }, { transform: 'scale(0.6) translateY(40px)', opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' }); setTimeout(() => { if (two) { q.clips.splice(q.clips.indexOf(c), 1); pages.delete(q.id); p.box.remove(); lay(); say(); } else { swings = swings.filter((x) => x !== q); pages.delete(q.id); p?.box.remove(); if (!swings.length) { onDelete(c.id); return close(true); } i = Math.min(i, swings.length - 1); slide.jump(i); lay(); say(); run(vid()); } onDelete(c.id); }, 240); }, { hint: 'Hold it down' })); acts.firstChild.focus({ preventScroll: true }); };
  const goTo = (k, v = 0) => { const n = Math.max(0, Math.min(swings.length - 1, k)); if (n !== i) { vid()?.pause(); wheel.stop(); i = n; notch('ratchet', 0); lay(); say(); run(vid()); } slide.set(i, v); };

  // ---------- the fingers
  const put = (dx, dy, k) => { stage.style.transform = dx || dy || k !== 1 ? `translate(${dx}px, ${dy}px) scale(${k})` : ''; };
  stage.addEventListener('pointerdown', (e) => { if (e.button || g) return; try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ } slide.stop(); g = { id: e.pointerId, x: e.clientX, y: e.clientY, s0: slide.x, way: null, t: performance.now(), lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0, slow: 0 }; g.slow = setTimeout(() => { if (g && !g.way) { g.way = 'slow'; const v = vid(); v.playbackRate = 0.25; v.play().catch(() => {}); el.classList.add('slow'); haptic('medium'); } }, 330); });
  stage.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y, now = performance.now(), dt = Math.max(1, now - g.lt); g.vx = 0.7 * ((e.clientX - g.lx) / dt) + 0.3 * g.vx; g.vy = 0.7 * ((e.clientY - g.ly) / dt) + 0.3 * g.vy; g.lx = e.clientX; g.ly = e.clientY; g.lt = now;
    if (!g.way && Math.hypot(dx, dy) > 9) { clearTimeout(g.slow); g.way = Math.abs(dx) > Math.abs(dy) ? 'side' : 'down'; el.classList.toggle('pulled', g.way === 'down'); }
    if (g.way === 'side') { let x = g.s0 - dx / (W() + GAP); const n = swings.length - 1; if (x < 0) x = rubber(x, 0.6); else if (x > n) x = n + rubber(x - n, 0.6); slide.jump(x); }
    else if (g.way === 'down') { const y = dy > 0 ? dy : rubber(dy, 160), k = 1 - Math.min(0.34, Math.max(0, dy) / 1300); put(dx * (dy > 0 ? 0.9 : 0.2), y, k); back.style.opacity = String(1 - Math.min(0.85, Math.max(0, dy) / 460)); }
  });
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return; const q = g; g = null; clearTimeout(q.slow); el.classList.remove('pulled');
    if (q.way === 'slow') { const v = vid(); v.playbackRate = 1; el.classList.remove('slow'); return; }
    if (!q.way) { slide.set(i); if (e.type === 'pointerup') toggle(); return; }
    if (q.way === 'side') { const per = W() + GAP, v = -q.vx * 1000 / per, x = slide.x, k = Math.abs(v) > 0.7 ? i + Math.sign(v) : Math.round(x); return goTo(Math.max(i - 1, Math.min(i + 1, k)), v); }
    const dy = e.clientY - q.y; if (e.type === 'pointerup' && (dy > 130 || (dy > 24 && q.vy > 0.55))) return close();
    const a = stage.animate([{ transform: stage.style.transform || 'none' }, { transform: 'none' }], { duration: still() ? 0 : 420, easing: 'cubic-bezier(.2,1.3,.4,1)' }); put(0, 0, 1); back.style.opacity = ''; a.finished.catch(() => {});
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up); stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- coming and going: the picture on the page and the picture here are one and the same
  const frame = () => { const v = vid(), r = stage.getBoundingClientRect(), ar = v?.videoWidth ? v.videoWidth / v.videoHeight : 3 / 4, w = Math.min(r.width, r.height * ar), ht = w / ar; return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - ht) / 2, w, h: ht }; };
  const fly = (tileEl, out) => {
    if (still() || !tileEl?.isConnected) return null; const a = tileEl.getBoundingClientRect(); if (!a.width || a.bottom < 0 || a.top > window.innerHeight) return null; const t = frame(), id = cur().clips[camOf(cur())].id, src = pics.still(id), v = vid();
    const ghost = h('div', { class: 'gv-ghost' }), im = h('canvas', {}); try { const k = Math.min(1, 900 / (v.videoHeight || 900)); im.width = Math.max(2, (v.videoWidth || 3) * k); im.height = Math.max(2, (v.videoHeight || 4) * k); im.getContext('2d').drawImage(v, 0, 0, im.width, im.height); } catch { /* the still will do */ }
    ghost.append(src && v.readyState < 2 ? h('img', { src, alt: '' }) : im); const box = (r, rad) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, borderRadius: `${rad}px` }), small = box({ x: a.left, y: a.top, w: a.width, h: a.height }, parseFloat(getComputedStyle(tileEl).borderTopLeftRadius) || 20), bigger = box(t, 22);
    el.append(ghost); tileEl.style.visibility = 'hidden'; const m = ghost.animate(out ? [bigger, small] : [small, bigger], { duration: out ? 340 : 420, easing: out ? 'cubic-bezier(.3,.9,.3,1)' : 'cubic-bezier(.22,1.12,.36,1)', fill: 'both' }); return { m, end: () => { ghost.remove(); tileEl.style.visibility = ''; } };
  };
  const tick = () => { raf = requestAnimationFrame(tick); const v = vid(); if (!v) return; if (!wheel.busy) wheel.paint(); const u = v.duration ? v.currentTime / v.duration : 0; head.firstChild.style.transform = `scaleX(${u.toFixed(4)})`; if (playB.classList.contains('on') === v.paused) { playB.classList.toggle('on', !v.paused); playB.setAttribute('aria-label', v.paused ? 'Play' : 'Pause'); } };
  const onKey = (e) => { if (document.querySelector('.scrim:not(.out)')) return; const k = e.key; if (k === 'Escape') { e.preventDefault(); close(); } else if (k === 'ArrowLeft' && !el.contains(document.activeElement?.closest?.('.sf-wheel, .seg'))) { e.preventDefault(); goTo(i - 1); } else if (k === 'ArrowRight' && !el.contains(document.activeElement?.closest?.('.sf-wheel, .seg'))) { e.preventDefault(); goTo(i + 1); } else if (k === ' ' && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } else if (k === 'Tab') { const f = [...el.querySelectorAll('button, [tabindex="0"]')].filter((x) => x.offsetParent !== null), a = f[0], z = f[f.length - 1]; if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } };
  let tell; const done = new Promise((r) => { tell = r; });
  const drop = () => { if (el.isConnected || !shut) { shut = true; cancelAnimationFrame(raf); wheel.dispose(); slide.stop(); document.removeEventListener('keydown', onKey, true); for (const p of pages.values()) p.v.pause(); el.remove(); document.body.classList.remove('viewing'); onClose(); tell(); } };
  function close(quick) {
    if (shut) return; shut = true; play('drop'); vid()?.pause(); const t = from(cur()?.id); if (t && !quick) { const r = t.getBoundingClientRect(); if (r.bottom < 80 || r.top > window.innerHeight - 100) t.scrollIntoView({ block: 'center' }); }
    const f = quick ? null : fly(t, true); el.classList.add('out'); if (f) stage.style.visibility = 'hidden'; const end = () => { f?.end(); shut = false; drop(); if (prev?.isConnected) prev.focus?.({ preventScroll: true }); }; if (f) f.m.finished.then(end, end); else setTimeout(end, still() ? 0 : 220);
  }
  /** on to another screen from here */
  const leave = (then) => { play('tap'); shut = true; vid()?.pause(); drop(); then(); };

  document.body.append(el); document.body.classList.add('viewing'); document.addEventListener('keydown', onKey, true); rail.style.setProperty('--x', i); lay(); say(); tick();
  const f0 = fly(from(first.id), false); el.classList.add('come'); if (f0) { stage.style.opacity = '0'; const fin = () => { stage.style.opacity = ''; f0.end(); }; f0.m.finished.then(fin, fin); } requestAnimationFrame(() => el.classList.add('on')); el.focus({ preventScroll: true });
  const v0 = vid(), c0 = first.clips[0]; if (c0.recorded) v0.addEventListener('loadedmetadata', () => { v0.currentTime = Math.max(0, (c0.swingAt || 0) - 0.3); }, { once: true }); run(v0);
  return { close, drop, done, el };
}
