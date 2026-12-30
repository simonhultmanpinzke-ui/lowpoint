import { units, shown, say } from './units.js';
// Small DOM helpers. All text goes in as text nodes; nothing from data is parsed as HTML.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    // custom properties (--x) only take through setProperty; Object.assign drops them silently
    else if (k === 'style' && typeof v === 'object') for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, String(val)); else el.style[p] = val; }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : k === 'aria-label' || k === 'title' ? say(String(v)) : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : say(String(c)));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, k === 'aria-label' ? say(String(v)) : v);
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(say(String(c))));
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (el) => { el.replaceChildren(); return el; };

/** Static SVG markup authored in this file (never data). */
export function svgFrom(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export const ICON = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.8v10.4c0 .6.6.9 1.1.6l8.2-5.2a.7.7 0 0 0 0-1.2L5.1 2.2c-.5-.3-1.1 0-1.1.6z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="1" fill="currentColor"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="1" fill="currentColor"/></svg>',
  expand: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9.2 6.8M2.5 13.5l4.3-4.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  layers: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 14 5.2 8 8.4 2 5.2zM2 8.2l6 3.2 6-3.2M2 11.2l6 3.2 6-3.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  cam: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.2h5.6A1.4 1.4 0 0 1 10 5.6v4.8a1.4 1.4 0 0 1-1.4 1.4H3a1.4 1.4 0 0 1-1.4-1.4V5.6A1.4 1.4 0 0 1 3 4.2zM10 7.2l4.2-2.4v6.4L10 8.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  cube: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 13.6 4.8v6.4L8 14.4 2.4 11.2V4.8zM2.4 4.8 8 8l5.6-3.2M8 8v6.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  prev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 3 5.5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5.5 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  good: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.5" fill="currentColor"/><path d="m3.4 6.2 1.7 1.6 3.4-3.5" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .8 11.4 10.6H.6z" fill="currentColor"/><path d="M6 4.3v2.9" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><circle cx="6" cy="8.9" r=".8" fill="#fff"/></svg>',
  bad: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x=".5" y=".5" width="11" height="11" rx="2.5" fill="currentColor"/><path d="m4 4 4 4m0-4-4 4" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>',
};
export const icon = (name) => svgFrom(ICON[name]);

export const LOGO = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 16.5C8 12 11 10 19.5 7.5" fill="none" stroke="var(--lead)" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/></svg>`;

// Where the camera stands, seen from above: the golfer, the ball, the line to the target, and what the camera sees.
const golferTop = (y) => `<path d="M43 ${y + 3} 58 ${y + 19} 60 ${y + 19} 77 ${y + 3}" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><rect x="39" y="${y - 7}" width="42" height="15" rx="7.5" fill="var(--ink)"/><circle cx="60" cy="${y}" r="7.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.5"/>`;
const line = (y) => `<path d="M74 ${y}h44" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="3 4" fill="none"/><path d="m115 ${y - 5} 6 5-6 5" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const ballAt = (x, y) => `<circle cx="${x}" cy="${y}" r="4" fill="#FFF" stroke="var(--ink)" stroke-width="1.6"/>`;
const cam = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-10" y="-7" width="15" height="14" rx="3.5" fill="var(--ink)"/><path d="M6.5 -3.5 12 -7V7L6.5 3.5z" fill="var(--ink)"/></g>`;
const wide = (d) => `<path d="${d}" fill="var(--sulfur)"/>`;
const camSvg = (label, body) => `<svg viewBox="0 0 126 112" role="img" aria-label="${label}">${body}</svg>`;
export const CAM_DIAGRAM = {
  fo: camSvg('Face on: camera in front of you, level with your chest, square to the target line', `${wide('M60 92 18 14a6 6 0 0 1 5-9h74a6 6 0 0 1 5 9z')}<path d="M60 47v13" stroke="var(--ink)" stroke-width="2"/>${golferTop(28)}${line(64)}${ballAt(60, 64)}${cam(60, 98, -90)}`),
  dtl: camSvg('Down the line: camera behind you on your hand line, pointing at the target', `${wide('M22 58 96 14a6 6 0 0 1 9 5v78a6 6 0 0 1-9 5z')}<path d="M60 58v13" stroke="var(--ink)" stroke-width="2"/>${golferTop(39)}${line(75)}${ballAt(60, 75)}${cam(13, 58, 0)}`),
  oh: camSvg('Overhead: camera straight above the putter and ball, looking down', `<rect x="24" y="46" width="80" height="54" rx="8" fill="var(--sulfur)"/><path d="M24 58v-4a8 8 0 0 1 8-8h4M92 46h4a8 8 0 0 1 8 8v4M104 88v4a8 8 0 0 1-8 8h-4M36 100h-4a8 8 0 0 1-8-8v-4" fill="none" stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round"/><path d="M59 42v28" stroke="var(--ink)" stroke-width="2"/>${golferTop(24)}<rect x="55" y="66" width="6" height="18" rx="2" fill="var(--ink)"/>${line(75)}${ballAt(68, 75)}`),
};

