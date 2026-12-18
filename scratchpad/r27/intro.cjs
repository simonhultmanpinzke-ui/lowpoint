// Screenshots the intro's opening scene (the 3D golfer) at phone size over a few seconds.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash' + (process.argv[2] || ''));
  const tag = process.argv[3] || 'a';
  for (const ms of [2500, 4000, 5500, 7000]) {
    await p.waitForTimeout(ms === 2500 ? 2500 : 1500);
    await p.screenshot({ path: `${__dirname}/../r27/intro-${tag}-${ms}.png` });
  }
  await b.close();
})();
