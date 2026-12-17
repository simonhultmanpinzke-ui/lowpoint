// Home with eight swing lessons and Pro, on a phone: node homeshot.cjs <url> <out.png>
const { chromium, devices } = require('playwright');
(async () => {
  const [url, out] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    const day = 864e5, now = Date.now(), sc = [60, 63, 62, 66, 65, 71, 71, 78];
    const lessons = sc.map((s, i) => ({ id: 'L' + i, kind: 'swing', score: s, scoreV: 2, at: new Date(now - (sc.length - i) * 6 * day).toISOString(), title: 'Swing', views: ['fo', 'dtl'] })).reverse();
    try {
      localStorage.setItem('tourline:intro', '1');
      localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: now, freeLessonUsed: true, credits: { lesson: 0, indepth: 0, upgrade: 0 }, sub: { tier: 'pro', period: 'year', productId: 'pro.year', expires: now + 300 * day, trial: false }, allowance: { month: '', used: 0 }, lessons, xp: 0, streak: { count: 0, last: '', best: 0 }, badges: {}, drills: {}, purchases: [] }));
    } catch {}
  });
  await p.goto(url + (url.includes('?') ? '&' : '?') + 'nosplash');
  await p.waitForTimeout(3500);
  await p.screenshot({ path: out });
  console.log('ERRORS', errs);
  await b.close();
})();
