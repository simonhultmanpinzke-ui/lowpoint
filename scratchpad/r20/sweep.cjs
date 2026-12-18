// Trial-and-error sweep of the screens around the analysis, on a phone: every button, sheet and odd input,
// collecting page errors and screenshots.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const OUT = path.join(__dirname, 'sweep');
const URL0 = 'http://127.0.0.1:8777/index.html?debug&nosplash';
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${m.type()}] ` + m.text().slice(0, 240)); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 400)));
  await p.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e.message).split('\n')[0]); } };
  const log = (...a) => console.log('     ', ...a);
  await p.goto(URL0); await p.waitForTimeout(1500);
  await step('home fits without scrolling', async () => { const r = await p.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ih: innerHeight })); log(JSON.stringify(r)); await shot('01-home'); });
  await step('library (empty)', async () => { await p.getByRole('button', { name: 'Library', exact: true }).click(); await p.waitForTimeout(900); await shot('02-library'); log(await p.locator('main').innerText()); });
  await step('library empty button goes home', async () => { await p.getByRole('button', { name: 'Analyse a swing' }).first().click(); await p.waitForTimeout(800); log(await p.evaluate(() => document.getElementById('app').dataset.screen)); });
  await step('lessons tab (empty)', async () => { await p.getByRole('button', { name: 'Lessons' }).click(); await p.waitForTimeout(900); await shot('03-lessons'); });
  await step('me sheet', async () => { await p.getByRole('button', { name: 'Me', exact: true }).click(); await p.waitForTimeout(700); await shot('04-me'); });
  await step('me: bad height is put back', async () => { const hgt = p.locator('.me-h'); await hgt.fill('999'); await hgt.press('Tab'); log('height now', await hgt.inputValue()); });
  await step('me: name change', async () => { const n = p.locator('.me-name'); await n.fill('Simon'); await n.press('Tab'); });
  await step('me: close sheet', async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(600); log(await p.evaluate(() => document.querySelector('.sheet') ? 'sheet still open' : 'closed')); await p.getByRole('button', { name: 'Home', exact: true }).click(); await p.waitForTimeout(1200); await shot('05-home-named'); log(await p.locator('.greet').innerText()); });
  await step('plans sheet', async () => { await p.locator('.pill.plans, .tier-chip').first().click(); await p.waitForTimeout(700); await shot('06-plans'); });
  await step('plans: monthly', async () => { await p.getByRole('button', { name: /^Monthly/ }).click(); await p.waitForTimeout(300); await shot('07-plans-monthly'); });
  await step('plans: buy test monthly', async () => { await p.getByRole('button', { name: 'Join Pro' }).click(); await p.waitForTimeout(600); await shot('08-confirm'); await p.getByRole('button', { name: 'Confirm test purchase' }).click(); await p.waitForTimeout(1200); await shot('09-after-buy'); });
  await step('plans: reopen shows your plan, end test', async () => { await p.getByRole('button', { name: 'Pro', exact: true }).click(); await p.waitForTimeout(700); await p.getByRole('button', { name: /^Monthly/ }).click(); await p.waitForTimeout(300); await shot('10-plans-pro'); await p.getByRole('button', { name: 'End test subscription' }).click(); await p.waitForTimeout(400); await shot('11-plans-ended'); log(await p.locator('.plan.is-gold .btn').innerText()); await p.keyboard.press('Escape'); await p.waitForTimeout(500); });
  await step('stacked sheets: me then plans keeps the page locked', async () => {
    await p.getByRole('button', { name: /You: name/ }).click(); await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Plans and restore purchases' }).click(); await p.waitForTimeout(700);
    log('plans open, page locked:', await p.evaluate(() => document.body.classList.contains('sheet-open')), 'sheets:', await p.locator('.scrim:not(.out)').count());
    await p.getByRole('button', { name: 'Start free trial' }).click(); await p.waitForTimeout(600);
    log('confirm on top, sheets:', await p.locator('.scrim:not(.out)').count());
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    log('after Escape, sheets left:', await p.locator('.scrim:not(.out)').count(), 'locked:', await p.evaluate(() => document.body.classList.contains('sheet-open')));
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    log('after 2nd Escape, sheets left:', await p.locator('.scrim:not(.out)').count(), 'locked:', await p.evaluate(() => document.body.classList.contains('sheet-open')));
  });
  await step('landscape phone home', async () => { await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(800); await shot('21-home-landscape'); const r = await p.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ih: innerHeight, ov: getComputedStyle(document.documentElement).overflow })); log(JSON.stringify(r)); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500); });
  await step('terms and privacy', async () => { await p.goto(URL0 + '#terms'); await p.waitForTimeout(900); await shot('12-terms'); await p.goto(URL0 + '#privacy'); await p.waitForTimeout(900); await shot('13-privacy'); await p.goBack(); await p.waitForTimeout(800); log('after back', await p.evaluate(() => document.getElementById('app').dataset.screen)); });
  await p.goto(URL0); await p.waitForTimeout(1200);
  await step('swing import', async () => { await p.getByRole('button', { name: 'Analyse a swing' }).click(); await p.waitForTimeout(900); await shot('14-import'); log('continue disabled', await p.getByRole('button', { name: 'Continue' }).isDisabled()); });
  await step('import: bad height put back', async () => { await p.locator('#height').fill('50'); await p.locator('#height').press('Tab'); log('height', await p.locator('#height').inputValue()); });
  await step('import: drop a non-video', async () => {
    await p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' })); const box = document.querySelector('label.drop'); box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); });
    await p.waitForTimeout(300); log('error line', await p.locator('.error').first().innerText()); log('continue disabled', await p.getByRole('button', { name: 'Continue' }).isDisabled());
  });
  await step('import: pick a clip, remove it', async () => {
    await p.setInputFiles('#file-fo', path.join(__dirname, 'fo60/clip.mp4')); await p.waitForTimeout(800); await shot('15-import-picked');
    await p.getByRole('button', { name: 'Remove' }).first().click(); await p.waitForTimeout(300); log('continue disabled after remove', await p.getByRole('button', { name: 'Continue' }).isDisabled());
  });
  await step('putt import', async () => { await p.getByRole('button', { name: 'Back' }).click(); await p.waitForTimeout(700); await p.getByRole('button', { name: 'Analyse a putt' }).click(); await p.waitForTimeout(900); await shot('16-putt-import'); });
  await step('putt: overhead locked opens plans', async () => { await p.locator('.locked-drop .btn').click(); await p.waitForTimeout(700); await shot('17-putt-plans'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); });
  await step('desktop home and import', async () => { await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(600); await shot('18-putt-import-desktop'); await p.getByRole('button', { name: 'Back' }).click(); await p.waitForTimeout(1200); await shot('19-home-desktop'); });
  await step('replay intro', async () => { await p.setViewportSize({ width: 390, height: 844 }); await p.getByRole('button', { name: /You: name/ }).click(); await p.waitForTimeout(600); await p.getByRole('button', { name: 'Replay the intro' }).click(); await p.waitForTimeout(2500); await shot('20-intro'); });
  console.log('ERRORS', JSON.stringify(errs, null, 1));
  await b.close();
})();
