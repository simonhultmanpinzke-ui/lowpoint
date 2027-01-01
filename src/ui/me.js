// The You sheet: the golfer's name written large, what the app measures them with, and what belongs to the account. Also the credits and, on a
// phone with LiDAR, the depth recorder.
import { h } from './dom.js';
import { openSheet } from './sheet.js';
import { rows, flipRow, goRow, fieldRow } from './rows.js';
import { monitorRow } from './monitor.js';
import { heightDial } from './dial.js';
import { openPlans } from './paywall.js';
import { holdButton } from './feel.js';
import { units, setUnits } from './units.js';
import { soundOn, setSound, play, haptic } from './sound.js';
import { levelFor } from '../store/rewards.js';
import { activeSub, lessons, clearHistory } from '../store/wallet.js';
import { clearAnalyses } from '../store/library.js';
import { clearNumbers } from '../store/measures.js';
import { isTestMode } from '../store/purchases.js';
import { look, setLook } from './theme.js';
import { lidarAvailable, recordLidar, lidarVideoFile, shareLidar } from '../native/lidar.js';

/** two or three to choose from, on the row itself */
const seg = (label, options, get, set) => {
  const el = h('div', { class: 'seg', role: 'group', 'aria-label': label }), draw = () => el.replaceChildren(...options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(get() === v), onclick: () => { if (get() === v) return; set(v); play('tap'); haptic('select'); draw(); } }, t)));
  draw(); return el;
};

