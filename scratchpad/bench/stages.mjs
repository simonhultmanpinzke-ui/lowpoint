// the body pipeline stage by stage on one scenario: joint errors (px) in chosen frames after each stage
import { SCENARIOS } from '../../bench/track/run.mjs';
import { filmed } from '../../bench/track/scene.mjs';
import { simulateBody } from '../../bench/track/bodysim.mjs';
import * as T from '../../src/engine/track.js';
const [id, a, b] = [process.argv[2], +process.argv[3], +process.argv[4]];
const js = (process.argv[5] || '11,12,13,14,15,16').split(',').map(Number);
const sc = SCENARIOS.find((s) => s.id === id);
const film = filmed(sc.view, sc.fs, { extra: sc.extra });
const body = simulateBody(film, sc.seed * 101 + (sc.view === 'fo' ? 7 : 0) + sc.fs);
const lm = body.lm.map((f) => f.map((p) => p.slice())), w = body.world.map((f) => f.map((p) => p.slice()));
const rep = (name) => { let s = name.padEnd(16); for (let k = a; k <= b; k++) s += ` ${k}:` + js.map((j) => Math.round(Math.hypot(lm[k][j][0] - film.frames[k].lm[j][0], lm[k][j][1] - film.frames[k].lm[j][1]))).join('/'); console.log(s); };
console.log('joints', js.join(','), JSON.stringify(film.P));
rep('raw');
T.repairSwaps(lm, w); rep('repairSwaps');
T.repairJoints(lm, w, sc.fs); rep('repairJoints');
T.repairPairSwaps(lm, w, [11, 12]); T.repairPairSwaps(lm, w, [23, 24]); rep('repairPairSwaps');
globalThis.__raDbg = 1; T.repairArms(lm, w, sc.fs); rep('repairArms');
