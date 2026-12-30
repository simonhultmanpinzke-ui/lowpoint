// Put into every page before anything else: the page's time only moves when the recorder says so, so a film of the app is
// smooth however slowly the computer draws it. Until the filming starts the page runs in real time.
(() => {
  if (window.__vc) return;
  const RD = Date, real = performance.now.bind(performance), t00 = RD.now(), rRaf = window.requestAnimationFrame.bind(window), rTimer = window.setTimeout.bind(window);
  let now = 0, id = 1, free = true, last = real(); const raf = new Map(), timers = new Map();
  performance.now = () => now;
  class VDate extends RD { constructor(...a) { if (a.length) super(...a); else super(t00 + now); } static now() { return t00 + now; } }
  window.Date = VDate;
  window.requestAnimationFrame = (f) => { raf.set(++id, f); return id; }; window.cancelAnimationFrame = (i) => { raf.delete(i); };
  window.setTimeout = (f, ms = 0, ...a) => { timers.set(++id, { at: now + Math.max(0, +ms || 0), f, a }); return id; };
  window.setInterval = (f, ms = 0, ...a) => { timers.set(++id, { at: now + Math.max(1, +ms || 1), every: Math.max(1, +ms || 1), f, a }); return id; };
  window.clearTimeout = window.clearInterval = (i) => { timers.delete(i); };
  const call = (f, ...a) => { try { typeof f === 'function' ? f(...a) : 0; } catch (e) { console.error(e); } };
  // the video is sought frame by frame: no playing
  delete HTMLVideoElement.prototype.requestVideoFrameCallback;
  const D = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'); let seeks = 0;
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...D, set(v) { seeks++; const v0 = this; let over = false; const end = () => { if (!over) { over = true; seeks--; } }; v0.addEventListener('seeked', end, { once: true }); rTimer(end, 4000); D.set.call(this, v); } });
  const step = (ms) => {
    const end = now + ms;
    for (let n = 0; n < 500; n++) { let best = null; for (const [i, t] of timers) if (t.at <= end && (!best || t.at < best[1].at)) best = [i, t]; if (!best) break; const [i, t] = best; now = Math.max(now, t.at); if (t.every) t.at += t.every; else timers.delete(i); call(t.f, ...t.a); }
    now = end; const q = [...raf.values()]; raf.clear(); for (const f of q) call(f, now);
    if (!free) for (const a of document.getAnimations()) { // CSS and script animations go by the same clock
      if (!a.__held) { a.__held = true; try { a.pause(); } catch { continue; } }
      const e = a.effect?.getComputedTiming?.(), to = (a.currentTime ?? 0) + ms * (a.playbackRate || 1); if (e && Number.isFinite(e.endTime) && to >= e.endTime) { try { a.finish(); } catch { /* endless */ } } else a.currentTime = to;
    }
  };
  const run = () => { if (free) { const n = real(); step(Math.min(100, n - last)); last = n; rRaf(run); } }; rRaf(run);
  window.__vc = { step, now: () => now, hold() { free = false; for (const a of document.getAnimations()) { a.__held = true; try { a.pause(); } catch { /* done */ } } }, go() { if (!free) { free = true; last = real(); for (const a of document.getAnimations()) { delete a.__held; try { a.play(); } catch { /* done */ } } rRaf(run); } },
    drawn: () => new Promise((res) => rRaf(() => rRaf(() => rTimer(res, 0)))), // two real pictures later everything asked for is on the screen
    idle: () => seeks <= 0, settle: () => new Promise((res) => { const t = real(); let calm = 0; const look = () => { calm = seeks <= 0 ? calm + 1 : 0; if (calm > 2 || real() - t > 5000) res(); else rTimer(look, 0); }; look(); }) };
})();
