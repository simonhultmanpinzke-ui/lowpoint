// The tracking scoreboard. Runs the app's own tracking code (src/engine) on the motion-capture swing filmed
// face on and down the line, at 60 and 30 fps, with the body model's known mistakes played in, and scores every
// dot and the club against the truth, in centimetres for a golfer 1.8 m tall.
//   node bench/track/run.mjs            all scenarios, table, bench/track/last.json
//   node bench/track/run.mjs --save     ...and append the totals to bench/track/history.jsonl
//   node bench/track/run.mjs --only fo-60-1
import { fork } from 'node:child_process';
import { writeFileSync, appendFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { W, H, filmed, render, backdrop } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
import { smoothTrack, solveClubTrack } from '../../src/engine/track.js';
import { shaftGeometry, shaftProfile, armCapsules, scenePlate, sceneCorrect } from '../../src/engine/clubsolve.js';
import { smoothClub2D, clubSeenPath } from '../../src/engine/smooth.js';
import { placeShouldersFO } from '../../src/engine/shoulders.js';
import { calibrateView, canonSeries } from '../../src/engine/geometry.js';
import { detectSwingEvents } from '../../src/engine/events.js';
function preImp(tr, fs, addrK) {
  const cal = calibrateView(tr, addrK, { hand: 'right', heightM: 1.8 });
  const canon = canonSeries(tr, cal), t = tr.lm.map((_, i) => i / fs), N = NaN;
  const P = tr.view === 'fo' ? (q) => [q[0], N, q[1], q[2]] : (q) => [N, q[0], q[1], q[2]];
  return detectSwingEvents({ t, p: (k, j) => (canon[k] ? P(canon[k][j]) : [N, N, N, 0]), club: () => null, spot: null }, 'right', addrK).P.P7.k;
}

export const SCENARIOS = [];
for (const view of ['fo', 'dtl']) for (const fs of [60, 30]) for (const seed of [1, 2, 3]) SCENARIOS.push({ id: `${view}-${fs}-${seed}`, view, fs, seed, extra: view === 'fo' && seed === 2 ? 0.2 : 0 });

const GROUPS = { shoulders: [11, 12], elbows: [13, 14], wrists: [15, 16], hips: [23, 24], knees: [25, 26], ankles: [27, 28] };

function handsAt(f) {
  const a = f[15], b = f[16], wa = Math.max(0.05, a[3]), wb = Math.max(0.05, b[3]);
  return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)];
}

export function runScenario(sc) {
  const film = filmed(sc.view, sc.fs, { extra: sc.extra });
  const { n, frames, P } = film;
  const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
  const cmPerPx = 180 / body.hPx;
  // the club marked at address, a few pixels off as a thumb would
  const seedK = P.P1, tf = frames[seedK];
  const grip = [tf.butt[0] + 2, tf.butt[1] - 2], head = [tf.head[0] - 3, tf.head[1] + 2];
  const L0 = Math.hypot(head[0] - grip[0], head[1] - grip[1]);
  const shaft = { grip, head, L0, theta0: Math.atan2(head[1] - grip[1], head[0] - grip[0]) * 180 / Math.PI, geo: shaftGeometry(L0) };
  const plate0 = backdrop(sc.seed), prof = [], ring = [], plate = [];
  const plateEvery = Math.max(1, Math.floor(n / 21));
  for (let k = 0; k < n; k++) {
    const g = render(film, k, plate0, sc.seed);
    const hp = handsAt(body.lm[k]);
    prof[k] = shaftProfile(g, W, H, hp, shaft.geo, ring, armCapsules(body.lm[k]));
    ring.unshift({ g: new Uint8ClampedArray(g), hands: hp }); if (ring.length > 40) ring.pop();
    if (k % plateEvery === plateEvery >> 1 && plate.length < 21) plate.push(new Uint8ClampedArray(g));
  }
  if (plate.length >= 7) sceneCorrect(prof, scenePlate(plate), W, H, shaft.geo, (k) => armCapsules(body.lm[k]));
  delete shaft.geo;
  const tr = { view: sc.view, W, H, lm: body.lm, world: body.world, prof, shaft, seedK, pin: null };
  smoothTrack(tr, sc.fs, 'swing');
  const KI = process.env.KDET ? preImp(tr, sc.fs, seedK) : P.P7 + (+process.env.KOFF || 0);
  const ev = { P: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, { k: v }])) };
  solveClubTrack(tr, { fs: sc.fs, mode: 'swing', kImp: KI, impTol: 35, hand: 'right' });
  if (sc.view === 'fo') placeShouldersFO(tr, 'right', P.P1, ev, sc.fs);
  const disp = smoothClub2D(tr.club, sc.fs, { anchors: [P.P1, P.P7] });
  const seen = clubSeenPath(tr.club, disp, { view: sc.view, impact: { k: KI, head: shaft.head } });
  if (sc.keep) Object.assign(sc.keep, { tr, KI, shDisp: tr.shDisp, relab: tr.shouldersRelabelled, lm: tr.lm, club: tr.club, disp, seen, prof, L0, solve: tr.clubSolve });

  // ---- scores (cm), address to finish ----
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * cmPerPx;
  const inFrame = (p) => p[0] >= 0 && p[0] < W && p[1] >= 0 && p[1] < H;
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
  const p90 = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(0.9 * (s.length - 1))] : NaN; };
  const out = { id: sc.id, body: {}, club: {} };
  const ks = []; for (let k = P.P1; k <= P.P10; k++) ks.push(k);
  const all = [];
  for (const [g, js] of Object.entries(GROUPS)) {
    const e = []; for (const k of ks) for (const j of js) e.push(d(tr.lm[k][j], frames[k].lm[j]));
    out.body[g] = mean(e); all.push(...e);
  }
  out.body.all = mean(all); out.body.p90 = p90(all);
  // the shoulders as drawn: face on the line is tilted for the picture where the model reads it level (tr.shDisp)
  { const e = []; for (const k of ks) for (const j of [11, 12]) e.push(d(tr.shDisp?.[k]?.[j] || tr.lm[k][j], frames[k].lm[j])); out.body.shouldersShown = mean(e); }
  const down = []; for (let k = P.P5; k <= P.P8; k++) for (const j of [15, 16]) down.push(d(tr.lm[k][j], frames[k].lm[j]));
  out.body.wristsDown = mean(down);
  const headErr = (lo, hi) => { const e = []; for (let k = lo; k <= hi; k++) if (inFrame(frames[k].head) && disp[k]) e.push(d(disp[k].head, frames[k].head)); return mean(e); };
  out.club.headBack = headErr(P.P1, P.P4); out.club.headDown = headErr(P.P4, P.P7); out.club.headThrough = headErr(P.P7, P.P10);
  out.club.head = headErr(P.P1, P.P10);
  const ge = []; for (const k of ks) if (disp[k]) ge.push(d(disp[k].grip, frames[k].butt));
  out.club.grip = mean(ge);
  // the path as drawn: where it is drawn, how far off; and how much of the swing it covers
  const pe = []; let cov = 0, seenN = 0;
  for (const k of ks) { if (seen[k]) { cov++; if (seen[k].seen) seenN++; if (inFrame(frames[k].head)) pe.push(d(seen[k].head, frames[k].head)); } }
  out.club.path = mean(pe); out.club.pathP90 = p90(pe); out.club.coverage = cov / ks.length; out.club.seen = seenN / ks.length;
  return out;
}

