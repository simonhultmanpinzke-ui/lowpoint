// Sound effects, synthesised with Web Audio: nothing to download, nothing to license.
// Quiet by default, one switch for all of them, and never the only way something is shown.
// Haptics go through the native bridge when the app runs on iPhone, and navigator.vibrate elsewhere.

let ctx = null;
let master = null;
let enabled = true;
try { enabled = localStorage.getItem('tourline:sound') !== 'off'; } catch { /* storage may be unavailable */ }

export const soundOn = () => enabled;
export function setSound(on) {
  enabled = !!on;
  try { localStorage.setItem('tourline:sound', enabled ? 'on' : 'off'); } catch { /* ignore */ }
  if (enabled) play('tap');
}

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  // a gentle limiter so stacked effects never clip
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
  master.connect(comp).connect(ctx.destination);
  return ctx;
}
// browsers start audio only after a gesture: wake it on the first one
const wake = () => { const a = audio(); if (a && a.state === 'suspended') a.resume(); };
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, wake, { once: true, passive: true, capture: true });
}

let noiseBuf = null;
function noise(a) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function env(a, node, t, peak, attack, decay) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  node.connect(g);
  g.connect(master);
  return g;
}

function tone(a, t, freq, { type = 'sine', peak = 0.2, attack = 0.004, decay = 0.4, detune = 0 } = {}) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(Math.min(freq, a.sampleRate / 2 - 100), t);
  o.detune.value = detune;
  env(a, o, t, peak, attack, decay);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
  return o;
}

function click(a, t, { freq = 2400, q = 8, peak = 0.25, decay = 0.03 } = {}) {
  const s = a.createBufferSource();
  s.buffer = noise(a);
  const f = a.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  s.connect(f);
  env(a, f, t, peak, 0.001, decay);
  s.start(t);
  s.stop(t + decay + 0.05);
}

// a bell: a few inharmonic partials with their own decays
function bell(a, t, f0, peak = 0.12, decay = 1.2) {
  [[1, 1], [2.76, 0.35], [5.4, 0.16], [8.93, 0.06]].forEach(([m, g], i) => tone(a, t, f0 * m, { peak: peak * g, attack: 0.003, decay: decay / (1 + i * 0.7) }));
}

const SOUNDS = {
  // a light wooden tick for taps and toggles
  tap: (a, t) => click(a, t, { freq: 1800, q: 5, peak: 0.12, decay: 0.025 }),
  // one tick of a counting number
  tick: (a, t) => click(a, t, { freq: 3200, q: 12, peak: 0.05, decay: 0.012 }),
  // one notch of a wheel: a ratchet, so short that a fast spin purrs
  ratchet: (a, t) => { click(a, t, { freq: 4200, q: 9, peak: 0.07, decay: 0.008 }); click(a, t, { freq: 900, q: 4, peak: 0.05, decay: 0.012 }); },
  // a tool lifted out of the bag, and one dropped back into it
  pick: (a, t) => { click(a, t, { freq: 1500, q: 4, peak: 0.16, decay: 0.022 }); click(a, t + 0.045, { freq: 2700, q: 7, peak: 0.11, decay: 0.02 }); },
  drop: (a, t) => { click(a, t, { freq: 2100, q: 6, peak: 0.08, decay: 0.018 }); click(a, t + 0.05, { freq: 700, q: 3, peak: 0.18, decay: 0.04 }); },
  // something falls into line: a tiny bright latch
  snap: (a, t) => { click(a, t, { freq: 3600, q: 10, peak: 0.1, decay: 0.012 }); tone(a, t, 1760, { peak: 0.03, attack: 0.002, decay: 0.07 }); },
  // a shutter: open and shut
  shutter: (a, t) => { click(a, t, { freq: 2500, q: 2, peak: 0.2, decay: 0.02 }); click(a, t + 0.06, { freq: 1700, q: 2, peak: 0.24, decay: 0.03 }); },
  // rubbed out
  erase: (a, t) => { click(a, t, { freq: 1200, q: 1.2, peak: 0.12, decay: 0.09 }); },
  // a sheet or a card opening
  open: (a, t) => { tone(a, t, 330, { type: 'triangle', peak: 0.045, attack: 0.006, decay: 0.12 }); tone(a, t + 0.05, 494, { type: 'triangle', peak: 0.04, attack: 0.006, decay: 0.16 }); },
  // a pure iron strike: a sharp transient and a short low body
  strike: (a, t) => {
    click(a, t, { freq: 5200, q: 2.5, peak: 0.4, decay: 0.018 });
    click(a, t + 0.002, { freq: 1400, q: 3, peak: 0.3, decay: 0.05 });
    const o = a.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(95, t + 0.09);
    env(a, o, t, 0.35, 0.002, 0.11);
    o.start(t); o.stop(t + 0.16);
  },
  // the result is in: two soft bells, a fifth apart
  reveal: (a, t) => { bell(a, t, 784, 0.11, 1.4); bell(a, t + 0.14, 1175, 0.09, 1.6); },
  // ball drops in the cup: a few knocks getting quicker and quieter, then the plonk
  cup: (a, t) => {
    const knocks = [0, 0.11, 0.19, 0.245, 0.285, 0.31];
    knocks.forEach((dt, i) => click(a, t + dt, { freq: 900 - i * 60, q: 6, peak: 0.28 * Math.pow(0.72, i), decay: 0.04 }));
    const o = a.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(240, t + 0.34);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.5);
    env(a, o, t + 0.34, 0.3, 0.004, 0.22);
    o.start(t + 0.34); o.stop(t + 0.62);
  },
  // a new level or badge: a rising major arpeggio of bells
  levelup: (a, t) => { [523, 659, 784, 1047].forEach((f, i) => bell(a, t + i * 0.09, f, 0.09, 1.1)); },
  // something unlocked or bought: a bright shimmer over a warm chord
  unlock: (a, t) => {
    [392, 494, 587].forEach((f) => tone(a, t, f, { type: 'triangle', peak: 0.05, attack: 0.02, decay: 0.9 }));
    for (let i = 0; i < 6; i++) bell(a, t + 0.05 + i * 0.045, 1568 * Math.pow(1.122, i), 0.035, 0.5);
  },
  // the shot tracer leaving: filtered noise sweeping up, like a ball cutting the air
  whoosh: (a, t) => {
    const len = 0.5, buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(); src.buffer = buf;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(4200, t + 0.32);
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp).connect(g).connect(master);
    src.start(t); src.stop(t + len);
  },
  // a drill or task ticked off
  check: (a, t) => { click(a, t, { freq: 2600, q: 6, peak: 0.12, decay: 0.02 }); bell(a, t + 0.03, 1319, 0.06, 0.5); },
  // something went wrong: one low, soft note (never harsh)
  soft: (a, t) => tone(a, t, 220, { type: 'triangle', peak: 0.08, attack: 0.01, decay: 0.3 }),
};

