// The three Home drawings made big side by side, sampled through their loops: swing, putt, self analysis.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 800, height: 900 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash');
  await p.waitForTimeout(1200);
  await p.addStyleTag({ content: `
    #big{position:fixed;inset:0;z-index:98;background:#777;display:flex;gap:6px;padding:6px;align-items:flex-start}
    #big .cell{width:256px;height:224px;display:flex;align-items:center;justify-content:center}
    #big .c0{background:#141414;color:#F2EDE3} #big .c1{background:#e8e1d6;color:#141414} #big .c2{background:#F2EDE3;color:#141414}
    #big .hg-ic{width:256px!important;height:224px!important}` });
  await p.evaluate(() => {
    const big = document.createElement('div'); big.id = 'big';
    ['.home-go-swing .hg-ic', '.home-go-putt .hg-ic', '.home-lib .hg-ic'].forEach((q, i) => {
      const c = document.createElement('div'); c.className = 'cell c' + i; c.append(document.querySelector(q)); big.append(c);
    });
    document.body.append(big);
  });
  const el = p.locator('#big');
  const n = +(process.argv[2] || 12), step = +(process.argv[3] || 300);
  for (let i = 0; i < n; i++) { await el.screenshot({ path: `${__dirname}/ib-${String(i).padStart(2, '0')}.png`, clip: undefined }); await p.waitForTimeout(step); }
  await b.close();
})();
