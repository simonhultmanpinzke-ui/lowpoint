// The camera screen with a simulated camera playing a swing on a loop: does Auto keep each swing?
// Usage: node rec.cjs <tag> <seconds> [y4m] [mode]
const { chromium } = require('playwright');
(async () => {
  const [tag = 'a', secs = '30', y4m = `${__dirname}/swing_rt.y4m`, mode = 'auto'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] });
  await ctx.addInitScript((m) => { try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('lowpoint:recorder', JSON.stringify({ mode: m })); } catch {} window.__lpRecLog = []; window.__lpRecE = []; }, mode);
  const p = await ctx.newPage();
  const errs = [], logs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); else if (/^\[rec\]/.test(m.text())) logs.push(m.text()); });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Film a swing' }).click();
  const t0 = Date.now();
  let k = 0;
  if (mode === 'manual') {
    // press record, film a few seconds, stop: one clip
    await p.waitForTimeout(3000);
    await p.getByRole('button', { name: 'Record', exact: true }).click();
    await p.waitForTimeout(4000);
    await p.screenshot({ path: `${__dirname}/rec-${tag}-filming.png` });
    await p.getByRole('button', { name: 'Stop recording' }).click();
    await p.waitForTimeout(2500);
    console.log('manual', JSON.stringify(await p.evaluate(() => ({ status: document.querySelector('.rec-status')?.textContent, n: document.querySelector('.rec-tray-n')?.textContent || '0' }))));
  }
  while (Date.now() - t0 < +secs * 1000) {
    await p.waitForTimeout(2500);
    const st = await p.evaluate(() => ({ status: document.querySelector('.rec-status')?.textContent, n: document.querySelector('.rec-tray-n')?.textContent || '0', replay: !document.querySelector('.rec-replay')?.hidden, info: document.querySelector('.rec-info')?.textContent }));
    console.log(((Date.now() - t0) / 1000).toFixed(1), JSON.stringify(st));
    if (k < 12) await p.screenshot({ path: `${__dirname}/rec-${tag}-${k++}.png` });
  }
  const rows = await p.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('lowpoint-library', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (!db.objectStoreNames.contains('clips')) return [];
    const all = await new Promise((res) => { const q = db.transaction('clips').objectStore('clips').getAll(); q.onsuccess = () => res(q.result); });
    return all.map((r) => ({ id: r.id, view: r.view, rec: r.recorded, swingAt: +(r.swingAt || 0).toFixed(2), size: r.blob.size, type: r.type }));
  });
  console.log('library', JSON.stringify(rows));
  console.log('log', JSON.stringify(await p.evaluate(() => window.__lpRecLog)));
  const E = await p.evaluate(() => window.__lpRecE);
  require('fs').writeFileSync(`${__dirname}/energy-${tag}.json`, JSON.stringify(E));
  console.log('ERRORS', errs);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
