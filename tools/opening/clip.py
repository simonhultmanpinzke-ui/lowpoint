"""One plain take of the swing. python clip.py view W H spp outdir speed fps from to worker workers"""
import sys, os, bpy, math, time, numpy as np; from mathutils import Vector; import golfer as G, swing as S, course
view, W, H, spp, out, sp, fps, a, b, w, ws = sys.argv[1:]; W, H, spp, w, ws, fps = map(int, (W, H, spp, w, ws, fps)); sp, a, b = float(sp), float(a), float(b); os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; g = G.Golfer(); ball = course.everything(); s7 = S.state(S.P['P7']); T7 = S.P['P7']; B = s7['head'] + s7['face'] * .034; B[2] = .0185
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 36
VW = dict(f=((.1, -6.6, 1.0), (.05, 0, 1.06), 72), d=((-6.4, -.62, 1.15), (0, -.42, 1.03), 72)); p, q, l = VW[view]; co.location = p; co.rotation_euler = (Vector(q) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = l
r = sc.render; r.engine = 'CYCLES'; c = sc.cycles; c.samples = spp; c.use_denoising = True; c.max_bounces = 4; c.adaptive_threshold = .08; c.denoising_quality = 'BALANCED'; c.diffuse_bounces = 2; r.use_persistent_data = True; r.use_motion_blur = True; r.motion_blur_shutter = .5; r.fps = 30; r.resolution_x, r.resolution_y = W, H; sc.view_settings.view_transform = 'Khronos PBR Neutral'
def at(t): d = max(0, t - T7); v = 46 * d; return B + np.array([v * .95, v * .01, v * .31 - 4.9 * d * d])
for i in range(w, int(round((b - a) / sp * fps)), ws):
    f = f'{out}/f{i:04d}.png'
    if os.path.exists(f): continue
    t = a + i * sp / fps; T0 = time.time(); k = sp * 30 / fps
    for o in bpy.data.objects:
        if o.animation_data: o.animation_data_clear()
    g.pose(min(max(t, 0), 2.55) + 1e-9, k if -.02 < t < 2.5 else 0, look=B if t < 1.04 else (60, -2, 6 + 6 * min(1, (t - 1.04) * 2)))
    for u in (0, .5, 1): ball.location = at(t + k / 30 * .5 * (u - .5)); ball.keyframe_insert('location', frame=.75 + .5 * u)
    for o in bpy.data.objects:
        if o.animation_data and o.animation_data.action:
            for la in o.animation_data.action.layers:
                for st_ in la.strips:
                    for cb in st_.channelbags:
                        for fc in cb.fcurves:
                            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    sc.frame_set(1); T1 = time.time(); r.filepath = os.path.abspath(f); bpy.ops.render.render(write_still=True); print(i, round(t, 3), round(T1 - T0, 1), round(time.time() - T1, 1), flush=True)
