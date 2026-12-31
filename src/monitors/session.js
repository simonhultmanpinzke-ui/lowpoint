// Being connected to a launch monitor: finding it, talking to it, coming back when it is lost. It knows nothing of the screen (ui/monitor.js) and
// nothing of the phone (native/link.js); what the bytes mean is each brand's own reader.
import { r10, GATT as R10 } from './r10.js';
import { square, GATT as SQUARE } from './square.js';
import { flightscope, HOST, PORT } from './flightscope.js';
import { nova, SERVICE } from './nova.js';

export const BRANDS = [
  { id: 'r10', name: 'Garmin Approach R10', by: 'Bluetooth', names: ['Approach R10'], gatt: R10, make: r10, how: ['Switch the R10 on.', 'Close the Garmin Golf app: the R10 talks to one app at a time.'] },
  { id: 'square', name: 'Square Omni', by: 'Bluetooth', names: ['SquareGolf'], gatt: SQUARE, make: square, how: ['Switch the Omni on.', 'Close the Square Golf app: the Omni talks to one app at a time.'] },
  { id: 'mevo', name: 'FlightScope Mevo+', by: 'Wi-Fi', host: HOST, port: PORT, make: flightscope, how: ['Switch the Mevo+ on.', 'In the iPhone’s Settings, Wi-Fi, join its own network. The name begins with FS.', 'Close the FS Golf app.'] },
  { id: 'nova', name: 'Open Launch Nova', by: 'Wi-Fi', bonjour: SERVICE, make: nova, how: ['Switch the Nova on.', 'Have the iPhone on the same Wi-Fi as the Nova.'] },
];
const PRETEND = { id: 'pretend', name: 'Made-up launch monitor', gatt: R10, make: r10, how: [], pretend: true };
export const brandOf = (id) => (id === 'pretend' ? PRETEND : BRANDS.find((b) => b.id === id)) || null;

const MORE = 1500, LOOK = 20000, KEEP = 100, WAITS = [2000, 4000, 8000, 15000, 30000, 30000];
export const LIVE = ['ready', 'ball', 'still', 'reading', 'working', 'trouble'];

/**
 * @param o link: { scan({ names, services }, found) stopScan() open(to, { data, gone }) send(bytes, channel) close() }, the phone's side, or null; pretend: the same, made up;
 *   store: { get(), set({ brand, id } | null) }. tick() is to be called about twice a second while state.step is not 'none' or 'failed'
 * state.step: none, looking, several (state.several: which one?), opening, starting, one of LIVE, again (lost, trying), failed (state.why)
 */
export function createMonitor({ link, store, now = () => Date.now(), pretend = null }) {
  const state = { brand: null, step: 'none', why: null, battery: null, several: [], shots: [] }, ears = new Set();
  let turn = 0, line = null, reader = null, near = new Map(), since = 0, first = 0, want = null, tries = 0, at = 0, been = false, club = '7i', left = false;
  const tell = () => { for (const f of [...ears]) f(state); }, set = (step, why = null) => { if (state.step === step && state.why === why) return; state.step = step; state.why = why; tell(); };
  const drop = () => { turn++; reader?.close(); reader = null; const l = line; line = null; if (l) { l.stopScan().catch(() => {}); l.close().catch(() => {}); } };
  const fail = (why) => { drop(); if (been && why !== 'model' && why !== 'off' && why !== 'denied') return retry(); set('failed', why); };
  const retry = () => { if (tries >= WAITS.length) { been = false; return set('failed', 'lost'); } at = now() + WAITS[tries++]; set('again'); };

  function start() {
    drop(); const B = brandOf(state.brand), my = turn; near = new Map(); line = B.pretend ? pretend : link; since = Infinity; first = 0;
    if (!line) return set('failed', 'app'); // (a browser page has no way to a launch monitor)
    // (the time to look runs from when the phone is looking: the first time, iOS asks whether Bluetooth may be used)
    if (!B.names || want) return open(want); if (!been) set('looking');
    line.scan({ names: B.names, services: [B.gatt.service] }, (d) => {
      if (my !== turn) return; near.set(d.id, d); first ||= now(); const last = store.get();
      if (last?.brand === B.id && last.id === d.id) open(d.id); else if (state.step === 'several') { sort(); tell(); }
    }).then(() => { if (my === turn) since = now(); }).catch((e) => { if (my === turn) fail(e?.code || 'missing'); });
  }
  const sort = () => { state.several = [...near.values()].sort((a, b) => (b.rssi || -999) - (a.rssi || -999)); };
  function open(id = null) {
    const B = brandOf(state.brand), l = line; if (!l) return; const my = ++turn; want = id; l.stopScan().catch(() => {}); if (!been) set('opening');
    reader = B.make({ now, club, left, send: (b, ch) => { if (my === turn) l.send(b, B.gatt ? B.gatt.long(ch) : ''); }, emit: (e) => { if (my === turn) heard(e, B); } }); const R = reader;
    l.open(B.gatt ? { id, service: B.gatt.service, listen: B.gatt.listen } : B.bonjour ? { bonjour: B.bonjour } : { host: B.host, port: B.port }, { data: (b, ch) => { if (my === turn) R.data(b, B.gatt ? B.gatt.short(ch) : ''); }, gone: (why) => { if (my === turn) fail(why === 'off' ? 'off' : 'lost'); } })
      .then(() => { if (my === turn) R.open(); }).catch((e) => { if (my === turn) fail(e?.code || 'missing'); });
  }
  function heard(e, B) {
    if (e.type === 'failed') return fail(e.why); if (e.type === 'battery') { state.battery = e.v; return tell(); }
    if (e.type === 'shot') { state.shots = [{ ...e.shot, brand: B.id, ...(B.pretend ? { pretend: true } : {}) }, ...state.shots].slice(0, KEEP); return tell(); }
    if (LIVE.includes(e.state)) { if (!been && !B.pretend) store.set({ brand: B.id, id: want }); been = true; tries = 0; } if (e.state !== 'starting' || !been) set(e.state, e.why || null);
  }

  return {
    state, on(f) { ears.add(f); return () => ears.delete(f); },
    connect(brand) { const last = store.get(); state.brand = brand; state.battery = null; state.several = []; been = false; tries = 0; want = null; if (last && last.brand !== brand) store.set(null); start(); },
    pick(id) { if (state.step === 'several') open(id); },
    /** the one used last, if there was one: looked for again */
    resume() { const last = store.get(); if (last && brandOf(last.brand) && link && (state.step === 'none' || state.step === 'failed')) this.connect(last.brand); },
    disconnect() { drop(); been = false; state.brand = null; state.battery = null; store.set(null); set('none'); },
    /** the club in hand and the side the golfer stands on: some read the ball by it */
    setClub(c, l) { if (c === club && l === left) return; club = c; left = l; reader?.club?.(c, l); },
    /** the camera saw a swing: only the made-up one cares */
    swing() { if (brandOf(state.brand)?.pretend && LIVE.includes(state.step)) line?.swing?.(club); },
    tick() {
      const t = now(); reader?.tick();
      if (state.step === 'again' && !reader && t >= at) return start();
      if ((state.step === 'looking' || (state.step === 'again' && line && !reader)) && near.size && t - first >= MORE) { if (near.size === 1) open([...near.keys()][0]); else if (state.step === 'looking') { sort(); set('several'); } }
      else if ((state.step === 'looking' || (state.step === 'again' && line && !reader)) && !near.size && t - since >= LOOK) fail('missing');
    },
  };
}
