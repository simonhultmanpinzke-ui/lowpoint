// What practice mode keeps on the phone: how the golfer likes it, which picture worked best for each fix, and the last sessions in numbers.
const KEY = 'lowpoint:practice', V = 1, KEEP = 60;
const plain = () => ({ v: V, voice: 'all', call: false, feel: true, picks: [], cues: {}, sessions: [] });
let B = null;
export function book() {
  if (B) return B; let got = null; try { got = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* not ours, or no storage */ }
  B = plain(); if (got?.v !== V) return B;
  if (['all', 'miss', 'off'].includes(got.voice)) B.voice = got.voice; B.call = !!got.call; B.feel = got.feel !== false; if (Array.isArray(got.picks)) B.picks = got.picks.filter((x) => typeof x === 'string').slice(0, 3); if (got.cues && typeof got.cues === 'object') B.cues = got.cues; if (Array.isArray(got.sessions)) B.sessions = got.sessions.filter((s) => s && Array.isArray(s.fixes) && s.n > 0);
  return B;
}
export function keep(patch = {}) { Object.assign(book(), patch); B.sessions = B.sessions.slice(0, KEEP); try { localStorage.setItem(KEY, JSON.stringify(B)); } catch { /* full, or none */ } return B; }
/** A session is over: sum from session.js */
export function addSession(sum, { at = new Date().toISOString(), view, club }) {
  const b = book(), cues = { ...b.cues }; for (const f of sum.fixes) if (f.cue) cues[f.id] = f.cue.i;
  const s = { at, view, club, n: sum.n, feel: sum.feel, fixes: sum.fixes.map(({ id, seen, in: ok, first, last, locked, start }) => ({ id, seen, in: ok, first, last, locked, start })) };
  keep({ cues, sessions: [s, ...b.sessions] }); return s;
}
export const lastSession = () => book().sessions[0] || null;
/** Where the golfer was with this fix the last time it was practised: { at, v, in, of } */
export function lastOf(id) { for (const s of book().sessions) { const f = s.fixes.find((x) => x.id === id && x.seen); if (f) return { at: s.at, v: f.last, in: f.in, of: f.seen, locked: f.locked }; } return null; }
export function clearBook() { B = plain(); try { localStorage.removeItem(KEY); } catch { /* none */ } }
