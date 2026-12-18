import { runScenario } from '../../bench/track/run.mjs';
const [view, fs, seed, a, b] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5], +process.argv[6]];
const keep = {}; runScenario({ id: 'x', view, fs, seed, extra: 0, keep });
console.log(Object.keys(keep.solve || {}));
const S = keep.solve;
for (let k = a; k <= b; k++) console.log(k, 'conf', keep.club[k]?.conf?.toFixed(2), ...Object.entries(S).filter(([, v]) => Array.isArray(v) || ArrayBuffer.isView(v)).map(([n, v]) => `${n}=${typeof v[k] === 'number' ? v[k].toFixed(2) : v[k]}`));
