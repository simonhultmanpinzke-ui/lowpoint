// The Home score chart at phone heights: node homeheights.cjs <url> [pro]
const { chromium } = require('playwright');
(async () => {
  const [url, pro = '1'] = process.argv.slice(2);
  const b = await chromium.launch();
  const out = [];
  for (const hgt of [560, 600, 640, 680, 720, 760, 800, 844]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: hgt }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
    await ctx.addInitScript(({ pro }) => {
      const day = 864e5, now = Date.now(), sc = [60, 63, 62, 66, 65, 71, 71, 78];
      const lessons = sc.map((s, i) => ({ id: 'L' + i, kind: 'swing', score: s, scoreV: 2, at: new Date(now - (sc.length - i) * 6 * day).toISOString(), title: 'Swing', views: ['fo', 'dtl'] })).reverse();
      try { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: now, freeLessonUsed: true, credits: { lesson: 0, indepth: 0, upgrade: 0 }, sub: pro === '1' ? { tier: 'pro', period: 'year', productId: 'pro.year', expires: now + 300 * day, trial: false } : null, allowance: { month: '', used: 0 }, lessons, xp: 0, streak: { count: 0, last: '', best: 0 }, badges: {}, drills: {}, purchases: [] })); } catch {}
    }, { pro });
    const p = await ctx.newPage();
    await p.goto(url + '?nosplash'); await p.waitForTimeout(2500);
    const i = await p.evaluate(() => { const t = document.querySelector('.home-trend'); return t ? `${t.clientHeight}px ${t.className.replace('home-trend', '').trim() || 'chart'}` : 'none'; });
    out.push(`${hgt}: ${i}`);
    if (process.env.SHOT && +process.env.SHOT === hgt) await p.screenshot({ path: process.env.OUT });
    await ctx.close();
  }
  console.log(out.join(' | '));
  await b.close();
})();
