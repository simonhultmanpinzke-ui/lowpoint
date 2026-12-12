// Home screen ideas, mocked on top of the real home screen (real CSS, real header and buttons).
// Each idea is shot twice: a golfer with a few lessons behind them, and someone on day one.
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, 'ideas');
require('fs').mkdirSync(OUT, { recursive: true });
const URL0 = 'http://127.0.0.1:8777/index.html?nosplash';

const CSS = `
.mk { margin-top: 20px; border: 1px solid var(--ink); border-radius: 8px; background: var(--surface); padding: 14px 16px 14px; }
.mk-hd { display: flex; justify-content: space-between; gap: 10px; font: 500 10.5px/1 var(--font-mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-2); }
.mk-hd .o { color: var(--accent-ink); }
.mk-title { display: block; font: 400 27px/1.02 var(--font-display); letter-spacing: -0.02em; color: var(--ink); }
.mk-title em { font-family: var(--font-serif); font-style: italic; color: var(--data); }
.mk-note { margin: 5px 0 0; font-size: 13.5px; line-height: 1.35; color: var(--ink-2); }
.mk-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--hair); font-size: 13.5px; font-weight: 560; color: var(--ink); }
.mk-foot .ar { font-size: 18px; line-height: 1; }
/* A: last lesson */
.mk-last .mk-body { display: flex; gap: 14px; align-items: center; margin-top: 12px; }
.mk-ring { position: relative; flex: none; width: 66px; height: 66px; }
.mk-ring svg { width: 66px; height: 66px; transform: rotate(-90deg); }
.mk-ring b { position: absolute; inset: 0; display: grid; place-items: center; font: 400 28px/1 var(--font-display); letter-spacing: -0.03em; color: var(--data); }
.mk-empty-art { flex: none; width: 66px; height: 66px; }
/* B: today's drill */
.mk-row { display: flex; gap: 12px; align-items: center; margin-top: 12px; }
.mk-row > div { flex: 1; min-width: 0; }
.mk-row .mk-title { font-size: 25px; }
.mk-row .tick { width: 38px; height: 38px; flex: none; }
.mk-days { display: grid; grid-template-columns: repeat(14, 1fr); gap: 4px; margin-top: 13px; }
.mk-days i { height: 9px; border-radius: 2px; background: var(--fill-2); }
.mk-days i.d { background: var(--ink); }
.mk-days i.t { background: transparent; box-shadow: inset 0 0 0 1.5px var(--accent); }
.mk-days i.r { background: repeating-linear-gradient(-45deg, var(--hair-strong) 0 1.5px, transparent 1.5px 4px); }
.mk-days i.f { background: var(--data-soft); box-shadow: inset 0 0 0 1px var(--data); }
.mk-dkey { display: flex; justify-content: space-between; margin-top: 6px; font: 500 9.5px/1 var(--font-mono); letter-spacing: 0.1em; color: var(--ink-3); }
/* C: this week */
.mk-wk { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-top: 12px; }
.mk-wk > span { display: grid; justify-items: center; gap: 6px; font: 500 10px/1 var(--font-mono); color: var(--ink-3); }
.mk-wk .sq { width: 100%; height: 34px; border-radius: 4px; background: var(--fill-2); display: grid; place-items: center; }
.mk-wk .sq svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.mk-wk .on .sq { background: var(--ink); color: var(--bg); }
.mk-wk .sw .sq { background: var(--accent); color: #fff; }
.mk-wk .td { color: var(--ink); font-weight: 700; }
.mk-wk .td .sq { background: transparent; box-shadow: inset 0 0 0 1.5px var(--accent); }
.mk-lv { display: flex; align-items: baseline; gap: 10px; margin-top: 12px; }
.mk-lv .mk-title { font-size: 24px; white-space: nowrap; }
.mk-lv .meter { flex: 1; height: 6px; align-self: center; }
.mk-lv .note { font: 500 10.5px/1 var(--font-mono); color: var(--ink-2); white-space: nowrap; }
/* D: score trend */
.mk-tr { display: grid; grid-template-columns: auto 1fr; gap: 14px; align-items: end; margin-top: 10px; }
.mk-big { font: 400 64px/0.82 var(--font-display); letter-spacing: -0.04em; color: var(--data); }
.mk-delta { display: block; margin-top: 8px; font: 600 12px/1 var(--font-mono); color: var(--win-ink); white-space: nowrap; }
.mk-spark { display: block; width: 100%; height: auto; overflow: visible; }
.mk-x { display: flex; justify-content: space-between; margin-top: 4px; padding-left: 22px; font: 500 9.5px/1 var(--font-mono); letter-spacing: 0.06em; color: var(--ink-3); }
.mk-lock { margin-top: 10px; font-size: 13px; color: var(--ink-2); }
.mk-lock b { color: var(--ink); }
`;

