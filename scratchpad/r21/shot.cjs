const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 760, height: 260 }, deviceScaleFactor: 2 });
await p.goto('http://127.0.0.1:8777/' + (process.argv[2] || 'wm.html')); await p.waitForTimeout(800);
await p.screenshot({ path: process.argv[3] || 'wm.png' }); await b.close(); })();
