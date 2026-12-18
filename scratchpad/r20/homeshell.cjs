// Home inside the computer's phone shell: node homeshell.cjs <url> <out.png> [pro=1] [n=8] [w] [h]
const { chromium } = require('playwright');
(async () => {
  const [url, out, pro = '1', n = '8', w = '1280', hh = '900'] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: +w, height: +hh } });
  await ctx.addInitScript(({ pro, n }) => {
    const day = 864e5, now = Date.now(), sc = [60, 63, 62, 66, 65, 71, 71, 78].slice(-n);
    const lessons = sc.map((s, i) => ({ id: 'L' + i, kind: 'swing', score: s, scoreV: 2, at: new Date(now - (sc.length - i) * 6 * day).toISOString(), title: 'Swing', views: ['fo', 'dtl'] })).reverse();
    try {
      localStorage.setItem('tourline:intro', '1');
      localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: now, freeLessonUsed: true, credits: { lesson: 0, indepth: 0, upgrade: 0 }, sub: pro === '1' ? { tier: 'pro', period: 'year', productId: 'pro.year', expires: now + 300 * day, trial: false } : null, allowance: { month: '', used: 0 }, lessons, xp: 0, streak: { count: 0, last: '', best: 0 }, badges: {}, drills: {}, purchases: [] }));
    } catch {}
  }, { pro, n: +n });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url + '?nosplash');
  await p.waitForTimeout(4500);
  const info = await p.evaluate(() => { const f = document.querySelector('iframe'); const d = f ? f.contentDocument : document; const t = d.querySelector('.home-trend'); return t ? { cls: t.className, h: t.clientHeight, w: t.clientWidth } : null; });
  console.log(JSON.stringify(info));
  await p.screenshot({ path: out });
  console.log('ERRORS', errs);
  await b.close();
})();
