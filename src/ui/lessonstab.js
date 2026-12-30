// The Lessons tab: the level, every lesson with the picture of its swing, the score over time to run a finger along, and the badges as coins that spin.
import { h, s, svgFrom } from './dom.js';
import { play, haptic } from './sound.js';
import { notch, still, rolling, spring } from './feel.js';
import { lock } from './sheet.js';
import { openPlans } from './paywall.js';
import { badgeCoin } from './badges.js';
import { clubName } from './reveal.js';
import { clipPics, alive } from './clippics.js';
import { lowPointFoot } from './drawings.js';
import { fmtDate, VIEW_ORDER } from './home.js';
import { listClips } from '../store/library.js';
import { lessons, activeSub, W } from '../store/wallet.js';
import { levelFor, BADGES, LEVELS } from '../store/rewards.js';
import { LESSON_TIERS } from '../store/catalog.js';

/** The level: seven steps, the one you are on filling up. A press unfolds them all. */
function levelCard() {
  const L = levelFor(), xp = rolling('0'.repeat(String(L.xp).length), { cls: 'lz-xp' }), fill = h('i', {}), steps = h('span', { class: 'lz-steps', role: 'img', 'aria-label': `Level ${L.i + 1} of ${LEVELS.length}, ${Math.round(L.progress * 100)}% of the way through it` }, LEVELS.map((_, i) => h('span', { class: i < L.i ? 'past' : i === L.i ? 'now' : '', style: { '--i': i } }, i === L.i ? fill : null)));
  const all = h('div', { class: 'lz-all' }, h('ol', {}, LEVELS.map(([n, at], i) => h('li', { class: i < L.i ? 'past' : i === L.i ? 'now' : '', style: { '--i': i } }, h('span', {}, n), h('span', { class: 'num' }, `${at} XP`))))), box = h('div', { class: 'lz-fold', inert: true }, all);
  const el = h('section', { class: 'lz-lvl' }, h('button', { type: 'button', class: 'lz-lvl-b', 'aria-expanded': 'false', onclick: (e) => { const on = el.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(on)); box.inert = !on; play(on ? 'open' : 'drop'); haptic('light'); } },
    h('span', { class: 'lz-lvl-t' }, h('b', {}, L.name), h('span', { class: 'lz-lvl-x' }, xp.el, ' XP')), steps, h('span', { class: 'lz-lvl-f' }, h('span', {}, L.next ? `${L.next.at - L.xp} XP to ${L.next.name}` : 'The top. Nothing above it.'), h('i', { class: 'lz-chev', 'aria-hidden': 'true' }))), box);
  return { el, run() { requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.transform = `scaleX(${Math.max(0.06, L.progress)})`; xp.set(String(L.xp)); })); } };
}

