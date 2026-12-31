// The library: the golfer's own swing and putt videos, kept on this device only (IndexedDB), next to
// the lesson each one made, and beside them the analysis itself (shelf.js), so that a past swing opens
// again in full. Nothing here is uploaded or synced; deleting the app or a clip removes it.
import { toShelf, fromShelf } from './shelf.js';

const DB = 'lowpoint-library', STORE = 'clips', SHELF = 'analyses', PAD = 'sketches', KEEP = 30; // lessons' worth of clips kept, newest first
const REC_KEEP = 40; // clips filmed in the app and not analysed yet, newest first

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no storage'));
    const r = indexedDB.open(DB, 3); // (2: 30 December 2026, the analyses beside the videos; 3: 30 December, what was drawn on them)
    r.onupgradeneeded = () => {
      const db = r.result, has = db.objectStoreNames;
      if (!has.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('at', 'at');
      if (!has.contains(SHELF)) db.createObjectStore(SHELF, { keyPath: 'id' });
      if (!has.contains(PAD)) db.createObjectStore(PAD, { keyPath: 'id' });
    };
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; res(db); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('open in another window'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
const tx = async (mode, fn, store = STORE) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), st = t.objectStore(store);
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
    id: `${lessonId}:${view}`, lessonId, view, kind: meta.kind || 'swing', at, score: meta.score ?? null, type: f.type || 'video/mp4', blob: f, ...(meta.shot ? { shot: meta.shot } : {}),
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
    type: blob.type || 'video/mp4', blob, recorded: true, swingAt: meta.swingAt || 0, ...(meta.fps ? { fps: meta.fps } : {}), ...(meta.shot ? { shot: meta.shot } : {}) };
  await tx('readwrite', (st) => st.put(row));
  await prune();
  return row.id;
}

/** Every clip, newest first, without the video (open one with clipBlob). kept: the analysis it was part of is here too (openAnalysis). */
export async function listClips() {
  try {
    const all = await tx('readonly', (st) => req(st.getAll())), kept = new Set(await tx('readonly', (st) => req(st.getAllKeys()), SHELF));
    return (all || []).map(({ blob, ...r }) => ({ ...r, size: blob?.size || 0, kept: kept.has(r.lessonId) })).sort((a, b) => (a.at < b.at ? 1 : -1));
  } catch { return []; }
}

export async function clipBlob(id) {
  try { const r = await tx('readonly', (st) => req(st.get(id))); return r?.blob || null; } catch { return null; }
}

/** The launch monitor's numbers of the ball hit in this clip: they often come after the clip was kept */
export async function keepShot(id, shot) { try { await tx('readwrite', async (st) => { const r = await req(st.get(id)); if (r) st.put({ ...r, shot }); }); return true; } catch { return false; } }

/** Deletes a video, and with it the analysis it was part of: that opens with all of its videos or not at all. */
export async function deleteClip(id) {
  try { await tx('readwrite', (st) => st.delete(id)); await dropAnalysis(id.slice(0, id.lastIndexOf(':'))); await tx('readwrite', (st) => st.delete(id), PAD).catch(() => {}); await dropAnalysis(`self:${id}`); await dropAnalysis(`still:${id}`); return true; } catch { return false; }
}

// ---------------------------------------------------------------------------------------------
// self analysis: what was drawn on a clip, its flags and the part that plays, kept with the clip

