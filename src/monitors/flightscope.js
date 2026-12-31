// The FlightScope Mevo+ and Mevo Gen2, over the Wi-Fi network they make themselves. Our own code, written from the published description of the
// protocol (docs in ironsight; LICENCES.md) and held against the conversations written down there (test/fixtures/monitors). FlightScope doesn't publish it.
// Club path, face angle and dynamic loft are part of FlightScope's paid Pro Package. The radar sends them to everyone and leaves it to the app to
// ask for the money, so this reader leaves them alone and says nothing about them.
import { unhex, text } from './bytes.js';

export const HOST = '192.168.2.1', PORT = 5100;
const DSP = 0x40, AVR = 0x30, PI = 0x12, APP = 0x10, START = 0xF0, END = 0xF1, ESC = 0xFD, OUT = { 0xF0: 1, 0xF1: 2, 0xFD: 3, 0xFA: 4 }, BACK = [0, 0xF0, 0xF1, 0xFD, 0xFA];
const BALL_AT = 2438, MODE = 9; // the radar stands 8 ft (2.4 m) behind the ball; "limited flight": a net or a screen, and an open range as well

const stuffed = (b) => { const out = []; for (const x of b) if (OUT[x]) out.push(ESC, OUT[x]); else out.push(x); return out; };
export function frame(to, type, body = [], from = APP) { const b = stuffed([to, from, type, ...body]), sum = b.reduce((a, x) => a + x, 0) & 0xFFFF; return Uint8Array.from([START, ...b, ...stuffed([sum >> 8, sum & 255]), END]); }
/** Frames out of a stream cut anywhere: on({ from, type, body }) */
export function splitter(on) {
  let raw = null;
  const whole = (w) => { const b = [], at = []; for (let i = 0; i < w.length; i++) { at.push(i); if (w[i] === ESC) { const x = BACK[w[++i]]; if (!x) return; b.push(x); } else b.push(w[i]); } const n = b.length - 2; if (n < 3) return; let sum = 0; for (let i = 0; i < at[n]; i++) sum += w[i]; if ((sum & 0xFFFF) === (b[n] << 8 | b[n + 1])) on({ from: b[1], type: b[2], body: Uint8Array.from(b.slice(3, n)) }); };
  return (bytes) => { for (const x of bytes) { if (x === START) raw = []; else if (x === END) { if (raw) whole(raw); raw = null; } else if (raw) { raw.push(x); if (raw.length > 8192) raw = null; } } };
}
const i24 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8)) >> 8, i16 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16)) >> 16;
export const f40 = (b, i) => i24(b, i + 2) * 2 ** (i16(b, i) - 23);

/** The shot out of the messages of one ball, by their type: D4 the flight, E8 its first look, ED the club, EF the spin. Null: it saw no ball. (Its plus is to the left.) */
export function shotOf({ D4, E8, ED, EF }) {
  const s = {}, k = (b, i, q = 1000) => i24(b, i) / q, F = D4?.length >= 109 && i24(D4, 16) > 0 ? D4 : null, f = !F && E8?.length >= 40 && i24(E8, 7) > 0 ? E8 : null; if (!F && !f) return null;
  Object.assign(s, F ? { ballSpeed: k(F, 16), launch: k(F, 22), side: -k(F, 19) } : { ballSpeed: k(f, 7), launch: k(f, 22), side: -k(f, 25) });
  const carry = F ? k(F, 25) : k(f, 13), back = F ? i24(F, 43) : i24(f, 34), curl = F ? i24(F, 46) : i24(f, 37); if (carry > 0) s.carry = carry;
  const E = EF?.length >= 134 && i16(EF, 108) > 0 ? EF : null, seen = !!E && !(i24(E, 123) & 4); s.spin = E ? i16(E, 108) : Math.round(Math.hypot(back, curl)); s.spinBy = seen ? 'measured' : 'estimated'; if (!s.spin) { delete s.spin; delete s.spinBy; }
  if (seen) s.axis = -i16(E, 132) / 10; else if (curl) s.axis = Math.atan2(-curl, back) * 180 / Math.PI;
  const club = ED?.length >= 26 ? k(ED, 5, 100) : 0; if (club > 0) s.clubSpeed = club; if (club > 0 && i24(ED, 2) & 0x2000) s.attack = k(ED, 14, 100);
  return s;
}

