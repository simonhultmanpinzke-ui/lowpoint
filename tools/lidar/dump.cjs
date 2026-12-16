// Runs Lowpoint's own analysis on a LiDAR take's video and saves what tools/lidar/compare.mjs needs.
//   node tools/lidar/dump.cjs <video.mp4> <dtl|fo> <out.json> [port]
// Needs the built app served from dist/ (python3 -m http.server 8777 -d dist).
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');

(async () => {
  const [clip, view = 'dtl', out, port = '8777'] = process.argv.slice(2);
  if (!clip || !out || !['dtl', 'fo'].includes(view)) {
    console.error('usage: node tools/lidar/dump.cjs <video.mp4> <dtl|fo> <out.json> [port]');
    process.exit(2);
  }
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto(`http://127.0.0.1:${port}/index.html?debug&nosplash`);
  await p.getByRole('button', { name: 'Analyse a swing' }).click();
  await p.setInputFiles(`#file-${view}`, path.resolve(clip));
  await p.selectOption('#cap', 'real'); // LiDAR takes are filmed in real time (60 fps)
  await p.getByRole('button', { name: 'Continue' }).click();
  console.log('reading the clip');
  await p.waitForSelector('.stage canvas', { timeout: 240000 });
  await p.waitForTimeout(600);
  console.log('marked, analysing');
  await p.getByRole('button', { name: 'Analyse', exact: true }).click();
  const t0 = Date.now();
  const shots = process.env.LIDAR_SHOTS; // folder for a picture of the screen every minute, to see a stuck run
  for (let i = 0; ; i++) {
    try { await p.waitForFunction(() => window.__tl && window.__tl.result && window.__tl.result.views, null, { timeout: 60000 }); break; } catch {
      if (i >= 25) throw new Error('the analysis did not finish in 25 minutes');
      const stage = await p.evaluate(() => (document.querySelector('.process, [data-screen]')?.innerText || document.body.innerText).slice(0, 160).replace(/\s+/g, ' '));
      console.log(`still analysing after ${i + 1} min: ${stage}`);
      if (shots) await p.screenshot({ path: path.join(shots, `dump-${i + 1}.png`) });
    }
  }
  console.log('analysed in', Math.round((Date.now() - t0) / 1000), 's');
  const d = await p.evaluate((view) => {
    const R = window.__tl.result, v = R.views[view], tr = v.tr;
    const P = {};
    for (const [k, q] of Object.entries(R.P || {})) P[k] = { k: q.k, t: q.t, estimated: q.estimated };
    return {
      view, W: tr.W, H: tr.H, t: v.t, lm: tr.lm, world: v.world || tr.world, P, heightM: R.heightM,
      fused: R.fused ? { mode: R.fused.mode, t: R.fused.t, frames: R.fused.frames } : null,
    };
  }, view);
  fs.writeFileSync(out, JSON.stringify(d));
  console.log('wrote', out, d.t.length, 'frames', d.W + 'x' + d.H, 'phases', Object.keys(d.P).join(' '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
