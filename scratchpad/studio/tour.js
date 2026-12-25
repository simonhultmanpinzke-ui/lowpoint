// steps for view.cjs: the lesson at each position, then the pages under it
await go('workspace'); await wait(1800);
for (const P of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']) { const b = p.locator(`.st-spots button[data-p="${P}"]`); if (!(await b.count())) { console.log('no', P); continue; } await b.first().click({ force: true }); await wait(700); await shot(P); }
