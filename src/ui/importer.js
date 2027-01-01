// Choosing the video of a swing or a putt: a tile for every camera with what it should see, and the video itself in it once it is chosen. The club is
// a dial, the rest stands in three rows that are right for most golfers most of the time.
import { h, s } from './dom.js';
import { openSheet, lock, reduced } from './sheet.js';
import { popMenu } from './menu.js';
import { play, haptic } from './sound.js';
import { drawnTick, still } from './feel.js';
import { createDial, heightDial } from './dial.js';
import { camView } from './camview.js';
import { openPlans } from './paywall.js';
import { isPro } from '../store/wallet.js';
import { VIEW_NAMES } from '../engine/analysis.js';
import { rows } from './rows.js';
import { monitorRow, shotWords, clockOf } from './monitor.js';
import { monitor } from '../store/monitor.js';
import { launchOf } from '../monitors/shot.js';

const WHERE = { fo: 'In front of you, hip high', dtl: 'Behind your hands, hip high', oh: 'Straight above the ball' };
const SPEEDS = [['auto', 'Found by itself'], ['slow240', '240 fps slow motion'], ['slow120', '120 fps slow motion'], ['real', 'Normal speed']];
const LAUNCH = {
  swing: [['clubSpeed', 'Club speed', 'mph'], ['ballSpeed', 'Ball speed', 'mph'], ['clubPath', 'Club path', '°, + in to out'], ['faceAngle', 'Face angle', '°, + open'], ['attackAngle', 'Attack angle', '°'], ['dynamicLoft', 'Dynamic loft', '°'], ['launch', 'Launch angle', '°'], ['spin', 'Spin rate', 'rpm'], ['spinAxis', 'Spin axis', '°, + right'], ['carry', 'Carry', 'yd'], ['impactHeight', 'Impact height', 'mm'], ['impactOffset', 'Impact offset', 'mm, + toe']],
  putt: [['faceImpact', 'Face at impact', '°, + open'], ['pathImpact', 'Path at impact', '°, + in to out'], ['faceAim', 'Face aim at address', '°'], ['riseAngle', 'Attack angle', '°'], ['dynamicLoft', 'Dynamic loft', '°'], ['skid', 'Skid distance', 'in'], ['ballSpeed', 'Ball speed', 'mph']],
};
const ic = (d, cls = '') => s('svg', { viewBox: '0 0 24 24', class: `im-i ${cls}`, 'aria-hidden': 'true' }, s('path', { d }));
const PLUS = 'M12 5v14M5 12h14', CROSS = 'M6 6l12 12M18 6L6 18', CHEV = 'M9 5l7 7-7 7', SWAP = 'M7 8h12l-3.6-3.6M17 16H5l3.6 3.6';

