// A made-up Garmin R10: the other end of the line, for the tests and for trying the screen without a launch monitor (the preview, Apple's reviewers).
// It speaks the R10's own bytes, so what is tried is the real reader.
import { join, le, u16 } from './bytes.js';
import { frame, unstuff, unframe, inner, whole, real, fields } from './r10.js';

const HANDLE = 5, OK = 0, ACK = 5000, INFO = 5024, ASK = 5043, REPLY = 5044, CONFIG = 5050;
const event = (at, body) => inner(30, inner(3, join(whole(1, 8), inner(1001, inner(at, body)))));

/** send(bytes, channel) speaks to the app; only: the one channel it listens on */
export function r10Device({ send, only = null }) {
  let back = '2812', buf = [], ids = 1, last = null, subscribed = false; const d = { heard: {}, wakes: 0 };
  const write = (type, body) => { const b = frame(type, body); for (let i = 0; i < b.length; i += 19) send(join(HANDLE, b.subarray(i, i + 19)), back); };
  const ack = (type) => write(ACK, join(le(type, 2), OK)), pack = (pb) => join(le(ids++, 2), le(0, 4), le(pb.length, 4), le(pb.length, 4), pb), tell = (pb) => { if (subscribed) write(ASK, pack(pb)); };
  const phase = (p) => tell(event(1, whole(1, p)));

  function asked(m) {
    if (m.type === ACK) { if (u16(m.body, 0) === INFO) write(CONFIG, join(1, 0)); return; }
    ack(m.type);
    if (m.type === CONFIG) { d.heard.swingSensor = !!(m.body[4] & 0x40); return; }
    if (m.type !== ASK) return; const E = fields(m.body.subarray(14));
    if (E.get(30)) { subscribed = d.heard.subscribed = true; write(REPLY, pack(inner(30, inner(2, inner(1, join(whole(1, 0), inner(2, whole(1, 8)))))))); }
    if (E.get(38)) { d.heard.woken = true; d.wakes++; write(REPLY, pack(inner(38, inner(4, whole(1, 1))))); phase(2); }
  }
  return Object.assign(d, {
    got(b, to) {
      if (only && to !== only) return;
      if (b[0] === 0) { if (b.length === 13 && b[1] === 0) { back = to === '2822' ? '2812' : '2810'; send(join(0, 1, b.subarray(2, 12), OK, HANDLE, 0), back); write(INFO, new Array(24).fill(1)); } return; }
      if (b[0] !== HANDLE) return; buf.push(...b.subarray(1));
      for (let a, z; (a = buf.indexOf(0)) >= 0 && (z = buf.indexOf(0, a + 1)) > 0;) { const f = Uint8Array.from(buf.slice(a + 1, z)); buf = buf.slice(z + 1); const m = f.length && unstuff(f) ? unframe(f) : null; if (m) asked(m); }
    },
    /** a swing, in the app's own names (monitors/shot.js) */
    hit(s) {
      const part = (...list) => join(...list.filter(([, v]) => Number.isFinite(v)).map(([at, v]) => real(at, v)));
      const ball = s.ballSpeed > 0 ? join(part([1, s.launch], [2, s.side], [3, s.ballSpeed], [4, s.axis == null ? undefined : -s.axis], [5, s.spin]), whole(6, s.spinBy === 'measured' ? 3 : 1)) : null;
      const club = s.clubSpeed > 0 ? part([1, s.clubSpeed], [2, s.face], [3, s.path], [4, s.attack]) : null;
      last = event(2, join(whole(1, s.n), whole(2, ball ? 1 : 0), ball ? inner(3, ball) : [], club ? inner(4, club) : [])); phase(3); phase(4); tell(last); phase(2);
    },
    again() { tell(last); }, fault(code) { tell(event(3, whole(1, code))); }, sleep() { phase(0); },
  });
}

// club speed and ball speed (m/s), launch, spin, attack, of a good amateur
const HITS = { driver: [44, 64.5, 13, 2750, 0.5], '3w': [42, 61, 12, 3500, -1.5], hybrid: [40, 57, 13.5, 4300, -2.5], '5i': [37.5, 52.5, 14.5, 5300, -3], '7i': [35.5, 48, 18, 6500, -3.8], '9i': [33.5, 42.5, 23, 7900, -4.2], pw: [32, 39, 26, 8600, -4.4], sw: [29, 32, 30, 9200, -4.6] };
/** The phone's side of the line with the made-up R10 on it. swing(club): it hits one. */
export function pretendLink({ now = () => Date.now(), later = (f, ms) => setTimeout(f, ms), any = Math.random } = {}) {
  let d = null, n = 0, line = null; const wob = (q) => (any() + any() - 1) * q;
  return {
    async scan() {}, async stopScan() {},
    async open(_, l) { line = l; d = r10Device({ send: (b, from) => later(() => { if (line === l) l.data(b, from); }, 20) }); }, send(b, ch) { d?.got(b, ch.slice(4, 8)); }, async close() { line = null; d = null; },
    swing(club = '7i') {
      const [cs, bs, la, sp, at] = HITS[club] || HITS[{ '5w': '3w', '7w': 'hybrid', '3h': 'hybrid', '4h': 'hybrid', '5h': 'hybrid', '3i': 'hybrid', '4i': '5i', '6i': '5i', '8i': '9i', gw: 'pw', lw: 'sw' }[club]] || HITS['7i'], good = 1 - any() * 0.07, path = wob(5), face = path * 0.4 + wob(3), who = d;
      later(() => { if (who && who === d) who.hit({ n: ++n, clubSpeed: cs * (1 + wob(0.03)), ballSpeed: bs * good, launch: la + wob(3), side: face * 0.8 + path * 0.2, spin: sp * (1 + wob(0.15)), axis: (face - path) * 3, face, path, attack: at + wob(1.5) }); }, 900);
    },
  };
}