// ------------------------------------------------------------------------------------------------ the conversation
// It is asked one thing at a time and answers each. What each question is answered with: a type of its own, or 0x95 with the question's type in it.
const REPLY = { 0xAA: 0xAA, 0x48: 0xC8, 0x67: 0xE7, 0xFD: 0xFD, 0x21: 0xA0, 0xBE: 0xBF, 0xD2: 0xD3, 0xD0: 0xD1, 0x23: 0xA2, 0x9B: 0x9B, 0x83: 0x82, 0xDE: 0xDE, 0xA5: 0xA5, 0xA4: 0xA4 };
const OK = 0x95, NO = 0x94, number = (id, v) => [6, 0, 0, id, v >> 16 & 255, v >> 8 & 255, v & 255], real = (id, h) => [8, 0, 0, id, ...unhex(h)], read = (id) => [AVR, 0xBE, [3, 0, 0, id]], seeing = (id) => [PI, 0xBE, [3, 0, 0, id]];
const ASK = { dsp: [DSP, 0xAA, [1, 1]], avr: [AVR, 0xAA, [1, 1]], pi: [PI, 0xAA, [1, 3]] }, SET = [AVR, 0xB0, [1, 0]], ARM = [AVR, 0xB0, [1, 1]];
const MEET = (epoch) => [ASK.dsp, [DSP, 0x48], [DSP, 0x67], [DSP, 0xFD, [1, 0]], [DSP, 0xFD, [1, 8]], [DSP, 0xFD, [1, 9]], [DSP, 0x21],
  ASK.avr, ASK.avr, [AVR, 0x67], [AVR, 0x67], read(0x0C), read(0x0D), [AVR, 0x21], [AVR, 0xD2, [9, 0, 0, 3, 0, 0, 0, 0, 0, 0xA5]], [AVR, 0xD0, [2, 0, 8]], [AVR, 0x23], read(0x64), [AVR, 0x9B, [8, 0, epoch >>> 24, epoch >> 16 & 255, epoch >> 8 & 255, epoch & 255, 0, 0, 1]],
  ASK.pi, [PI, 0x67], seeing(0x0A), [PI, 0x83, [2, 1, 5]], [PI, 0x83, [2, 1, 5]], [PI, 0xDE, [1, 0]], [PI, 0xDE, [1, 8]], ...[1, 7, 8, 9, 6, 0x0B, 3, 4, 5].map(seeing)];
// any ball, follow it all the way, the height of the tee; how it looks; where the ball lies
const SETUP = [SET, [AVR, 0xBF, number(0x06, 0)], SET, [AVR, 0xBF, real(0x0F, '0001400000')], SET, [AVR, 0xBF, real(0x26, 'fffc4e075f')], SET, [AVR, 0xA5, [2, 0, MODE]], SET, [AVR, 0xA4, [6, BALL_AT >> 8, BALL_AT & 255, 0, 25, 0, 0]], SET];
const CAMERA = [[PI, 0x82, unhex('3301040003000000000050140103e80fa000000000000000ffffffffffffffffffff00ffffffffffffffff0001c00000ffffffff')], [PI, 0x83, [2, 1, 5]], [PI, 0x81, [1, 1]], [PI, 0xBF, number(2, 10)]].map((q) => [...q, 'camera']);
const ARMING = [ASK.dsp, ASK.avr, ARM, ASK.pi], TRIES = 5, STATUS_TRIES = 30, SECOND = 1000, NO_IDLE = 3000, STUCK = 15000, GONE = 8000;

