// The line to a launch monitor (src/monitors/session.js): finding it, losing it, finding it again; and which shot belongs to which swing
import assert from 'node:assert/strict';
const { createMonitor, BRANDS } = await import('../src/monitors/session.js');
const { pairUp } = await import('../src/monitors/shot.js');
const { r10Device, pretendLink } = await import('../src/monitors/pretend.js');
const { nova } = { nova: (n, v = 100) => new TextEncoder().encode(JSON.stringify({ ShotNumber: n, BallData: { Speed: v, VLA: 14, HLA: 1, TotalSpin: 5000, SpinAxis: 2 } })) };
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok  ', name); };
const settle = async () => { for (let i = 0; i < 12; i++) await null; };

/** the phone's side, made up: what is near, and what it says when it is spoken to */
function phone({ near = [], refuse = null, speak = () => {} } = {}) {
  const p = { near, refuse, scans: 0, opened: [], closed: 0, sent: [], line: null, found: null };
  p.link = {
    async scan(q, found) { p.scans++; p.asked = q; if (p.refuse) throw Object.assign(new Error('x'), { code: p.refuse }); p.found = found; for (const d of p.near) found(d); },
    async stopScan() { p.found = null; }, async open(to, line) { p.opened.push(to); if (p.refuse) throw Object.assign(new Error('x'), { code: p.refuse }); p.line = line; },
    send(b, ch) { p.sent.push([b, ch]); speak(p, b, ch); }, async close() { p.closed++; p.line = null; },
  };
  return p;
}
const saved = () => { const m = new Map(); return { get: () => m.get('v') || null, set: (v) => (v ? m.set('v', v) : m.delete('v')) }; };
const make = (p, more = {}) => { const c = { t: 1000 }, store = more.store || saved(), m = createMonitor({ link: p.link, store, now: () => c.t }); const go = async (ms, step = 500) => { for (let k = 0; k < ms; k += step) { c.t += step; m.tick(); await settle(); } }; return { c, m, go, store }; };
/** a phone with an R10 beside it */
const withR10 = (near = [{ id: 'A', name: 'Approach R10', rssi: -50 }]) => { let d = null; const p = phone({ near, speak: (q, b, ch) => { d ||= r10Device({ send: (x, from) => queue.push(() => q.line?.data(x, from)) }); d.got(b, ch.slice(4, 8)); } }), queue = []; p.pump = async () => { for (let k = 0; k < 400; k++) { await settle(); const f = queue.shift(); if (!f) return; f(); } }; p.again = () => { d = null; queue.length = 0; }; Object.defineProperty(p, 'device', { get: () => d }); return p; };