const arc = (score) => {
  const r = 29, c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 66 66"><circle cx="33" cy="33" r="${r}" fill="none" stroke="var(--fill-2)" stroke-width="5"/><circle cx="33" cy="33" r="${r}" fill="none" stroke="var(--accent)" stroke-width="5" stroke-dasharray="${(c * score / 100).toFixed(1)} ${c.toFixed(1)}"/></svg>`;
};
const tickSvg = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const icSwing = '<svg viewBox="0 0 24 24"><path d="M7 4l7 13"/><circle cx="15.5" cy="19" r="2"/></svg>';
const icTick = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const icPutt = '<svg viewBox="0 0 24 24"><path d="M9 3v15h5"/><circle cx="18.5" cy="18" r="1.6"/></svg>';

function spark(ys, w = 210, hgt = 72) {
  const lo = 50, hi = 90;
  const pts = ys.map((y, i) => [22 + i * (w - 30) / (ys.length - 1), hgt - 6 - (y - lo) / (hi - lo) * (hgt - 12)]);
  const grid = [60, 70, 80].map((g) => { const yy = hgt - 6 - (g - lo) / (hi - lo) * (hgt - 12); return `<line x1="0" x2="${w}" y1="${yy}" y2="${yy}" stroke="var(--hair)" stroke-dasharray="2 3"/><text x="0" y="${yy - 3}" font-size="8" font-family="Plex Mono, monospace" fill="var(--ink-3)">${g}</text>`; }).join('');
  const line = `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const dots = pts.map((p, i) => i === pts.length - 1
    ? `<circle cx="${p[0]}" cy="${p[1]}" r="5.5" fill="var(--data)" stroke="var(--surface)" stroke-width="2"/>`
    : `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.4"/>`).join('');
  return `<svg class="mk-spark" viewBox="0 0 ${w} ${hgt}">${grid}${line}${dots}</svg>`;
}

