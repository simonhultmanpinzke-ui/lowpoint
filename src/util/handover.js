// Handing a picture or a film over: the phone's share sheet, a download, or, on the preview page (claude.ai), the page's own way to save.
// That page refuses the other two without a word, so there it is the only one that is asked.

const host = () => { for (const w of [window, window.parent]) { try { if (typeof w?.claude?.use === 'function') return w.claude; } catch { /* a page of someone else's */ } } return null; };
/** Is this the preview page, where the phone's camera, microphone and share sheet are out of reach? */
export const onPage = () => !!host();
let saver = null;
/** The page's way to save, asked for once. Call it early: the answer takes a moment. */
export const readySaver = () => (saver ||= onPage() ? Promise.resolve().then(() => host().use('downloads')).then((d) => d || null, () => null) : null);

const soon = (p, ms) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t)); };

/** @returns 'shared' | 'saved' | null when the golfer changed their mind; throws an Error with words for the golfer when it cannot be done here */
export async function handOver(blob, name) {
  if (onPage()) {
    const page = await soon(readySaver(), 8000); if (!page) throw new Error('Saving works in the app, not here.');
    try { await page.save({ filename: name, data: blob }); return 'saved'; } catch (e) { if (e?.code === 'declined') return null; throw new Error(e?.code === 'rate_limited' ? 'One moment, then try again.' : 'Saving works in the app, not here.'); }
  }
  const f = new File([blob], name, { type: blob.type });
  try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: 'Lowpoint' }); return 'shared'; } } catch (e) { if (e?.name === 'AbortError') return null; }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000).unref?.(); return 'saved';
}
