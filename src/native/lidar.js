// LiDAR test recorder, only in the iPhone app on a phone with a LiDAR scanner (iPhone 12 Pro and newer Pro models).
// The native side (ios/App/App/LidarCapturePlugin.swift) films the swing and saves the LiDAR depth for every
// frame next to the video. The take is shared as a zip from the recorder screen and checked offline with
// tools/lidar/ (depth against the 3D model). Nothing here runs in a browser.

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

/** Opens the native recorder. Resolves with the last saved take, or { cancelled: true }. */
export async function recordLidar() {
  const p = plugin();
  if (!p) throw new Error('The LiDAR recorder is only in the iPhone app.');
  return p.record();
}

/** Zips the take and opens the iPhone share sheet. */
export async function shareLidar(take) {
  const p = plugin();
  if (!p) throw new Error('The LiDAR recorder is only in the iPhone app.');
  return p.share({ folder: take.folder });
}

/** The take's video as a File, so it can go through the normal analysis. */
export async function lidarVideoFile(take) {
  const C = window.Capacitor;
  const url = C.convertFileSrc(take.video.startsWith('file://') ? take.video : 'file://' + take.video);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not open the LiDAR video.');
  const blob = await res.blob();
  return new File([blob], `${take.name || 'lidar'}.mp4`, { type: 'video/mp4', lastModified: Date.now() });
}
