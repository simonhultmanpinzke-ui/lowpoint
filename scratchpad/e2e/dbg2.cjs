const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://localhost:8777/?nosplash&intro');
  await p.waitForTimeout(800);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(1200);
  await p.evaluate(() => { window.__muts = 0; new MutationObserver((m) => { window.__muts += m.length; }).observe(document.getElementById('app'), { childList: true }); });
  await p.fill('.name-in', 'Simon');
  await p.click('.tee-btn');
  for (let i = 0; i < 10; i++) {
    await p.waitForTimeout(250);
    console.log(i, await p.evaluate(() => { const d = document.querySelector('.door'); return [getComputedStyle(d).transform, getComputedStyle(d).opacity, d.style.transform, d.style.opacity, window.__muts, document.querySelectorAll('.home').length, !!document.querySelector('.story')].join(' | '); }));
  }
  await b.close();
})();
