// The swing score on Home: the number, and beside it the line of the last lessons. A finger on the line goes back through them: the marker
// jumps from lesson to lesson with a tick, the digits roll to that day's score and the swing itself stands over the line. The number opens the
// lesson it shows. Without Pro there is no line yet, before the first lesson the drawing the app is named after.
import { h, s } from './dom.js';
import { dateLang } from './units.js';
import { play, haptic } from './sound.js';
import { spring, notch, rolling, still } from './feel.js';
import { clubName } from './reveal.js';
import { openPlans } from './paywall.js';
import { lowPointArt } from './drawings.js';

import { lessons, activeSub } from '../store/wallet.js';

const day = (iso) => new Date(iso).toLocaleDateString(dateLang(), { day: 'numeric', month: 'short' });
const num = (v) => v.toFixed(1);

/** A curve through the points that never swings past them (monotone cubic) */
export function curve(P) {
  const n = P.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], q = Math.hypot(a, b); if (q > 3) { m[i] = (3 / q) * a * d[i]; m[i + 1] = (3 / q) * b * d[i]; } }
  let out = ''; for (let i = 0; i < n - 1; i++) { const w = (P[i + 1][0] - P[i][0]) / 3; out += `C${num(P[i][0] + w)} ${num(P[i][1] + m[i] * w)} ${num(P[i + 1][0] - w)} ${num(P[i + 1][1] - m[i + 1] * w)} ${num(P[i + 1][0])} ${num(P[i + 1][1])}`; }
  return out;
}

