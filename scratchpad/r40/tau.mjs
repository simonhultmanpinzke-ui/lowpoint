globalThis.__TA = +process.argv[2];
const { SCENARIOS, runScenario } = await import('../../bench/track/run.mjs');
const out = [];
for (const sc of SCENARIOS) { const r = runScenario({ ...sc }); out.push([sc.id, r.club.head.toFixed(1), r.club.headBack?.toFixed(1), r.club.headDown?.toFixed(1), r.club.headThrough?.toFixed(1), r.club.path.toFixed(1)].join(' ')); }
console.log('TAU', process.argv[2]); console.log(out.join('\n'));