export function flightscope({ send, emit, now = () => Date.now(), epoch = () => Math.floor(Date.now() / 1000) }) {
  let todo = [], cur = null, at = 0, tries = 0, step = 'off', heard = 0, polled = 0, armed = false, ball = null, over = 0, said = null;
  const say = (state) => { if (said !== state) { said = state; emit({ type: 'state', state }); } }, put = ([to, type, body]) => send(frame(to, type, body)), go = (s) => { step = s; at = now(); };
  const fail = (why) => { if (step !== 'failed') { step = 'failed'; emit({ type: 'failed', why }); } };
  const next = () => { cur = todo.shift() || null; tries = 1; at = now(); if (cur) put(cur); else if (step === 'arm') { if (armed) ready(); } };
  const arm = () => { go('arm'); armed = false; todo = [...ARMING]; next(); }, ready = () => { go('on'); polled = now(); say('ready'); };
  const tell = () => { if (!ball || ball.told) return; const s = shotOf(ball); ball.told = true; if (s) emit({ type: 'shot', shot: { ...s, at: ball.at } }); };
  const rearm = () => { tell(); ball = null; go('rearm'); put(ARM); };
  const answers = (m) => { const want = REPLY[cur[1]]; return m.from === cur[0] && (want ? m.type === want : m.type === OK && m.body[2] === (cur[1] & 127)); }, refuses = (m) => m.from === cur[0] && m.type === NO && m.body[2] === (cur[1] & 127);

  function got(m) {
    if (step === 'off' || step === 'failed') return; heard = now(); const words = m.type === 0xE5 || m.type === 0xE3 ? text(m.body) : '';
    if (m.type === 0xE3 && m.from === AVR && /ARMED/.test(words) && !/CANCEL/.test(words)) { armed = true; if ((step === 'arm' && !cur && !todo.length) || step === 'rearm') return ready(); }
    if (cur) {
      if (cur === UNARM ? m.type === 0xB1 : answers(m)) {
        if (cur === ASK.dsp && step === 'meet' && m.body[1] === 6) todo.splice(todo.indexOf(SETUP[0]), 0, UNARM); // (still armed for the app before us)
        if (cur[1] === 0x67 && cur[0] === DSP && /FS X[i2]/.test(text(m.body))) return fail('model');
        return next();
      }
      if (refuses(m)) { if (cur[1] === 0xAA) return; if (cur === ARM) { cur = null; todo = []; return go('pause'); } if (cur[3] === 'camera') todo = todo.filter((q) => q[3] !== 'camera'); return next(); } // (it says shots without its camera too)
    }
    if (step === 'rearm' && m.from === AVR && m.type === NO && m.body[2] === 0x30) return go('pause');
    if (m.from !== AVR) return;
    const hit = m.type === 0xE5 && /BALL TRIGGER: *(\d+)/.exec(words); if (hit && step === 'on') { ball = { at: now() - +hit[1] }; over = 0; go('ball'); return say('reading'); }
    const kind = { 0xD4: 'D4', 0xE8: 'E8', 0xED: 'ED', 0xEF: 'EF' }[m.type]; if (kind && ball && !ball.told) { ball[kind] = m.body; if (over && kind === 'D4') over = now(); }
    if (step === 'ball' && /PROCESSED/.test(words)) { over = now(); say('working'); put([AVR, 0x69]); put([AVR, 0x69]); }
    if (over && ball?.D4 && ball.ED && ball.EF) tell();
    if (step === 'ball' && over && /IDLE/.test(words)) { go('idle'); put([AVR, 0x6D]); } else if (step === 'idle' && kind === 'ED') rearm();
  }
  const cut = splitter(got);
  return {
    open() { heard = now(); say('starting'); go('meet'); todo = [...MEET(epoch()), ...SETUP, ...CAMERA]; const last = todo.pop(); todo.push(last, ...ARMING); next(); step = 'meet'; },
    data: (b) => cut(b),
    tick() {
      if (step === 'off' || step === 'failed') return; const t = now(); if (step === 'meet' && todo.length < ARMING.length) step = 'arm';
      if (t - heard > (step === 'on' ? GONE : STUCK)) return fail('silent');
      if (cur && t - at >= SECOND) { const poll = cur[1] === 0xAA; if (tries >= (poll ? STATUS_TRIES : TRIES)) { if (poll || cur === ARM) return fail('silent'); return next(); } tries++; at = t; put(cur); return; }
      if (step === 'pause' && t - at >= 500) arm(); else if (step === 'on' && t - polled >= SECOND) { polled = t; put(ASK.dsp); put(ASK.avr); put(ASK.pi); }
      else if (step === 'ball') { if (over ? t - over >= NO_IDLE : t - at > STUCK) { if (over) rearm(); else fail('silent'); } } else if (step === 'idle' && t - at >= SECOND) rearm(); else if ((step === 'rearm' || (step === 'arm' && !cur)) && t - at > 3 * SECOND) go('pause');
    },
    close() { if (step === 'on') put(SET); step = 'off'; },
  };
}
const UNARM = [AVR, 0xB0, [1, 0], 'unarm'];
