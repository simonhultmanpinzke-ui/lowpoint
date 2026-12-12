// Round 14 checks. Home part runs on its own: `node check14.cjs home`.
// Lesson part is a function body sent to the live driver: `node check14.cjs lesson-js` prints it.
const { chromium } = require('playwright');
const path = require('path');
const URL = 'http://127.0.0.1:8777/index.html?nosplash';

async function homeChecks() {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const fails = [], errs = [];
  for (const [w, hgt, theme] of [[390, 844, 'light'], [390, 664, 'light'], [1440, 900, 'light'], [390, 844, 'dark']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 1, colorScheme: theme });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${w}x${hgt}: ${e.message}`));
    await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
    await p.goto(URL); await p.waitForTimeout(2500);
    const r = await p.evaluate(() => {
      const q = (s) => document.querySelector(s), box = (el) => el && el.getBoundingClientRect();
      const btns = [...document.querySelectorAll('button.home-go')];
      const tab = box(q('.tabbar') || q('nav'));
      return {
        stage: !!q('.home-stage'), stage3d: !!q('.home-stage .demo3d-box'), doors: document.querySelectorAll('.door').length,
        n: btns.length, labels: btns.map((x) => x.getAttribute('aria-label')),
        lastBottom: btns.length ? box(btns[btns.length - 1]).bottom : null, tabTop: tab ? tab.top : null,
        stageLeft: q('.home-stage') ? box(q('.home-stage')).left : null, btnRight: btns.length ? Math.max(...btns.map((x) => box(x).right)) : null,
        stageBottom: q('.home-stage') ? box(q('.home-stage')).bottom : null, firstTop: btns.length ? box(btns[0]).top : null,
      };
    });
    const tag = `${w}x${hgt} ${theme}`;
    if (!r.stage || !r.stage3d) fails.push(`${tag}: no .home-stage with .demo3d-box`);
    if (r.doors) fails.push(`${tag}: ${r.doors} .door left`);
    if (r.n !== 2 || r.labels[0] !== 'Analyse a swing' || r.labels[1] !== 'Analyse a putt') fails.push(`${tag}: buttons ${JSON.stringify(r.labels)}`);
    if (w < 900 && r.tabTop != null && r.lastBottom > r.tabTop) fails.push(`${tag}: Putt button bottom ${r.lastBottom} under tab bar top ${r.tabTop}`);
    if (w < 900 && r.stageBottom > r.firstTop) fails.push(`${tag}: stage overlaps the buttons`);
    if (w >= 900 && !(r.stageLeft >= r.btnRight)) fails.push(`${tag}: stage left ${r.stageLeft} not right of buttons ${r.btnRight}`);
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ fails, errs }, null, 1));
  console.log(fails.length || errs.length ? 'HOME: FAIL' : 'HOME: PASS');
}

// runs inside the lesson page (phone width first, desktop after the driver resizes)
const lessonPhone = `(() => {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const f = [];
  const vid = q('.lesson-video'); if (!vid) f.push('no .lesson-video'); else if (!vid.firstElementChild?.matches('section.player')) f.push('player is not first in .lesson-video');
  const main = q('.lesson-main'), strip = q('.score-strip'), focus = q('.focus');
  if (!strip) f.push('no .score-strip'); else {
    if (!(strip.compareDocumentPosition(focus) & Node.DOCUMENT_POSITION_FOLLOWING)) f.push('strip not before focus');
    if (!q('.score-strip .dial')) f.push('no dial in strip');
    const more = q('.strip-more'); if (!more || !more.hidden) f.push('strip-more not hidden at start');
    q('.strip-head').click();
    if (more && more.hidden) f.push('strip-more did not open');
    if (more && !/Where the points went/.test(more.textContent)) f.push('no points-went in strip-more');
    if (more && !/Judged as/.test(more.textContent)) f.push('no judged-as in strip-more');
    q('.strip-head').click();
  }
  const rows = qa('.fix-row'); if (rows.length !== 3) f.push('rows ' + rows.length);
  const exp = () => rows.map((r) => q('.fr-head', r)?.getAttribute('aria-expanded'));
  if (JSON.stringify(exp()) !== '["true","false","false"]') f.push('start open ' + JSON.stringify(exp()));
  if (rows[1]) { q('.fr-head', rows[1]).click(); if (JSON.stringify(exp()) !== '["false","true","false"]') f.push('after click ' + JSON.stringify(exp())); }
  const w = rows[1] && q('.fr-watch', rows[1]); if (!w) f.push('no watch in row 1'); else { window.__tl.ws.sel = 'P1'; w.click(); if (window.__tl.ws.sel === 'P1') f.push('watch did not move the player'); }
  const pb = qa('.prail button'); if (new Set(pb.map((b) => b.offsetTop)).size !== 1) f.push('prail rows ' + new Set(pb.map((b) => b.offsetTop)).size);
  const tr = ['button[aria-label="Previous frame"]', 'button[aria-label="Play"],button[aria-label="Pause"]', 'button[aria-label="Next frame"]', '.timeline', 'select.speed'].map((s) => q('.player ' + s.split(',').join(',.player ')));
  if (tr.some((x) => !x)) f.push('transport parts missing'); else { const tops = tr.map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }); if (Math.max(...tops) - Math.min(...tops) > 12) f.push('transport not one row ' + tops.map(Math.round)); }
  const dr = q('.fix-drill'); if (dr) { const bg = getComputedStyle(dr).backgroundColor; if (!/rgba\\(0, 0, 0, 0\\)|transparent/.test(bg)) f.push('drill has a box ' + bg); }
  const nx = q('.next-card .sec-tab b'); if (!nx || nx.textContent !== '02') f.push('next tab ' + (nx && nx.textContent));
  return f;
})()`;
const lessonDesk = `(() => {
  const q = (s) => document.querySelector(s); const f = [];
  const v = q('.lesson-video'), s = q('.score-strip');
  if (!v || getComputedStyle(v).position !== 'sticky') f.push('video column not sticky');
  if (v && s && !(s.getBoundingClientRect().left >= v.getBoundingClientRect().right)) f.push('strip not right of video');
  const ctl = q('.player .transport'); if (ctl && ctl.getBoundingClientRect().bottom > innerHeight) f.push('controls below the fold ' + Math.round(ctl.getBoundingClientRect().bottom));
  return f;
})()`;

if (process.argv[2] === 'home') homeChecks();
else if (process.argv[2] === 'lesson-phone') process.stdout.write(lessonPhone);
else if (process.argv[2] === 'lesson-desk') process.stdout.write(lessonDesk);