/** A tone that goes on until it is stopped: set(null) silent, set(0) low and soft, up to set(1) high and clear (the slow rehearsal of practice mode). Not under the switch for sounds: whoever starts it asked to hear it. */
export function hum() {
  let o = null, o2 = null, g = null, a = null;
  try { a = audio(); if (a) { if (a.state === 'suspended') a.resume(); g = a.createGain(); g.gain.value = 0; g.connect(master); o = a.createOscillator(); o2 = a.createOscillator(); o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = 174; o2.frequency.value = 261; const g2 = a.createGain(); g2.gain.value = 0.3; o.connect(g); o2.connect(g2).connect(g); o.start(); o2.start(); } } catch { a = null; }
  return {
    set(d) { if (!a) return; const t = a.currentTime, f = d == null ? 174 : 174 * 2 ** (d * 1.9); o.frequency.setTargetAtTime(f, t, 0.05); o2.frequency.setTargetAtTime(f * (d > 0.02 ? 1.414 : 1.5), t, 0.05); g.gain.setTargetAtTime(d == null ? 0 : 0.07 + d * 0.16, t, 0.06); },
    stop() { if (!a) return; const t = a.currentTime; try { g.gain.setTargetAtTime(0, t, 0.05); o.stop(t + 0.4); o2.stop(t + 0.4); } catch { /* it has stopped */ } a = null; },
  };
}

/** Play a named effect. Returns nothing; failures are silent by design. */
export function play(name, delay = 0) {
  given.sound = performance.now();
  if (!enabled) return;
  try {
    const a = audio();
    if (!a || !SOUNDS[name]) return;
    if (a.state === 'suspended') a.resume();
    SOUNDS[name](a, a.currentTime + 0.01 + delay);
  } catch { /* audio is a nicety */ }
}

/** Haptic feedback: 'select' (a tab or a choice changed) | 'light' | 'medium' | 'success' | 'warning'. */
export function haptic(kind = 'light') {
  given.touch = performance.now();
  try {
    const H = window.Capacitor?.Plugins?.Haptics;
    if (H) {
      if (kind === 'select') { H.selectionStart?.(); H.selectionChanged?.(); H.selectionEnd?.(); return; }
      if (kind === 'success' || kind === 'warning') H.notification({ type: kind === 'success' ? 'SUCCESS' : 'WARNING' });
      else H.impact({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
      return;
    }
    // browsers refuse (and log) a vibration before the first tap
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(kind === 'success' ? [12, 40, 18] : kind === 'medium' ? 14 : kind === 'select' ? 4 : 8);
  } catch { /* ignore */ }
}

// Every button answers the finger: one whose own code gave no touch gets a light one, and one that gave neither gets the small click as well.
const given = { sound: -1, touch: -1 };
const ANSWERS = 'button, a[href], summary, label[for], [role="button"], [role="tab"], [role="switch"], [role="option"]';
export function answerEveryTap(doc = document) {
  let down = 0; doc.addEventListener('pointerdown', () => { down = performance.now(); }, { passive: true, capture: true });
  doc.addEventListener('click', (e) => {
    const b = e.isTrusted && e.target.closest?.(ANSWERS); if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    const since = e.detail ? down : performance.now(); // a click from the keyboard has no press before it
    setTimeout(() => { const s = given.sound >= since, t = given.touch >= since; if (!t) haptic('light'); if (!s && !t) play('tap'); }, 0);
  }, true);
}

/** Sound and touch together, for the moments that matter. */
export function feedback(name, kind) { play(name); if (kind) haptic(kind); }
