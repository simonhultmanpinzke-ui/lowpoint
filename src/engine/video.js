import { isMobile } from '../util/device.js';
// Video source: loads a local file, works out exact frame times, and grabs frames to a canvas.
import { readVideoTiming } from './mp4.js';

export class VideoSource {
  constructor(file) {
    this.file = file;
    this.url = URL.createObjectURL(file);
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.preload = 'auto';
    this.video.crossOrigin = 'anonymous';
    this.video.setAttribute('playsinline', '');
    this.video.src = this.url;
    this.times = [];
    this.fileFps = 0;
    this.timingSource = 'unknown';
  }

  async open() {
    const v = this.video;
    await new Promise((res, rej) => {
      if (v.readyState >= 1) return res();
      v.addEventListener('loadedmetadata', res, { once: true });
      v.addEventListener('error', () => rej(Object.assign(new Error('Lowpoint can’t play this file. Try another video, or save this one again as an MP4.'), { code: 'file' })), { once: true });
    });
    this.width = v.videoWidth;
    this.height = v.videoHeight;
    this.duration = v.duration;
    const timing = await readVideoTiming(this.file);
    if (timing && timing.fps > 1 && timing.times.length > 2) {
      this.fileFps = timing.fps;
      this.times = timing.times.filter((t) => t < this.duration + 1e-3);
      this.timingSource = 'container';
    } else {
      this.fileFps = await this.probeFps();
      const n = Math.max(1, Math.floor(this.duration * this.fileFps));
      this.times = Array.from({ length: n }, (_, i) => i / this.fileFps);
      this.timingSource = this.fileFps ? 'playback' : 'assumed';
    }
    if (!this.fileFps) {
      this.fileFps = 30;
      this.times = Array.from({ length: Math.floor(this.duration * 30) }, (_, i) => i / 30);
    }
    this.frameCount = this.times.length;
    this.dt = 1 / this.fileFps;
    return this;
  }

  /** Measure the file frame rate by briefly playing and reading presentation timestamps. */
  async probeFps() {
    const v = this.video;
    if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return 0;
    const stamps = [];
    try {
      await v.play();
    } catch { return 0; }
    await new Promise((res) => {
      const t0 = performance.now();
      const cb = (now, md) => {
        stamps.push(md.mediaTime);
        if (stamps.length < 40 && performance.now() - t0 < 1500) v.requestVideoFrameCallback(cb);
        else res();
      };
      v.requestVideoFrameCallback(cb);
      setTimeout(res, 1800);
    });
    v.pause();
    const d = [];
    for (let i = 1; i < stamps.length; i++) { const x = stamps[i] - stamps[i - 1]; if (x > 1e-4) d.push(x); }
    if (d.length < 3) return 0;
    d.sort((a, b) => a - b);
    const min = d[Math.floor(d.length * 0.1)];
    const fps = 1 / min;
    const common = [24, 25, 30, 50, 60, 120, 240];
    const near = common.find((c) => Math.abs(c - fps) / c < 0.06);
    return near || Math.round(fps);
  }

  /** Seek to frame i and resolve once that frame is decoded and presentable. */
  async seekFrame(i) {
    const v = this.video;
    const idx = Math.max(0, Math.min(this.frameCount - 1, i));
    const target = this.times[idx] + this.dt * 0.35;
    if (Math.abs(v.currentTime - target) < 1e-5 && v.readyState >= 2) return idx;
    const hasRvfc = typeof v.requestVideoFrameCallback === 'function';
    let rvfcDone = false;
    const rvfc = hasRvfc ? new Promise((res) => v.requestVideoFrameCallback(() => { rvfcDone = true; res(); })) : null;
    let landed = false;
    const seeked = new Promise((res) => v.addEventListener('seeked', () => { landed = true; res(); }, { once: true }));
    v.currentTime = target;
    // a busy device can take longer than usual to decode, and a frame drawn before the seek lands is the
    // previous one (a stale frame reads as no motion and can lose the swing): wait on while the video
    // says it is still seeking, up to 12 s
    for (let t = 0; t < 4 && !landed; t++) {
      await Promise.race([seeked, new Promise((r) => setTimeout(r, 3000))]);
      if (!v.seeking) break;
    }
    if (rvfc && !rvfcDone) await Promise.race([rvfc, new Promise((r) => setTimeout(r, 150))]);
    return idx;
  }

  /** Run fn with the video to itself: seeks from different callers never interleave. */
  exclusive(fn) {
    const run = (this._lock || Promise.resolve()).then(fn, fn);
    this._lock = run.catch(() => {});
    return run;
  }

  /** Draw frame i into ctx (canvas sized by caller). */
  drawFrame(i, ctx, w, h) {
    return this.exclusive(async () => {
      const idx = await this.seekFrame(i);
      ctx.drawImage(this.video, 0, 0, w, h);
      return idx;
    });
  }

  /** Grab frame i as a JPEG blob at most maxSide pixels on the long side, optionally cropped [x,y,w,h] in source px. */
  frameBlob(i, maxSide = 1280, crop = null, quality = 0.88) {
    return this.exclusive(async () => {
      await this.seekFrame(i);
      const [sx, sy, sw, sh] = crop || [0, 0, this.width, this.height];
      const s = Math.min(1, maxSide / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.round(sw * s); c.height = Math.round(sh * s);
      c.getContext('2d').drawImage(this.video, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    });
  }

  dispose() {
    try { this.video.removeAttribute('src'); this.video.load(); } catch {}
    URL.revokeObjectURL(this.url);
  }
}

/** Analysis canvas size: long side capped, keeping aspect. */
export function analysisSize(w, h, maxSide = 1280) {
  // phones work on three quarters of the size (640 -> 480, 1280 -> 960): the same model, less memory
  const s = Math.min(1, (isMobile ? 0.75 : 1) * maxSide / Math.max(w, h));
  return { w: Math.round(w * s), h: Math.round(h * s), s };
}
