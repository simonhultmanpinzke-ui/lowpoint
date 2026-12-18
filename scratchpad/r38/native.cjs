// The recorder in the "iPhone app" with a stand-in for the native camera (SwingCameraPlugin): a looping
// swing video plays as the camera, the stand-in sends the grey box ~30 times a second on its own clock and
// hands back a clip file when asked. Checks: 240 fps by default, Auto keeps each swing, Manual, settings.
// Usage: node native.cjs <tag> <seconds> [mode] [savedPrefsJSON]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [tag = 'a', secs = '30', mode = 'auto', saved = ''] = process.argv.slice(2);
  const clipFile = path.resolve(__dirname, '../r34/swing_rt.mp4');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.route('**/__swingcam/**', (r) => r.fulfill({ path: clipFile, contentType: 'video/mp4' }));
  await ctx.addInitScript(([m, savedPrefs]) => {
    try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('lowpoint:recorder', savedPrefs || JSON.stringify({ mode: m })); } catch {}
    window.__lpRecLog = []; window.__lpRecE = [];
    const calls = window.__camCalls = [];
    const listeners = {};
    let box = { x: 0.15, y: 0.11, w: 0.7, h: 0.78 }, timer = 0, vid = null, fps = 0;
    const OFF = 5000; // the camera's clock is not the page's
    const camT = () => performance.now() / 1000 + OFF;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    const begin = () => {
      vid = document.createElement('video');
      vid.muted = true; vid.loop = true; vid.playsInline = true; vid.src = '/__swingcam/swing.mp4';
      vid.play().catch(() => {});
      timer = setInterval(() => {
        if (!vid || vid.readyState < 2) return;
        const vw = vid.videoWidth, vh = vid.videoHeight, W = 60;
        const sx = box.x * vw, sy = box.y * vh, sw = box.w * vw, sh = box.h * vh;
        const H = Math.max(8, Math.round(W * sh / sw));
        cv.width = W; cv.height = H;
        cx.drawImage(vid, sx, sy, sw, sh, 0, 0, W, H);
        const px = cx.getImageData(0, 0, W, H).data;
        let bin = '';
        for (let i = 0; i < W * H; i++) bin += String.fromCharCode((px[i * 4] * 77 + px[i * 4 + 1] * 151 + px[i * 4 + 2] * 28) >> 8);
        (listeners.frame || []).forEach((f) => f({ t: camT(), w: W, h: H, g: btoa(bin) }));
      }, 1000 / 30);
    };
    const end = () => { clearInterval(timer); timer = 0; if (vid) { vid.pause(); vid.removeAttribute('src'); vid = null; } };
    const plugin = {
      formats: async (o) => { calls.push(['formats', o.facing]); return { available: true, q720: [30, 60, 120, 240], q1080: [30, 60, 120] }; },
      addListener: async (ev, fn) => { (listeners[ev] ||= []).push(fn); return { remove: async () => { listeners[ev] = listeners[ev].filter((x) => x !== fn); } }; },
      start: async (o) => { calls.push(['start', o]); end(); fps = Math.min(o.fps, 240); begin(); return { fps, width: 720, height: 1280, quality: o.quality }; },
      layout: async (r) => { calls.push(['layout', Math.round(r.w), Math.round(r.h)]); },
      setBox: async (bx) => { box = bx; calls.push(['setBox', +bx.x.toFixed(3), +bx.y.toFixed(3), +bx.w.toFixed(3), +bx.h.toFixed(3)]); },
      mark: async () => { calls.push(['mark']); return { t: camT() }; },
      clip: async ({ from, to }) => {
        calls.push(['clip', +from.toFixed(2), +to.toFixed(2), +camT().toFixed(2)]);
        while (camT() < to) await new Promise((r) => setTimeout(r, 50));
        return { path: '/__swingcam/clip.mp4', start: Math.floor(from), end: Math.ceil(to), fps, width: 720, height: 1280 };
      },
      discard: async () => { calls.push(['discard']); },
      snapshot: async () => { if (!vid || vid.readyState < 2) return {}; const c = document.createElement('canvas'); c.width = 270; c.height = 375; c.getContext('2d').drawImage(vid, 0, 0, 270, 375); return { data: c.toDataURL('image/jpeg', 0.7) }; },
      stop: async () => { calls.push(['stop']); end(); },
    };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { SwingCamera: plugin }, convertFileSrc: (u) => u.replace(/^file:\/\//, '') };
  }, [mode, saved]);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Film a swing' }).click();
  await p.waitForTimeout(2500);
  const look = () => p.evaluate(() => ({
    info: document.querySelector('.rec-info')?.textContent, status: document.querySelector('.rec-status')?.textContent,
    n: document.querySelector('.rec-tray-n')?.textContent || '0', native: document.querySelector('.recorder')?.classList.contains('native-cam'),
    under: document.documentElement.classList.contains('lp-cam-under'), bodyBg: getComputedStyle(document.body).backgroundColor,
    stageBg: getComputedStyle(document.querySelector('.rec-stage')).backgroundColor,
  }));
  console.log('opened', JSON.stringify(await look()));
  await p.screenshot({ path: `${__dirname}/nat-${tag}-open.png` });
  const t0 = Date.now();
  if (mode === 'manual') {
    await p.getByRole('button', { name: 'Record', exact: true }).click();
    await p.waitForTimeout(3500);
    console.log('filming', JSON.stringify(await look()));
    await p.getByRole('button', { name: 'Stop recording' }).click();
    await p.waitForTimeout(2500);
    console.log('manual', JSON.stringify(await look()));
  }
  while (mode === 'auto' && Date.now() - t0 < +secs * 1000) {
    await p.waitForTimeout(3000);
    console.log(((Date.now() - t0) / 1000).toFixed(1), JSON.stringify(await look()));
  }
  // settings: the frame-rate row
  await p.getByRole('button', { name: 'Recording settings' }).click();
  await p.waitForTimeout(600);
  const rates = await p.evaluate(() => [...document.querySelectorAll('.rec-set')].map((r) => ({ k: r.querySelector('b')?.textContent, note: r.querySelector('span')?.textContent, opts: [...r.querySelectorAll('button')].map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '*' : '')) })).filter((r) => r.k === 'Frame rate'));
  console.log('settings', JSON.stringify(rates));
  await p.screenshot({ path: `${__dirname}/nat-${tag}-settings.png` });
  await p.getByRole('button', { name: '120 fps' }).click();
  await p.waitForTimeout(1500);
  console.log('after 120', JSON.stringify(await p.evaluate(() => ({ info: document.querySelector('.rec-info')?.textContent, pressed: [...document.querySelectorAll('.rec-set button[aria-pressed="true"]')].map((x) => x.textContent), prefs: localStorage.getItem('lowpoint:recorder') }))));
  const rows = await p.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('lowpoint-library', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (!db.objectStoreNames.contains('clips')) return [];
    const all = await new Promise((res) => { const q = db.transaction('clips').objectStore('clips').getAll(); q.onsuccess = () => res(q.result); });
    return all.map((r) => ({ view: r.view, swingAt: +(r.swingAt || 0).toFixed(2), size: r.blob.size, fps: r.fps }));
  });
  console.log('library', JSON.stringify(rows));
  const calls = await p.evaluate(() => window.__camCalls.filter((c) => c[0] !== 'layout' || true));
  console.log('calls', JSON.stringify(calls.filter((c) => c[0] !== 'setBox').slice(0, 40)), 'setBox', JSON.stringify(calls.filter((c) => c[0] === 'setBox').slice(-1)));
  console.log('log', JSON.stringify(await p.evaluate(() => window.__lpRecLog)));
  console.log('ERRORS', errs);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
