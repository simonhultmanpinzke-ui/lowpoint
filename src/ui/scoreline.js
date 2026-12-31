// The swing score on Home, one row: the number, big, what changed, and a small thin line of the last lessons. A finger on the line wakes it: the marker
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
function curve(P) {
  const n = P.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], q = Math.hypot(a, b); if (q > 3) { m[i] = (3 / q) * a * d[i]; m[i + 1] = (3 / q) * b * d[i]; } }
  let out = ''; for (let i = 0; i < n - 1; i++) { const w = (P[i + 1][0] - P[i][0]) / 3; out += `C${num(P[i][0] + w)} ${num(P[i][1] + m[i] * w)} ${num(P[i + 1][0] - w)} ${num(P[i + 1][1] - m[i + 1] * w)} ${num(P[i + 1][0])} ${num(P[i + 1][1])}`; }
  return out;
}

/** @param o { go, pics: clipPics() of the screen, clips: Promise of the clips on this phone } */
export function scoreline({ go, pics, clips }) {
  const all = lessons().filter((l) => l.kind === 'swing' && Number.isFinite(l.score)).slice().reverse(), now = all.filter((l) => l.scoreV >= 2), pts = (now.length >= 2 ? now : all).slice(-9);
  const pro = !!activeSub(), n = pts.length, last = pts[n - 1], line = pro && n >= 2;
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
  if (!pro) el.append(h('button', { type: 'button', class: 'hx-pro', 'aria-label': 'See the line of your scores with Pro', onclick: () => openPlans().then((k) => { if (k) go('home'); }) }, 'See your line'));

  // what the number says: this lesson, and how far it is from the one before
  const say = (i, quick) => {
    const l = pts[i], b = pts[i - 1], d = b ? l.score - b.score : null;
    lab.textContent = i === n - 1 && !el.classList.contains('going') ? 'Swing score' : `${clubName(l.club) || 'Swing'}, ${day(l.at)}`; digits.set(String(l.score), quick);
    delta.className = 'hx-delta' + (d > 0 ? ' up' : d < 0 ? ' down' : ''); delta.replaceChildren(d == null ? (n > 1 ? 'Your first here' : day(l.at)) : h('b', {}, d === 0 ? 'Same as last time' : [h('i', { 'aria-hidden': 'true' }), String(Math.abs(d))]), !d ? '' : `from ${b.score}`);
    read.setAttribute('aria-label', `Swing score ${l.score}, ${day(l.at)}. Open the lesson`); scrub.setAttribute('aria-valuenow', String(i + 1)); scrub.setAttribute('aria-valuetext', `${l.score}, ${day(l.at)}`);
  };
  const put = () => { mark.style.transform = `translate(${num(mx.x)}px, ${num(my.x)}px)`; rule.style.transform = `translateX(${num(mx.x)}px)`; };
  const mx = spring(0, { k: 520, c: 34, onStep: put }), my = spring(0, { k: 520, c: 34, onStep: put }), bx = spring(0, { k: 260, c: 24, onStep: (x) => { bub.style.setProperty('--x', `${num(x)}px`); } });
  const to = (i, jump) => { if (!P[i]) return; const [x, y] = P[i]; if (jump) { mx.jump(x); my.jump(y); } else { mx.set(x); my.set(y); } const w = 66, c = Math.max(12, Math.min(W0 - w - 12, x - w / 2)); if (jump || !el.classList.contains('going')) bx.jump(c); else bx.set(c); bub.style.setProperty('--y', `${num(Math.max(y - 88 - 18, 2 - el.offsetTop))}px`); };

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

  const draw = (anim) => {
    const W = (W0 = el.clientWidth), H = (H0 = el.clientHeight); if (!W || !H) return; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren(); P = [];
    if (!line) return; const left = read.offsetLeft + read.offsetWidth + 26, x1 = W - 28, gap = Math.min(W > 500 ? 34 : 24, (x1 - left) / (n - 1)), x0 = x1 - gap * (n - 1), top = H / 2 - Math.max(11, Math.min(24, H / 2 - 15, (x1 - x0) * 0.24)), foot = H - top; // low and quiet however big the number is, flatter where it is short
    const v = pts.map((l) => l.score); let lo = Math.min(...v), hi = Math.max(...v); const pad = Math.max(0, (12 - (hi - lo)) / 2); lo -= pad; hi += pad;
    P = pts.map((l, i) => [x0 + gap * i, foot - ((l.score - lo) / (hi - lo)) * (foot - top)]);
    const ln = s('path', { class: 'hx-line', d: `M${num(P[0][0])} ${num(P[0][1])}${curve(P)}`, pathLength: 1 }), dots = P.slice(0, -1).map((p) => s('circle', { class: 'hx-dot', cx: num(p[0]), cy: num(p[1]), r: 3 }));
    svg.append(ln, ...dots); scrub.style.left = `${Math.max(left - 12, x0 - 20)}px`; to(cur, true);
    if (anim && !still()) {
      ln.style.strokeDasharray = 1; const a = ln.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, delay: 260, easing: 'cubic-bezier(.45,0,.15,1)', fill: 'backwards' }); a.onfinish = () => { ln.style.strokeDasharray = ''; };
      mark.firstChild.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 480, delay: 1060, easing: 'cubic-bezier(.3,1.8,.5,1)', fill: 'backwards' });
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