await t('four brands, each with what it takes to find it', () => { assert.deepEqual(BRANDS.map((b) => b.id), ['r10', 'square', 'mevo', 'nova']); for (const b of BRANDS) assert.ok(b.name && b.how.length && (b.names || b.host || b.bonjour), b.id); });
await t('one R10 near: found, opened, ready, and its shot arrives', async () => {
  const p = withR10(), { m, go } = make(p); const heard = []; m.on((s) => heard.push(s.step)); m.connect('r10'); await settle(); assert.equal(m.state.step, 'looking'); assert.deepEqual(p.asked.names, ['Approach R10']);
  await go(2000); await p.pump(); assert.equal(m.state.step, 'ready'); assert.equal(p.opened[0].id, 'A'); assert.ok(p.opened[0].service.startsWith('6a4e2800')); assert.ok(p.sent.every(([, ch]) => ch.length === 36), 'whole channel names for the phone');
  p.device.hit({ n: 1, ballSpeed: 60, launch: 14, clubSpeed: 42 }); await p.pump(); assert.equal(m.state.shots.length, 1); assert.equal(Math.round(m.state.shots[0].ballSpeed), 60); assert.equal(m.state.shots[0].brand, 'r10'); assert.ok(heard.includes('opening'));
});
await t('two near, as on a range: the golfer says which', async () => { const p = withR10([{ id: 'A', name: 'Approach R10', rssi: -70 }, { id: 'B', name: 'Approach R10', rssi: -40 }]), { m, go } = make(p); m.connect('r10'); await go(2000); assert.equal(m.state.step, 'several'); assert.deepEqual(m.state.several.map((d) => d.id), ['B', 'A'], 'nearest first'); assert.equal(p.opened.length, 0); m.pick('A'); await settle(); await p.pump(); assert.equal(p.opened[0].id, 'A'); assert.equal(m.state.step, 'ready'); });
await t('the one used last is taken at once, whoever stands beside', async () => { const store = saved(); store.set({ brand: 'r10', id: 'A' }); const p = withR10([{ id: 'B', name: 'Approach R10', rssi: -40 }, { id: 'A', name: 'Approach R10', rssi: -70 }]), { m } = make(p, { store }); m.resume(); await settle(); await p.pump(); assert.equal(p.opened[0].id, 'A'); assert.equal(m.state.step, 'ready'); });
await t('nothing remembered, nothing is looked for', async () => { const p = withR10(), { m } = make(p); m.resume(); await settle(); assert.equal(p.scans, 0); assert.equal(m.state.step, 'none'); });
await t('nothing near: it stops looking and says so', async () => { const p = phone(), { m, go } = make(p); m.connect('square'); await go(21000); assert.equal(m.state.step, 'failed'); assert.equal(m.state.why, 'missing'); assert.equal(p.found, null, 'and stops listening'); });
await t('while iOS asks whether Bluetooth may be used, the time does not run', async () => { const p = phone(); let yes; p.link.scan = (q, f) => new Promise((r) => { yes = () => { p.found = f; r(); }; }); const { m, go } = make(p); m.connect('r10'); await go(60000); assert.equal(m.state.step, 'looking'); yes(); await go(5000); assert.equal(m.state.step, 'looking'); await go(16000); assert.equal(m.state.why, 'missing'); });
await t('Bluetooth off or not allowed is said as it is', async () => { for (const why of ['off', 'denied']) { const p = phone({ refuse: why }), { m } = make(p); m.connect('r10'); await settle(); assert.equal(m.state.step, 'failed'); assert.equal(m.state.why, why); } });
await t('over Wi-Fi there is nothing to look for: it is opened', async () => { const p = phone(), { m } = make(p); m.connect('nova'); await settle(); assert.equal(p.opened[0].bonjour, '_openapi-nova._tcp'); assert.equal(m.state.step, 'ready'); p.line.data(nova(1)); assert.equal(m.state.shots.length, 1); const q = phone(), b = make(q); b.m.connect('mevo'); await settle(); assert.deepEqual([q.opened[0].host, q.opened[0].port], ['192.168.2.1', 5100]); assert.equal(b.m.state.step, 'starting'); });
await t('lost in the middle of a session: it comes back by itself, and the shots stay', async () => {
  const p = withR10(), { m, go } = make(p); m.connect('r10'); await go(2000); await p.pump(); p.device.hit({ n: 1, ballSpeed: 60 }); await p.pump(); const line = p.line; p.again(); line.gone('lost'); await settle(); assert.equal(m.state.step, 'again');
  await go(3000); await p.pump(); assert.equal(m.state.step, 'ready'); assert.equal(m.state.shots.length, 1); assert.equal(p.opened.length, 2);
});
await t('gone for good: after a few tries it says so and leaves the phone in peace', async () => { const p = withR10(), { m, go } = make(p); m.connect('r10'); await go(2000); await p.pump(); const line = p.line; p.refuse = 'missing'; line.gone('lost'); await go(180000); assert.equal(m.state.step, 'failed'); assert.equal(m.state.why, 'lost'); const k = p.opened.length; assert.ok(k > 3 && k < 12, String(k)); await go(60000); assert.equal(p.opened.length, k); });
await t('taken off by the golfer: no coming back, and forgotten', async () => { const p = withR10(), { m, go, store } = make(p); m.connect('r10'); await go(2000); await p.pump(); assert.equal(store.get().id, 'A'); const line = p.line; m.disconnect(); assert.equal(m.state.step, 'none'); assert.equal(store.get(), null); line.gone('lost'); await go(9000); assert.equal(m.state.step, 'none'); assert.equal(p.opened.length, 1); });
await t('what an earlier line still says is not heard', async () => { const p = phone(), { m } = make(p); m.connect('nova'); await settle(); const old = p.line; m.connect('nova'); await settle(); old.data(nova(5)); assert.equal(m.state.shots.length, 0); p.line.data(nova(6)); assert.equal(m.state.shots.length, 1); });
await t('the club in hand is told to the one that asks for it', async () => { const p = phone({ near: [{ id: 'S', name: 'SquareGolf(1A2B)', rssi: -40 }] }), { m, go } = make(p); m.setClub('driver', false); m.connect('square'); await go(2000); const cmds = () => p.sent.map(([b]) => b).filter((b) => b[1] === 0x82).map((b) => [b[3], b[4], b[5]]); assert.deepEqual(cmds(), [[1, 0, 0]]); m.setClub('8i', false); assert.deepEqual(cmds().at(-1), [8, 2, 0]); });
await t('the made-up one: ready, and it hits when the golfer swings', async () => { const c = { t: 1000 }, later = [], link = pretendLink({ now: () => c.t, later: (f) => later.push(f) }), m = createMonitor({ link: null, store: saved(), now: () => c.t, pretend: link }); const run = async () => { for (let k = 0; k < 400; k++) { await settle(); const f = later.shift(); if (!f) return; f(); } }; m.connect('pretend'); await run(); assert.equal(m.state.step, 'ready'); m.swing(); await run(); const s = m.state.shots[0]; assert.ok(s.ballSpeed > 20 && s.pretend); m.swing(); await run(); assert.equal(m.state.shots.length, 2); assert.notEqual(m.state.shots[0].ballSpeed, m.state.shots[1].ballSpeed); });
await t('without the app there is no line: only the made-up one', async () => { const m = createMonitor({ link: null, store: saved(), now: () => 0 }); m.connect('r10'); await settle(); assert.equal(m.state.step, 'failed'); assert.equal(m.state.why, 'app'); });

