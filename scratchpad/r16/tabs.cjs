const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(1200);
  const scr = () => p.evaluate(() => document.querySelector('#app, [data-screen]')?.dataset.screen);
  const r = await p.evaluate(() => { const b = document.querySelector('.tabbar-in').getBoundingClientRect(); return { x: b.left, w: b.width, y: b.top + b.height / 2 }; });
  await p.screenshot({ path: path.join(__dirname, 'tabs0.png'), clip: { x: 0, y: 760, width: 390, height: 84 } });
  // slide from Home to Lessons
  await p.mouse.move(r.x + r.w / 6, r.y); await p.mouse.down();
  for (let k = 1; k <= 10; k++) { await p.mouse.move(r.x + r.w / 6 + (r.w / 3) * k / 10, r.y); await p.waitForTimeout(20); }
  await p.waitForTimeout(250);
  await p.screenshot({ path: path.join(__dirname, 'tabs1.png'), clip: { x: 0, y: 760, width: 390, height: 84 } });
  await p.mouse.up(); await p.waitForTimeout(700);
  console.log('after slide:', await scr());
  // tap Home
  await p.mouse.click(r.x + r.w / 6, r.y); await p.waitForTimeout(700);
  console.log('after tap:', await scr());
  console.log('labels:', await p.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.getAttribute('aria-label') + ':' + t.textContent.trim()).join(',')));
  console.log('errs', JSON.stringify(errs));
  await b.close();
})();
