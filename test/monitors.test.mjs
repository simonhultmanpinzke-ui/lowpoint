// The launch monitor readers (src/monitors): the bytes each brand sends, read into one kind of shot
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { hex, unhex } = await import('../src/monitors/bytes.js');
const { launchOf, figures } = await import('../src/monitors/shot.js');
const R10 = await import('../src/monitors/r10.js'), SQ = await import('../src/monitors/square.js'), FS = await import('../src/monitors/flightscope.js'), NV = await import('../src/monitors/nova.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const near = (a, b, e = 0.05, why = '') => assert.ok(Math.abs(a - b) <= e, `${why} ${a} is not ${b}`);
/** a reader with its clock and all it says and sends */
const rig = (make, opt = {}) => { const r = { t: 0, sent: [], said: [] }; r.m = make({ now: () => r.t, send: (b, to) => r.sent.push({ h: hex(b), to }), emit: (e) => r.said.push(e), ...opt }); r.shots = () => r.said.filter((e) => e.type === 'shot').map((e) => e.shot); r.states = () => r.said.filter((e) => e.type === 'state').map((e) => e.state); r.take = () => r.sent.splice(0).map((x) => x.h); return r; };

// ---------------------------------------------------------------------------------------------------------- what a shot is
const SHOT = { ballSpeed: 53.6, launch: 17.2, side: 1.4, spin: 6480, axis: 3.2, carry: 151.2, clubSpeed: 38.9, path: 2.4, face: 3.1, attack: -4.2, loft: 24.6, strikeX: -3.4 };
t('a shot in the numbers Lowpoint works with: mph, yards, in to out', () => assert.deepEqual(launchOf(SHOT), { clubSpeed: 87, ballSpeed: 119.9, clubPath: 2.4, faceAngle: 3.1, attackAngle: -4.2, dynamicLoft: 24.6, launch: 17.2, spin: 6480, spinAxis: 3.2, carry: 165, impactOffset: -3 }));
t('for a left-hander to the right is out to in, and closed', () => { const o = launchOf(SHOT, { left: true }); assert.equal(o.clubPath, -2.4); assert.equal(o.faceAngle, -3.1); assert.equal(o.spinAxis, 3.2); });
t('what was not measured is not there', () => assert.deepEqual(launchOf({ ballSpeed: 40, spin: NaN }), { ballSpeed: 89.5 }));
t('a putt has its own names', () => assert.deepEqual(launchOf({ ballSpeed: 2.1, path: -0.6, face: 0.4, attack: 1.2, loft: 2 }, { kind: 'putt' }), { faceImpact: 0.4, pathImpact: -0.6, riseAngle: 1.2, dynamicLoft: 2, ballSpeed: 4.7 }));
t('the figures say what is estimated, and work out the smash factor', () => { const f = figures({ ...SHOT, spinBy: 'estimated' }), of = (k) => f.find((x) => x.k === k); assert.equal(of('ballSpeed').v, '120'); assert.equal(of('smash').v, '1.38'); assert.equal(of('spin').guess, true); assert.equal(of('side').v, '1.4 R'); assert.equal(figures({ ballSpeed: 40 }).length, 1); });

// ---------------------------------------------------------------------------------------------------------- Garmin R10
const FULL = 'f201531a510808ca3e4c124a082a10011a1d0d00004841159a9999bf1d0000864225 0000a0402d00002f4530003801 22140d00003042150000c03f1d000000c025000060c02a0f08e80710dc0b18880e20981128c413'.replace(/ /g, '');
const PRACTICE = 'f2012c1a2a0808ca3e251223080710001a1d0d0000f241150000204 01d0000cc41250000 20c12d0080bb4530033802'.replace(/ /g, '');
t('R10: checksum and byte stuffing', () => {
  assert.equal(R10.crc16(new TextEncoder().encode('123456789')), 0xBB3D);
  for (const h of ['00', '0000', '11220033', '11000000', '01'.repeat(253), '01'.repeat(254), '01'.repeat(255), '01'.repeat(254) + '00', '00' + '02'.repeat(600)]) { const e = R10.stuff(unhex(h)); assert.ok(!e.includes(0), h.slice(0, 20)); assert.equal(hex(R10.unstuff(e)), h); }
  assert.equal(hex(R10.stuff(unhex('11220033'))), '0311220233'); assert.equal(R10.unstuff(unhex('05112')), null);
});
t('R10: a full shot', () => { const s = R10.readEnvelope(unhex(FULL)).shot; assert.equal(s.n, 42); for (const [k, v] of Object.entries({ ballSpeed: 67, launch: 12.5, side: -1.2, spin: 2800, axis: -5, clubSpeed: 44, face: 1.5, path: -2, attack: -3.5 })) near(s[k], v, 0.01, k); assert.equal(s.spinBy, 'estimated'); });
t('R10: a marked ball has measured spin, and a shot without the club has none', () => { const s = R10.readEnvelope(unhex(PRACTICE)).shot; assert.equal(s.spinBy, 'measured'); near(s.axis, 10, 0.01); near(s.ballSpeed, 25.5, 0.01); assert.equal(s.clubSpeed, undefined); });
t('R10: state, faults, answers', () => {
  assert.deepEqual(R10.readEnvelope(unhex('f2010b1a090808ca3e040a020802')), { phase: 2 }); assert.deepEqual(R10.readEnvelope(unhex('f201191a170808ca3e121a10080310021a0a0d00009040150000c8c0')), { fault: 3 });
  assert.deepEqual(R10.readEnvelope(unhex('b20204220208 01'.replace(' ', ''))), { wake: 1 }); assert.deepEqual(R10.readEnvelope(unhex('f2010a12080a06080012020808')), { subscribed: true }); assert.deepEqual(R10.readEnvelope(unhex('f201041a020808')), {}); assert.deepEqual(R10.readEnvelope(new Uint8Array(0)), {});
});

const { r10Device } = await import('../src/monitors/pretend.js');
/** the reader and the made-up R10 at the two ends of a line */
const r10Line = (opt) => { const r = rig(R10.r10), d = r10Device({ send: (b, from) => r.m.data(b, from), ...opt }); r.d = d; r.pump = () => { let k = 0; while (r.sent.length && k++ < 500) { const x = r.sent.shift(); (r.log ||= []).push(x); d.got(unhex(x.h), x.to); } }; return r; };
t('R10: from the first word to ready, then a shot, once', () => {
  const r = r10Line(); r.m.open(); r.pump(); assert.equal(r.states().at(-1), 'ready');
  assert.deepEqual(r.log[0], { h: '00000100000000000000010000', to: '2810' }); assert.ok(r.log.slice(1).every((x) => x.to === '2820' && x.h.length <= 40), 'never more than 20 bytes at once');
  assert.deepEqual(r.d.heard, { subscribed: true, woken: true, swingSensor: true });
  r.t = 9000; r.d.hit({ n: 7, ballSpeed: 67, launch: 12.5, side: -1.2, spin: 2800, axis: 5, clubSpeed: 44, face: 1.5, path: -2, attack: -3.5 }); r.pump(); r.d.again(); r.pump();
  assert.equal(r.shots().length, 1, 'sent twice, told once'); const s = r.shots()[0]; assert.equal(s.at, 9000); near(s.axis, 5, 0.01); near(s.path, -2, 0.01); assert.deepEqual(r.states().slice(-3), ['reading', 'working', 'ready']);
  r.t += 5000; r.d.hit({ n: 8, ballSpeed: 60 }); r.pump(); assert.equal(r.shots().length, 2);
});
t('R10: a club it did not follow has no face and no path', () => { const r = r10Line(); r.m.open(); r.pump(); r.d.hit({ n: 1, ballSpeed: 30, clubSpeed: 25, face: 0, path: 0, attack: 0 }); r.pump(); const s = r.shots()[0]; assert.equal(s.clubSpeed, 25); assert.ok(!('face' in s) && !('path' in s) && !('attack' in s)); });
t('R10: a practice swing has the club and no ball', () => { const r = r10Line(); r.m.open(); r.pump(); r.d.hit({ n: 1, clubSpeed: 40, path: 3, attack: -2 }); r.pump(); const s = r.shots()[0]; assert.equal(s.ballSpeed, undefined); assert.equal(s.path, 3); assert.equal(s.face, undefined); });
t('R10: tilted, it says so, and is asked again until it stands level', () => { const r = r10Line(); r.m.open(); r.pump(); r.d.fault(3); r.pump(); assert.deepEqual(r.said.at(-1), { type: 'state', state: 'trouble', why: 'level' }); r.t += 6000; r.m.tick(); assert.equal(r.sent.length > 0, true); r.pump(); assert.equal(r.states().at(-1), 'ready'); });
t('R10: gone to sleep, it is woken', () => { const r = r10Line(); r.m.open(); r.pump(); r.d.sleep(); r.pump(); assert.equal(r.d.wakes, 2); assert.equal(r.states().at(-1), 'ready'); });
t('R10: no answer on the first channel, then on the second', () => { const r = r10Line({ only: '2822' }); r.m.open(); r.pump(); assert.equal(r.states().at(-1), 'starting'); r.t += 4500; r.m.tick(); r.pump(); assert.equal(r.states().at(-1), 'ready'); });
t('R10: no answer at all is a failure, not a wait without end', () => { const r = rig(R10.r10); r.m.open(); for (let k = 0; k < 60; k++) { r.t += 500; r.m.tick(); } assert.deepEqual(r.said.at(-1), { type: 'failed', why: 'silent' }); assert.equal(r.said.filter((e) => e.type === 'failed').length, 1); });
t('R10: broken bytes are thrown away and the next message is read', () => { const r = r10Line(); r.m.open(); r.pump(); r.m.data(unhex('0100ffeeddcc0500'), '2810'); r.d.hit({ n: 3, ballSpeed: 50 }); r.pump(); assert.equal(r.shots().length, 1); });

// ---------------------------------------------------------------------------------------------------------- Square Omni
const BALL = '110201a00fdc0564008813c8007e132c01', TRACKED = '1107ffbd012d03d600e90f6df331f946016500', NONE = '110700ffffffffffffffffffffffffffffffff';
const square = (o) => rig(SQ.square, { club: '7i', ...o });
t('Square: the club and the ball finder are set, then a heartbeat', () => {
  const r = square(); r.m.open(); assert.deepEqual(r.take(), ['008600000000000000', '008201070200000000', '008102011100000000', '008303000000000000']); r.t = 5000; r.m.tick(); assert.deepEqual(r.take(), ['008304000000000000']); r.t = 7000; r.m.tick(); assert.deepEqual(r.take(), []);
  r.m.club('driver'); assert.deepEqual(r.take(), ['008205010000000000']); r.m.club('putter'); assert.deepEqual(r.take(), ['008206010300000000']); assert.equal(square({ left: true }).m.open(), undefined);
});
t('Square: a shot is the ball and then the club, though everything comes twice', () => {
  const r = square(); r.m.open(); r.take(); r.t = 100; r.m.data(unhex(BALL)); r.m.data(unhex(BALL)); assert.deepEqual(r.take(), ['008704000000000000'], 'the club is asked for once'); assert.equal(r.shots().length, 0);
  r.m.data(unhex(TRACKED)); r.m.data(unhex(TRACKED)); const [s, ...more] = r.shots(); assert.equal(more.length, 0); assert.equal(s.at, 100);
  for (const [k, v] of Object.entries({ ballSpeed: 40, launch: 15, side: 1, spin: 5000, axis: -2, path: 4.45, face: 8.13, attack: 2.14, loft: 40.73, clubSpeed: 3.26, strikeX: 32.19 })) near(s[k], v, 0.005, k);
});
t('Square: no sticker on the club, no club numbers; no answer about it, the ball alone', () => {
  const r = square(); r.m.open(); r.m.data(unhex(BALL)); r.m.data(unhex(NONE)); assert.deepEqual(Object.keys(r.shots()[0]).sort(), ['at', 'axis', 'ballSpeed', 'launch', 'side', 'spin']);
  r.t = 9000; r.m.data(unhex('1102 02a00fdc0564008813c8007e132c01'.replace(' ', ''))); r.t = 11000; r.m.tick(); assert.equal(r.shots().length, 2);
});
t('Square: the club of an old shot, sent on connecting, is not a shot', () => { const r = square(); r.m.open(); r.m.data(unhex(TRACKED)); assert.equal(r.shots().length, 0); });
t('Square: says when to put a ball down and when to hit', () => { const r = square(); r.m.open(); r.m.data(unhex('1101010000' + '00'.repeat(12))); assert.equal(r.states().at(-1), 'ball'); r.m.data(unhex('1101020001' + '00'.repeat(12))); assert.equal(r.states().at(-1), 'still'); r.m.data(unhex('1101030101' + '00'.repeat(12))); assert.equal(r.states().at(-1), 'ready'); r.m.data(unhex('915a01')); assert.deepEqual(r.said.at(-1), { type: 'battery', v: 90 }); r.m.data(unhex('910005')); assert.equal(r.said.filter((e) => e.type === 'battery').length, 1); });
t('Square: silent for a while, it is gone', () => { const r = square(); r.m.open(); r.m.data(unhex('110385040403000000')); r.t = 16000; r.m.tick(); assert.deepEqual(r.said.at(-1), { type: 'failed', why: 'silent' }); });
t('Square: switched off properly', () => { const r = square(); r.m.open(); r.take(); r.m.close(); assert.deepEqual(r.take(), ['008104000000000000']); });

// ---------------------------------------------------------------------------------------------------------- FlightScope
const V = JSON.parse(readFileSync(new URL('./fixtures/monitors/flightscope.json', import.meta.url)));
t('FlightScope: its numbers and its frames', () => {
  for (const f of V.float40) near(FS.f40(unhex(f.hex), 0), f.value, Math.abs(f.value) * 1e-6 + 1e-9);
  assert.equal(hex(FS.frame(0x40, 0xAA, [1, 1])), V.commands.statusDsp); assert.equal(hex(FS.frame(0x30, 0xB0, [1, 0])), V.commands.gate); assert.equal(hex(FS.frame(0x30, 0xA5, [2, 0, 9])), V.commands.modeSet9);
  const got = [], cut = FS.splitter((f) => got.push(f)), all = V.frames.join(''); for (let i = 0; i < all.length; i += 14) cut(unhex(all.slice(i, i + 14))); assert.equal(got.length, V.frames.length, 'cut anywhere, every frame is whole');
  cut(unhex('f03010b0010000fd03f1')); assert.equal(got.length, V.frames.length, 'a wrong sum is no frame');
});
const words = (type, name) => { const x = V.shots.find((q) => q.name === name); assert.equal(x.type, type); return x; };
t('FlightScope: what the numbers of a shot are', () => {
  const D4 = words(0xD4, 'XI_SHOT_D4'), ED = words(0xED, 'XI_SHOT_ED'), EF = words(0xEF, 'XI_SHOT_EF'), d = D4.decoded, s = FS.shotOf({ D4: unhex(D4.payload), ED: unhex(ED.payload), EF: unhex(EF.payload) });
  near(s.ballSpeed, d.launch_speed, 0.001); near(s.launch, d.launch_elevation, 0.001); near(s.side, -d.launch_azimuth, 0.001, 'plus is right'); near(s.carry, d.carry_distance, 0.001); assert.equal(s.spin, EF.decoded.pm_spin_final); assert.equal(s.spinBy, 'estimated');
  near(s.axis, 5.2, 0.05, 'a ball that curves right'); near(s.clubSpeed, ED.decoded.pre_club_speed, 0.001); near(s.attack, ED.decoded.attack_angle, 0.001);
});
t('FlightScope: what belongs to its paid Pro Package is not read', () => { const s = FS.shotOf(Object.fromEntries(['D4', 'ED', 'EF'].map((k) => [k, unhex(V.shots.find((q) => q.name === `XI_SHOT_${k}`).payload)]))); for (const k of ['path', 'face', 'loft']) assert.ok(!(k in s), k); });
t('FlightScope: a chip with the club half followed, and a ball it did not see', () => {
  const s = FS.shotOf({ E8: unhex(words(0xE8, 'XI_CHIP_E8').payload), ED: unhex(words(0xED, 'XI_CHIP_ED').payload) }); near(s.ballSpeed, 17.945, 0.001); near(s.clubSpeed, 13.9, 0.001); assert.ok(!('attack' in s), 'not measured, not zero'); near(s.spin, Math.hypot(4037, 516), 1);
  assert.equal(FS.shotOf({ E8: unhex(words(0xE8, 'XI_NO_READ_E8').payload), ED: unhex(words(0xED, 'XI_NO_READ_ED').payload) }), null);
});
/** a conversation ironsight wrote down between its own app and a made-up radar: ours is told the same, at the same moments, and must answer in the same words */
const replay = (name, { gap = 1 } = {}) => {
  const r = rig(FS.flightscope, { epoch: () => 0x6b15a849 }), want = [], T = V.transcripts[name]; r.m.open();
  for (const [at, recv, sent] of T) { while (r.t < at) { r.t = Math.min(at, r.t + gap); r.m.tick(); } if (recv >= 0) r.m.data(unhex(V.frames[recv])); r.m.tick(); want.push(...sent.map((i) => V.frames[i])); }
  const poll = new Set([V.commands.statusDsp, V.commands.statusAvr, V.commands.statusPi]), last = want.lastIndexOf(V.commands.arm), mine = r.take(); return { r, mine, want, poll, last };
};
const bare = (L, poll) => L.filter((h) => !poll.has(h)); // (the once-a-second question how it is doing goes by the clock)
for (const [name, shots] of [['full_session', 2], ['pi_first_armed', 0], ['armed_on_connect', 0], ['startup_repoll', 0], ['camera_start_refused', 0], ['unsolicited_during_shot', 1], ['missing_idle', 1], ['revised_d4', 1]]) t(`FlightScope: the conversation "${name}", word for word`, () => {
  const { r, mine, want, poll } = replay(name); let M = bare(mine, poll), W = bare(want, poll);
  if (name === 'armed_on_connect') { W = W.slice(0, W.indexOf(V.commands.arm)); M = M.slice(0, W.length); } // (this one was written down without the camera, which comes before the arming)
  assert.deepEqual(M, W); assert.equal(r.shots().length, shots);
  if (!/armed_on_connect/.test(name)) assert.equal(r.states().at(-1), 'ready');
});
t('FlightScope: a second reading of the same ball takes the place of the first', () => { const { r } = replay('revised_d4'); near(r.shots()[0].ballSpeed, 40, 0.001); });
t('FlightScope: the shot is dated by when the radar saw it', () => { const { r } = replay('revised_d4'); assert.equal(r.shots()[0].at, 51 - 63); });
t('FlightScope: refused, it is armed again after half a second, not at once', () => { const { r, mine } = replay('arm_refused'); assert.equal(mine.filter((h) => h === V.commands.arm).length, 1); r.t += 600; r.m.tick(); r.take(); const say = (i) => r.m.data(unhex(V.frames[V.transcripts.arm_refused[i][1]])); say(53); say(54); assert.deepEqual(r.take(), [V.commands.statusAvr, V.commands.arm]); });
t('FlightScope: asked every second how it is, so that it stays', () => { const { r } = replay('full_session'); r.take(); r.t += 1100; r.m.tick(); assert.deepEqual(r.take(), [V.commands.statusDsp, V.commands.statusAvr, V.commands.statusPi]); });
t('FlightScope: another model says so instead of being set up wrongly', () => { const r = rig(FS.flightscope); r.m.open(); r.take(); r.m.data(FS.frame(0x10, 0xAA, new Array(29).fill(0), 0x40)); r.m.data(FS.frame(0x10, 0xC8, [2, 0x80, 0x0E], 0x40)); r.take(); r.m.data(FS.frame(0x10, 0xE7, [...new Array(83).fill(0), ...new TextEncoder().encode('0.38 FS Xi\0\0\0\0\0\0')], 0x40)); assert.deepEqual(r.said.at(-1), { type: 'failed', why: 'model' }); assert.deepEqual(r.take(), []); });
t('FlightScope: silent in the middle, it is gone', () => { const { r } = replay('full_session'); for (let k = 0; k < 40; k++) { r.t += 500; r.m.tick(); } assert.deepEqual(r.said.at(-1), { type: 'failed', why: 'silent' }); });

// ---------------------------------------------------------------------------------------------------------- Nova
const nova = (k, more = {}) => JSON.stringify({ DeviceID: 'OpenLaunch NOVA v1.0', Units: 'Yards', ShotNumber: k, APIversion: '1', BallData: { Speed: 120, SpinAxis: -4.5, TotalSpin: 6100, HLA: 1.5, VLA: 16.2 }, ShotDataOptions: { ContainsBallData: true, ContainsClubData: false }, ...more });
const utf = (s) => new TextEncoder().encode(s);
t('Nova: ready as soon as the line is open, and sends nothing', () => { const r = rig(NV.nova); r.m.open(); assert.deepEqual(r.states(), ['ready']); assert.equal(r.sent.length, 0); });
t('Nova: shots, with or without a new line, whole or in pieces', () => {
  const r = rig(NV.nova); r.m.open(); const all = utf(nova(1) + '\n' + nova(2) + nova(3, { Note: 'a } in "words" \\ {' })); for (let i = 0; i < all.length; i += 37) r.m.data(all.slice(i, i + 37)); assert.deepEqual(r.shots().map((s) => s.n), [1, 2, 3]);
  const s = r.shots()[0]; near(s.ballSpeed, 53.64, 0.01); assert.equal(s.side, 1.5); assert.equal(s.axis, -4.5); assert.equal(s.spin, 6100); assert.equal(s.clubSpeed, undefined);
});
t('Nova: rubbish in between is passed over, and a shot sent twice is one', () => { const r = rig(NV.nova); r.m.open(); r.m.data(utf('hello {nonsense} ' + nova(4) + nova(4) + '{"type":"status"}')); assert.equal(r.shots().length, 1); });
console.log(`${n} passed`);
