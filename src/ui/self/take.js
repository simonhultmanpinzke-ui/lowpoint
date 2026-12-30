// Taking it out of the app: the picture with its drawings, the positions side by side on one sheet, or a film of everything done on the screen, with the golfer's voice.
import { h } from '../dom.js';

export function videoType() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  return ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || null;
}

/** Hand a file over: the phone's share sheet, or a download. @returns 'shared' | 'saved' | null when the golfer changed their mind */
export async function handOver(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: 'Lowpoint' }); return 'shared'; } } catch (e) { if (e?.name === 'AbortError') return null; }
  const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); return 'saved';
}

const mark = (g, x, y, size) => { g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#F8F4EA'; g.font = `800 ${size}px "Bricolage Grotesque", sans-serif`; g.fillText('Low', x, y); const w = g.measureText('Low').width; g.fillStyle = '#EF6B3E'; g.font = `italic 500 ${size}px "Fraunces", serif`; g.fillText('point', x + w + size * 0.02, y); return w + g.measureText('point').width; };

/** The wordmark in a corner of a picture. g may still be mirrored: it is set straight first. */
export const sign = (g, x, y, size) => { g.setTransform(1, 0, 0, 1, 0, 0); g.shadowColor = 'rgba(12, 11, 10, 0.45)'; g.shadowBlur = size * 0.4; mark(g, x, y, size); g.shadowBlur = 0; };

/** What the stage shows now, on a canvas of its own. panes: each with el, video, box(), paint(g, scale), flip, shade() */
export function compose(cv, stage, panes, { signed = true, sheer = null, crop = cropOf(stage, panes) } = {}) {
  const r0 = stage.getBoundingClientRect(), k = cv.width / crop.w, g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#0F0E0C'; g.fillRect(0, 0, cv.width, cv.height);
  panes.forEach((P, n) => {
    const r = P.el.getBoundingClientRect(), b = P.box(), x = r.left - r0.left - crop.x, y = r.top - r0.top - crop.y, how = sheer?.(P, n) || {}; g.save(); g.scale(k, k); g.translate(x, y); g.beginPath(); g.rect(how.from || 0, 0, r.width - (how.from || 0), r.height); g.clip();
    g.globalAlpha = how.alpha ?? 1; try { if (P.flip) { g.save(); g.translate(2 * b.x + b.w, 0); g.scale(-1, 1); } g.drawImage(P.video, b.x, b.y, b.w, b.h); if (P.flip) g.restore(); } catch { /* not ready */ } g.globalAlpha = 1; P.paint(g, 1); g.restore();
  });
  if (signed) { const s = Math.max(20, cv.width * 0.04); sign(g, s, cv.height - s, s); }
}
export const sizeFor = (crop, maxSide) => { const k = Math.min(3, maxSide / Math.max(crop.w, crop.h)); return [Math.round((crop.w * k) / 2) * 2, Math.round((crop.h * k) / 2) * 2]; };
/** The part of the stage that holds a picture (its pixels), without the dark above and below it */
export function cropOf(stage, panes) {
  const r0 = stage.getBoundingClientRect(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const P of panes) { const r = P.el.getBoundingClientRect(), b = P.box(), x = r.left - r0.left, y = r.top - r0.top; x0 = Math.min(x0, x + Math.max(0, b.x)); y0 = Math.min(y0, y + Math.max(0, b.y)); x1 = Math.max(x1, x + Math.min(r.width, b.x + b.w)); y1 = Math.max(y1, y + Math.min(r.height, b.y + b.h)); }
  return x1 - x0 > 40 && y1 - y0 > 40 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: r0.width, h: r0.height };
}

/** The positions of one clip on one sheet, each with what was drawn on it. flags: [{ name, t }], at(t): go there and wait for the frame. */
export async function sheetOf(P, flags, { at }) {
  const vw = P.video.videoWidth, vh = P.video.videoHeight, H = 900, w0 = (H * vw) / vh, w = Math.min(w0, 520), n = flags.length, gap = 10, foot = 74, cv = document.createElement('canvas'); cv.width = Math.round(n * w + (n + 1) * gap); cv.height = H + foot + gap; const g = cv.getContext('2d'); g.fillStyle = '#17150F'; g.fillRect(0, 0, cv.width, cv.height);
  // the golfer in the middle of each strip, where the body is known
  const xs = P.body?.known?.size ? [...P.body.known.values()].map((f) => (f[23][0] + f[24][0]) / 2).sort((a, b) => a - b) : null, c = xs ? xs[xs.length >> 1] : 0.5, left = Math.max(0, Math.min(w0 - w, c * w0 - w / 2));
  for (let i = 0; i < n; i++) {
    await at(flags[i].t); const x = gap + i * (w + gap); g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, gap, w, H, 22) : g.rect(x, gap, w, H); g.clip(); g.translate(x - left, gap); if (P.flip) { g.save(); g.translate(w0, 0); g.scale(-1, 1); } try { g.drawImage(P.video, 0, 0, w0, H); } catch { /* not ready */ } if (P.flip) g.restore(); P.paintOn(g, w0, H); g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#F3EBB2'; g.font = '720 30px "Bricolage Grotesque", sans-serif'; g.fillText(flags[i].name, x + w / 2, H + gap + foot / 2 - 2);
  }
  g.globalAlpha = 0.9; if (n > 2) mark(g, gap + 14, H + gap + foot / 2 + 10, 28); return new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.92));
}

/**
 * A film of the stage: every picture of it is painted onto a canvas that is recorded, with the microphone when voice is on.
 * @returns { stop(): Promise<Blob>, level(): how loud it is (0..1), cancel() } or throws an Error with words for the golfer
 */
export async function filmStage({ paint, size, voice = false }) {
  const type = videoType(); if (!type) throw new Error('This phone cannot make a film here.');
  let mic = null, ctx = null, an = null, buf = null;
  if (voice) { try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { throw new Error(e?.name === 'NotAllowedError' ? 'The microphone is off for Lowpoint. Turn it on in Settings.' : 'The microphone could not be opened.'); } try { ctx = new (window.AudioContext || window.webkitAudioContext)(); an = ctx.createAnalyser(); an.fftSize = 512; buf = new Uint8Array(an.fftSize); ctx.createMediaStreamSource(mic).connect(an); } catch { /* no meter */ } }
  const cv = document.createElement('canvas'); [cv.width, cv.height] = size; paint(cv); const st = cv.captureStream(30); if (mic) for (const t of mic.getAudioTracks()) st.addTrack(t);
  const chunks = [], mr = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 8e6 }); let on = true; mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); }; mr.start(500);
  const loop = () => { if (!on) return; paint(cv); requestAnimationFrame(loop); }; requestAnimationFrame(loop); const end = () => { on = false; st.getTracks().forEach((t) => t.stop()); mic?.getTracks().forEach((t) => t.stop()); ctx?.close?.(); };
  return { type, stop: () => new Promise((res) => { mr.onstop = () => { end(); res(new Blob(chunks, { type: type.split(';')[0] })); }; mr.stop(); }), cancel: () => { try { mr.stop(); } catch { /* ignore */ } end(); }, level: () => { if (!an) return 0; an.getByteTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x - 128)); return Math.min(1, m / 70); } };
}
