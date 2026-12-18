globalThis.__dbgP = { k: +process.argv[5], th: +process.argv[6] };
const { runScenario } = await import('../../bench/track/run.mjs');
runScenario({ id: 'x', view: process.argv[2], fs: +process.argv[3], seed: +process.argv[4], extra: 0, keep: {} });
