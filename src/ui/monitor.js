// The launch monitor on the screen: connecting one, how it is doing, and what a shot looks like. The talking is done in src/monitors.
import { h, s } from './dom.js';
import { openSheet } from './sheet.js';
import { popMenu } from './menu.js';
import { rows, goRow } from './rows.js';
import { play, haptic } from './sound.js';
import { still } from './feel.js';
import { units } from './units.js';
import { figures } from '../monitors/shot.js';
import { flightOf } from '../monitors/flight.js';
import { BRANDS, LIVE, brandOf } from '../monitors/session.js';
import { monitor, monitorName, canConnect } from '../store/monitor.js';

/** the app's settings (app.js): clubs [[id, name]], club(), setClub(v), left() */
let host = { clubs: [], club: () => '7i', setClub() {}, left: () => false };
export const monitorHost = (o) => { host = o; };
const hold = () => { const m = monitor(); m.setClub(host.club(), host.left()); return m; };
/** the one used last is looked for again: when the camera opens, and on this sheet */
export const resumeMonitor = () => hold().resume();
export const live = () => LIVE.includes(monitor().state.step);
export const clockOf = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const figs = (shot) => figures(shot, { metres: units() === 'cm' });

const SHORT = { r10: 'R10', square: 'Omni', mevo: 'Mevo+', nova: 'Nova', pretend: 'made-up one' };
const NOW = { looking: 'Looking for it', opening: 'Connecting', starting: 'Getting it ready', ready: 'Ready, hit a ball', ball: 'Put a ball down', still: 'Let the ball lie still', reading: 'Reading the shot', working: 'Working it out', again: 'Lost it, connecting again', several: 'More than one is on here' };
const TROUBLE = { hot: 'Too hot, give it some shade', noise: 'Disturbed, is another radar close?', level: 'It leans, stand it level' };
const SORRY = {
  denied: ['Bluetooth isn’t allowed', 'Open the iPhone’s Settings, Lowpoint, and switch Bluetooth on.'], off: ['Bluetooth is off', 'Switch it on in the iPhone’s Settings, then try again.'],
  app: ['Only in the iPhone app', 'A page in a browser has no way to a launch monitor. Here you can try a made-up one.'], model: ['Another FlightScope model', 'Lowpoint reads the Mevo+. This one speaks another language.'],
  silent: ['It doesn’t answer', 'Lowpoint found it, but it isn’t talking. Switch it off and on, and close its own app.'], lost: ['The connection is gone', 'Is it still on, and close to the phone?'],
};
const sorry = (st) => SORRY[st.why] || [`No ${SHORT[st.brand] || 'launch monitor'} found`, brandOf(st.brand)?.by === 'Wi-Fi' ? 'Is it on, and is the iPhone on its Wi-Fi?' : 'Is it on, and is its own app closed?'];
/** How it is doing, in a few words */
export const nowWords = (st = monitor().state) => (st.step === 'trouble' ? TROUBLE[st.why] || TROUBLE.noise : st.step === 'failed' ? sorry(st)[0] : NOW[st.step] || '');
/** What a row says on its right */
export const rowWords = () => { const st = monitor().state; return st.step === 'none' ? (monitorName() ? 'Not connected' : 'Connect') : live() ? SHORT[st.brand] : st.step === 'failed' ? 'Not connected' : 'Connecting'; };

