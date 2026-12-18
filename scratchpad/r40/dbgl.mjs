globalThis.__dbgL = process.argv[4].split(',').map(Number);
const { runScenario } = await import('../../bench/track/run.mjs');
runScenario({ id: 'x', view: 'dtl', fs: +process.argv[2], seed: +process.argv[3], extra: 0, keep: {} });
