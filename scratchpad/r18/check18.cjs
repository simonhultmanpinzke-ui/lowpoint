// Round 18 checks: home cannot scroll (also with an iPhone's notch and home bar), other screens still scroll.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const fails = [], errs = [];
  const notch = `.home-hd { padding-top: calc(12px + 59px) !important; } .tabbar { padding-bottom: calc(12px + 34px) !important; }
    #app[data-screen="home"] .home { padding-bottom: calc(80px + 34px) !important; }`;
  for (const [w, hh, ins, label] of [[393, 852, notch, 'iPhone 15 with notch'], [375, 667, `.home-hd { padding-top: calc(12px + 20px) !important; }`, 'iPhone SE'], [375, 812, notch.replace('59px', '50px'), 'iPhone 13 mini']]) {
    const p = await b.newPage({ viewport: { width: w, height: hh } });
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => {
      localStorage.setItem('tourline:intro', '1');
      const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
      localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: Date.now(), freeLessonUsed: true, lessons: [
        { id: 'La', kind: 'swing', tier: 'snapshot', at: at(0), score: 74, club: '7i', fixes: [] },
        { id: 'Lb', kind: 'swing', tier: 'snapshot', at: at(2), score: 69, club: 'dr', fixes: [] }] }));
    });
    await p.goto('http://127.0.0.1:8777/index.html?nosplash&debug'); await p.addStyleTag({ content: ins }); await p.waitForTimeout(2000);
    const r = await p.evaluate(() => {
      const se = document.scrollingElement; se.scrollTop = 9999; const sc = se.scrollTop; se.scrollTop = 0;
      const last = Math.max(...['.home-go-row', '.recent'].map((s) => document.querySelector(s)?.getBoundingClientRect().bottom || 0));
      const tab = document.querySelector('.tabbar').getBoundingClientRect().top;
      const top = document.querySelector('.home-top').getBoundingClientRect().bottom, go = document.querySelector('.home-go-row').getBoundingClientRect().top;
      return { sc, last: Math.round(last), tab: Math.round(tab), gap: Math.round(go - top) };
    });
    if (r.sc) fails.push(`${label}: home scrolls ${r.sc}px`);
    if (r.last > r.tab) fails.push(`${label}: content under the tab bar by ${r.last - r.tab}px`);
    if (r.gap < 0) fails.push(`${label}: buttons overlap the greeting by ${-r.gap}px`);
    console.log(label, JSON.stringify(r));
    await p.screenshot({ path: `notch_${w}x${hh}.png` });
    // the library and back: the library can scroll when it is long, home locks again
    await p.click('.home-lib'); await p.waitForTimeout(900);
    const lib = await p.evaluate(() => ({ screen: document.documentElement.dataset.screen, ov: getComputedStyle(document.body).overflowY }));
    if (lib.screen !== 'library' || lib.ov === 'hidden') fails.push(`${label}: library page is locked (${JSON.stringify(lib)})`);
    await p.evaluate(() => window.__tlgo('home')); await p.waitForTimeout(600);
    await p.close();
  }
  // a lesson-length page still scrolls: the progress screen with a body taller than the window
  const p = await b.newPage({ viewport: { width: 390, height: 500 } });
  await p.addInitScript(() => localStorage.setItem('tourline:intro', '1'));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash&debug'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__tlgo('progress')); await p.waitForTimeout(800);
  const pr = await p.evaluate(() => { const se = document.scrollingElement; se.scrollTop = 200; return { sc: se.scrollTop, h: se.scrollHeight, ih: innerHeight, screen: document.documentElement.dataset.screen }; });
  console.log('progress', JSON.stringify(pr));
  if (pr.h > pr.ih && pr.sc === 0) fails.push('progress screen no longer scrolls');
  await p.evaluate(() => window.__tlgo('home')); await p.waitForTimeout(800);
  const hm = await p.evaluate(() => { const se = document.scrollingElement; se.scrollTop = 200; return { sc: se.scrollTop, screen: document.documentElement.dataset.screen }; });
  console.log('back home', JSON.stringify(hm));
  await b.close();
  console.log(JSON.stringify({ fails, errs }));
  console.log(fails.length || errs.length ? 'ROUND 18: FAIL' : 'ROUND 18: PASS');
})();
