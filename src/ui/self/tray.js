// The tools, standing in the bag along the bottom edge: a tap lifts one out in its own ink, another tap drops it back. All of them are always in sight.
import { createDial } from '../dial.js';
import { h, s } from '../dom.js';
import { play, haptic } from '../sound.js';

export const INKS = [['Orange', '#FF6A35'], ['Gold', '#FFD23F'], ['Green', '#3DDC84'], ['Sky', '#4CC9F0'], ['Violet', '#9D99FF'], ['White', '#F8F4EA']];
export const WIDTHS = [['Thin', 2.2], ['Medium', 3.6], ['Thick', 6]];
const L = '#F2EDE3', D = '#1D1C19', SH = '#CFC8B8'; // limestone, dark, its shaded side
const p = (d, fill, more = {}) => s('path', { d, fill, ...more }), rod = (y, w = 5) => [s('rect', { x: 22 - w / 2, y, width: w, height: 74 - y, fill: L }), s('rect', { x: 22 + w / 2 - 1.6, y, width: 1.6, height: 74 - y, fill: SH })];
const C = 'var(--c)';
/** id, name, the ink it starts with, what to do with it, its drawing (44 wide, the head at the top) */
export const TOOLS = [
  ['line', 'Line', '#FFD23F', 'Drag from one end to the other', () => [s('rect', { x: 18.6, y: 3, width: 6.8, height: 71, rx: 3.4, fill: C }), s('rect', { x: 18.6, y: 3, width: 6.8, height: 9, rx: 3.4, fill: L }), s('rect', { x: 18.6, y: 20, width: 6.8, height: 3, fill: D }), s('rect', { x: 18.6, y: 26, width: 6.8, height: 3, fill: D }), s('rect', { x: 23.6, y: 9, width: 1.8, height: 65, fill: 'rgba(0,0,0,0.16)' })]],
  ['arrow', 'Arrow', '#FF6A35', 'Drag from the tail to the point', () => [...rod(18), p('M22 2.6 34 23.4a1.2 1.2 0 0 1-1.6 1.6L22 20l-10.4 5A1.2 1.2 0 0 1 10 23.4z', C), p('M22 2.6V20l10.4 5a1.2 1.2 0 0 0 1.6-1.6z', 'rgba(0,0,0,0.14)')]],
  ['angle', 'Angle', '#FFD23F', 'Drag the first side, then turn the second', () => [p('M20.4 8.6 8 70h5.4L23.6 12z', L), p('M23.6 8.6 36 70h-5.4L20.4 12z', SH), p('M13.9 36.4a19 19 0 0 0 16.2 0', 'none', { stroke: C, 'stroke-width': 3.4, 'stroke-linecap': 'round' }), s('circle', { cx: 22, cy: 9, r: 6, fill: C }), s('circle', { cx: 22, cy: 9, r: 1.9, fill: D })]],
  ['circle', 'Circle', '#4CC9F0', 'Drag out from the middle', () => [...rod(29), s('circle', { cx: 22, cy: 17, r: 11.4, fill: 'none', stroke: C, 'stroke-width': 5.2 }), p('M22 5.6a11.4 11.4 0 0 1 0 22.8', 'none', { stroke: 'rgba(0,0,0,0.14)', 'stroke-width': 5.2 })]],
  ['rect', 'Box', '#9D99FF', 'Drag from corner to corner', () => [...rod(29), s('rect', { x: 10.6, y: 5.6, width: 22.8, height: 22.8, rx: 3.4, fill: 'none', stroke: C, 'stroke-width': 5.2 })]],
  ['pen', 'Pen', '#3DDC84', 'Draw freely. Rest at the end for a clean shape', () => [s('rect', { x: 14.6, y: 23, width: 14.8, height: 51, fill: L }), s('rect', { x: 25.4, y: 23, width: 4, height: 51, fill: SH }), p('M14.6 23.4 20.6 6.8h2.8l6 16.6z', L), p('M23.4 6.8 29.4 23.4h-4L22 6.8z', SH), p('M18.9 11.6 22 2.4l3.1 9.2z', C), s('rect', { x: 14.6, y: 29, width: 14.8, height: 6, fill: C })]],
  ['text', 'Text', '#F8F4EA', 'Tap where the words go', () => [...rod(27), s('rect', { x: 5.4, y: 5, width: 33.2, height: 23.4, rx: 6, fill: C }), s('text', { x: 22, y: 22.4, 'text-anchor': 'middle', fill: D, 'font-family': 'Fraunces, Georgia, serif', 'font-style': 'italic', 'font-weight': 600, 'font-size': 17 }, 'Aa')]],
  ['timer', 'Timer', '#FF6A35', 'Tap where it goes. It starts at this frame', () => [...rod(31), s('rect', { x: 18.6, y: 1, width: 6.8, height: 6.4, rx: 2, fill: C }), s('circle', { cx: 22, cy: 19, r: 13, fill: C }), s('circle', { cx: 22, cy: 19, r: 9.2, fill: L }), s('g', { class: 'sf-hand' }, p('M22 19V12.4', 'none', { stroke: D, 'stroke-width': 2.2, 'stroke-linecap': 'round' })), s('circle', { cx: 22, cy: 19, r: 1.6, fill: D })]],
];
export const hintOf = (id) => TOOLS.find((t) => t[0] === id)?.[3] || '';