// ------------------------------------------------------------------------------------------------ a shot
const F = 420, EYE = [9, 6.5], SKY = 112, see = ([x, y, z]) => [180 + F * y / (x + EYE[0]), SKY - F * (z - EYE[1]) / (x + EYE[0])]; // the eye stands behind the ball and a little over it, as on television
const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
const ring = (d) => line(Array.from({ length: 25 }, (_, i) => { const a = (i / 12 - 1) * 1.05; return see([d * Math.cos(a), d * Math.sin(a), 0]); }));
/** The line of the ball as a ribbon: wide where it is near, a thread where it is far */
const ribbon = (P, X, w) => { const L = [], M = []; P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1, r = Math.min(w, 0.9 + w * 14 / (X[i][0] + 9)) / 2; L.push([p[0] - dy / q * r, p[1] + dx / q * r]); M.push([p[0] + dy / q * r, p[1] - dx / q * r]); }); return line([...L, ...M.reverse()]) + 'z'; };
/** The ball's flight seen from behind it, or null when it can't be told */
function tracer(shot, fresh) {
  const f = flightOf(shot); if (!f || f.carry < 8) return null; const m = units() === 'cm' ? 1 : 0.9144, P = f.path.map(see), [ex, ey] = P[P.length - 1], top = Math.min(...P.map((p) => p[1])), up = Math.min(0, top - 26), marks = [25, 50, 100, 150, 200, 250, 300];
  const id = `mo-${Math.random().toString(36).slice(2, 8)}`;
  return s('svg', { class: 'mo-air' + (fresh && !still() ? ' fresh' : ''), viewBox: `0 ${up.toFixed(0)} 360 ${(236 - up).toFixed(0)}`, preserveAspectRatio: 'xMidYMax meet', 'aria-hidden': 'true' },
    s('path', { class: 'mo-land', d: `M-400 ${SKY}H760V640H-400z` }), ...marks.map((d) => s('path', { class: 'mo-yard', d: ring(d * m) })), ...[50, 100].map((d) => { const [x, y] = see([d * m * 0.97, d * m * 0.24, 0]); return s('text', { class: 'mo-yd', x: x.toFixed(1), y: (y - 4).toFixed(1) }, String(d)); }),
    s('path', { class: 'mo-aim', d: line([see([4, 0, 0]), see([400, 0, 0])]) }),
    s('mask', { id }, s('path', { class: 'mo-reveal', d: line(P), pathLength: 1 })), s('g', { mask: `url(#${id})` }, s('path', { class: 'mo-glow', d: line(P) }), s('path', { class: 'mo-line', d: ribbon(P, f.path, 9) })), s('circle', { class: 'mo-end', cx: ex.toFixed(1), cy: ey.toFixed(1), r: 4 }));
}
const cell = (f, cls = '') => h('div', { class: 'mo-f ' + cls }, h('span', {}, f.name), h('b', { class: 'num' }, f.guess ? h('i', { 'aria-label': 'about' }, '~') : null, ...(f.unit === '°' ? [`${f.v.split(' ')[0]}°`, f.v.split(' ')[1] ? h('small', {}, f.v.split(' ')[1]) : null] : [f.v, f.unit ? h('small', {}, f.unit) : null])));
/** A whole shot: its flight, the two numbers everyone asks for, and the rest */
export function shotCard(shot, { fresh = false } = {}) {
  const all = figs(shot), big = ['carry', 'ballSpeed'].map((k) => all.find((f) => f.k === k)).filter(Boolean), rest = all.filter((f) => !big.includes(f)), air = tracer(shot, fresh), guess = all.some((f) => f.guess);
  return h('div', { class: 'mo-shot' + (air ? '' : ' flat') }, big.length ? h('div', { class: 'mo-top' }, air, h('div', { class: 'mo-big' }, big.map((f) => cell(f)))) : h('p', { class: 'mo-dry' }, 'A swing without a ball.'), rest.length ? h('div', { class: 'mo-grid' }, rest.map((f) => cell(f))) : null, guess ? h('p', { class: 'note' }, '~ worked out, not measured') : null);
}
/** The few numbers that fit on a line, over a video. No shot yet: the places they will come to */
const NONE = ['Ball speed', 'Carry', 'Spin'].map((name) => ({ name, v: '–' }));
export const shotLine = (shot, n = 3, cls = '') => { const all = shot ? figs(shot) : [], want = shot ? ['ballSpeed', 'carry', 'spin', 'clubSpeed', 'launch'].map((k) => all.find((f) => f.k === k)).filter(Boolean).slice(0, n) : NONE; return h('div', { class: 'mo-lineup ' + cls }, want.map((f) => cell(f))); };
/** One shot on a sheet of its own */
export function openShot(shot) { play('open'); const sh = openSheet({ title: 'Your shot', label: 'Your shot' }); sh.el.classList.add('mo-sheet'); sh.body.append(shotCard(shot, { fresh: true }), madeUp(shot) || ''); return sh; }
const madeUp = (shot) => (shot.pretend ? h('p', { class: 'note' }, 'From the made-up launch monitor.') : null);
export const shotWords = (shot) => figs(shot).filter((f) => ['ballSpeed', 'carry'].includes(f.k) || (!(shot.ballSpeed > 0) && f.k === 'clubSpeed')).map((f) => `${f.v} ${f.unit}`).join(', ');

