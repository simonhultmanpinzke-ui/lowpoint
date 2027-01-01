# LiDAR takes

The iPhone app films a swing with the LiDAR on (camera, LiDAR, only on an iPhone 12 Pro or newer Pro model), and the analysis
puts the 3D golfer right with the distances where the golfer is still: at setup, at the top and in the finish
(`src/engine/lidar.js`, the file is read by `src/native/lidartake.js`). The downswing is left as it was solved.

It was taught and measured on rendered golfers seen through a made-up LiDAR, never on a real take. So the first real takes
have to be checked, and this is how.

1. **Film.** In the iPhone app: You → LiDAR test recorder. The row only shows on a phone with LiDAR. Phone still, golfer 2 to 4 m away, whole body in the picture. After a take, Share test files
   sends a zip with `video.mp4`, `depth.lpd` and `meta.json` (layout in `ios/App/App/LidarCapturePlugin.swift`).
2. **Unzip** into `scratchpad/lidar/<take>/` (git-ignored: these are someone's swing and body depth, never commit
   or publish them).
3. **Analyse the video with the app:** build, serve `dist/` on port 8777, then
   `node tools/lidar/dump.cjs scratchpad/lidar/<take>/video.mp4 <dtl|fo> scratchpad/lidar/<take>/dump.json`.
4. **Compare:** `node tools/lidar/compare.mjs scratchpad/lidar/<take> scratchpad/lidar/<take>/dump.json`.
   It reports how often the depth map really updates in the downswing, how much of the body the LiDAR reads,
   joint depth against the hips (LiDAR vs body model), hip and shoulder turn at the top and impact, hip movement
   along the camera axis (sway down the line, early extension face on), and the golfer's distance and height.

`test/lidar.test.mjs` checks the reader and the comparison on a synthetic take in the same file layout.
The orientation check in the report says if the depth map lines up with the body in a different orientation than
the one recorded; if it ever does on a real take, the mapping in `read.mjs` (`displayToSensor`) is wrong.
