// The new screens as an upright film: TALL=1 SCENES=tools/walkthrough/tall-scenes.cjs node tools/walkthrough/film.cjs out.mp4
// The golfer in it is the app's own computer-made one, so the film holds no real player.
const open = async (X) => { await X.go('draw'); await X.p.waitForTimeout(1500); await X.fr.getByRole('button', { name: 'Sample swing' }).click(); await ready(X); };
const ready = async (X) => { await X.fr.waitForFunction(() => { const P = document.querySelector('.selfdraw')?._sd?.active; return P?.body?.known?.size > 20 && P.flags.length > 4; }, null, { timeout: 60000 }); await X.p.waitForTimeout(1200); };
const wheel = async (X, by, ms) => { const r = await X.box('.sf-wheel'), y = r.y + r.height / 2, c = r.x + r.width / 2; await X.drag([[c - by / 2, y], [c + by / 2, y]], ms); };
/** a place on the picture, as shares of its width and height, wherever the picture lies */
const on = (X, x, y) => X.fr.evaluate(([x, y]) => { const P = document.querySelector('.selfdraw')._sd.active, q = P.px([x, y]), r = P.el.getBoundingClientRect(); return [q[0] + r.left, q[1] + r.top]; }, [x, y]).then(async ([a, b]) => { const f = await X.p.evaluate(() => { const r = document.querySelector('.lp-screen iframe').getBoundingClientRect(); return [r.left, r.top, r.width / 393]; }); return [f[0] + a * f[2], f[1] + b * f[2]]; });
const btn = (X, name) => X.fr.getByRole('button', { name }).first(), go = (X, t) => btn(X, 'Go to ' + t);