const IDEAS = {
  A: {
    name: 'last-lesson',
    full: `<section class="mk mk-last"><div class="mk-hd"><span>Last lesson</span><span>Wed 9 Dec · 7-iron</span></div>
      <div class="mk-body"><div class="mk-ring">${arc(78)}<b>78</b></div>
      <div><b class="mk-title">Keep your head <em>still</em></b><p class="mk-note">It moved 9 cm toward the ball on the way down.</p></div></div>
      <div class="mk-foot"><span>Free re-check until 23 Dec</span><span class="ar">→</span></div></section>`,
    empty: `<section class="mk mk-last"><div class="mk-hd"><span>Before you film</span><span class="o">Tip 1 of 3</span></div>
      <div class="mk-body"><svg class="mk-empty-art" viewBox="0 0 66 66" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-linecap="round"><rect x="6" y="20" width="14" height="24" rx="2"/><path d="M13 44v14M8 58h10" /><path d="M24 32h26" stroke="var(--accent)" stroke-dasharray="3 3"/><circle cx="55" cy="18" r="4"/><path d="M55 22v16l-5 14M55 38l5 14M55 27l-7 7M55 27l6 8"/></svg>
      <div><b class="mk-title">Phone at <em>hip height</em></b><p class="mk-note">Three big steps away, the whole body and club in frame.</p></div></div>
      <div class="mk-foot"><span>How to film both angles</span><span class="ar">→</span></div></section>`,
    chips: false,
  },
  B: {
    name: 'todays-drill',
    full: `<section class="mk mk-drill"><div class="mk-hd"><span>Today · day 3 of 14</span><span class="o">1 of 2 done</span></div>
      <div class="mk-row"><span class="pd-l" aria-hidden="true">A</span><div><b class="mk-title">Wall drill</b><p class="mk-note">10 slow swings · for early extension</p></div><button class="tick">${tickSvg}</button></div>
      <div class="mk-days">${[...Array(14)].map((_, i) => `<i class="${i < 2 ? 'd' : i === 2 ? 't' : (i === 3 || i === 10) ? 'r' : (i === 6 || i === 13) ? 'f' : ''}"></i>`).join('')}</div>
      <div class="mk-dkey"><span>WEEK 1</span><span>FILM DAY 7</span><span>RE-CHECK DAY 14</span></div></section>`,
    empty: `<section class="mk mk-drill"><div class="mk-hd"><span>Your 14-day plan</span><span class="o">Starts after lesson 1</span></div>
      <div class="mk-row"><span class="pd-l" aria-hidden="true" style="background:var(--fill-2);color:var(--ink-3)">A</span><div><b class="mk-title">Drills built from <em>your</em> swing</b><p class="mk-note">Ten minutes a day, ticked off right here.</p></div></div>
      <div class="mk-days">${[...Array(14)].map((_, i) => `<i class="${(i === 3 || i === 10) ? 'r' : (i === 6 || i === 13) ? 'f' : ''}"></i>`).join('')}</div>
      <div class="mk-dkey"><span>WEEK 1</span><span>FILM DAY 7</span><span>RE-CHECK DAY 14</span></div></section>`,
    chips: true,
  },
  C: {
    name: 'this-week',
    full: `<section class="mk mk-week"><div class="mk-hd"><span>This week</span><span>Level 2 · Range regular</span></div>
      <div class="mk-wk">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => {
        const cls = i === 2 ? 'sw' : (i === 0 || i === 3 || i === 4) ? 'on' : i === 5 ? 'td' : '';
        const ic = i === 2 ? icSwing : i === 4 ? icPutt : (i === 0 || i === 3) ? icTick : '';
        return `<span class="${cls}"><span class="sq">${ic}</span>${d}</span>`; }).join('')}</div>
      <div class="mk-lv"><b class="mk-title">3-day <em>streak</em></b><div class="meter gold"><i style="width:58%"></i></div><span class="note">95 XP TO NEXT</span></div></section>`,
    empty: `<section class="mk mk-week"><div class="mk-hd"><span>This week</span><span>Level 1 · First tee</span></div>
      <div class="mk-wk">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<span class="${i === 5 ? 'td' : ''}"><span class="sq"></span>${d}</span>`).join('')}</div>
      <div class="mk-lv"><b class="mk-title">Start a <em>streak</em></b><div class="meter gold"><i style="width:0%"></i></div><span class="note">150 XP TO NEXT</span></div></section>`,
    chips: true,
  },
  D: {
    name: 'score-trend',
    full: `<section class="mk mk-trend"><div class="mk-hd"><span>Swing score</span><span>Last 8 lessons</span></div>
      <div class="mk-tr"><div><b class="mk-big num">78</b><span class="mk-delta">▲ 6 since 28 Nov</span></div>
      <div>${spark([61, 64, 63, 67, 66, 72, 72, 78])}<div class="mk-x"><span>OCT</span><span>NOV</span><span>DEC</span></div></div></div></section>`,
    empty: `<section class="mk mk-trend"><div class="mk-hd"><span>Swing score</span><span class="o">Pro · your trend</span></div>
      <div class="mk-tr"><div><b class="mk-big num" style="color:var(--ink-3)">—</b><span class="mk-delta" style="color:var(--ink-3)">No lessons yet</span></div>
      <div><svg class="mk-spark" viewBox="0 0 210 72"><path d="M6 60 C 50 58, 70 44, 110 42 S 180 24, 214 18" fill="none" stroke="var(--hair-strong)" stroke-width="2" stroke-dasharray="3 5"/></svg><div class="mk-x"><span>LESSON 1</span><span></span><span>LESSON 8</span></div></div></div></section>`,
    chips: false,
  },
};

const CHIPS = `<section class="recent" aria-label="Recent lessons"><div class="recent-row">
  <button class="rchip"><span class="rchip-sc num">78</span><span class="rchip-t"><span>9 Dec</span></span></button>
  <button class="rchip"><span class="rchip-sc num">72</span><span class="rchip-t"><span>2 Dec</span></span></button>
  <button class="rchip"><span class="rchip-sc num">72</span><span class="rchip-t"><span>28 Nov</span></span></button>
  <button class="rchip more">All lessons</button></div></section>`;

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { try { localStorage.setItem('tourline:intro', '1'); } catch {} });
  const p = await ctx.newPage();
  const report = {};
  for (const [k, idea] of Object.entries(IDEAS)) {
    for (const state of ['full', 'empty']) {
      await p.goto(URL0, { waitUntil: 'networkidle' });
      await p.waitForTimeout(2200);
      const r = await p.evaluate(({ css, html, chips, state, chipsHtml }) => {
        document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
        const main = document.querySelector('main.home');
        const top = main.querySelector('.home-top');
        const sub = top.querySelector('.home-sub');
        // the card takes over the one-line message under the greeting
        if (state === 'full') sub.remove();
        else sub.innerHTML = '<b>Your first lesson is on us.</b> The full in&#8209;depth one.';
        top.insertAdjacentHTML('afterend', html);
        if (state === 'full' && chips) main.insertAdjacentHTML("beforeend", chipsHtml);
        if (state === 'full') {
          const lv = document.querySelector('.lvl-ring b'); if (lv) lv.textContent = '2';
        }
        const lb = document.querySelector('.home-lib').getBoundingClientRect().bottom, rc = document.querySelector('.recent'), tb = document.querySelector('.tabbar, nav').getBoundingClientRect().top; return { lib: Math.round(lb), recent: rc ? Math.round(rc.getBoundingClientRect().bottom) : null, tab: Math.round(tb) };
      }, { css: CSS, html: idea[state], chips: idea.chips, state, chipsHtml: CHIPS }).catch((e) => ({ err: String(e) }));
      report[k + '-' + state] = r;
      await p.screenshot({ path: path.join(OUT, `${k}-${idea.name}-${state}.png`) });
    }
  }
  console.log(JSON.stringify(report));
  await b.close();
})();
