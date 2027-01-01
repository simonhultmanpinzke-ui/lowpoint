import { readLidarTake } from './lidartake.js';

// The LiDAR recorder, only in the iPhone app on a phone with a LiDAR scanner (iPhone 12 Pro and newer Pro models).
// The native side (ios/App/App/LidarCapturePlugin.swift) films the swing and saves the LiDAR depth for every
// second frame next to the video, 30 maps a second. The analysis reads them (lidartake.js, src/engine/lidar.js); a take can also be shared as a zip
// and checked with tools/lidar/. Nothing here runs in a browser.

const plugin = () => {
  const C = window.Capacitor;
  return C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() ? C.Plugins?.LidarCapture || null : null;
};

let avail = null;
/** true on a phone that has LiDAR and the recorder built in. */
export async function lidarAvailable() {
  if (avail !== null) return avail;
  const p = plugin();
  if (!p) return (avail = false);
  try { avail = !!(await p.isAvailable())?.available; } catch { avail = false; }
  return avail;
}

/** Opens the native recorder. Resolves with the last saved take, or { cancelled: true }. single: it closes by itself when a swing is saved */
export async function recordLidar({ single = false } = {}) {
  const p = plugin();
  if (!p) throw new Error('The LiDAR recorder is only in the iPhone app.');
  return p.record({ single });
}

/** Zips the take and opens the iPhone share sheet. */
export async function shareLidar(take) {
  const p = plugin();
  if (!p) throw new Error('The LiDAR recorder is only in the iPhone app.');
  return p.share({ folder: take.folder });
}

const fileUrl = (path) => window.Capacitor.convertFileSrc(path.startsWith('file://') ? path : 'file://' + path);

/** The take as a File with what the LiDAR measured on it (file.lidar), as the analysis takes it. Without the distances it is a video like any other. */
export async function lidarSwing(take) {
  const file = await lidarVideoFile(take);
  try { const res = await fetch(fileUrl(take.depth || `${take.folder}/depth.lpd`)); if (res.ok) file.lidar = readLidarTake(await res.arrayBuffer(), take.orientation); } catch (e) { console.warn('LiDAR distances', e); }
  return file;
}

/** The take's video as a File, so it can go through the normal analysis. */
export async function lidarVideoFile(take) {
  const res = await fetch(fileUrl(take.video));
  if (!res.ok) throw new Error('Could not open the LiDAR video.');
  const blob = await res.blob();
  return new File([blob], `${take.name || 'lidar'}.mp4`, { type: 'video/mp4', lastModified: Date.now() });
}
