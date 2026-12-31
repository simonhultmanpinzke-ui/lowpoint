// The Garmin Approach R10, over Bluetooth. Our own code, written from the published description of its protocol (docs in 10over; LICENCES.md).
// Garmin doesn't publish it and doesn't know us: an update of the R10 can stop it.
// Every message is a protobuf in a numbered frame (length, type, body, checksum), stuffed so that no byte is 0, between two zeros, cut into pieces of
// 20 bytes that each start with the number the R10 gave us (the handle).
import { join, le, u16, utf } from './bytes.js';

const ID = (x) => `6a4e${x}-667b-11e3-949a-0800200c9a66`;
export const GATT = { service: ID('2800'), listen: [ID('2810'), ID('2812')], short: (id) => id.slice(4, 8), long: ID };
const PIECE = 20, ANSWER = 4000, GIVE_UP = 20000, AGAIN = 60000, ASK = 5000;
const T = { ack: 5000, fitDef: 5011, fitData: 5012, info: 5024, ask: 5043, reply: 5044, config: 5050 };

export function crc16(b) { let c = 0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xA001 : c >> 1; } return c; }
/** No zeros in the frame (COBS): every run is led by how long it is */
export function stuff(b) {
  const out = [0]; let at = 0, n = 1;
  for (let i = 0; i < b.length; i++) { if (b[i]) { out.push(b[i]); n++; } if (!b[i] || n === 255) { out[at] = n; if (!b[i] || i + 1 < b.length) { at = out.length; out.push(0); n = 1; } else n = 0; } }
  if (n) out[at] = n; return Uint8Array.from(out);
}
export function unstuff(b) { const out = []; let i = 0; while (i < b.length) { const n = b[i]; if (!n || i + n > b.length) return null; for (let j = 1; j < n; j++) { if (!b[i + j]) return null; out.push(b[i + j]); } i += n; if (n < 255 && i < b.length) out.push(0); } return Uint8Array.from(out); }
export function frame(type, body = []) { const f = join(le(body.length + 6, 2), le(type, 2), body); return join(0, stuff(join(f, le(crc16(f), 2))), 0); }
/** { type, body } or null for one that is damaged. The short form of the type has the top bit of its second byte set. */
export function unframe(piece) {
  const f = unstuff(piece); if (!f || f.length < 6 || crc16(f.subarray(0, -2)) !== u16(f, f.length - 2)) return null;
  return { type: f[3] & 0x80 ? 5000 + f[2] : u16(f, 2), body: f.slice(4, -2) };
}

// ------------------------------------------------------------------------------------------------ protobuf, as much of it as this needs
/** Map of field → value (the last one sent): numbers, or the bytes of what lies inside */
export function fields(b) {
  const out = new Map(); let i = 0; const v = () => { let r = 0, m = 1; while (i < b.length) { const x = b[i++]; r += (x & 127) * m; m *= 128; if (x < 128) return r; } throw new Error('cut short'); };
  while (i < b.length) {
    const key = v(), at = Math.floor(key / 8), how = key % 8;
    if (how === 0) out.set(at, v()); else if (how === 5) { if (i + 4 > b.length) throw new Error('cut short'); out.set(at, new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true)); i += 4; }
    else if (how === 2) { const n = v(); if (i + n > b.length) throw new Error('cut short'); out.set(at, b.subarray(i, i + n)); i += n; } else if (how === 1) i += 8; else throw new Error('unknown');
  }
  return out;
}
const num = (v) => { const out = []; while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); return out; };
export const inner = (at, body) => join(num(at * 8 + 2), num(body.length), body);
export const whole = (at, v) => join(num(at * 8), num(v));
export const real = (at, v) => { const f = new Uint8Array(4); new DataView(f.buffer).setFloat32(0, v, true); return join(num(at * 8 + 5), f); };
const ALERTS = 30, MONITOR = 38, SHOTS = 8;
const SUBSCRIBE = inner(ALERTS, inner(1, inner(1, whole(1, SHOTS)))), WAKE = inner(MONITOR, inner(3, []));

/** What a message says: { shot } { phase } { fault } { subscribed } { wake } or nothing of interest */
export function readEnvelope(b) {
  const at = (m, ...path) => { let x = m; for (const k of path) { x = x?.get(k); if (!(x instanceof Uint8Array)) return null; x = fields(x); } return x; }, E = fields(b);
  if (at(E, ALERTS, 2)) { const r = at(E, ALERTS, 2, 1); return { subscribed: !!r && !r.get(1) }; }
  const woke = at(E, MONITOR, 4); if (woke) return { wake: woke.get(1) || 0 };
  const M = at(E, ALERTS, 3, 1001); if (!M) return {};
  if (at(M, 2)) return { shot: shotOf(at(M, 2), at(M, 2, 3), at(M, 2, 4)) };
  if (at(M, 1)) return { phase: at(M, 1).get(1) || 0 }; if (at(M, 3)) return { fault: at(M, 3).get(1) || 0 }; return {};
}
function shotOf(S, ball, club) {
  const s = { n: S.get(1) || 0 }, put = (k, v, q = 1) => { if (Number.isFinite(v)) s[k] = v * q; };
  if (ball) { put('ballSpeed', ball.get(3)); put('launch', ball.get(1)); put('side', ball.get(2)); if (ball.get(5) > 0) { put('spin', ball.get(5)); put('axis', ball.get(4) ?? 0, -1); s.spinBy = ball.get(6) === 3 ? 'measured' : 'estimated'; } } // (its lean is plus to the left)
  if (club) {
    put('clubSpeed', club.get(1)); const face = club.get(2) || 0, path = club.get(3) || 0, attack = club.get(4) || 0;
    if (face || path || attack) { if (ball) put('face', face); put('path', path); put('attack', attack); } // (all three nothing: it saw the speed and not the club. The face is read off the ball)
  }
  return s;
}

