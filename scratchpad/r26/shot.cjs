const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: Number(process.argv[4] || 1200), height: Number(process.argv[5] || 400) } });
  await p.goto('http://127.0.0.1:8777/' + process.argv[2]); await p.waitForTimeout(400); await p.screenshot({ path: process.argv[3], fullPage: true }); await b.close(); })();
