// Drives the LiDAR test entry with a mocked native plugin: You sheet row, after-take sheet, share, analyse.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ok = (c, m) => console.log(c ? 'ok  ' : 'FAIL', m);
  for (const native of [false, true]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.addInitScript((native) => {
      try { localStorage.setItem('tourline:intro', '1'); } catch {}
      if (!native) return;
      window.__calls = [];
      window.Capacitor = {
        isNativePlatform: () => true,
        convertFileSrc: (u) => { window.__calls.push(['convert', u]); return '/__lidar_test.mp4'; },
        Plugins: { LidarCapture: {
          isAvailable: async () => ({ available: true }),
          record: async () => { window.__calls.push(['record']); return { name: 'lidar-20261216-174500', folder: '/var/mobile/Docs/lidar/lidar-20261216-174500', video: '/var/mobile/Docs/lidar/lidar-20261216-174500/video.mp4', seconds: 6.4, frames: 384, depthFrames: 380, fps: 60 }; },
          share: async (o) => { window.__calls.push(['share', o.folder]); return { shared: true }; },
        } },
      };
    }, native);
    await p.goto('http://127.0.0.1:8777/index.html?debug&nosplash');
    await p.waitForTimeout(800);
    await p.locator('button.avatar').first().click();
    await p.waitForTimeout(500);
    const row = p.getByRole('button', { name: 'LiDAR test recorder' });
    const vis = await row.isVisible().catch(() => false);
    if (!native) { ok(!vis, 'no LiDAR row without the native plugin'); await p.close(); continue; }
    ok(vis, 'LiDAR row shows on a LiDAR phone');
    await p.screenshot({ path: __dirname + '/me.png' });
    await row.click();
    await p.waitForSelector('text=LiDAR take saved', { timeout: 4000 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: __dirname + '/take.png' });
    const txt = await p.locator('.sheet').last().innerText();
    ok(/6\.4 s at 60 fps/.test(txt) && /380 of 384/.test(txt), 'take summary: ' + txt.split('\n').find((l) => /fps/.test(l)));
    await p.getByRole('button', { name: 'Share test files' }).click();
    await p.waitForTimeout(300);
    let calls = await p.evaluate(() => window.__calls);
    ok(calls.some((c) => c[0] === 'share' && c[1].endsWith('lidar-20261216-174500')), 'share asks the phone with the take folder');
    await p.getByRole('button', { name: 'Analyse down the line' }).click();
    await p.waitForTimeout(1500);
    calls = await p.evaluate(() => window.__calls);
    ok(calls.some((c) => c[0] === 'convert' && c[1] === 'file:///var/mobile/Docs/lidar/lidar-20261216-174500/video.mp4'), 'video path converted for the web view');
    const st = await p.evaluate(() => ({ screen: document.getElementById('app').dataset.screen, file: window.__tl.files.dtl && window.__tl.files.dtl.name, size: window.__tl.files.dtl && window.__tl.files.dtl.size, cap: window.__tl.capture, kind: window.__tl.kind }));
    ok(st.screen === 'import' && st.file === 'lidar-20261216-174500.mp4' && st.size > 10000 && st.cap === 'real' && st.kind === 'swing', 'import screen has the take as down the line: ' + JSON.stringify(st));
    await p.screenshot({ path: __dirname + '/import.png' });
    await p.close();
  }
  await b.close();
})();