/** The scores as one line over W pixels, and what a finger needs to go along it */
function drawScores(ls, best, W) {
  const H = 220, x0 = 14, x1 = W - 16, y0 = 40, y1 = H - 34, ys = ls.map((l) => l.score), n = ls.length, lo0 = Math.min(...ys), hi0 = Math.max(...ys), pad = Math.max(2, (16 - (hi0 - lo0)) / 2), lo = lo0 - pad, hi = hi0 + pad;
  const P = ls.map((l, i) => [x0 + (i * (x1 - x0)) / (n - 1), y1 - ((l.score - lo) / (hi - lo)) * (y1 - y0)]), gap = (x1 - x0) / (n - 1), d = 'M' + P.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L'), top = ls.indexOf(best);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' }, s('defs', {}, s('linearGradient', { id: 'lz-fill', x1: 0, x2: 0, y1: 0, y2: 1 }, s('stop', { offset: 0, 'stop-color': 'var(--accent)', 'stop-opacity': 0.24 }), s('stop', { offset: 1, 'stop-color': 'var(--accent)', 'stop-opacity': 0 }))),
    s('line', { class: 'lz-best', x1: 0, x2: W, y1: P[top][1], y2: P[top][1] }), s('path', { fill: 'url(#lz-fill)', d: `${d}L${x1} ${y1 + 18}L${x0} ${y1 + 18}Z` }), s('path', { class: 'lz-line', d }), gap >= 12 ? P.map((p) => s('circle', { class: 'lz-dot', cx: p[0], cy: p[1], r: 4 })) : null);
  const a = fmtDate(ls[0].at), z = fmtDate(ls[n - 1].at); svg.append(s('text', { x: x0 - 8, y: H - 4 }, a)); if (z !== a) svg.append(s('text', { x: x1 + 8, y: H - 4, 'text-anchor': 'end' }, z));
  return { svg, P };
}
function scoreChart(ls, go) {
  const best = ls.reduce((m, l) => (l.score >= m.score ? l : m)), n = ls.length, box = h('div', { class: 'lz-plot' }), num = rolling(String(ls[n - 1].score), { cls: 'lz-now' }), say = h('span', { class: 'lz-say' });
  const mark = h('i', { class: 'lz-mark', 'aria-hidden': 'true' }, h('i')), rule = h('i', { class: 'lz-rule', 'aria-hidden': 'true' }), pad = h('div', { class: 'lz-pad', role: 'slider', tabindex: '0', 'aria-label': 'Your scores, one lesson at a time', 'aria-valuemin': 1, 'aria-valuemax': n });
  let P = [], cur = n - 1, g = null, t0 = 0, far = 0, x0 = 0, was = 0, back = 0; const put = () => { mark.style.transform = `translate(${mx.x.toFixed(1)}px, ${my.x.toFixed(1)}px)`; rule.style.transform = `translateX(${mx.x.toFixed(1)}px)`; }, mx = spring(0, { k: 520, c: 34, onStep: put }), my = spring(0, { k: 520, c: 34, onStep: put });
  const show = (i, jump) => { cur = i; const l = ls[i]; num.set(String(l.score)); say.textContent = i === n - 1 && g === null ? `best ${best.score}, ${fmtDate(best.at)}` : `${clubName(l.club) || 'swing'}, ${fmtDate(l.at)}`; pad.setAttribute('aria-valuenow', String(i + 1)); pad.setAttribute('aria-valuetext', `${l.score}, ${fmtDate(l.at)}`); if (P[i]) { if (jump) { mx.jump(P[i][0]); my.jump(P[i][1]); } else { mx.set(P[i][0]); my.set(P[i][1]); } } };
  const near = (e) => { const x = e.clientX - box.getBoundingClientRect().left; let b = 0; P.forEach((p, i) => { if (Math.abs(p[0] - x) < Math.abs(P[b][0] - x)) b = i; }); return b; };
  pad.addEventListener('pointerdown', (e) => { if (e.button) return; clearTimeout(back); g = e.pointerId; t0 = performance.now(); x0 = e.clientX; far = 0; try { pad.setPointerCapture(g); } catch { /* ignore */ } box.classList.add('on'); haptic('light'); show(near(e)); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId !== g) return; far = Math.max(far, Math.abs(e.clientX - x0)); const i = near(e); if (i !== cur) { show(i); notch('ratchet', 30); } });
  for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, (e) => { if (e.pointerId !== g) return; g = null; box.classList.remove('on'); if (ev === 'pointerup' && far < 6 && performance.now() - t0 < 320) { play('tap'); go('lesson', ls[cur].id); return; } back = setTimeout(() => show(n - 1), 1600); });
  pad.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); show(Math.max(0, Math.min(n - 1, cur + d))); notch('ratchet', 0); } else if (e.key === 'Enter') go('lesson', ls[cur].id); });
  new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (!w || w === was) return; const d = drawScores(ls, best, w); P = d.P; box.querySelector('svg')?.remove(); box.prepend(d.svg); show(cur, true); if (!was && !still()) { const l = d.svg.querySelector('.lz-line'); l.setAttribute('pathLength', 1); l.style.strokeDasharray = 1; l.style.strokeDashoffset = 1; new IntersectionObserver((q, o) => { if (!q[0].isIntersecting) return; o.disconnect(); l.style.strokeDashoffset = ''; l.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1100, easing: 'cubic-bezier(.45,0,.15,1)' }).onfinish = () => { l.style.strokeDasharray = ''; }; }, { threshold: 0.4 }).observe(box); } was = w; }).observe(box);
  box.append(rule, mark, pad); show(n - 1, true); return [h('p', { class: 'lz-read' }, num.el, say), box];
}

