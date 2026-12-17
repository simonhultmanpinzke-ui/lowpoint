import { SCENARIOS, runScenario } from '../../bench/track/run.mjs';
for (const sc of SCENARIOS.filter((s) => s.view === 'fo')) { globalThis.__lpFit = []; runScenario({ ...sc }); console.log(sc.id, JSON.stringify(globalThis.__lpFit)); }
