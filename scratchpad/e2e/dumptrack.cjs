// Analyse the sample DTL clip and dump the tracking for offline overlay checks.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const out = process.argv[2] || '/tmp/claude-0/s/895735921151/scratchpad/sync/track.json';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash' + (process.argv[3] || ''));
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles('#file-dtl', path.join(__dirname, '../testdata/golfdb_test.mp4'));
  await p.selectOption('#cap', 'real');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Analyse' }).click();
  const t0 = Date.now();
  await p.waitForSelector('.reveal', { timeout: 900000 });
  console.log('processing ms', Date.now() - t0);
  const d = await p.evaluate(() => {
    const R = window.__tl.result, v = R.views.dtl, tr = v.tr;
    const P = {}; for (const [k, q] of Object.entries(R.P || {})) P[k] = { k: q.k, t: q.t, est: q.estimated, method: q.method };
    return { W: tr.W, H: tr.H, scale: tr.scale, idx: tr.idx, t: v.t, lm: tr.lm, lmRaw: tr.lmRaw, club: tr.club, clubRaw: tr.clubRaw, P, fused: R.fused ? { mode: R.fused.mode, t: R.fused.t, frames: R.fused.frames.slice(0) } : null, club3d: R.club3d || null };
  });
  fs.writeFileSync(out, JSON.stringify(d));
  console.log('wrote', out, d.idx.length, 'frames', d.W, d.H);
  await b.close();
})();
