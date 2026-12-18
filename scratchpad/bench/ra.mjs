import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
import { repairArms, repairJoints, repairSwaps, repairPairSwaps } from '../../src/engine/track.js';
const [view, fs, seed] = process.argv.slice(2).map((x, i) => (i ? +x : x));
const film = filmed(view, fs, { extra: view === 'fo' && seed === 2 ? 0.2 : 0 });
const b = simulateBody(film, seed * 101 + (view === 'fo' ? 7 : 0) + fs);
console.log('P', JSON.stringify(film.P));
console.log('low-vis frames', b.lm.map((f, k) => (f[15][3] < 0.5 || f[13][3] < 0.5 ? k : -1)).filter((k) => k >= 0).join(' '));
const lm = b.lm.map((f) => f.map((p) => p.slice())), w = b.world.map((f) => f.map((p) => p.slice()));
repairSwaps(lm, w); console.log('joints bridged', repairJoints(lm, w, fs)); repairPairSwaps(lm, w, [11, 12]);
console.log('arms rebuilt', repairArms(lm, w, fs).join(' '));
{
const lm2 = b.lm.map((f) => f.map((p) => p.slice())), w2 = b.world.map((f) => f.map((p) => p.slice()));
repairSwaps(lm2, w2); repairJoints(lm2, w2, fs); repairPairSwaps(lm2, w2, [11, 12]);
const n = lm2.length, d = (f, a, c) => Math.hypot(f[a][0] - f[c][0], f[a][1] - f[c][1]);
const q = (v, p) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const BONES = [[11, 13], [12, 14], [13, 15], [14, 16]], ref = BONES.map(([a, c]) => q(lm2.map((f) => d(f, a, c)), 0.75));
const sep = lm2.map((f) => d(f, 15, 16)), sepMed = q(sep, 0.5), fore = Math.max(ref[2], ref[3]);
const sw = lm2.map((f) => d(f, 11, 12)), D = Math.max(2, Math.round(0.2 * fs));
const r1 = [], r2 = [];
for (let k = 0; k < n; k++) { if (sep[k] > Math.max(2.5 * sepMed, 0.6 * fore)) r1.push(k); let a = 0, c = 0; for (let j = 1; j <= D; j++) { if (k - j >= 0) a = Math.max(a, sw[k - j]); if (k + j < n) c = Math.max(c, sw[k + j]); } if (sw[k] < 0.5 * Math.min(a, c)) r2.push(k); }
console.log('wrists apart', r1.join(' '), '| shoulders halve', r2.join(' '), '| sw', sw.slice(0, 70).map((v) => v.toFixed(0)).join(' '));
}
