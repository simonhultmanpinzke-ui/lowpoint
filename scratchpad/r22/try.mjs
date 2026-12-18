import { run } from './replay.mjs';
for (const flag of ['none', 'noSide', 'noPen', 'noLim', 'noHinge']) {
  globalThis.__dbg = { [flag]: true };
  const { sol } = run();
  console.log(flag.padEnd(8), [86, 87, 88, 89, 90, 91, 92, 93, 94, 95].map((k) => `${sol.theta[k].toFixed(0)}(${sol.q[k].toFixed(1)})`).join(' '));
}
