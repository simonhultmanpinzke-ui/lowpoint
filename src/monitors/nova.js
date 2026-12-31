// Nova by Open Launch, over the Wi-Fi it is on. Its maker publishes how to read it and asks for no key (OpenLaunchLabs/nova-developer-guide):
// a line on the network that sends each shot as JSON. Nothing is sent back.

export const SERVICE = '_openapi-nova._tcp';
const MPH = 2.2369362921, FULL = 65536;

/** Whole JSON objects out of a stream that may cut them anywhere and need not end them with a new line */
export function objects(on) {
  let s = ''; const dec = new TextDecoder();
  return (b) => {
    s += typeof b === 'string' ? b : dec.decode(b, { stream: true });
    for (;;) {
      const a = s.indexOf('{'); if (a < 0) { s = ''; return; } let deep = 0, str = false, z = -1;
      for (let i = a; i < s.length; i++) { const c = s[i]; if (str) { if (c === '\\') i++; else if (c === '"') str = false; } else if (c === '"') str = true; else if (c === '{') deep++; else if (c === '}' && !--deep) { z = i; break; } }
      if (z < 0) { s = s.length - a > FULL ? '' : s.slice(a); return; }
      let o = null; try { o = JSON.parse(s.slice(a, z + 1)); } catch { /* not one */ } s = s.slice(z + 1); if (o) on(o);
    }
  };
}
export function nova({ emit, now = () => Date.now() }) {
  let on = false, last = null;
  const read = objects((o) => {
    const b = o.BallData, n = o.ShotNumber; if (!on || !b || !(b.Speed > 0) || o.ShotDataOptions?.ContainsBallData === false || (n != null && n === last)) return; last = n; const s = { n, at: now(), ballSpeed: b.Speed / MPH };
    for (const [k, v] of [['launch', b.VLA], ['side', b.HLA], ['axis', b.SpinAxis]]) if (Number.isFinite(v)) s[k] = v; if (b.TotalSpin > 0) s.spin = b.TotalSpin; emit({ type: 'shot', shot: s });
  });
  return { open() { on = true; emit({ type: 'state', state: 'ready' }); }, data: (b) => read(b), tick() {}, close() { on = false; } };
}