/** state: the golfer's settings (app.js), save(): keeps them, go: to a page, change(): Home, ready to be changed, back(): draws the page underneath again, intro(): plays it, measure(file, view): a LiDAR take as a swing */
export function openMe({ state, save, go, back, intro, measure, change }) {
  play('open');
  const sh = openSheet({ label: 'You: settings and plans', onClose: () => { put(); if (state.name !== was) back(); } }), was = state.name, L = levelFor(), sub = activeSub(); sh.el.classList.add('me-sheet');
  const away = (f) => () => { sh.close(); f(); };

  // the name is the title of the sheet, and a press on it writes another one
  const name = h('input', { class: 'me-title', type: 'text', value: state.name, maxlength: 24, placeholder: 'Your name', autocomplete: 'given-name', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Your first name' });
  const put = () => { const v = name.value.trim().slice(0, 24); if (v !== state.name) { state.name = v; save(); } };
  name.addEventListener('change', put); name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
  const level = h('button', { type: 'button', class: 'me-lvl', onclick: away(() => go('progress')), 'aria-label': `${L.name}, ${L.xp} XP. Open your lessons.` }, h('span', {}, h('b', {}, L.name), h('span', { class: 'num' }, L.next ? `${L.next.at - L.xp} XP to ${L.next.name}` : `${L.xp} XP`)), h('i', { class: 'me-bar', 'aria-hidden': 'true' }, h('i', { style: { '--p': Math.max(0.03, L.progress) } })));

  // the height opens a tape measure under its row
  const cm = h('span', { class: 'rw-v' }, `${state.heightCm} cm`), fold = h('div', { class: 'me-fold', inert: true }, h('div', {}, heightDial({ value: state.heightCm, onPick: (v) => { state.heightCm = v; cm.textContent = `${v} cm`; save(); } }).el));
  const tall = goRow('Height', (el) => { const on = !fold.classList.contains('on'); fold.classList.toggle('on', on); fold.inert = !on; el.setAttribute('aria-expanded', String(on)); }, { sub: 'Sets the scale of every distance', cls: 'fold' }); tall.setAttribute('aria-expanded', 'false'); tall.lastChild.before(cm);

  const lidar = rows(goRow('LiDAR test recorder', away(() => openLidar(measure)))); lidar.hidden = true; lidarAvailable().then((ok) => { lidar.hidden = !ok; });
  const wipe = () => {
    const c = openSheet({ title: 'Delete lesson history?' });
    c.body.append(h('p', {}, 'Every saved lesson, score and practice tick goes, on this device and in your account storage. Your plan and your purchases stay. This cannot be undone.'),
      h('div', { class: 'me-wipe' }, holdButton('Hold to delete', () => setTimeout(() => { clearHistory(); clearAnalyses(); clearNumbers(); c.close(true); sh.close(); back(); }, 260), { cls: 'btn danger large' }), h('button', { type: 'button', class: 'btn large', onclick: () => c.close(false) }, 'Keep it')));
  };
  sh.body.append(...[
    h('div', { class: 'me-top' }, name, level),
    rows(
      fieldRow('You swing', seg('You swing', [['right', 'Right'], ['left', 'Left']], () => state.hand, (v) => { state.hand = v; save(); })), tall, fold,
      fieldRow('Distances', seg('Distances in centimetres or inches', [['cm', 'cm'], ['in', 'Inches']], units, setUnits)),
      flipRow('Sound', { get: soundOn, set: setSound })),
    rows(monitorRow({ sub: 'Every shot’s numbers beside the swing' })),
    rows(
      fieldRow('Look', seg('Dark or light', [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Auto']], look, setLook)),
      goRow('Edit Home', away(change))),
    rows(
      goRow('Lowpoint Pro', away(() => openPlans()), { value: sub ? (sub.tier === 'pro' ? 'Your plan' : 'Member') : 'Try it free' }),
      goRow('Play the intro again', away(intro))),
    lidar,
    rows(goRow('Terms of Use', away(() => go('terms'))), goRow('Privacy Policy', away(() => go('privacy'))), goRow('Credits', openCredits)),
    lessons().length ? rows(goRow('Delete lesson history', wipe, { cls: 'danger' })) : null,
    isTestMode() ? h('p', { class: 'note me-foot' }, 'Purchases on this page are in test mode.') : null,
  ].filter(Boolean));
}

/** Where the demo swing and the open-source parts come from. */
function openCredits() {
  const c = openSheet({ title: 'Credits', label: 'Credits and acknowledgements' });
  c.body.append(h('dl', { class: 'me-cred' }, [
    ['The demo swing', 'The golfer on the opening screen, in the intro and in the sample swing moves with real motion capture, re-posed to a tour address and tempo, with a modelled 7-iron. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'],
    ['The figures', 'The golfer in 3D and the one filmed in the sample swing are MakeHuman bodies (CC0).'],
    ['Pose tracking', 'MediaPipe Pose Landmarker and MoveNet, by Google (Apache License 2.0).'],
    ['3D', 'three.js (MIT License).'],
    ['Launch monitors', 'How they talk was read in 10over, allsquare and ironsight, copyright 2026 Eric Thill (MIT License), and in Open Launch’s guide to the Nova (Apache License 2.0). Garmin, Square Golf, FlightScope and Open Launch have not made or approved Lowpoint. Their names belong to them.'],
    ['Animation', 'GSAP, by GreenSock (Standard No Charge License).'],
    ['Type', 'Bricolage Grotesque, Fraunces, Instrument Sans and Martian Mono (SIL Open Font License).'],
  ].map(([t, d]) => [h('dt', {}, t), h('dd', {}, d)])));
}

// ------------------------------------------------------------------------------------------------ LiDAR test
const notice = (msg) => { const n = openSheet({ title: 'LiDAR test' }); n.body.append(h('p', {}, msg)); };

/** Film a swing with depth, then share the files or analyse the video as usual. */
async function openLidar(measure) {
  let take; try { take = await recordLidar(); } catch (e) { notice(e.message || 'The LiDAR recorder could not open.'); return; }
  if (!take || take.cancelled || !take.video) return;
  const c = openSheet({ title: 'LiDAR take saved', label: 'LiDAR take saved' }), secs = Number(take.seconds || 0).toFixed(1);
  const analyse = (v) => async () => { c.close(); try { measure(await lidarVideoFile(take), v); } catch (e) { notice(e.message || 'Could not open the LiDAR video.'); } };
  const share = h('button', { class: 'btn primary', onclick: async () => { share.disabled = true; try { await shareLidar(take); } catch (e) { notice(e.message || 'Could not share the files.'); } share.disabled = false; } }, 'Share test files');
  c.body.append(h('p', {}, `${secs} s at ${take.fps || 60} fps, with depth on ${take.depthFrames} of ${take.frames} frames. Send the test files, or analyse this swing as usual.`), h('div', { class: 'sheet-actions' }, share), h('div', { class: 'sheet-actions' }, h('button', { class: 'btn', onclick: analyse('fo') }, 'Analyse face on'), h('button', { class: 'btn', onclick: analyse('dtl') }, 'Analyse down the line')));
}
