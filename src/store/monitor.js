// The launch monitor the golfer uses: one for the whole app, whatever screen is open. The one used last is remembered on this phone.
import { createMonitor, brandOf } from '../monitors/session.js';
import { pretendLink } from '../monitors/pretend.js';
import { nativeLink } from '../native/link.js';

const KEY = 'lowpoint:monitor';
const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* private mode */ } },
};
let one = null, beat = 0;
export function monitor() {
  if (one) return one; one = createMonitor({ link: nativeLink(), store, pretend: pretendLink() });
  one.on(({ step }) => { const on = step !== 'none' && step !== 'failed'; if (on && !beat) beat = setInterval(() => one.tick(), 500); else if (!on && beat) { clearInterval(beat); beat = 0; } });
  return one;
}
/** true where a real one can be reached: in the iPhone app */
export const canConnect = () => !!nativeLink();
/** What it is called, or null when none is on or was used before */
export const monitorName = () => brandOf(monitor().state.brand || store.get()?.brand)?.name || null;
