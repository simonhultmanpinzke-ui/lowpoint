globalThis.__dbgGap = 1;
const { SCENARIOS, runScenario } = await import('../../bench/track/run.mjs');
for (const sc of SCENARIOS.filter((s) => s.view === 'dtl')) { console.log('--', sc.id); runScenario({ ...sc }); }