/** @param o { state, views, clubs, start(), sample(el), topBar, save(), back(), again(): open this screen anew } @returns { els, dispose } */
export function importScreen({ state, views, clubs, start, sample, topBar, save, back, again }) {
  const kind = state.kind, swing = kind === 'swing', urls = new Map(), cams = [], err = h('p', { class: 'error im-err', role: 'alert' });
  const go = h('button', { type: 'button', class: 'btn primary large im-go', onclick: () => { if (go.disabled) return; if (!isPro()) delete state.files.oh; save(); start(err, seen()); } }, swing ? 'Analyse' : 'Continue');
  const tiles = {}, grid = h('div', { class: 'im-tiles n' + views.length }), swap = h('button', { type: 'button', class: 'im-swap', 'aria-label': 'These two are the other way round', onclick: () => turn() }, ic(SWAP));
  const both = h('button', { type: 'button', class: 'im-both', role: 'switch', onclick: () => { state.sameMoment = !state.sameMoment; play('tap'); haptic('select'); upd(); } }, h('span', {}, h('b', {}, `The same ${swing ? 'swing' : 'stroke'}`), h('small', {}, 'Filmed by both at the same time')), h('i', { class: 'im-sw', 'aria-hidden': 'true' }));
  /** the first video as it stands in its tile right now: the next screen grows out of it */
  const seen = () => { const v = views.find((q) => state.files[q]), box = tiles[v]?.box, vid = box?.querySelector('video.on'); if (!vid?.videoWidth) return null; const k = Math.min(1, 960 / Math.max(vid.videoWidth, vid.videoHeight)), pic = document.createElement('canvas'); pic.width = Math.round(vid.videoWidth * k); pic.height = Math.round(vid.videoHeight * k); try { pic.getContext('2d').drawImage(vid, 0, 0, pic.width, pic.height); } catch { return null; } return { rect: box.getBoundingClientRect(), pic }; };
  const n = () => views.filter((v) => state.files[v]).length;
  const upd = () => { const c = n(); go.disabled = !c; go.textContent = !c ? 'Choose a video first' : swing ? 'Analyse' : 'Continue'; go.classList.toggle('ready', !!c); bothBox.classList.toggle('open', c > 1); both.inert = c < 2; both.setAttribute('aria-checked', String(!!state.sameMoment)); swap.hidden = !(state.files.fo && state.files.dtl); };

  const tile = (v, i) => {
    if (v === 'oh' && !isPro()) { const cam = camView(v, { putt: true, left: () => state.hand === 'left' }); cams.push(cam); return h('button', { type: 'button', class: 'im-t locked', onclick: async () => { play('tap'); if (await openPlans({ reason: 'The putting lab and launch-monitor data come with Pro.' })) again(); } }, cam.el, h('span', { class: 'im-plus' }, lock()), h('span', { class: 'im-w' }, h('b', {}, VIEW_NAMES[v]), h('small', {}, 'Face and path, with Pro'))); }
    const input = h('input', { type: 'file', accept: 'video/*,.mov,.mp4,.m4v', class: 'sr', id: 'file-' + v }), cam = camView(v, { putt: !swing, left: () => state.hand === 'left', delay: 0 }); cams.push(cam);
    const small = h('small', {}, WHERE[v]), words = h('span', { class: 'im-w' }, h('b', {}, VIEW_NAMES[v]), small), plus = h('span', { class: 'im-plus' }, ic(PLUS)), x = h('button', { type: 'button', class: 'im-x', 'aria-label': `Take the ${VIEW_NAMES[v].toLowerCase()} video out`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); play('soft'); take(null); } }, ic(CROSS));
    const box = h('label', { class: 'im-t', for: 'file-' + v }, cam.el, words, plus, x, input); let vid = null;
    const show = (fresh) => {
      const f = state.files[v]; vid?.remove(); vid = null; if (urls.has(v)) { URL.revokeObjectURL(urls.get(v)); urls.delete(v); } box.classList.toggle('has', !!f); x.hidden = !f; small.textContent = WHERE[v]; box.classList.remove('bad'); if (f) cam.stop(); else cam.start(); if (!f) return;
      const url = URL.createObjectURL(f); urls.set(v, url); vid = h('video', { muted: true, playsinline: true, loop: true, preload: 'auto' }); vid.muted = true; small.textContent = 'Opening the video';
      // ready only once the clip opens; one that cannot be opened says so here, not on the next page
      vid.addEventListener('loadeddata', () => { if (state.files[v] !== f) return; vid.classList.add('on'); const d = vid.duration; small.textContent = Number.isFinite(d) ? `${d < 10 ? d.toFixed(1) : Math.round(d)} seconds${f.lidar ? ', with LiDAR' : ''}` : 'Ready'; if (!still()) vid.play().catch(() => {}); if (fresh) { const t = h('span', { class: 'im-ok', 'aria-hidden': 'true' }, drawnTick()); box.append(t); setTimeout(() => t.remove(), 1300); play('check'); haptic('success'); } }, { once: true });
      vid.addEventListener('error', () => { if (state.files[v] !== f) return; delete state.files[v]; play('soft'); show(); box.classList.add('bad'); small.textContent = 'This video can’t be opened. Try another one.'; upd(); }, { once: true });
      box.prepend(vid); vid.src = url;
    };
    const take = (f, fresh = true) => { err.textContent = ''; if (f) state.files[v] = f; else { delete state.files[v]; input.value = ''; } show(fresh && !!f); upd(); };
    input.addEventListener('change', () => { if (input.files[0]) take(input.files[0]); });
    box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('over'); }); box.addEventListener('dragleave', () => box.classList.remove('over'));
    // a dropped file skips the picker's filter: only a video is taken
    box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('over'); const f = e.dataTransfer.files[0]; if (!f) return; if (!/^video\//.test(f.type) && !/\.(mov|mp4|m4v|webm)$/i.test(f.name)) { err.textContent = `${f.name} is not a video.`; play('soft'); return; } take(f); });
    tiles[v] = { box, show }; show(); if (!reduced()) box.style.setProperty('--i', String(i)); return box;
  };
  // the two the other way round: they change places in front of the golfer
  const turn = () => {
    const a = tiles.fo.box.getBoundingClientRect(), b = tiles.dtl.box.getBoundingClientRect(); [state.files.fo, state.files.dtl] = [state.files.dtl, state.files.fo]; tiles.fo.show(); tiles.dtl.show(); upd(); play('open'); haptic('medium');
    if (still()) return; const o = { duration: 560, easing: 'cubic-bezier(.3,1.3,.4,1)' }; tiles.fo.box.animate([{ transform: `translate(${b.left - a.left}px, ${b.top - a.top}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], o); tiles.dtl.box.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], o); swap.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(180deg)' }], o);
  };
  const bothBox = h('div', { class: 'im-fold' }, h('div', {}, both));

  // the settings: a row says what is set and opens what sets it
  const row = (name, value, act) => { const val = h('span', { class: 'im-v' }, value()), el = h('button', { type: 'button', class: 'im-row', onclick: () => act(el, () => { val.textContent = value(); }) }, h('b', {}, name), val, ic(CHEV, 'im-c')); return el; };
  const you = row('You', () => `${state.hand === 'left' ? 'Left-handed' : 'Right-handed'}, ${state.heightCm} cm`, (_, say) => {
    play('open'); const num = h('b', { class: 'im-cm num' }, String(state.heightCm)), seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'You swing' }), set = () => seg.replaceChildren(...[['right', 'Right-handed'], ['left', 'Left-handed']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(state.hand === v), onclick: () => { state.hand = v; play('tap'); haptic('select'); set(); say(); } }, t))); set();
    const sh = openSheet({ title: 'You', onClose: save }); sh.el.classList.add('im-sheet'); sh.body.append(seg, h('div', { class: 'im-tall' }, h('span', {}, 'Height'), h('span', {}, num, ' cm')), heightDial({ value: state.heightCm, onPick: (v) => { state.heightCm = v; num.textContent = String(v); say(); } }).el, h('p', { class: 'note' }, 'Your height sets the scale for every distance.'), h('button', { type: 'button', class: 'btn primary large', onclick: () => { play('tap'); sh.close(); } }, 'Done'));
  });
  const speed = row('Filmed at', () => SPEEDS.find(([v]) => v === state.capture)?.[1] || SPEEDS[0][1], (el, say) => popMenu(el, SPEEDS.map(([v, t]) => ({ label: t, on: state.capture === v, act: () => { state.capture = v; say(); } })), { label: 'Filmed at' }));
  const nL = () => { const c = Object.keys(state.launch).length; return isPro() ? (state.shot && c ? shotWords(state.shot) : c ? `${c} added` : 'Add') : 'With Pro'; };
  const launch = row(swing ? 'Launch monitor' : 'Putting analyser', nL, async (_, say) => {
    if (!isPro()) { play('tap'); if (await openPlans({ reason: 'Launch-monitor data and the putting lab come with Pro.' })) again(); return; }
    play('open'); const sh = openSheet({ title: swing ? 'Launch monitor' : 'Putting analyser' }); sh.el.classList.add('im-sheet'); const boxes = new Map(), list = h('div', { class: 'im-shots' });
    // the balls the launch monitor saw a moment ago, and the one that came with this clip: a press takes its numbers, another gives them back
    const shots = () => { const all = monitor().state.shots.slice(0, 5); return state.shot && !all.includes(state.shot) ? [state.shot, ...all] : all; };
    const take = (q) => { const on = state.shot === q; state.shot = on ? null : q; state.launch = on ? {} : launchOf(q, { kind, left: state.hand === 'left' }); play('tap'); haptic('select'); for (const [k, inp] of boxes) inp.value = state.launch[k] ?? ''; say(); draw(); };
    const draw = () => { const S = shots(); list.replaceChildren(...[rows(monitorRow()), S.length ? h('p', { class: 'note' }, 'Which ball was this?') : null, S.length ? rows(S.map((q) => h('button', { type: 'button', class: 'rw im-shot', 'aria-pressed': String(state.shot === q), onclick: () => take(q) }, h('span', { class: 'rw-n' }, h('b', { class: 'num' }, shotWords(q)), h('small', {}, `${clockOf(q.at)}${q.pretend ? ', made up' : ''}`)), h('i', { class: 'im-tick', 'aria-hidden': 'true' }, drawnTick())))) : null].filter(Boolean)); };
    draw(); const off = monitor().on(() => { if (sh.body.isConnected) draw(); else off(); });
    sh.body.append(list, h('p', { class: 'note' }, 'Or type in what you have. Measured numbers take the place of what the video estimates, and explain the ball flight.'), h('div', { class: 'im-lm' }, LAUNCH[kind].map(([k, name, unit]) => { const inp = h('input', { class: 'input num', type: 'number', step: 'any', id: 'lm-' + k, value: state.launch[k] ?? '', inputmode: 'decimal', placeholder: '0' }); boxes.set(k, inp); inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (Number.isFinite(v)) state.launch[k] = v; else delete state.launch[k]; say(); }); return h('label', { for: 'lm-' + k }, h('span', {}, name, h('small', {}, unit)), inp); })), h('button', { type: 'button', class: 'btn primary large', onclick: () => { play('tap'); sh.close(); } }, 'Done'));
  });

  views.forEach((v, i) => grid.append(tile(v, i))); if (views.length === 2) grid.append(swap); else swap.hidden = true;
  const dial = swing ? createDial({ items: clubs.map(([v, l]) => ({ v, label: l })), value: state.club, onPick: (v) => { state.club = v; save(); }, label: 'Club' }) : null;
  const main = h('main', { class: 'page im' }, h('header', { class: 'im-hd' }, h('h1', {}, swing ? 'Your swing' : 'Your stroke'), h('p', {}, 'One video is enough.', h('span', {}, swing ? ' Two measure every turn from both sides.' : ' Every side you add shows more.'))), h('div', { class: 'im-a' }, grid, bothBox), h('div', { class: 'im-b' }, dial ? h('div', { class: 'im-club' }, dial.el) : null, h('div', { class: 'im-rows' }, you, speed, launch), swing ? h('p', { class: 'im-sample' }, h('span', {}, 'No video at hand? '), h('button', { type: 'button', class: 'linkish', onclick: (e) => sample(e.currentTarget) }, 'Try a sample swing')) : null), h('div', { class: 'im-bar' }, err, go));
  upd(); for (const c of cams) c.start();
  return { els: [topBar(null, null, { back: { name: 'Home', go: back } }), main], dispose() { for (const c of cams) c.dispose(); for (const u of urls.values()) URL.revokeObjectURL(u); } };
}
