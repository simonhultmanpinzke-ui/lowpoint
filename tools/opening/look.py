"""python look.py out.png W H spp view t  — one picture of the golfer in a plain studio"""
import sys, bpy, numpy as np, math, time; from mathutils import Vector; import golfer as G, swing as S
out, W, H, spp, view, *ts = sys.argv[1:]; W, H, spp = int(W), int(H), int(spp)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; T = time.time(); g = G.Golfer(); print('made', time.time() - T)
import course; ball = course.everything(); s7 = S.state(S.P['P7']); B = s7['head'] + s7['face'] * .034; ball.location = (B[0], B[1], .0225 - .004); print('world', time.time() - T, B)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 36
VW = dict(f=((0, -6.5, 1.15), (0, 0, 1.0), 85), d=((-6.5, -.5, 1.3), (0, -.5, 1.0), 85), q=((3.2, -5.4, .9), (0, 0, 1.0), 88), low=((2.3, -4.2, .35), (0, 0, 1.05), 50), w=((-4.6, -2.6, .7), (.4, -.4, 1.25), 34), ball=((.62, -1.45, .16), (.02, -.80, .10), 60), b=((0, 6.5, 1.2), (0, 0, 1), 85))
r = sc.render; r.engine = 'CYCLES'; c = sc.cycles; c.samples = spp; c.use_denoising = True; c.max_bounces = 5; r.resolution_x, r.resolution_y = W, H; sc.view_settings.view_transform = 'Khronos PBR Neutral'
for i, t in enumerate(ts):
    T = time.time(); tt = S.P[t] if t in S.P else float(t); st = g.pose(tt, look=B if tt < 1.1 else (60, -2, 9)); print('posed', time.time() - T)
    if view in ('hf', 'hq', 'hs', 'hh', 'hb'):
        if view == 'hh': a = Vector(st['hands']); p = a + Vector((.35, -1.1, .4)); l = 95
        else:
            M = st['Hd']; a = Vector(st['hb'] + M[:, 2] * .15); k = dict(hf=(0, 1.6, .05), hq=(.95, 1.3, .1), hs=(1.6, .1, .05), hb=(-1.0, -1.3, .2))[view]; p = a + Vector(M @ np.array(k)); l = 110
    else: p, a, l = VW[view]; p, a = Vector(p), Vector(a)
    co.location = p; co.rotation_euler = (a - p).to_track_quat('-Z', 'Y').to_euler(); cam.lens = l; r.filepath = out if len(ts) == 1 else out.replace('.png', f'_{t}.png'); T = time.time(); bpy.ops.render.render(write_still=True); print('drawn', time.time() - T)
