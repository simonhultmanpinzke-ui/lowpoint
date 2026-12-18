if (process.argv[5]) globalThis[process.argv[5]] = 1;
const { runScenario } = await import('../../bench/track/run.mjs');
const r = runScenario({ id: 'x', view: process.argv[2], fs: +process.argv[3], seed: +process.argv[4], extra: 0 });
console.log(process.argv.slice(2).join(' '), 'head', r.club.head.toFixed(1), 'down', r.club.headDown.toFixed(1), 'path', r.club.path.toFixed(1), 'p90', r.club.pathP90.toFixed(1));
