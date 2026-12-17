// face on: the signed shoulder-line width (in address widths) the cross rules see, raw labels-by-side
import { SCENARIOS } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id);
const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const raw = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
const P = film.P, n = film.n; console.log(JSON.stringify(P), 'n', n);
const w0 = raw.lm[P.P1][11][0] - raw.lm[P.P1][12][0];
let s = ''; for (let k = P.P2; k < n; k++) { const t = film.frames[k].lm; s += `${k}:${((raw.lm[k][11][0] - raw.lm[k][12][0]) / w0).toFixed(2)}/${((t[11][0] - t[12][0]) / w0).toFixed(2)} `; }
console.log(s);
