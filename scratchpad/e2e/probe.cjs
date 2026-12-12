const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html');
  await p.waitForTimeout(900);
  console.log(await p.evaluate(() => { const out=[]; for (let x=158;x<172;x+=2) for (let y=545;y<560;y+=2) for (const e of document.elementsFromPoint(x,y)) out.push(e.tagName+'.'+(e.getAttribute('class')||'')); return [...new Set(out)]; }));
  await b.close();
})();
