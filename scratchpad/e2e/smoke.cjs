const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto('http://localhost:8777/index.html'); await p.waitForTimeout(4000);
  await p.mouse.click(195, 600); await p.waitForTimeout(2500);
  await p.screenshot({ path: '/tmp/claude-0/s/895735921151/scratchpad/e2e/smoke.png' });
  console.log('errors:', errs.length ? errs.join('\n') : 'none');
  await b.close();
})();
