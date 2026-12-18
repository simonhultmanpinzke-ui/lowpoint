import { runScenario } from '../../bench/track/run.mjs';
const [view, fs, seed, a, b] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5], +process.argv[6]];
const keep = {}; runScenario({ id: 'x', view, fs, seed, extra: 0, keep });
const s = keep.solve; console.log(Object.keys(s || {}));
for (let k = a; k <= b; k++) console.log(k, ['q','hidden','th','raw','meas','conf'].map((key) => s?.[key] ? key + '=' + JSON.stringify(s[key][k])?.slice(0, 60) : '').join(' '));