/** A badge: earned, it is a coin that spins when it is flicked or tapped; not yet, it shakes its head. */
function coin(id, b, got) {
  const face = h('span', { class: 'lz-coin-f' }, badgeCoin(id)), rear = h('span', { class: 'lz-coin-b', 'aria-hidden': 'true' }, badgeCoin(id), h('b', {}, 'L', h('em', {}, 'p'))), disc = h('span', { class: 'lz-coin' }, face, got ? rear : null);
  let a = 0, v = 0, raf = 0, last = 0, half = 0, g = null; const put = () => { disc.style.transform = `rotateY(${a.toFixed(1)}deg)`; const k = Math.floor((a + 90) / 180); if (k !== half) { half = k; notch('ratchet', 40); } };
  const go = (now) => { const dt = Math.min(0.04, (now - last) / 1000); last = now; const rest = Math.round(a / 360) * 360; if (Math.abs(v) < 260) { v += (-60 * (a - rest) - 9 * v) * dt; } else v *= Math.exp(-dt * 1.5); a += v * dt; if (Math.abs(v) < 4 && Math.abs(a - rest) < 0.8) { a = 0; half = 0; disc.style.transform = ''; raf = 0; return; } put(); raf = requestAnimationFrame(go); };
  const spin = (speed) => { v = speed; if (!raf) { last = performance.now(); raf = requestAnimationFrame(go); } };
  const el = h('button', { type: 'button', class: 'lz-badge' + (got ? ' got' : ''), 'aria-label': `${b.name}: ${got ? 'earned ' + fmtDate(got) : b.how}` }, disc, h('b', {}, b.name), h('span', {}, got ? fmtDate(got) : b.how));
  if (!got) { el.addEventListener('click', () => { play('soft'); haptic('light'); disc.classList.remove('no'); void disc.offsetWidth; disc.classList.add('no'); }); return el; }
  el.addEventListener('pointerdown', (e) => { if (still()) return; g = { id: e.pointerId, x: e.clientX, a, lx: e.clientX, lt: performance.now(), v: 0, far: 0 }; });
  el.addEventListener('pointermove', (e) => { if (!g || e.pointerId !== g.id) return; const now = performance.now(); g.far = Math.max(g.far, Math.abs(e.clientX - g.x)); if (g.far < 6) return; cancelAnimationFrame(raf); raf = 0; g.v = 0.7 * ((e.clientX - g.lx) / Math.max(1, now - g.lt)) + 0.3 * g.v; g.lx = e.clientX; g.lt = now; a = g.a + (e.clientX - g.x) * 2; put(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, () => { const q = g; g = null; if (q && q.far >= 6) spin(Math.max(-2600, Math.min(2600, q.v * 2000))); });
  el.addEventListener('click', () => { play('snap'); haptic('light'); if (!still() && !raf) spin(1150); }); return el;
}

export function lessonsScreen({ topBar, go, pick }) {
  const all = lessons(), pics = clipPics(), lvl = levelCard(), pro = !!activeSub(); let gone = false;
  // up or down on the lesson of the same kind before it, where both were scored the same way
  const step = (l) => { const was = all.slice(all.indexOf(l) + 1).find((x) => x.kind === l.kind && (x.scoreV || 1) === (l.scoreV || 1)), d = was ? l.score - was.score : 0; return d ? h('span', { class: 'hx-delta ' + (d > 0 ? 'up' : 'down'), 'aria-label': `${d > 0 ? 'up' : 'down'} ${Math.abs(d)}` }, h('b', {}, h('i', { 'aria-hidden': 'true' }), String(Math.abs(d)))) : null; };
  const slots = new Map(), row = (l, i) => {
    const pic = h('span', { class: 'lz-pic' }, h('i', { 'aria-hidden': 'true' }, l.kind === 'swing' ? String(l.club || '').toUpperCase() || 'S' : 'P')); slots.set(l.id, pic);
    const b = h('button', { type: 'button', class: 'lz-row', style: { '--i': Math.min(i, 8) }, onclick: () => { play('tap'); haptic('light'); go('lesson', l.id); } }, pic,
      h('span', { class: 'lz-main' }, h('b', {}, l.fixes?.[0]?.title || 'No major faults'), h('span', {}, `${l.kind === 'swing' ? clubName(l.club) || 'Swing' : 'Putting'}, ${fmtDate(l.at)}`), l.tier === 'indepth' ? null : h('span', { class: 'tier-chip ' + l.tier }, LESSON_TIERS[l.tier].name)), h('span', { class: 'lz-score' }, h('b', { class: 'num' }, String(l.score)), step(l)));
    return b;
  };
  const rows = h('div', { class: 'lz-rows' }), SHOW = 5, first = all.length > SHOW + 1 ? all.slice(0, SHOW) : all; rows.append(...first.map(row));
  if (first.length < all.length) { const more = h('button', { type: 'button', class: 'btn lz-more', onclick: () => { play('open'); const rest = all.slice(first.length).map(row); more.replaceWith(...rest); fill(); rest[0].focus({ preventScroll: true }); } }, `Show all ${all.length} lessons`); rows.append(more); }
  if (!all.length) rows.append(h('div', { class: 'lib-empty' }, h('b', { class: 'lib-empty-hd' }, 'No lessons yet'), h('p', {}, 'Every swing or stroke you analyse is saved here, with its score and its fixes.'), h('button', { class: 'btn primary', onclick: () => (pick ? pick('swing') : go('home')) }, 'Analyse a swing'), lowPointFoot()));
  const clips = listClips().catch(() => []), fill = async () => { const list = await clips; if (gone) return; for (const [id, slot] of slots) { if (slot.dataset.on) continue; const c = list.filter((x) => x.lessonId === id).sort((a, b) => VIEW_ORDER.indexOf(a.view) - VIEW_ORDER.indexOf(b.view))[0]; if (!c) continue; slot.dataset.on = 1; const v = pics.of(c, 'lz-v'); slot.replaceChildren(v); alive(slot.parentElement, v); } };

  // scores from the old way of scoring (stricter, every value against the 7-iron range) are not mixed in with today's once there are enough of today's
  const swings = all.filter((l) => l.kind === 'swing').slice().reverse(), now = swings.filter((l) => l.scoreV >= 2), line = now.length >= 2 ? now : swings, mixed = line.some((l) => !(l.scoreV >= 2)) && line.some((l) => l.scoreV >= 2);
  const chart = h('section', { class: 'lz-sec' }, h('h2', {}, 'Score over time'));
  if (pro && line.length >= 2) { chart.append(...scoreChart(line, go)); if (mixed) chart.append(h('p', { class: 'note' }, 'Earlier lessons were scored the old, stricter way, so the jump after them is the new scoring, not your swing.')); }
  else if (pro) chart.append(h('p', { class: 'muted' }, 'Your trend appears after your second swing lesson.'));
  else {
    // the line to come, dashed because it is not drawn from their swings; only its end is theirs: the last score
    const last = swings[swings.length - 1]?.score, ghost = svgFrom(`<svg class="lk-line" viewBox="0 0 320 104" aria-hidden="true"><path class="l" d="M0 88C34 84 48 60 82 66s50 14 84-10 44-6 70-14 34-16 52-18"/><circle cx="288" cy="24" r="6"/>${last ? `<text x="288" y="50" text-anchor="middle">${last}</text>` : ''}</svg>`);
    chart.append(h('div', { class: 'locked lk-chart' }, ghost, h('p', {}, lock(), 'Your score from swing to swing, and your fixes side by side, come with Pro.'), h('button', { class: 'btn primary', onclick: () => openPlans({ focus: 'pro' }).then((k) => { if (k) go('progress'); }) }, 'See Pro')));
  }
  const list = Object.entries(BADGES), n = list.filter(([id]) => W().badges[id]).length;
  const badges = h('section', { class: 'lz-sec' }, h('h2', {}, 'Badges', h('span', { class: 'num' }, `${n} of ${list.length}`)), h('div', { class: 'lz-badges' }, list.map(([id, b]) => coin(id, b, W().badges[id]))));
  const main = h('main', { class: 'page lz' }, h('h1', {}, 'Your lessons'), h('div', { class: 'lz-cols' }, lvl.el, rows, h('div', { class: 'lz-rest' }, all.length ? chart : null, badges)));
  lvl.run(); fill();
  return { els: [topBar(), main], dispose: () => { gone = true; pics.dispose(); } };
}
