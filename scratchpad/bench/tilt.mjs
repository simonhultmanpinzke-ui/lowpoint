import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
globalThis.__lpTilt = [];
for (const sc of SCENARIOS.filter((s) => s.view === 'fo')) { globalThis.__lpTilt.length = 0; runScenario(sc); console.log(sc.id, JSON.stringify(globalThis.__lpTilt)); }