// ------------------------------------------------------------------------------------------------ connecting
const radar = () => s('svg', { class: 'mo-radar', viewBox: '0 0 200 112', 'aria-hidden': 'true' }, ...[34, 58, 82].map((r) => s('path', { d: `M${100 - r} 104A${r} ${r} 0 0 1 ${100 + r} 104` })), s('circle', { cx: 100, cy: 104, r: 7 }));
/** The launch monitor sheet. @returns the sheet */
export function openMonitor() {
  const m = hold(), st = m.state, sh = openSheet({ title: 'Launch monitor', onClose: () => off() }); sh.el.classList.add('mo-sheet'); play('open'); let was = null, seen = null, dot = null;
  const btn = (t, act, cls = 'btn large') => h('button', { type: 'button', class: cls, onclick: () => { play('tap'); haptic('select'); act(); } }, t);
  const start = (id) => { m.connect(id); };

  const PAGES = {
    none: () => [h('p', { class: 'note' }, 'Every ball you hit puts its numbers beside the swing.'), rows(BRANDS.map((b) => goRow(b.name, () => start(b.id), { value: b.by }))),
      h('p', { class: 'note' }, 'TrackMan, Foresight, Full Swing and Rapsodo only work with apps they approve. You can type their numbers in after you choose a video.'), btn('Try it without one', () => start('pretend'), 'linkish mo-try')],
    look: () => { const B = brandOf(st.brand); return [radar(), h('p', { class: 'mo-now', role: 'status' }, nowWords()), B.how.length ? h('ol', { class: 'mo-how' }, B.how.map((t) => h('li', {}, t))) : null, btn('Stop', () => m.disconnect())]; },
    several: () => [h('p', { class: 'mo-now', role: 'status' }, nowWords()), h('p', { class: 'note' }, 'Which one is yours? The nearest is first. Not sure? Switch yours off and see which one goes.'), rows(st.several.map((d, i) => goRow(d.name, () => m.pick(d.id), { value: i ? 'Further away' : 'Nearest' }))), btn('Stop', () => m.disconnect())],
    failed: () => { const [a, b] = sorry(st), here = st.why !== 'app' && st.why !== 'model'; return [h('p', { class: 'mo-now', role: 'status' }, a), h('p', { class: 'note' }, b), here ? btn('Try again', () => start(st.brand), 'btn primary large') : btn('Try a made-up one', () => start('pretend'), 'btn primary large'), btn('Choose another', () => m.disconnect())]; },
    live: () => {
      const B = brandOf(st.brand), club = h('span', {}); dot = h('span', { role: 'status' }); const say = () => { club.textContent = host.clubs.find(([v]) => v === host.club())?.[1] || ''; }; say(); const [last, ...more] = st.shots;
      return [h('div', { class: 'mo-is' }, h('i', { class: 'mo-dot', 'aria-hidden': 'true' }), h('span', {}, h('b', {}, B.name), dot), host.clubs.length ? h('button', { type: 'button', class: 'mo-club', 'aria-label': 'The club in your hands', onclick: (e) => popMenu(e.currentTarget, host.clubs.map(([v, t]) => ({ label: t, on: v === host.club(), act: () => { host.setClub(v); m.setClub(v, host.left()); say(); } })), { label: 'Club' }) }, club) : null),
        last ? shotCard(last, { fresh: last !== seen }) : h('div', { class: 'mo-wait' }, radar(), h('p', {}, 'Your first shot lands here.')), B.pretend ? btn('Hit a ball', () => m.swing(), 'btn primary large') : null,
        more.length ? h('div', { class: 'mo-more' }, h('h3', {}, 'Before that'), rows(more.slice(0, 8).map((q) => h('div', { class: 'rw' }, h('span', { class: 'rw-n' }, h('b', { class: 'num' }, shotWords(q))), h('span', { class: 'rw-v' }, clockOf(q.at)))))) : null, btn('Disconnect', () => m.disconnect())];
    },
  };
  const pageOf = () => (st.step === 'none' || st.step === 'failed' || st.step === 'several' ? st.step : st.step === 'looking' || st.step === 'opening' || st.step === 'starting' ? 'look' : 'live');
  const paint = () => {
    const p = pageOf(), key = `${p}|${st.brand}|${p === 'live' ? st.shots[0]?.at : p === 'failed' ? st.why : p === 'several' ? st.several.map((d) => d.id) : p === 'look' ? st.step : ''}`;
    if (key !== was) { const first = was === null; was = key; dot = null; sh.body.replaceChildren(...PAGES[p]().filter(Boolean)); sh.body.dataset.p = p; if (p === 'live') { if (!first && st.shots[0] && st.shots[0] !== seen) { play('check'); haptic('success'); } seen = st.shots[0] || null; } }
    if (dot) { const w = nowWords() + (st.battery != null && st.battery < 20 ? `, ${st.battery}% battery` : ''); if (dot.textContent !== w) dot.textContent = w; } sh.body.classList.toggle('mo-off', st.step === 'again' || st.step === 'trouble');
  };
  const off = m.on(paint); if (st.step === 'failed' && st.why === 'app') m.disconnect(); if (canConnect() && st.step === 'none') m.resume(); paint(); return sh;
}
/** The row that opens it, saying how it stands */
export function monitorRow({ sub = null } = {}) {
  const row = goRow('Launch monitor', () => { openMonitor(); }, { value: rowWords(), sub }), val = row.querySelector('.rw-v'), off = monitor().on(() => { if (!row.isConnected) return off(); val.textContent = rowWords(); }); return row;
}
