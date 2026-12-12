// Home with the score line, in four states and on three phones.
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, 'trend'); require('fs').mkdirSync(OUT, { recursive: true });
const URL0 = 'http://127.0.0.1:8777/index.html?nosplash';
const day = (d) => new Date(Date.UTC(2026, 11, 12) - d * 864e5).toISOString();
const sc = [61, 64, 63, 67, 66, 72, 72, 78];
const mk = (n) => sc.slice(-n).map((s, i, a) => ({ id: 'l' + i, kind: 'swing', score: s, scoreV: 2, at: day((a.length - 1 - i) * 6 + 3), tier: 'snapshot', fixes: [] })).reverse();
const STATES = {
  pro: { freeLessonUsed: true, sub: { tier: 'pro', period: 'month', expires: Date.now() + 9e9 }, lessons: mk(8) },
  free: { freeLessonUsed: true, lessons: mk(3) },
  pro1: { freeLessonUsed: true, sub: { tier: 'pro', period: 'month', expires: Date.now() + 9e9 }, lessons: mk(1) },
  new: { lessons: [] },
};
const SIZES = { p14: [390, 844], se: [375, 667], max: [430, 932] };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [sz, [w, hgt]] of Object.entries(SIZES)) for (const [st, wal] of Object.entries(STATES)) {
    if (sz !== 'p14' && st !== 'pro') continue;
    const ctx = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 2 });
    await ctx.addInitScript((wal) => { localStorage.setItem('tourline:intro', '1'); localStorage.setItem('tourline:wallet:v1', JSON.stringify(wal)); }, wal);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(st + ' ' + e.message));
    await p.goto(URL0, { waitUntil: 'networkidle' });
    await p.waitForTimeout(2600);
    const r = await p.evaluate(() => { const t = document.querySelector('.home-trend'), lb = document.querySelector('.home-lib'), tb = document.querySelector('.tabbar, nav'); return { trend: t && [t.clientHeight, t.className], lib: Math.round(lb.getBoundingClientRect().bottom), tab: Math.round(tb.getBoundingClientRect().top), sh: document.scrollingElement.scrollHeight, num: document.querySelector('.ht-num')?.textContent }; });
    console.log(sz, st, JSON.stringify(r));
    await p.screenshot({ path: path.join(OUT, `${sz}-${st}.png`) });
    await ctx.close();
  }
  console.log('ERRORS', errs);
  await b.close();
})();
