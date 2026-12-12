const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch (e) {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  // skip intro if shown
  for (const t of ['Skip', 'Skip intro', 'Get started']) { const l = p.getByRole('button', { name: t }); if (await l.count()) { await l.first().click().catch(()=>{}); await p.waitForTimeout(600); } }
  await p.screenshot({ path: process.argv[2] || 'home.png' });
  const r = await p.evaluate(() => { const a = document.querySelector('.home-wm .wm, .brand .wm'); if (!a) return null; const l = a.querySelector('.wm-low').getBoundingClientRect(), t = a.querySelector('.wm-pt').getBoundingClientRect(); return { low: [l.width, l.height], pt: [t.width, t.height], fs: [getComputedStyle(a.querySelector('.wm-low')).fontSize, getComputedStyle(a.querySelector('.wm-pt')).fontSize] }; });
  console.log(JSON.stringify(r));
  await b.close();
})();
