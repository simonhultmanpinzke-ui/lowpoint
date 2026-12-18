// head error (share of the club) of the drawn club by solver confidence, face on and down the line
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
const view = process.argv[2] || 'fo';
const bins = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.45, 2];
const acc = bins.slice(0, -1).map(() => ({ e: [], th: [] }));
for (const sc of SCENARIOS.filter((s) => s.view === view)) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  for (let k = P.P1; k <= P.P10; k++) {
    const c = keep.club[k], d = keep.disp[k], f = film.frames[k]; if (!c || !d) continue;
    const i = bins.findIndex((b, j) => c.conf >= b && c.conf < bins[j + 1]);
    const tth = Math.atan2(f.head[1] - f.butt[1], f.head[0] - f.butt[0]) * 180 / Math.PI;
    let dth = Math.abs(((c.theta - tth) % 360 + 540) % 360 - 180);
    acc[i].e.push(Math.hypot(d.head[0] - f.head[0], d.head[1] - f.head[1]) / keep.L0); acc[i].th.push(dth);
  }
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : NaN; };
acc.forEach((a, i) => console.log(`${bins[i].toFixed(2)}-${bins[i + 1].toFixed(2)} n ${String(a.e.length).padStart(4)} head med ${q(a.e, 0.5).toFixed(3)} p90 ${q(a.e, 0.9).toFixed(3)} | angle med ${q(a.th, 0.5).toFixed(1)} p90 ${q(a.th, 0.9).toFixed(1)}`));
