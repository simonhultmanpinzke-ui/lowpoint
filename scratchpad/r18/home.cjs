// Round 18: the home screen must fit one screen with no scrolling. Measures it at phone and desktop sizes,
// with and without past lessons, and takes screenshots: node home.cjs [tag]
const { chromium } = require('playwright'); const path = require('path');
const SIZES = [[320, 568], [360, 640], [375, 667], [390, 664], [390, 844], [393, 852], [430, 932], [768, 1024], [1280, 720], [1440, 900]];
(async () => {
  const tag = process.argv[2] || 'now';
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const rows = [], errs = [];
  for (const withPast of [false, true]) for (const [w, hh] of SIZES) {
    const ctx = await b.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${w}x${hh}: ${e.message}`));
    await p.addInitScript((past) => {
      localStorage.setItem('tourline:intro', '1');
      if (!past) return;
      const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
      localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: Date.now(), freeLessonUsed: true, lessons: [
        { id: 'La', kind: 'swing', tier: 'snapshot', at: at(0), score: 74, club: '7i', fixes: [] },
        { id: 'Lb', kind: 'swing', tier: 'snapshot', at: at(2), score: 69, club: 'dr', fixes: [] },
        { id: 'Lc', kind: 'putt', tier: 'snapshot', at: at(5), score: 81, fixes: [] }] }));
    }, withPast);
    await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(2200);
    const r = await p.evaluate(() => {
      const q = (s) => document.querySelector(s), bx = (s) => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
      const se = document.scrollingElement;
      const before = se.scrollTop; se.scrollTop = 9999; const canScroll = se.scrollTop; se.scrollTop = before;
      return { scrollH: se.scrollHeight, innerH: innerHeight, canScroll, top: bx('.home-top'), go: bx('.home-go-row'), recent: bx('.recent'), tab: bx('.tabbar'), greet: bx('.greet') };
    });
    rows.push({ w, h: hh, past: withPast, ...r });
    await p.screenshot({ path: path.join(__dirname, `${tag}_${w}x${hh}${withPast ? '_past' : ''}.png`) });
    await ctx.close();
  }
  await b.close();
  for (const r of rows) {
    const lastBottom = Math.max(r.go?.bottom || 0, r.recent?.bottom || 0);
    const hidden = r.tab ? lastBottom - r.tab.top : 0;
    console.log(`${String(r.w).padStart(4)}x${String(r.h).padEnd(4)} ${r.past ? 'past' : '    '} scroll ${String(r.canScroll).padStart(4)}  content ends ${lastBottom}  tab top ${r.tab?.top ?? '-'}  ${hidden > 0 ? 'UNDER TAB ' + hidden : 'ok'}`);
  }
  if (errs.length) console.log('ERRORS', errs);
})();
