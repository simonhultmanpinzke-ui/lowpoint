// The Square Golf Omni, over Bluetooth. Our own code, written from the published description of its protocol (docs in allsquare; LICENCES.md).
// It is not paired: whoever connects can talk to it, nine bytes at a time. It gives the ball by itself and the club when asked, and says everything twice.
import { i16, hex } from './bytes.js';

const ID = (x) => `8660${x}-6b7e-439a-bdd1-489a3213e9bb`;
export const GATT = { service: ID('1001'), listen: [ID('2102')], short: (id) => id.slice(4, 8), long: ID };
const BEAT = 5000, GONE = 15000, CLUB = 1500;
// number and family of each club; what the app has and the Omni has no word for goes to the nearest
const CODE = { driver: [1, 0], '3w': [3, 1], '5w': [5, 1], '7w': [7, 1], '3h': [13, 1], '4h': [14, 1], '5h': [15, 1], hybrid: [14, 1], pw: [10, 2], gw: [11, 2], sw: [12, 2], lw: [13, 2], putter: [1, 3] };
export const codeOf = (club) => CODE[club] || (/^[3-9]i$/.test(club || '') ? [+club[0], 2] : [7, 2]);

export function square({ send, emit, now = () => Date.now(), club = '7i', left = false }) {
  let n = 0, last = '', heard = 0, beat = 0, ball = null, said = null, on = false, charge = null, held = club;
  const tell = (type, ...more) => { const b = new Uint8Array(9); b.set([0, type, n], 0); b.set(more, 3); n = (n + 1) & 255; send(b, '2101'); };
  const say = (state) => { if (said !== state) { said = state; emit({ type: 'state', state }); } };
  const pick = () => tell(0x82, ...codeOf(held), left ? 1 : 0), heartbeat = () => { beat = now(); tell(0x83); };
  const done = (more = {}) => { const s = { ...ball, ...more }; ball = null; emit({ type: 'shot', shot: s }); };
  return {
    open() { on = true; heard = now(); say('starting'); tell(0x86); pick(); tell(0x81, 1, 0x11); heartbeat(); },
    club(c) { held = c; if (on) pick(); },
    data(b) {
      if (!on) return; const same = hex(b); heard = now(); if (same === last) return; last = same;
      if (b[0] === 0x91 && b.length >= 3) { if (b[2] < 4 && b[1] !== charge) emit({ type: 'battery', v: (charge = b[1]) }); return; }
      if (b[0] !== 0x11) return;
      if (b[1] === 0x01 && b.length >= 5) say(b[3] === 1 || b[3] === 2 ? 'ready' : b[4] === 1 ? 'still' : 'ball');
      else if (b[1] === 0x02 && b.length >= 17) {
        if (ball) done(); const c = (i) => i16(b, i) / 100;
        // (its lean is plus to the left)
        ball = { at: now(), ballSpeed: c(3), launch: c(5), side: c(7), spin: i16(b, 9), axis: -c(11) }; tell(0x87);
      } else if (b[1] === 0x07 && ball) {
        // (one that comes unasked is of a shot before we connected)
        const o = {}; if (b.length >= 19) ['path', 'face', 'attack', 'loft', 'strikeX', null, 'clubSpeed', null].forEach((k, i) => { const v = i16(b, 3 + 2 * i); if (k && b[2] & (1 << i) && v !== -1) o[k] = v / 100; });
        if ('strikeX' in o) { if (left) delete o.strikeX; else o.strikeX = -o.strikeX; } // (plus is the heel for a right-hander; nobody has checked a left-hander)
        done(o);
      }
    },
    tick() { if (!on) return; const t = now(); if (ball && t - ball.at >= CLUB) done(); if (t - heard >= GONE) { on = false; emit({ type: 'failed', why: 'silent' }); return; } if (t - beat >= BEAT) heartbeat(); },
    close() { if (on) tell(0x81, 0); on = false; },
  };
}