/** @param onPick(id | null) @returns { el, set(id), ink(id, colour) } */
export function createTray({ onPick }) {
  let now = null;
  const tools = TOOLS.map(([id, name, c, hint, art]) => {
    const b = h('button', { type: 'button', class: 'sf-tool', 'data-tool': id, style: { '--c': c }, 'aria-label': `${name}: ${hint}`, 'aria-pressed': 'false', onclick: () => { const next = now === id ? null : id; play(next ? 'pick' : 'drop'); haptic(next ? 'light' : 'select'); set(next); onPick(next); } },
      h('span', { class: 'sf-art' }, s('svg', { viewBox: '0 0 44 74', 'aria-hidden': 'true' }, art())), h('span', { class: 'sf-name' }, name)); return b;
  });
  const el = h('div', { class: 'sf-tray', role: 'toolbar', 'aria-label': 'Drawing tools' }, tools);
  function set(id) { now = id; for (const b of tools) b.setAttribute('aria-pressed', String(b.dataset.tool === id)); el.classList.toggle('held', !!id); }
  return { el, set, ink: (id, c) => tools.find((b) => b.dataset.tool === id)?.style.setProperty('--c', c) };
}

/**
 * The ink bar over the picture's lower edge: colour, weight and "only here", for the tool in hand or the drawing that is picked; a picked drawing
 * can be doubled or rubbed out too. o: { onInk(c), onWidth(w), onHere(on), onCopy(), onDelete() }
 */
export function createInkBar(o) {
  const dots = INKS.map(([name, c]) => h('button', { type: 'button', class: 'sf-ink', style: { '--c': c }, 'aria-label': name, onclick: () => { haptic('select'); play('tap'); o.onInk(c); } }));
  const wIc = h('i'), w = h('button', { type: 'button', class: 'sf-ib sf-w', 'aria-label': 'Line weight', onclick: () => { haptic('select'); play('tap'); o.onWidth(); } }, wIc);
  const ic = (d, cls) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: cls }, s('path', { d }));
  const here = h('button', { type: 'button', class: 'sf-ib sf-here', onclick: () => { haptic('select'); play('snap'); o.onHere(); } }, ic('M12 21s6.5-5.6 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.4 6.5 11 6.5 11zM12 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z'));
  const copy = h('button', { type: 'button', class: 'sf-ib', 'aria-label': 'Copy this drawing', onclick: () => { haptic('light'); play('pick'); o.onCopy(); } }, ic('M9 9h10v10H9zM15 9V5H5v10h4'));
  const del = h('button', { type: 'button', class: 'sf-ib sf-del', 'aria-label': 'Delete this drawing', onclick: () => { haptic('light'); play('erase'); o.onDelete(); } }, ic('M5 7h14M9.5 7V4.5h5V7M7 7l.9 12.5h8.2L17 7M10.3 10.5v5.6M13.7 10.5v5.6'));
  const el = h('div', { class: 'sf-inkbar', role: 'group', 'aria-label': 'Ink' }, h('div', { class: 'sf-inks' }, dots), h('i', { class: 'sf-rule' }), w, here, copy, del);
  return {
    el,
    /** st: { colour, width, here, picked: a drawing is picked } or null to put it away */
    set(st) {
      el.classList.toggle('on', !!st); el.inert = !st; if (!st) return; el.classList.toggle('picked', st.picked); el.style.setProperty('--c', st.colour); wIc.style.height = `${st.width}px`;
      dots.forEach((b, i) => b.setAttribute('aria-pressed', String(INKS[i][1] === st.colour))); here.setAttribute('aria-pressed', String(!!st.here)); here.setAttribute('aria-label', st.here ? 'Only around this moment. Tap to show it all the time' : 'Shows all the time. Tap to show it only around this moment'); copy.hidden = del.hidden = !st.picked;
    },
  };
}

const MOST = 12, SOFT = 0.5;
/** Putting a crooked picture straight: a ruler to turn, with a catch at 0. o { onTurn(degrees), onDone() } */
export function createLevel(o) {
  const items = Array.from({ length: (2 * MOST) / SOFT + 1 }, (_, i) => { const v = i * SOFT - MOST; return { v, big: v % 5 === 0, long: `${Math.abs(v)} degrees ${v < 0 ? 'to the left' : v ? 'to the right' : ''}`.trim() }; });
  const show = (v) => { read.textContent = v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}°` : '0°'; read.disabled = !v; };
  const read = h('button', { type: 'button', class: 'sf-lv-n num', 'aria-label': 'Back to how it was filmed', onclick: () => { play('snap'); haptic('light'); dial.set(0); show(0); o.onTurn(0); } });
  const dial = createDial({ items, value: 0, w: 13, cls: 'tape', label: 'Straighten the picture', onPick: (v) => { show(v); if (!v) { play('snap'); haptic('medium'); } o.onTurn(v); } });
  const done = h('button', { type: 'button', class: 'sf-lv-ok', 'aria-label': 'Done', onclick: () => { play('check'); haptic('medium'); o.onDone(); } }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M5 12.5l4.600 4.500L19 7' })));
  const el = h('div', { class: 'sf-level', role: 'group', 'aria-label': 'Straighten the picture' }, read, dial.el, done); el.inert = true;
  return { el, set(v) { const on = v != null; el.classList.toggle('on', on); el.inert = !on; if (on) { show(v); dial.set(v); } } };
}
