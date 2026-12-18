globalThis.__DIRS = JSON.parse(process.argv[2]);
const { SCENARIOS, runScenario } = await import('../../bench/track/run.mjs');
const acc = {}; let n = 0;
for (const sc of SCENARIOS) { const r = runScenario({ ...sc }); n++; for (const k of ['head', 'headDown', 'path', 'pathP90']) acc[k] = (acc[k] || 0) + r.club[k]; }
console.log(process.argv[2], Object.entries(acc).map(([k, v]) => k + ' ' + (v / n).toFixed(2)).join('  '));
