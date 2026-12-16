// Drives the self-analysis screen on a phone-sized page: draw, pick, drag ends, move, text, undo, wheel, zoom, compare.
const { chromium } = require('playwright');
const CLIP = process.argv[2], OUT = __dirname;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addInitScript(() => localStorage.setItem('tourline:intro', '1'));
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://127.0.0.1:8777/index.html?nosplash'); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Library', exact: true }).click(); await p.waitForTimeout(600);
  await p.locator('.lib-draw input').setInputFiles(CLIP); await p.waitForTimeout(2000);
  const shapes = () => p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].shapes.map((s) => ({ tool: s.tool, pts: s.pts.map((q) => q.map((v) => +v.toFixed(3))), text: s.text })));
  const sel = () => p.evaluate(() => { const P = document.querySelector('.selfdraw')._sd.panes[0]; return P.shapes.indexOf(P.sel); });
  const bx = await p.locator('.sd-canvas').first().boundingBox();
  const at = (fx, fy) => [bx.x + bx.width * fx, bx.y + bx.height * fy];
  const drag = async (a, z) => { await p.mouse.move(...a); await p.mouse.down(); for (let i = 1; i <= 4; i++) await p.mouse.move(a[0] + (z[0] - a[0]) * i / 4, a[1] + (z[1] - a[1]) * i / 4); await p.mouse.up(); await p.waitForTimeout(60); };
  const ok = (c, m) => console.log((c ? 'ok   ' : 'FAIL ') + m);
  await p.screenshot({ path: OUT + '/0-open.png' });
  // a line
  await p.getByRole('button', { name: 'Line', exact: true }).click();
  await drag(at(0.3, 0.3), at(0.6, 0.6));
  let S = await shapes(); ok(S.length === 1 && S[0].tool === 'line', 'line drawn ' + JSON.stringify(S[0]?.pts));
  ok(await sel() === 0, 'new line is picked, ends showing');
  // drag its end
  await drag(at(0.6, 0.6), at(0.7, 0.4));
  S = await shapes(); ok(S.length === 1 && Math.abs(S[0].pts[1][1] - S[0].pts[0][1]) < 0.15, 'end dragged, no new line ' + JSON.stringify(S[0].pts));
  // move the whole line by its middle
  const before = S[0].pts;
  const mid = [(at(0.3, 0.3)[0] + at(0.7, 0.4)[0]) / 2, (at(0.3, 0.3)[1] + at(0.7, 0.4)[1]) / 2];
  await drag(mid, [mid[0], mid[1] + 80]);
  S = await shapes(); ok(S.length === 1 && S[0].pts[0][1] > before[0][1] + 0.05 && Math.abs((S[0].pts[1][0] - S[0].pts[0][0]) - (before[1][0] - before[0][0])) < 0.01, 'line moved whole ' + JSON.stringify(S[0].pts));
  // an angle in one drag, then its second leg moved
  await p.getByRole('button', { name: 'Angle', exact: true }).click();
  await drag(at(0.2, 0.75), at(0.45, 0.75));
  S = await shapes(); ok(S.length === 2 && S[1].pts.length === 3, 'angle: three points from one drag');
  // the second leg's round end, in screen pixels (the picture is letterboxed inside the canvas)
  const pic = await p.evaluate(() => { const P = document.querySelector('.selfdraw')._sd.panes[0], W = P.el.clientWidth, H = P.el.clientHeight, vw = P.video.videoWidth, vh = P.video.videoHeight, k = Math.min(W / vw, H / vh); return { x: (W - vw * k) / 2, y: (H - vh * k) / 2, w: vw * k, h: vh * k }; });
  const scr = (q) => [bx.x + pic.x + q[0] * pic.w, bx.y + pic.y + q[1] * pic.h];
  const leg = S[1].pts[2], legPx = scr(leg);
  await drag(legPx, [legPx[0] + 40, legPx[1] - 30]);
  S = await shapes(); ok(S.length === 2 && Math.abs(S[1].pts[2][0] - leg[0]) > 0.03 && S[1].pts[0][0] === S[1].pts[0][0], 'angle leg dragged to a new place');
  // tap empty with the tool off to drop the pick, then pick the line again
  await p.getByRole('button', { name: /^No tool/ }).click();
  await p.mouse.click(...at(0.75, 0.68)); ok(await sel() === -1, 'tap on nothing drops the pick');
  // arrow, box, pen arrow, circle
  for (const [name, a, z] of [['Arrow', [0.3, 0.12], [0.45, 0.2]], ['Box', [0.55, 0.1], [0.75, 0.25]], ['Circle', [0.5, 0.5], [0.56, 0.5]]]) {
    await p.getByRole('button', { name, exact: true }).click(); await drag(at(...a), at(...z));
  }
  await p.getByRole('button', { name: 'Pen with arrow', exact: true }).click();
  await p.mouse.move(...at(0.3, 0.45)); await p.mouse.down(); for (let i = 0; i < 12; i++) await p.mouse.move(...at(0.3 + i * 0.015, 0.45 + Math.sin(i / 2) * 0.03)); await p.mouse.up();
  S = await shapes(); ok(S.length === 6, 'arrow, box, circle, pen arrow drawn: ' + S.map((s) => s.tool).join(','));
  // box corner drag
  await p.getByRole('button', { name: /^No tool/ }).click();
  await p.mouse.click(...at(0.55, 0.175)); // left edge of the box
  const boxI = S.findIndex((s) => s.tool === 'rect');
  ok(await sel() === boxI, 'tap on the box edge picks it');
  await drag(at(0.55, 0.25), at(0.5, 0.3));
  S = await shapes(); ok(S[boxI].pts[0][0] < 0.53, 'box corner dragged ' + JSON.stringify(S[boxI].pts));
  // text
  await p.getByRole('button', { name: 'Text', exact: true }).click();
  await p.mouse.click(...at(0.3, 0.62)); await p.waitForTimeout(100);
  await p.keyboard.type('Head still'); await p.keyboard.press('Enter');
  S = await shapes(); ok(S.some((s) => s.tool === 'text' && s.text === 'Head still'), 'text placed');
  // stopwatch
  await p.getByRole('button', { name: 'Stopwatch', exact: true }).click();
  await p.mouse.click(...at(0.6, 0.62));
  S = await shapes(); ok(S.some((s) => s.tool === 'timer'), 'stopwatch placed');
  await p.getByRole('button', { name: /^No tool/ }).click();
  // frame wheel
  await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].video.pause()); await p.waitForTimeout(200);
  const t0 = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].video.currentTime);
  const wb = await p.locator('.sd-wheel').boundingBox();
  await p.mouse.move(wb.x + wb.width * 0.7, wb.y + 20); await p.mouse.down(); for (let i = 1; i <= 5; i++) { await p.mouse.move(wb.x + wb.width * 0.7 - 12 * i, wb.y + 20); await p.waitForTimeout(90); } await p.waitForTimeout(150); await p.mouse.up();
  await p.waitForTimeout(300);
  const t1 = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].video.currentTime);
  ok(Math.abs(t1 - t0 - 5 / 30) < 0.02, `wheel: 60 px = 5 frames (${t0.toFixed(3)} -> ${t1.toFixed(3)})`);
  // a flick keeps the wheel rolling after the finger lifts
  const tf0 = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].video.currentTime);
  await p.mouse.move(wb.x + wb.width * 0.8, wb.y + 20); await p.mouse.down();
  for (let i = 1; i <= 4; i++) { await p.mouse.move(wb.x + wb.width * 0.8 - i * 25, wb.y + 20); await p.waitForTimeout(8); }
  await p.mouse.up();
  const tUp = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].video.currentTime);
  await p.waitForTimeout(1200);
  const tEnd = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].video.currentTime);
  ok(tEnd > tUp + 0.1, `flick keeps rolling (${tf0.toFixed(2)} -> lift ${tUp.toFixed(2)} -> ${tEnd.toFixed(2)} s)`);
  await p.getByRole('button', { name: 'One frame forward' }).click(); await p.waitForTimeout(200);
  // colours: a picked line takes a new colour; a tool tapped twice shows its colours
  S = await shapes();
  const L0 = S.findIndex((x) => x.tool === 'line'), lp = scr([S[L0].pts[0][0] * 0.12 + S[L0].pts[1][0] * 0.88, S[L0].pts[0][1] * 0.12 + S[L0].pts[1][1] * 0.88]);
  await p.mouse.click(...lp); await p.waitForTimeout(150);
  ok(await p.locator('.sd-colours.open').count() === 1, 'tapping a line shows the colours');
  await p.getByRole('button', { name: 'Green', exact: true }).click();
  await p.waitForTimeout(150); await p.screenshot({ path: OUT + '/6-colours.png' });
  const col = await p.evaluate((i) => { const P = document.querySelector('.selfdraw')._sd.panes[0]; return [P.shapes[i].color, P.shapes.indexOf(P.sel)]; }, L0);
  ok(col[0] === '#3DDC84', 'the picked line turned green ' + JSON.stringify(col) + ' line ' + L0);
  await p.getByRole('button', { name: 'Circle', exact: true }).click(); await p.getByRole('button', { name: 'Circle', exact: true }).click();
  await p.getByRole('button', { name: 'Gold', exact: true }).click();
  await drag(at(0.4, 0.35), at(0.45, 0.35));
  ok(await p.evaluate(() => { const sh = document.querySelector('.selfdraw')._sd.panes[0].shapes; return sh[sh.length - 1].color; }) === '#FFD23F', 'circle tool set to gold draws gold');
  await p.getByRole('button', { name: /^No tool/ }).click();
  await p.getByRole('button', { name: 'Speed' }).click();
  ok((await p.locator('.sd-speed').innerText()) === '½x', 'speed cycles to ½x');
  await p.screenshot({ path: OUT + '/1-drawn.png' });
  // undo and delete
  const n = (await shapes()).length;
  await p.getByRole('button', { name: 'Undo' }).click();
  ok((await shapes()).length === n - 1, 'undo takes the last one away');
  await p.getByRole('button', { name: /^No tool/ }).click(); await p.mouse.click(...at(0.375, 0.16)); // the arrow
  const picked = await sel();
  await p.getByRole('button', { name: 'Delete this drawing' }).click().catch(() => {});
  ok(picked >= 0 && (await shapes()).length === n - 2, 'delete removes the picked drawing only');
  // zoom
  await p.getByRole('button', { name: 'Zoom to the golfer' }).click(); await p.waitForTimeout(100);
  const z = await p.evaluate(() => document.querySelector('.selfdraw')._sd.panes[0].z);
  ok(z === 2, 'zoom to the golfer: 2x');
  await p.screenshot({ path: OUT + '/2-zoom.png' });
  await p.getByRole('button', { name: 'Zoom to the golfer' }).click();
  // compare
  await p.locator('.sd-top input[type=file]').setInputFiles(CLIP); await p.waitForTimeout(1800);
  ok(await p.locator('.sd-pane').count() === 2, 'side by side: two videos');
  await p.screenshot({ path: OUT + '/3-compare.png' });
  // more sheet
  await p.getByRole('button', { name: 'More' }).click(); await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/4-more.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Close', exact: true }).first().click(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.querySelector('#app')?.dataset.screen || document.querySelector('[data-screen]')?.dataset.screen) === 'library', 'close goes back to the library');
  console.log('ERRORS', errs);
  await b.close();
})();
