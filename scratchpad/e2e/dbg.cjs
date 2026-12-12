const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +process.argv[2], height: +process.argv[3] } });
  await p.addInitScript(() => { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:prefs', JSON.stringify({ name: 'Simon' })); });
  await p.goto('http://localhost:8777/?nosplash');
  await p.waitForTimeout(1500);
  console.log(await p.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return [sel, Math.round(b.top), Math.round(b.bottom), cs.minHeight, cs.paddingBottom]; };
    return JSON.stringify([r('#app'), r('.home-hd'), r('.home'), r('.home-top'), r('.doors'), r('.tabbar'), document.documentElement.scrollHeight]);
  }));
  await b.close();
})();