// ---------------------------------------------------------------------------------------------------------- which shot belongs to which swing
const S = (at, more = {}) => ({ at, ballSpeed: 50, ...more }), C = (from, to) => ({ from, to });
await t('a shot goes to the swing it came from, and to no other', () => { const a = C(1000, 2500), b = C(21000, 22600), s1 = S(3900), s2 = S(23000); assert.deepEqual([...pairUp([a, b], [s1, s2])], [[a, s1], [b, s2]]); });
await t('a radar that dates the shot at the hit is just as good', () => { const a = C(1000, 2500), s = S(1900); assert.equal(pairUp([a], [s]).get(a), s); });
await t('a swing the camera missed, or the radar missed, gets nothing of another', () => { const a = C(1000, 2500), b = C(41000, 42600); assert.equal(pairUp([a, b], [S(20000)]).size, 0); assert.equal(pairUp([a, b], [S(43000)]).get(a), undefined); });
await t('a practice swing before the ball: the ball counts', () => { const a = C(1000, 2500), dry = { at: 2600, clubSpeed: 30 }, hit = S(3300); assert.equal(pairUp([a], [dry, hit]).get(a), hit); });
await t('two shots after one swing: the first ball is of that swing', () => { const a = C(1000, 2500), s1 = S(3000), s2 = S(6900); assert.equal(pairUp([a], [s2, s1]).get(a), s1); });

// ---------------------------------------------------------------------------------------------------------- the phone's own part (native/link.js, MonitorLinkPlugin.swift)
await t('to the phone and back: bytes as hex, what is found, what is lost', async () => {
  const ears = {}, calls = [], P = new Proxy({ addListener: async (k, f) => { ears[k] = f; return { remove() {} }; } }, { get: (o, k) => o[k] || (async (a) => { calls.push([k, a]); }) });
  globalThis.window = { Capacitor: { isNativePlatform: () => true, Plugins: { MonitorLink: P } } }; const { nativeLink } = await import('../src/native/link.js'), L = nativeLink(), got = [];
  await L.scan({ names: ['X'], services: ['s'] }, (d) => got.push(d)); ears.found({ id: '1', name: 'X1', rssi: -5 }); await L.stopScan(); ears.found({ id: '2', name: 'X2', rssi: -5 }); assert.deepEqual(got.map((d) => d.id), ['1']);
  const heard = []; await L.open({ id: '1', service: 's', listen: ['c'] }, { data: (b, ch) => heard.push([...b, ch]), gone: (w) => heard.push(w) }); ears.data({ ch: 'c', hex: '00ff10' }); L.send(Uint8Array.of(1, 171), 'd'); ears.gone({ why: 'off' }); await L.close(); ears.data({ ch: 'c', hex: '00' });
  assert.deepEqual(heard, [[0, 255, 16, 'c'], 'off']); assert.deepEqual(calls.map(([k]) => k), ['scan', 'stopScan', 'open', 'send', 'close']); assert.deepEqual(calls[3][1], { ch: 'd', hex: '01ab' });
  window.Capacitor.isNativePlatform = () => false; assert.equal(nativeLink(), null);
});
console.log(`${n} passed`);