module.exports = [
  { name: 'home', before: async (X) => { await X.go('library'); await X.p.waitForTimeout(500); await X.go('home'); await X.p.waitForTimeout(1500); }, async run(X) {
    await X.say('Every screen, redone', 'Same colours, same fonts. Slide a finger through your scores.'); await X.wait(500);
    const l = await X.box('.hx-line, .hx-chart, .hx svg'); if (l && process.env.CHART !== '0') await X.drag([[l.x + l.width - 12, l.y + l.height * 0.5], [l.x + l.width * 0.42, l.y + l.height * 0.5], [l.x + l.width - 14, l.y + l.height * 0.5]], 2100); await X.wait(300);
    await X.say('Self analysis', 'Opens on the full toolbox.'); await X.tap(btn(X, /^Self analysis/)); await X.rest(); await X.wait(1300);
    await X.tap(btn(X, 'Sample swing')); await X.live(() => ready(X)); await X.rest(); await X.wait(700);
  } },
  { name: 'move', before: open, async run(X) {
    await X.say('Slide on the picture', 'The swing follows your finger. The wheel turns one frame at a time.');
    await X.drag([await on(X, 0.25, 0.8), await on(X, 0.75, 0.8), await on(X, 0.45, 0.8)], 2600); await X.wait(250); await wheel(X, -90, 900); await X.wait(200); await wheel(X, 70, 800); await X.rest(); await X.wait(200);
  } },
  { name: 'draw', before: open, async run(X) {
    await X.say('Draw and measure', 'Lines, angles, circles, arrows, words. A glass shows what is under your finger.');
    await X.tap(go(X, 'Address')); await X.wait(300); await X.tap('[data-tool=line]'); await X.drag([await on(X, 0.585, 0.86), await on(X, 0.36, 0.3)], 1300); await X.wait(500);
    await X.tap('[data-tool=circle]'); const h = await on(X, 0.5, 0.36); await X.drag([h, [h[0] + 26, h[1] + 4]], 700); await X.wait(300); await X.tap('[data-tool=circle]'); await X.rest(); await X.wait(200);
    await X.tap('.sf-play'); await X.rest(); await X.wait(2600); await X.tap('.sf-play', 300); await X.rest();
  } },
  { name: 'lines', before: open, async run(X) {
    await X.say('Check lines in one tap', 'Plane, hips and head, set from how you stood. The body and the clubhead are drawn too.');
    const n = await X.fr.evaluate(() => document.querySelector('.selfdraw')._sd.active.shapes.length); for (let i = 0; i < n; i++) await X.tap(btn(X, 'Undo'), 260);
    await X.tap(btn(X, 'What to show on the picture')); await X.wait(400); for (const x of ['Body', 'Clubhead']) { const q = X.fr.getByRole('switch', { name: x, exact: true }); if (await q.count()) await X.tap(q, 340); } await X.tap(btn(X, /check lines on/)); await X.wait(700); if (await X.fr.locator('.sf-panel').count()) await X.fr.locator('body').press('Escape'); await X.rest(); await X.wait(300);
    await X.tap('.sf-play'); await X.rest(); await X.wait(3300); if (await X.fr.evaluate(() => /pause/i.test(document.querySelector('.sf-play').getAttribute('aria-label')))) await X.tap('.sf-play', 300); await X.rest();
  } },
  { name: 'two', before: open, async run(X) {
    await X.say('Two swings in step', 'They reach every position together. Beside each other, behind a curtain or see-through.');
    await X.tap(btn(X, 'Compare with another swing')); await X.wait(1000); await X.tap(X.fr.locator('.sf-sheet').getByRole('button', { name: 'Sample swing' })); await X.live(async () => { await X.fr.waitForFunction(() => document.querySelector('.selfdraw')?._sd?.link?.step, null, { timeout: 30000 }); await X.p.waitForTimeout(1400); }); await X.rest(); await X.wait(400);
    await X.tap('.sf-play'); await X.rest(); await X.wait(2300); if (await X.fr.evaluate(() => /pause/i.test(document.querySelector('.sf-play').getAttribute('aria-label')))) await X.tap('.sf-play', 300);
    await X.tap(btn(X, 'Compare with another swing')); await X.wait(300); await X.tap(X.fr.getByRole('radio', { name: 'Curtain' })); await X.wait(500); await X.fr.locator('body').press('Escape'); await X.rest(); await X.wait(300);
    const g = await X.box('.sf-split'); await X.drag([[g.x + g.width / 2, g.y + g.height * 0.62], [g.x + g.width / 2 - 90, g.y + g.height * 0.62], [g.x + g.width / 2 + 90, g.y + g.height * 0.62]], 2000); await X.rest(); await X.wait(300);
  } },
  { name: 'light', before: open, async run(X) {
    await X.say('Your swing in light', 'The whole way of the club in one picture, ready to share.');
    if (await X.fr.evaluate(() => document.querySelector('.selfdraw')._sd.panes.length > 1)) { await X.tap(btn(X, 'Compare with another swing')); await X.wait(300); await X.tap(btn(X, 'Close the second swing')); await X.wait(400); }
    await X.tap(btn(X, 'Take it with you')); await X.wait(500); await X.tap(btn(X, /^Your swing in light/)); await X.rest(); await X.live(async () => { await X.fr.waitForSelector('.sf-print img', { timeout: 60000 }); }); await X.wait(2600); await X.fr.locator('body').press('Escape'); await X.wait(400);
  } },
  { name: 'lesson', before: async (X) => { await X.go('progress'); await X.p.waitForTimeout(1200); }, async run(X) {
    await X.say('Your lesson', 'It opens on your own swing. Slide through the ten positions.'); if (await X.fr.locator('.selfdraw').count()) await X.live(async () => { await X.go('progress'); await X.p.waitForTimeout(1300); });
    await X.wait(300); await X.tap('.lz-row'); await X.live(async () => { await X.fr.waitForFunction(() => document.documentElement.dataset.screen === 'workspace', null, { timeout: 60000 }); await X.p.waitForTimeout(3200); }); await X.rest();
    const t = (n) => X.fr.getByRole('tab', { name: new RegExp('^' + n) }).first(); if ((await t('Lesson').getAttribute('aria-selected')) !== 'true') await X.tap(t('Lesson')); await X.wait(500);
    const r = await X.box('.pr'); if (r) await X.drag([[r.x + 16, r.y + r.height * 0.6], [r.x + r.width - 16, r.y + r.height * 0.6], [r.x + r.width * 0.65, r.y + r.height * 0.6]], 2600); await X.rest(); await X.wait(300); await X.scroll(420, 1100); await X.wait(700); await X.scroll(0, 600);
    await X.say('Every number', 'Beside the tour range, position by position.'); await X.tap(t('Numbers')); await X.rest(); await X.wait(1500);
    await X.say('Video and 3D', 'The same strip and wheel as in self analysis.'); await X.tap(t('Swing')); await X.rest(); await X.wait(900); await X.tap('.st .sf-play, .st-play'); await X.rest(); await X.wait(4200);
  } },
];