/** @param o { go, pics: clipPics() of the screen, clips: Promise of the clips on this phone, small: the number alone } */
export function scoreline({ go, pics, clips, small = false }) {
  const all = lessons().filter((l) => l.kind === 'swing' && Number.isFinite(l.score)).slice().reverse(), now = all.filter((l) => l.scoreV >= 2), pts = (now.length >= 2 ? now : all).slice(-9);
  const pro = !!activeSub(), n = pts.length, last = pts[n - 1], line = pro && n >= 2 && !small;
  const svg = s('svg', { class: 'hx-plot', 'aria-hidden': 'true' }), el = h('section', { class: 'hx-score' + (last ? '' : ' none'), 'aria-label': 'Swing score' }, svg);
  let ro = null, W0 = 0, H0 = 0, drawn = false, tl = null, P = [], cur = n - 1, back = 0, first = true;

  if (!last) {
    const say = h('p', { class: 'hx-first-say' }, 'Film your', h('br'), 'first swing'); el.append(say);
    return { el, start(anim = true) { ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; if (!W || (W === W0 && H === H0)) return; W0 = W; H0 = H; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren(); tl?.kill(); const a = el.getBoundingClientRect(), b = say.getBoundingClientRect(); tl = lowPointArt(svg, W, H, { x: b.right - a.left + 10, y: b.bottom - a.top + 8 }, anim && !drawn && !still()); drawn = true; }); ro.observe(el); }, dispose() { ro?.disconnect(); tl?.kill(); } };
  }

  const digits = rolling(still() ? String(last.score) : '0'.repeat(String(last.score).length), { cls: 'hx-num' }), lab = h('span', { class: 'hx-lab' }), delta = h('span', { class: 'hx-delta' });
  const read = h('button', { type: 'button', class: 'hx-read', onclick: () => { play('tap'); go('lesson', pts[cur].id); } }, lab, digits.el, delta);
  const rule = h('i', { class: 'hx-rule', 'aria-hidden': 'true' }), mark = h('i', { class: 'hx-mark', 'aria-hidden': 'true' }, h('i')), pic = h('span', { class: 'hx-pic-in' }), bub = h('button', { type: 'button', class: 'hx-pic', tabindex: '-1', 'aria-hidden': 'true', onclick: () => { play('tap'); go('lesson', pts[cur].id); } }, pic);
  const scrub = h('div', { class: 'hx-scrub', role: 'slider', tabindex: '0', 'aria-label': 'Your last swings', 'aria-valuemin': 1, 'aria-valuemax': n });
  el.append(read); if (line) el.append(rule, mark, scrub, bub);
  if (!pro && !small) el.append(h('button', { type: 'button', class: 'hx-pro', onclick: () => openPlans().then((k) => { if (k) go('home'); }) }, 'See your line with Pro'));

  // what the number says: this lesson, and how far it is from the one before
  const say = (i, quick) => {
    const l = pts[i], b = pts[i - 1], d = b ? l.score - b.score : null;
    lab.textContent = i === n - 1 && !el.classList.contains('going') ? 'Swing score' : `${clubName(l.club) || 'Swing'}, ${day(l.at)}`; digits.set(String(l.score), quick);
    delta.className = 'hx-delta' + (d > 0 ? ' up' : d < 0 ? ' down' : ''); delta.replaceChildren(d == null ? (n > 1 ? 'Your first here' : day(l.at)) : h('b', {}, d === 0 ? 'Same' : [h('i', { 'aria-hidden': 'true' }), String(Math.abs(d))]), !d ? '' : `from ${b.score}`);
    read.setAttribute('aria-label', `Swing score ${l.score}, ${day(l.at)}. Open the lesson`); scrub.setAttribute('aria-valuenow', String(i + 1)); scrub.setAttribute('aria-valuetext', `${l.score}, ${day(l.at)}`);
  };
  const put = () => { mark.style.transform = `translate(${num(mx.x)}px, ${num(my.x)}px)`; rule.style.transform = `translateX(${num(mx.x)}px)`; };
  const mx = spring(0, { k: 520, c: 34, onStep: put }), my = spring(0, { k: 520, c: 34, onStep: put }), bx = spring(0, { k: 260, c: 24, onStep: (x) => { bub.style.setProperty('--x', `${num(x)}px`); } });
  const to = (i, jump) => { if (!P[i]) return; const [x, y] = P[i]; if (jump) { mx.jump(x); my.jump(y); } else { mx.set(x); my.set(y); } const w = 84, c = Math.max(12, Math.min(W0 - w - 12, x - w / 2)); if (jump || !el.classList.contains('going')) bx.jump(c); else bx.set(c); const top = y - 112 - 26; bub.style.setProperty('--y', `${num(top < -84 ? y + 26 : top)}px`); };

  // the swing over the line: loaded the first time a finger comes near
  let mine = null; const seen = new Map();
  const show = async (i) => {
    mine ||= clips; const list = await mine, c = list.filter((k) => k.lessonId === pts[i].id).sort((a) => (a.view === 'fo' ? -1 : 1))[0]; if (cur !== i || !el.classList.contains('going')) return;
    let v = c && seen.get(c.id); if (c && !v) { v = pics.of(c, 'hx-pic-v'); seen.set(c.id, v); }
    bub.classList.toggle('empty', !v); for (const o of pic.children) if (o !== v) o.pause?.(); if (v) { pic.replaceChildren(v); v.play().catch(() => {}); }
  };
  const pick = (i, loud = true) => { if (i === cur && el.classList.contains('going')) return; cur = i; el.classList.add('going'); say(i); to(i); show(i); if (loud) notch('ratchet', 30); };
  const home = (ms = 0) => { clearTimeout(back); back = setTimeout(() => { el.classList.remove('going'); cur = n - 1; for (const v of seen.values()) v.pause(); say(cur); to(cur); }, ms); };
  let g = null; const near = (e) => { const x = e.clientX - el.getBoundingClientRect().left; let b = 0; P.forEach((p, i) => { if (Math.abs(p[0] - x) < Math.abs(P[b][0] - x)) b = i; }); return b; };
  scrub.addEventListener('pointerdown', (e) => { if (e.button || !P.length) return; clearTimeout(back); g = e.pointerId; try { scrub.setPointerCapture(g); } catch { /* ignore */ } haptic('light'); pick(near(e)); });
  scrub.addEventListener('pointermove', (e) => { if (e.pointerId === g) { const i = near(e); if (i !== cur) pick(i); } else if (e.pointerType === 'mouse' && g === null && P.length) { clearTimeout(back); const i = near(e); if (i !== cur || !el.classList.contains('going')) pick(i, false); } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) scrub.addEventListener(ev, (e) => { if (g !== null && e.pointerId !== g) return; const had = g !== null; g = null; if (had || e.type === 'pointerleave') home(had && e.type === 'pointerup' ? 2600 : 500); });
  bub.addEventListener('pointerenter', () => clearTimeout(back)); bub.addEventListener('pointerleave', () => home(500));
  scrub.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); clearTimeout(back); pick(Math.max(0, Math.min(n - 1, cur + d))); } else if (e.key === 'Enter') go('lesson', pts[cur].id); });
  scrub.addEventListener('blur', () => home(200));

  // 0.92: the number is drawn that much narrower than the font can go (.hx-num in home.css)
  const draw = (anim) => {
    const W = (W0 = el.clientWidth), H = (H0 = el.clientHeight); if (!W || !H) return; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren(); P = [];
    const wide = Math.max(...pts.map((l) => String(l.score).length)), numW = ((digits.el.offsetWidth * 0.92) / String(last.score).length) * wide, left = 20 + Math.max(numW, 96), x1 = W - 34, gap = n > 1 ? Math.min(W > 500 ? 112 : 74, (x1 - left - 34) / (n - 1)) : 0, x0 = x1 - gap * (n - 1), top = 46, foot = H - 26;
    if (!line) { if (pro || small || n < 1) return; const y0 = foot - 12, y1 = top + 14; svg.append(s('path', { class: 'hx-ghost', d: `M${num(left + 24)} ${y0}C${num(left + (x1 - left) * 0.45)} ${y0 - 4} ${num(left + (x1 - left) * 0.6)} ${num((y0 + y1) / 2)} ${x1} ${y1}` }), s('circle', { class: 'hx-ghost-end', cx: x1, cy: y1, r: 6 })); return; }
    const v = pts.map((l) => l.score); let lo = Math.min(...v), hi = Math.max(...v); const pad = Math.max(1, (14 - (hi - lo)) / 2); lo -= pad; hi += pad;
    P = pts.map((l, i) => [x0 + gap * i, foot - ((l.score - lo) / (hi - lo)) * (foot - top)]);
    const id = 'hx' + Math.random().toString(36).slice(2, 7), d = `M${num(P[0][0] - 90)} ${num(P[0][1])}L${num(P[0][0])} ${num(P[0][1])}${curve(P)}`, end = `L${num(P[n - 1][0])} ${H}L${num(P[0][0] - 90)} ${H}Z`;
    const st = (o, c, a) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': a });
    svg.append(s('defs', {}, s('linearGradient', { id: id + 'f', x1: 0, x2: 0, y1: 0, y2: 1 }, st(0, 'var(--accent)', 0.26), st(1, 'var(--accent)', 0)), s('linearGradient', { id: id + 'm', gradientUnits: 'userSpaceOnUse', x1: Math.max(left - 6, x0 - 90), x2: x0 - 4, y1: 0, y2: 0 }, st(0, '#000', 1), st(1, '#fff', 1)), s('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: -20, width: W, height: H + 40 }, s('rect', { x: 0, y: -20, width: W, height: H + 40, fill: `url(#${id}m)` }))));
    const area = s('path', { class: 'hx-area', d: d + end, fill: `url(#${id}f)` }), ln = s('path', { class: 'hx-line', d, pathLength: 1 }), dots = P.slice(0, -1).map((p) => s('circle', { class: 'hx-dot', cx: num(p[0]), cy: num(p[1]), r: 4 }));
    svg.append(s('g', { mask: `url(#${id})` }, area, ln), ...dots); scrub.style.left = `${Math.max(left + 4, x0 - 30)}px`; to(cur, true);
    if (anim && !still()) {
      ln.style.strokeDasharray = 1; const a = ln.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1000, delay: 220, easing: 'cubic-bezier(.45,0,.15,1)', fill: 'backwards' }); a.onfinish = () => { ln.style.strokeDasharray = ''; };
      area.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 760, fill: 'backwards' }); dots.forEach((c, i) => c.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 420, delay: 320 + (i / n) * 760, easing: 'cubic-bezier(.3,1.7,.5,1)', fill: 'backwards' })); mark.firstChild.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 560, delay: 1120, easing: 'cubic-bezier(.3,1.8,.5,1)', fill: 'backwards' });
    }
  };
  say(cur, true); if (!still()) digits.set('0'.repeat(String(last.score).length), true);
  return {
    el,
    start(anim = true) {
      if (!anim) digits.set(String(last.score), true);
      ro = new ResizeObserver(() => { if (el.clientWidth === W0 && el.clientHeight === H0) return; draw(anim && !drawn); drawn = true; if (first) { first = false; if (anim) setTimeout(() => { if (!el.classList.contains('going')) digits.set(String(last.score)); }, 260); } }); ro.observe(el);
    },
    dispose() { ro?.disconnect(); clearTimeout(back); mx.stop(); my.stop(); bx.stop(); },
  };
}

