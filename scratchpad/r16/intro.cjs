const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [w, hh] = (process.env.VP || '390x844').split('x').map(Number);
  const p = await b.newPage({ viewport: { width: w, height: hh }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash&intro');
  const tag = process.env.TAG || 'p';
  for (let i = 0; i < 7; i++) {
    await p.waitForTimeout(+process.env.WAIT || 2600);
    await p.screenshot({ path: path.join(__dirname, 'intro', `${tag}${i}.png`) });
    await p.keyboard.press('ArrowRight');
  }
  console.log('errs', JSON.stringify(errs));
  await b.close();
})();