// ------------------------------------------------------------------------------------------------ the conversation
const WHY = { 1: 'hot', 2: 'noise', 3: 'level' };
/** send(bytes, channel) writes to it, emit({ type: 'state' | 'shot' | 'failed' | … }) tells the app; tick() about twice a second */
export function r10({ send, emit, now = () => Date.now() }) {
  let handle = null, buf = [], from = 0, second = false, step = 'off', at = 0, said = null, asked = 0, ids = 1, trouble = null; const seen = new Map();
  const out = () => (second ? '2822' : '2820'), say = (state, why) => { const k = state + (why || ''); if (said === k) return; said = k; emit({ type: 'state', state, ...(why ? { why } : {}) }); };
  const write = (type, body) => { const b = frame(type, body); for (let i = 0; i < b.length; i += PIECE - 1) send(join(handle, b.subarray(i, i + PIECE - 1)), out()); };
  const ack = (type, more = []) => write(T.ack, join(le(type, 2), 0, more)), ask = (pb) => write(T.ask, join(le(ids++, 2), le(0, 4), le(pb.length, 4), le(pb.length, 4), pb));
  const go = (s) => { step = s; at = now(); }, name = (s) => join(s.length, utf(s));
  const wake = () => { asked = now(); ask(WAKE); };
  const register = () => { send(join(0, 0, le(1, 8), le(1, 2), 0), second ? '2822' : '2810'); at = now(); };
  const listen = () => { go('subscribe'); ask(SUBSCRIBE); };

  function told(m) {
    if (m.type === T.info) { ack(T.info, join(le(150, 2), [255, 255, 255, 255, 255, 255], le(100, 2), [255, 255], name('Lowpoint'), name('Lowpoint'), name('iPhone'), 1)); go('config'); return; }
    if (m.type === T.config) { ack(T.config); const can = new Uint8Array(13); can[3] = 0x40; write(T.config, join(13, can)); go('agree'); return; } // (bit 30: we understand swing sensors)
    if (m.type === T.ack) { if (step === 'agree' && u16(m.body, 0) === T.config && !m.body[2]) listen(); return; }
    if (m.type === T.fitDef || m.type === T.fitData) { ack(m.type, [0]); return; }
    if (m.type !== T.ask && m.type !== T.reply) return;
    let e = {}; try { e = readEnvelope(m.body.subarray(14)); } catch { /* one we cannot read is still received */ } ack(m.type);
    if ('subscribed' in e && step === 'subscribe') { go('wake'); wake(); }
    else if ('wake' in e) { if (step === 'wake') go('on'); if (e.wake === 1 || said?.startsWith('trouble')) { trouble = null; say('ready'); } }
    else if ('phase' in e) phase(e.phase); else if (e.fault) { trouble = WHY[e.fault] || 'noise'; asked = now(); say('trouble', trouble); } else if (e.shot) shot(e.shot);
  }
  function phase(p) {
    if (p === 2) { trouble = null; say('ready'); } else if (p === 3) say('reading'); else if (p === 4) say('working'); else if (p === 5) { trouble ||= 'noise'; say('trouble', trouble); }
    else if (p === 0 && step === 'on') wake(); // (it fell asleep: it only listens while it is awake)
  }
  function shot(s) { for (const [n, t] of seen) if (now() - t > AGAIN) seen.delete(n); if (seen.has(s.n)) return; seen.set(s.n, now()); if (s.ballSpeed > 0 || s.clubSpeed > 0) emit({ type: 'shot', shot: { ...s, at: now() } }); }

  return {
    open() { from = now(); say('starting'); go('register'); register(); },
    data(b) {
      if (step === 'off' || step === 'failed') return;
      if (handle == null) { if (b.length >= 14 && b[0] === 0 && b[1] === 1 && b[12] === 0) { handle = b[13]; go('info'); if (second) send(Uint8Array.of(0), out()); } return; }
      if (b[0] !== handle) return; for (const x of b.subarray(1)) buf.push(x);
      for (;;) { const a = buf.indexOf(0); if (a < 0) { if (buf.length > 65536) buf = []; return; } const z = buf.indexOf(0, a + 1); if (z < 0) { buf = buf.slice(a); return; } const m = z > a + 1 ? unframe(Uint8Array.from(buf.slice(a + 1, z))) : null; buf = buf.slice(m ? z + 1 : z); if (m) told(m); }
    },
    tick() {
      const t = now(); if (step === 'off' || step === 'failed') return;
      if (step === 'on') { if (trouble && t - asked > ASK) wake(); return; }
      if (t - from > GIVE_UP) { step = 'failed'; emit({ type: 'failed', why: 'silent' }); return; }
      if (t - at < ANSWER) return;
      if (step === 'register') { second = !second; register(); } else if (step === 'config' || step === 'agree') listen(); else if (step === 'subscribe') { go('wake'); wake(); } else if (step === 'wake') { at = t; wake(); }
    },
    close() { step = 'off'; },
  };
}
