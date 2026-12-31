// Where the close look (armeye.js) and the body model put each arm joint, face on, against where one sees it.
//
// Both miss in a way that goes with the pose, not with the golfer: at the top the body model turns the shoulders two thirds of the way and leaves them a hand's width out, at the finish the
// close look puts the trail shoulder low. How far, by where the hands are and how the hips stand, was fitted to 85 moments of 35 real swings marked by hand (tools/clubnet/README.md),
// and holds on swings kept aside. In golfer's heights, as for a right-handed golfer. Down the line the misses do not go with the pose.
export const LEAN = {
  lo: [-1.12, -0.71, -0.5], hi: [0.66, 1.1, 0.79], // (the poses that were marked: no further out than that)
  seen: [[[0.007, 0.017, 0.02, -0.022, 0.024, -0.011, 0.013, -0.02, 0.03, -0.001], [-0.014, 0.011, 0.009, -0.018, 0.015, -0.003, 0.005, -0.012, 0.029, 0.003]], [[0.001, -0.025, -0.031, 0.024, -0.055, 0.02, -0.006, 0.022, -0.031, 0.004], [-0.022, -0.024, 0.009, 0.014, -0.007, 0.017, -0.005, -0.014, -0.026, 0.016]], [[-0.007, 0.022, -0.002, 0.005, 0.024, -0.025, 0.005, -0.007, 0.015, 0.01], [-0.029, -0.002, 0.01, 0.008, 0.007, -0.001, 0.012, -0.012, 0.015, 0.011]], [[-0.004, 0.016, -0.02, 0.008, -0.002, -0.028, 0.009, 0.014, 0.01, -0.017], [-0.021, -0.008, 0.015, 0.01, -0.008, 0.012, 0.011, -0.013, -0.01, 0.003]], [[-0.005, -0.001, -0.006, 0.005, 0.001, -0.001, 0.006, 0.01, 0.001, 0.009], [-0.005, -0.006, -0.001, -0.009, -0.003, -0.013, 0.013, -0.0, 0.005, 0.004]], [[0.005, -0.001, -0.011, -0.009, -0.007, 0.005, -0.004, 0.004, -0.01, 0.009], [-0.02, 0.0, 0.006, 0.017, -0.004, 0.012, 0.009, 0.011, -0.011, -0.006]]],
  dots: [[[-0.002, 0.021, 0.049, -0.028, 0.011, -0.021, -0.001, -0.033, 0.02, -0.009], [-0.016, -0.014, 0.005, 0.017, 0.012, 0.015, -0.0, 0.002, -0.011, 0.006]], [[0.018, -0.004, -0.055, 0.025, -0.029, 0.024, 0.0, 0.029, -0.03, 0.012], [-0.009, 0.014, 0.03, -0.005, 0.012, -0.006, -0.004, -0.007, -0.016, 0.006]], [[-0.011, 0.017, -0.002, -0.002, 0.008, -0.035, 0.004, 0.009, 0.02, -0.003], [-0.013, -0.019, -0.01, -0.004, -0.0, 0.004, 0.014, -0.012, 0.02, -0.008]], [[0.005, 0.006, -0.008, 0.007, 0.004, 0.016, -0.004, 0.003, -0.015, 0.01], [-0.001, -0.012, 0.006, 0.006, -0.025, 0.007, 0.001, -0.004, -0.02, 0.004]], [[-0.001, 0.036, -0.007, -0.014, 0.013, -0.043, -0.01, 0.015, 0.009, 0.004], [-0.01, -0.01, -0.005, 0.003, -0.01, -0.016, -0.004, -0.014, 0.006, 0.001]], [[-0.001, 0.008, -0.001, 0.014, -0.015, 0.027, 0.009, 0.008, -0.013, 0.006], [-0.017, -0.002, -0.003, 0.011, -0.013, 0.009, -0.003, 0.025, -0.008, 0.004]]],
};

/** what the pose is told by: the hands from the middle of the hips and from the shoulders' height, and how wide the hips stand; with their products */
export function poseOf(f, sd, S, sx) {
  const m = (a, b, c) => (f[a][c] + f[b][c]) / 2, v = [3 * sx * (m(15, 16, 0) - m(23, 24, 0)) / S, 3 * (m(15, 16, 1) - m(11, 12, 1)) / S, 6 * sx * (f[sd.leadHip][0] - f[sd.trailHip][0]) / S].map((a, i) => Math.max(LEAN.lo[i], Math.min(LEAN.hi[i], a)));
  const out = [1, ...v]; for (let i = 0; i < 3; i++) for (let k = i; k < 3; k++) out.push(v[i] * v[k]); return out;
}
/** how far to move joint i of a source, [right, down] in golfer's heights */
export const leanOf = (B, X) => [0, 1].map((c) => X.reduce((s, x, q) => s + x * B[c][q], 0));
