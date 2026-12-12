const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => {
    localStorage.setItem('tourline:intro', '1');
    const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
    localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: Date.now(), freeLessonUsed: true, lessons: [
      { id: 'La', kind: 'swing', tier: 'snapshot', at: at(0), score: 74, club: '7i', fixes: [] },
      { id: 'Lb', kind: 'swing', tier: 'snapshot', at: at(2), score: 69, club: 'dr', fixes: [] },
      { id: 'Lc', kind: 'putt', tier: 'snapshot', at: at(5), score: 81, fixes: [] }] }));
  });
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(2600);
  await p.screenshot({ path: process.argv[2] });
  await b.close();
})();
