// The library: the golfer's own swing and putt videos, kept on this device only (IndexedDB), next to
// the lesson each one made. Nothing here is uploaded or synced; deleting the app or a clip removes it.
const DB = 'lowpoint-library', STORE = 'clips', KEEP = 30; // lessons' worth of clips kept, newest first
const REC_KEEP = 40; // clips filmed in the app and not analysed yet, newest first

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no storage'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('at', 'at'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), st = t.objectStore(STORE);
    let out;
    Promise.resolve(fn(st)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
};
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Keep the videos a lesson was made from. files: { view: File|Blob }. meta: { kind, at, score }. */
export async function saveClips(lessonId, files, meta = {}) {
  const at = meta.at || new Date().toISOString();
  const rows = Object.entries(files || {}).filter(([, f]) => f && f.size).map(([view, f]) => ({
    id: `${lessonId}:${view}`, lessonId, view, kind: meta.kind || 'swing', at, score: meta.score ?? null, type: f.type || 'video/mp4', blob: f,
  }));
  if (!rows.length) return 0;
  try {
    await tx('readwrite', (st) => { for (const r of rows) st.put(r); });
    await prune();
    return rows.length;
  } catch { return 0; }
}

/** A clip filmed in the app (src/ui/recorder.js), before any analysis. Returns its id. meta: { view, at, swingAt }. */
export async function saveRecording(blob, meta = {}) {
  const at = meta.at || new Date().toISOString();
  const lessonId = `rec-${Date.parse(at) || Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const row = { id: `${lessonId}:${meta.view || 'dtl'}`, lessonId, view: meta.view || 'dtl', kind: meta.kind || 'swing', at, score: null,
    type: blob.type || 'video/mp4', blob, recorded: true, swingAt: meta.swingAt || 0, ...(meta.fps ? { fps: meta.fps } : {}) };
  await tx('readwrite', (st) => st.put(row));
  await prune();
  return row.id;
}

/** Every clip, newest first, without the video (open one with clipBlob). */
export async function listClips() {
  try {
    const all = await tx('readonly', (st) => req(st.getAll()));
    return (all || []).map(({ blob, ...r }) => ({ ...r, size: blob?.size || 0 })).sort((a, b) => (a.at < b.at ? 1 : -1));
  } catch { return []; }
}

export async function clipBlob(id) {
  try { const r = await tx('readonly', (st) => req(st.get(id))); return r?.blob || null; } catch { return null; }
}

export async function deleteClip(id) {
  try { await tx('readwrite', (st) => st.delete(id)); return true; } catch { return false; }
}

async function prune() {
  const all = await listClips();
  // lessons and filmed clips are counted apart: a session of swings does not push out a lesson's videos
  const ids = [...new Set(all.filter((c) => !c.recorded).map((c) => c.lessonId))];
  const recs = [...new Set(all.filter((c) => c.recorded).map((c) => c.lessonId))];
  const drop = new Set([...ids.slice(KEEP), ...recs.slice(REC_KEEP)]);
  if (!drop.size) return;
  await tx('readwrite', (st) => { for (const c of all) if (drop.has(c.lessonId)) st.delete(c.id); });
}