export const ART = {
  swing: `<svg viewBox="0 0 160 92" aria-hidden="true"><path d="M6 86H154" stroke="var(--hair-strong)"/><path d="M40 80C52 30 96 6 130 18" fill="none" stroke="var(--hand)" stroke-width="2" stroke-linecap="round" opacity=".9"/><path d="M28 86 120 30" stroke="var(--plane)" stroke-width="10" opacity=".14" stroke-linecap="round"/><g stroke-linecap="round" stroke-width="3"><path d="M78 40 70 62 74 86" stroke="var(--lead)"/><path d="M84 40 88 62 86 86" stroke="var(--trail)"/><path d="M81 26 81 46" stroke="var(--ink)"/><path d="M78 30 104 18 124 10" stroke="var(--lead)"/></g><circle cx="81" cy="20" r="5" fill="var(--ink)"/><path d="M124 10 140 40" stroke="var(--ink-2)" stroke-width="1.5"/><circle cx="46" cy="84" r="2.5" fill="var(--ink)"/></svg>`,
  putt: `<svg viewBox="0 0 160 92" aria-hidden="true"><path d="M6 86H154" stroke="var(--hair-strong)"/><path d="M30 86C60 80 100 80 130 86" fill="none" stroke="var(--hand)" stroke-width="2" opacity=".9"/><g stroke-linecap="round" stroke-width="3"><path d="M76 26 64 54" stroke="var(--ink)"/><path d="M70 30 66 50 74 62" stroke="var(--lead)"/><path d="M82 34 80 52 76 62" stroke="var(--trail)"/><path d="M64 54 60 86M66 54 70 86" stroke="var(--ink-2)"/></g><circle cx="80" cy="20" r="5" fill="var(--ink)"/><path d="M75 62 80 84" stroke="var(--ink-2)" stroke-width="1.5"/><rect x="76" y="83" width="10" height="3" rx="1" fill="var(--ink)"/><circle cx="92" cy="84" r="2.5" fill="var(--ink)"/><path d="M58 40 96 24" stroke="var(--plane)" stroke-width="1.5" stroke-dasharray="3 3"/></svg>`,
};

export function fmtVal(v, unit) {
  if (v == null || !Number.isFinite(v)) return '—';
  if (unit === 'in') { v = shown(v); unit = units(); }
  const a = Math.abs(v);
  const d = unit === 's' ? 2 : unit === '×' || unit === ': 1' || unit === '× shoulders' ? 2 : a >= 100 ? 0 : 1;
  let t = v.toFixed(d);
  if (/^-0(\.0+)?$/.test(t)) t = t.slice(1);
  t = t.replace('-', '−'); // a real minus, the same width as the digits in every face
  if (unit === '°') return t + '°';
  if (unit === ': 1') return t + ' : 1';
  if (unit === '%') return t + '%';
  if (unit === '×' || unit === '× shoulders') return t + '×';
  return t + (unit ? ' ' + unit : '');
}

/** A range with its unit said once: "−1.8 to 0.8 in", "15 to 37°". A trailing .0 on both ends goes. */
export function fmtRange(lo, hi, unit) {
  const b = fmtVal(hi, unit), m = b.match(/^(−?[\d.]+)(.*)$/), a = fmtVal(lo, unit).match(/^(−?[\d.]+)(.*)$/);
  if (!m || !a) return `${fmtVal(lo, unit)} to ${b}`;
  const round = (x) => !/\.[1-9]/.test(x), whole = round(m[1]) && round(a[1]), n = (x) => (whole ? x.replace(/\.0$/, '') : x);
  return `${n(a[1])} to ${n(m[1])}${m[2]}`;
}