/** Keep what was drawn on a clip. d: { shapes, flags, part, t: where it was left, thumb: a small picture of it (data URL) } */
export async function keepSketch(clipId, d) { try { await tx('readwrite', (st) => st.put({ ...d, id: clipId, at: new Date().toISOString() }), PAD); return true; } catch { return false; } }
export async function openSketch(clipId) { try { return (await tx('readonly', (st) => req(st.get(clipId)), PAD)) || null; } catch { return null; } }
/** The body found in a clip that has no analysis: { frames, joints: Float32Array (33 x 3 a frame), flags: [{ id, t }] }, so it is looked for only once */
export async function keepBody(clipId, d) { try { await tx('readwrite', (st) => st.put({ ...d, id: `self:${clipId}` }), SHELF); return true; } catch { return false; } }
export async function openBody(clipId) { try { return (await tx('readonly', (st) => req(st.get(`self:${clipId}`)), SHELF)) || null; } catch { return null; } }
/** A small picture of a clip (data URL), so a list of them is there at once and no video is opened for it */
export async function keepStill(clipId, url) { try { await tx('readwrite', (st) => st.put({ id: `still:${clipId}`, url }), SHELF); } catch { /* it is made again next time */ } }
/** All of them: [[clip id, picture]] */
export async function openStills() { try { return (await tx('readonly', (st) => req(st.getAll(window.IDBKeyRange.bound('still:', 'still;'))), SHELF)).map((r) => [r.id.slice(6), r.url]); } catch { return []; } }
/** A picture for Home's wallpaper: on this phone only, and not part of the lesson history */
export async function keepPicture(name, blob) { try { await tx('readwrite', (st) => st.put({ id: `home:${name}`, blob }), SHELF); return true; } catch { return false; } }
export async function openPicture(name) { try { return (await tx('readonly', (st) => req(st.get(`home:${name}`)), SHELF))?.blob || null; } catch { return null; } }
/** Every sketch, newest first */
export async function listSketches() { try { return (await tx('readonly', (st) => req(st.getAll()), PAD)).sort((a, b) => (a.at < b.at ? 1 : -1)); } catch { return []; } }

// ---------------------------------------------------------------------------------------------
// the analyses

/** Keep a finished analysis (R, its diagnosis D) with the lesson it made. About 1.5 MB for two cameras in slow motion, next to videos of 10 MB and up. */
export async function keepAnalysis(lessonId, R, D) {
  try { const text = JSON.stringify(toShelf(R, D)); await tx('readwrite', (st) => st.put({ id: lessonId, text }), SHELF); return true; } catch (e) { console.warn('analysis not kept', e); return false; }
}

/**
 * A past analysis with the videos it was made from: { R, D, files: { view: File } }. Null where this phone does not have all of it: it was made before
 * analyses were kept, by another version of the app, or one of its videos has been deleted.
 */
export async function openAnalysis(lessonId) {
  try {
    const row = await tx('readonly', (st) => req(st.get(lessonId)), SHELF), got = row && fromShelf(JSON.parse(row.text)); if (!got) return null;
    const files = {};
    for (const view of Object.keys(got.R.views)) { const c = await tx('readonly', (st) => req(st.get(`${lessonId}:${view}`))); if (!c?.blob) return null; files[view] = asFile(c.blob, view); }
    return { ...got, files };
  } catch (e) { console.warn('analysis not opened', e); return null; }
}
/** The analysis alone, without its videos: { R, D } or null */
export async function shelved(lessonId) { const row = await tx('readonly', (st) => req(st.get(lessonId)), SHELF); return row?.text ? fromShelf(JSON.parse(row.text)) : null; }
/** a kept video as the file it was picked as (a browser may hand back a plain blob) */
export const asFile = (b, view) => (b instanceof File ? b : new File([b], `${view}.${/webm/.test(b.type || '') ? 'webm' : 'mp4'}`, { type: b.type || 'video/mp4' }));

export async function dropAnalysis(lessonId) { try { await tx('readwrite', (st) => st.delete(lessonId), SHELF); } catch { /* there was none */ } }
/** With the lesson history gone, the analyses go too; the videos stay in the library, and Home's wallpaper stays. */
export async function clearAnalyses() { try { await tx('readwrite', async (st) => { for (const id of await req(st.getAllKeys())) if (!String(id).startsWith('home:')) st.delete(id); }, SHELF); } catch { /* none kept */ } }

async function prune() {
  const all = await listClips();
  // lessons and filmed clips are counted apart: a session of swings does not push out a lesson's videos
  const ids = [...new Set(all.filter((c) => !c.recorded).map((c) => c.lessonId))];
  const recs = [...new Set(all.filter((c) => c.recorded).map((c) => c.lessonId))];
  const drop = new Set([...ids.slice(KEEP), ...recs.slice(REC_KEEP)]);
  if (!drop.size) return;
  await tx('readwrite', (st) => { for (const c of all) if (drop.has(c.lessonId)) st.delete(c.id); });
  await tx('readwrite', (st) => { for (const id of drop) st.delete(id); for (const c of all) if (drop.has(c.lessonId)) { st.delete(`self:${c.id}`); st.delete(`still:${c.id}`); } }, SHELF).catch(() => {});
  await tx('readwrite', (st) => { for (const c of all) if (drop.has(c.lessonId)) st.delete(c.id); }, PAD).catch(() => {});
}
