// The recorder's camera in the iPhone app (ios/App/App/SwingCameraPlugin.swift). WebKit's camera stops at
// 60 fps; this one films at the phone's highest rate, 240 fps on iPhone 8 and newer. The picture is drawn by
// the phone behind the page (the page's stage is see-through while it runs), every frame is kept in a ring
// of short pieces on the phone, and a small grey copy of the detection box arrives about 30 times a second
// for the swing detector. A swing is then cut out of the ring as one MP4 at the full frame rate.
// In a browser there is no such camera and the recorder uses getUserMedia as before.

const plugin = () => {
  const C = window.Capacitor;
  return C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() ? C.Plugins?.SwingCamera || null : null;
};

/** true in the iPhone app with the native camera built in. */
export const hasNativeCamera = () => !!plugin();

const RATES = [30, 60, 120, 240];

/** The frame rates the camera on that side can film at: { '720': [30, 60, 120, 240], '1080': [...] }, or null. */
export async function nativeRates(facing) {
  const p = plugin();
  if (!p) return null;
  try {
    const r = await p.formats({ facing });
    if (!r || r.available === false) return null;
    const clean = (a) => (Array.isArray(a) ? a.map(Number).filter((x) => RATES.includes(x)).sort((x, y) => x - y) : []);
    return { 720: clean(r.q720), 1080: clean(r.q1080) };
  } catch { return null; }
}

function b64bytes(s) {
  const bin = atob(s), n = bin.length, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

/**
 * Opens the camera under `stage`. onFrame(t, gray, width, height) gets the box about 30 times a second;
 * t is in seconds on the camera's clock, as are mark() and clip().
 * Resolves with { info: { fps, width, height, quality }, layout(), setBox(box), mark(), clip(from, to),
 * snapshot(), close() }. Throws with code 'denied' when the camera is not allowed.
 */
export async function openNativeCamera({ facing, fps, quality, stage, onFrame }) {
  const p = plugin();
  if (!p) throw new Error('No native camera here.');
  let closed = false;
  const sub = await p.addListener('frame', (e) => {
    if (closed || !e || typeof e.g !== 'string') return;
    onFrame(+e.t, b64bytes(e.g), e.w | 0, e.h | 0);
  });
  let info;
  try {
    info = await p.start({ facing, fps, quality, ...rectOf(stage) });
  } catch (e) {
    closed = true;
    try { await sub.remove(); } catch { /* gone */ }
    throw e;
  }
  const close = async () => {
    if (closed) return;
    closed = true;
    try { await sub.remove(); } catch { /* gone */ }
    try { await p.stop(); } catch { /* already off */ }
  };
  return {
    info: { fps: +info.fps || fps, width: +info.width || 0, height: +info.height || 0, quality: String(info.quality || quality) },
    /** the picture fills the stage; with at (the whole picture, from the stage's corner) it lies there, and the page hides what sticks out */
    layout: (at = null) => { if (closed) return null; const r = rectOf(stage); return p.layout(at ? { x: r.x + at.x, y: r.y + at.y, w: at.w, h: at.h } : r).catch(() => null); },
    setBox: (b) => (closed ? null : p.setBox(b).catch(() => null)),
    mark: async () => +(await p.mark()).t,
    /** the clip as a Blob, with where it starts on the camera's clock */
    clip: async (from, to) => {
      const r = await p.clip({ from, to });
      const C = window.Capacitor;
      const url = C.convertFileSrc(r.path.startsWith('file://') ? r.path : 'file://' + r.path);
      const res = await fetch(url);
      if (!res.ok) throw new Error('Could not read the clip.');
      const blob = await res.blob();
      p.discard({ path: r.path }).catch(() => {});
      return { blob: blob.type ? blob : new Blob([blob], { type: 'video/mp4' }), start: +r.start, end: +r.end, fps: +r.fps };
    },
    /** a small upright picture of the next frame, for the body model, or null */
    snapshot: async () => {
      if (closed) return null;
      const r = await p.snapshot().catch(() => null);
      if (!r || !r.data) return null;
      const img = new Image();
      img.src = r.data;
      try { await img.decode(); } catch { return null; }
      return img;
    },
    close,
    get closed() { return closed; },
  };
}
