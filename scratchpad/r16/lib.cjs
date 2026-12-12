const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const vid = fs.readFileSync(path.join(__dirname, 'synth.mp4')).toString('base64');
  for (const [w, hh, tag] of [[390, 844, 'p'], [1440, 900, 'd']]) {
    const p = await b.newPage({ viewport: { width: w, height: hh }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => {
      localStorage.setItem('tourline:intro', '1');
      const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
      localStorage.setItem('tourline:wallet:v1', JSON.stringify({ v: 1, updatedAt: Date.now(), freeLessonUsed: true, lessons: [
        { id: 'La', kind: 'swing', tier: 'snapshot', at: at(0), score: 74, club: '7i', fixes: [] },
        { id: 'Lb', kind: 'swing', tier: 'snapshot', at: at(2), score: 69, club: 'dr', fixes: [] },
        { id: 'Lc', kind: 'putt', tier: 'snapshot', at: at(5), score: 81, fixes: [] }] }));
    });
    await p.goto('http://127.0.0.1:8777/index.html?nosplash');
    await p.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const blob = new Blob([bin], { type: 'video/mp4' });
      const db = await new Promise((res) => { const r = indexedDB.open('lowpoint-library', 1); r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' }).createIndex('at', 'at'); r.onsuccess = () => res(r.result); });
      const t = db.transaction('clips', 'readwrite'); const st = t.objectStore('clips');
      const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
      st.put({ id: 'La:fo', lessonId: 'La', view: 'fo', kind: 'swing', at: at(0), score: 74, type: 'video/mp4', blob });
      st.put({ id: 'La:dtl', lessonId: 'La', view: 'dtl', kind: 'swing', at: at(0), score: 74, type: 'video/mp4', blob });
      st.put({ id: 'Lc:oh', lessonId: 'Lc', view: 'oh', kind: 'putt', at: at(5), score: 81, type: 'video/mp4', blob });
      await new Promise((r) => { t.oncomplete = r; });
    }, vid);
    await p.reload(); await p.waitForTimeout(1800);
    await p.screenshot({ path: path.join(__dirname, `home_${tag}.png`) });
    await p.click('.home-lib'); await p.waitForTimeout(1200);
    await p.screenshot({ path: path.join(__dirname, `lib_${tag}.png`) });
    await p.click('.lib-card'); await p.waitForTimeout(1000);
    await p.screenshot({ path: path.join(__dirname, `libplay_${tag}.png`) });
    console.log(tag, 'errs', JSON.stringify(errs));
    await p.close();
  }
  await b.close();
})();
