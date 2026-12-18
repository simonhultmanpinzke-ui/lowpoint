const { runScenario } = await import('../../bench/track/run.mjs');
const keep = {}; runScenario({ id: 'x', view: process.argv[2], fs: +process.argv[3], seed: +process.argv[4], extra: 0, keep });
const r = (p) => (p ? p.map((v) => Math.round(v)).join(',') : '-');
for (let k = +process.argv[5]; k <= +process.argv[6]; k++) { const c = keep.club[k], d = keep.disp[k]; console.log(k, 'club grip', r(c?.grip), 'hands', r(c?.hands), 'head', r(c?.head), 'flip', +!!c?.flip, 'conf', c?.conf?.toFixed(2), '| disp grip', r(d?.grip), 'head', r(d?.head)); }
