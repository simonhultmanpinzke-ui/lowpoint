import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
const id = process.argv[2]; const sc = SCENARIOS.find((s) => s.id === id);
globalThis.__lpQ = []; runScenario({ ...sc });
const a = +process.argv[3], b = +process.argv[4];
for (let k = a; k <= b; k++) console.log(k, JSON.stringify(globalThis.__lpQ[k]));
