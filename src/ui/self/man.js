// The little golfer on the tiles that say what is drawn on a picture: the figure in grey, and what the tile stands for in colour.
import { s } from '../dom.js';
export const fig = (...k) => s('svg', { viewBox: '0 0 44 44', 'aria-hidden': 'true' }, ...k), P_ = (d, more = {}) => s('path', { d, ...more });
export const man = (o = 0.4) => s('g', { opacity: o }, s('circle', { cx: 23.500, cy: 9.500, r: 3.600 }), P_('M22 14.500l-4.500 11M21 16l5.500 8M17.500 25.500l5 6.500-1 8M17.500 25.500l-2.500 7.500-1.500 7'));
export const dots = () => s('g', { class: 'dots' }, [[22, 14.500], [17.500, 25.500], [22.500, 32], [21.500, 40], [15, 33], [26.500, 24]].map(([cx, cy]) => s('circle', { cx, cy, r: 2.200 })));
