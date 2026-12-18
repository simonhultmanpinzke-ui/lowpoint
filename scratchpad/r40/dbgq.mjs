globalThis.__dbgQ = [+process.argv[4], +process.argv[5]];
const { runScenario } = await import('../../bench/track/run.mjs');
runScenario({ id: 'x', view: process.argv[2], fs: +process.argv[3], seed: +process.argv[6], extra: 0, keep: {} });
