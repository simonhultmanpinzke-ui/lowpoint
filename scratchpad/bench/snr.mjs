// low-confidence frames: does the solved direction stand out in its own frame's profile? error (px) vs that
import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
import { filmed, W, H } from '../../bench/track/scene.mjs';
const BIN = 2, NB = 180;
const rows = [];
for (const sc of SCENARIOS) {
  const keep = {}; runScenario({ ...sc, keep }); const film = filmed(sc.view, sc.fs, { extra: sc.extra }); const P = film.P;
  for (let k = P.P1; k <= P.P10; k++) {
    const c = keep.club[k], p = keep.prof[k], t = film.frames[k].head;
    if (!c || !p || c.flip || t[0] < 0 || t[0] >= W || t[1] < 0 || t[1] >= H) continue;
    const conf = c.conf; if (!(conf >= 0.1 && conf < 0.45)) continue;
    const sc_ = Array.from(p.sc), med = sc_.slice().sort((a, b) => a - b)[NB >> 1];
    const th = ((Math.atan2(c.head[1] - c.grip[1], c.head[0] - c.grip[0]) * 180 / Math.PI) + 360) % 360, b = Math.round(th / BIN) % NB;
    let pk = 0; for (let d = -2; d <= 2; d++) pk = Math.max(pk, sc_[(b + d + NB) % NB]);
    let other = 0; for (let i = 0; i < NB; i++) { const dd = Math.min(Math.abs(i - b), NB - Math.abs(i - b)) * BIN; if (dd > 20) other = Math.max(other, sc_[i]); }
    const snr = (pk - med) / Math.max(1e-6, other - med);
    const e = Math.hypot(c.head[0] - t[0], c.head[1] - t[1]);
    rows.push([sc.view, conf, snr, e]);
  }
}
for (const view of ['fo', 'dtl']) for (const [lo, hi] of [[0, 0.8], [0.8, 1.0], [1.0, 1.2], [1.2, 1.5], [1.5, 99]]) {
  const r = rows.filter((x) => x[0] === view && x[2] >= lo && x[2] < hi).map((x) => x[3]).sort((a, b) => a - b);
  if (!r.length) continue; const q = (f) => r[Math.floor(f * (r.length - 1))].toFixed(0);
  console.log(view, `snr ${lo}-${hi}`, 'n', r.length, 'median', q(0.5), 'p75', q(0.75), 'p90', q(0.9), 'under 30', (r.filter((x) => x < 30).length / r.length).toFixed(2));
}
