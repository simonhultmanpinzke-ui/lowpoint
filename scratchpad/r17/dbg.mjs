globalThis.__dbgGap = 1;
const { run } = await import('../r22/replay.mjs');
const { sol } = run(); const q = sol.q; let s = ''; for (let k = 100; k < 145; k++) s += k + ':' + q[k].toFixed(2) + ' '; console.log(s);
await import('./real.mjs');