const KEYS = [['body', 'all'], ['body', 'p90'], ['body', 'wrists'], ['body', 'wristsDown'], ['body', 'shoulders'], ['body', 'shouldersShown'], ['body', 'elbows'], ['body', 'hips'],
  ['club', 'head'], ['club', 'headDown'], ['club', 'grip'], ['club', 'path'], ['club', 'pathP90'], ['club', 'seen']];

export function summarise(results) {
  const tot = {};
  for (const [a, b] of KEYS) { const v = results.map((r) => r[a][b]).filter(Number.isFinite); tot[`${a}.${b}`] = v.length ? v.reduce((x, y) => x + y, 0) / v.length : NaN; }
  for (const view of ['fo', 'dtl']) for (const [a, b] of [['body', 'all'], ['club', 'head'], ['club', 'path']]) {
    const v = results.filter((r) => r.id.startsWith(view)).map((r) => r[a][b]).filter(Number.isFinite);
    tot[`${view}.${a}.${b}`] = v.reduce((x, y) => x + y, 0) / v.length;
  }
  return tot;
}

async function main() {
  const args = process.argv.slice(2), only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const list = SCENARIOS.filter((s) => !only || s.id === only);
  const me = fileURLToPath(import.meta.url), results = [];
  let next = 0;
  const worker = () => new Promise((resolve) => {
    const step = () => {
      if (next >= list.length) return resolve();
      const sc = list[next++], t0 = Date.now();
      const c = fork(me, ['--child', JSON.stringify(sc)], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
      c.on('message', (r) => { r.ms = Date.now() - t0; results.push(r); });
      c.on('exit', step);
    };
    step();
  });
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  results.sort((a, b) => a.id.localeCompare(b.id));
  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1).padStart(6) : '     -');
  console.log('scenario      body  p90 wrist wrDn |  head hdDn  grip  path p90  seen');
  for (const r of results) console.log(`${r.id.padEnd(10)} ${f1(r.body.all)}${f1(r.body.p90)}${f1(r.body.wrists)}${f1(r.body.wristsDown)} |${f1(r.club.head)}${f1(r.club.headDown)}${f1(r.club.grip)}${f1(r.club.path)}${f1(r.club.pathP90)}${f1(100 * r.club.seen)}%`);
  const tot = summarise(results);
  console.log('\ntotals (cm; seen as a share):');
  for (const [k, v] of Object.entries(tot)) console.log(`  ${k.padEnd(20)} ${v.toFixed(k.endsWith('seen') ? 3 : 2)}`);
  const here = new URL('.', import.meta.url);
  writeFileSync(new URL('last.json', here), JSON.stringify({ results, tot }, null, 1));
  if (args.includes('--save')) {
    let commit = ''; try { commit = execSync('git rev-parse --short HEAD').toString().trim(); } catch { /* none */ }
    const label = args.includes('--label') ? args[args.indexOf('--label') + 1] : '';
    appendFileSync(new URL('history.jsonl', here), JSON.stringify({ at: new Date().toISOString(), commit, label, tot }) + '\n');
  }
}

if (process.argv[2] === '--child') {
  const r = runScenario(JSON.parse(process.argv[3]));
  process.send(r, () => process.exit(0));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
