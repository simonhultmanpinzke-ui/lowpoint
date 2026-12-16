// The phone a computer shows: screenshots at a few window sizes, and checks of what runs inside it.
// Usage: node shell.cjs <tag> <w> <h> [screenW screenH] [mouse]
const { chromium } = require('playwright');
(async () => {
  const [tag, W, H, SW, SH] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: +W, height: +H }, screen: { width: +(SW || W), height: +(SH || H) }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8778/index.html?nosplash');
  await p.waitForTimeout(3000);
  const info = await p.evaluate(() => {
    const f = document.querySelector('iframe[name="lp-phone"]');
    if (!f) return { shell: false, w: innerWidth, h: innerHeight, sim: document.documentElement.classList.contains('phone-sim'), scroll: document.scrollingElement.scrollHeight };
    const d = f.contentDocument, w = f.contentWindow;
    return { shell: true, inner: [w.innerWidth, w.innerHeight], sim: d.documentElement.classList.contains('phone-sim'),
      sat: w.getComputedStyle(d.documentElement).getPropertyValue('--sat'), screen: d.getElementById('app')?.dataset.screen,
      scrollH: d.scrollingElement.scrollHeight, tabbar: !!d.querySelector('.tabbar'), transform: document.querySelector('.lp-phone').style.transform,
      hoverRule: [...d.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => r.media && /hover: hover/.test(r.media.mediaText)); } catch { return false; } }) };
  });
  console.log(tag, JSON.stringify(info));
  await p.screenshot({ path: `${__dirname}/live-${tag}.png` });
  if (errs.length) console.log('ERRORS', errs);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
