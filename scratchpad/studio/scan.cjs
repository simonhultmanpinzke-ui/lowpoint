// node scan.cjs <out.json> fo=<clip>|dtl=<clip> : the app's own first look at a clip, in the browser -> what it saw and which swing it took
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [out, cl] = process.argv.slice(2), [v, c] = cl.split('=');
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true });
  p.on('pageerror', (e) => console.log('ERR', (e.stack || e.message).slice(0, 500)));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: 1, sub: { tier: 'pro', period: 'year', productId: 'proYearly', expires: Date.now() + 3e10, trial: false, test: true } })); } catch {} });
  await p.goto('http://127.0.0.1:8778/index.html?debug&nosplash'); await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(500);
  await p.setInputFiles('#file-' + v, c); await p.evaluate(() => { window.__state.capture = 'real'; }); await p.getByRole('button', { name: 'Analyse', exact: true }).click();
  const at = await p.waitForFunction((v) => { const s = window.__state, find = (o, d) => { if (!o || typeof o !== 'object' || d > 3) return null; if (o.scan?.samples) return o; for (const k of Object.keys(o)) { let r = null; try { r = find(o[k], d + 1); } catch {} if (r) return r; } return null; }; return !!find(s, 0); }, v, { timeout: 900000 });
  const s = await p.evaluate(() => { const find = (o, d) => { if (!o || typeof o !== 'object' || d > 3) return null; if (o.scan?.samples) return o; for (const k of Object.keys(o)) { let r = null; try { r = find(o[k], d + 1); } catch {} if (r) return r; } return null; }; const x = find(window.__state, 0), { samples, ...rest } = x.scan; return JSON.stringify({ ...rest, addressFrame: x.addressFrame, window: x.window, timeScale: x.timeScale, fps: x.src?.fileFps, N: x.src?.frameCount, times: Array.from(x.src?.times || []).slice(0, 400), samples: samples.map((q) => ({ i: q.i, energy: q.energy, lm: q.lm && q.lm.map((a) => a.map((z) => Math.round(z * 1e4) / 1e4)) })) }); });
  fs.writeFileSync(out, s); const j = JSON.parse(s); console.log(JSON.stringify({ address: j.address, takeaway: j.takeaway, top: j.top, end: j.end, slow: j.slow, drop: j.drop, window: j.window, N: j.N, fps: j.fps, n: j.samples.length, stride: j.stride }));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
