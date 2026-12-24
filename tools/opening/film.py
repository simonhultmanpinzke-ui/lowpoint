"""Films the opening. python film.py p|l width height samples outdir first last step   (json only: samples 0)"""
import bpy, sys, math, os, json, time, numpy as np; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import golfer as G, swing as S, course
from mathutils import Vector; from scipy.interpolate import PchipInterpolator; from bpy_extras.object_utils import world_to_camera_view as w2c
OR, W, H, SPP, OUT, F0, F1, ST = sys.argv[1], *map(int, sys.argv[2:5]), sys.argv[5], *map(int, sys.argv[6:9]); FPS = 30; PO = OR == 'p'; os.makedirs(OUT, exist_ok=True); P = S.P; T7 = P['P7']
s7 = S.state(T7); B = s7['head'] + s7['face'] * .034; B[2] = .0185; bb = lambda x, y, z: (B[0] + x, B[1] + y, z); pick = lambda p, l: p if PO else l
def ez(u): u = min(max(u, 0), 1); return u * u * (3 - 2 * u)
# each shot: from, to (s); the swing's clock; the camera's way (place, aim, lens in mm on a 36 mm tall frame, at each time); f-number; what is sharp.
# rise and top are one take: the swing runs unbroken from the takeaway to the strike
SWING = [(1.0, (.95, -5.9, .55), (.02, -.10, pick(1.04, 1.02)), pick(44, 66)), (2.1, (.35, -5.7, .85), (.0, -.10, pick(1.12, 1.10)), pick(52, 68)), (3.75, (-.05, -5.2, 1.05), (-.05, -.10, pick(1.12, 1.10)), pick(49, 63)), (4.3, (.25, -5.0, .95), (-.02, -.15, pick(1.06, 1.02)), pick(49, 63))]
SH = [
    dict(n='ball', a=0, b=1.0, t=([0, .62, 1.0], [-.70, -.02, .135]), c=[(0, bb(.44, -.60, .10), bb(-.02, .06, pick(.13, .075)), pick(46, 46)), (1.0, bb(.34, -.52, .085), bb(-.05, .06, pick(.12, .07)), pick(46, 46))], f=2.8, s=B),
    dict(n='rise', a=1.0, b=2.1, t=([1.0, 2.1], [.10, .69]), c=SWING, f=4, s=(0, -.1, 1.2)),
    dict(n='top', a=2.1, b=4.3, t=([2.1, 2.45, 3.55, 3.8, 4.3], [.69, .738, .763, .795, T7 - .004]), c=SWING, f=4, s=(0, -.1, 1.2)),
    dict(n='hit', a=4.3, b=5.1, t=([4.3, 4.7, 5.1], [T7 - .012, T7 - .0004, T7 + .034]), c=[(4.3, bb(.60, -.50, .085), bb(-.03, .03, pick(.115, .065)), pick(42, 42)), (5.1, bb(.54, -.52, .095), bb(.02, .03, pick(.11, .065)), pick(46, 45))], f=4, s=B),
    dict(n='fly', a=5.1, b=6.5, t=([5.1, 5.6, 6.5], [T7 + .010, 1.16, 1.57]), c=[(5.1, (-4.3, -1.55, .55), (.6, -.50, pick(1.40, 1.15)), pick(38, 48)), (6.5, (-4.7, -1.8, .75), (.6, -.48, pick(1.55, 1.30)), pick(38, 48))], f=8, s=(0, 0, 1.2)),
    dict(n='pose', a=6.5, b=8.8, t=([6.5, 7.2, 8.8], [1.37, 1.75, 2.55]), c=[(6.5, (3.45, -1.95, .62), (.14, 0, pick(.74, 1.14)), pick(36, 50)), (8.8, (3.0, -1.45, .95), (.14, 0, pick(.80, 1.18)), pick(37, 51))], sx=-.17, f=4, s=(.15, 0, 1.5)),
]
N = round(SH[-1]['b'] * FPS)
def at(F):
    s = next((s for s in SH if s['a'] - 1e-6 <= F < s['b'] - 1e-6), SH[-1]); f = PchipInterpolator(*s['t']); T = lambda x: float(f(min(max(x, s['t'][0][0]), s['t'][0][-1]))); h = 1 / 240; lo, hi = max(F - h, s['a']), min(F + h, s['b']); sp = (T(hi) - T(lo)) / (hi - lo)
    C = np.array([[*p, *a, l] for _, p, a, l in s['c']], float); k = [c[0] for c in s['c']]; v = PchipInterpolator(k, C)(min(max(F, k[0]), k[-1])) if len(k) > 2 else C[0] + (C[1] - C[0]) * (.7 * (F - k[0]) / (k[1] - k[0]) + .3 * ez((F - k[0]) / (k[1] - k[0]))); return s, T(F), sp, Vector(v[:3]), Vector(v[3:6]), float(v[6])
def ballat(t):
    d = max(0, t - T7); v = 50 * d; return B + np.array([v * .95, v * .012, v * .30 - 4.9 * d * d])
JN = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'ltoe', 'rtoe', 'club']
def body(st):
    o = {k: st[k] for k in ('lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip')}; o.update(lknee=st['lkn'], rknee=st['rkn'], lank=st['lan'], rank=st['ran'], neck=st['n'], head=st['hb'] + st['Hd'][:, 2] * .15, club=st['head'], ltoe=st['lan'] + st['lf'] * .20 - st['lu'] * .05, rtoe=st['ran'] + st['rf'] * .20 - st['ru'] * .05); return o
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; r = sc.render; r.resolution_x, r.resolution_y, r.fps = W, H, FPS
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = cam.sensor_width = 36; cam.dof.use_dof = True; cam.clip_start = .01
if SPP:
    g = G.Golfer(); ball = course.everything()
    r.engine = 'CYCLES'; c = sc.cycles; c.samples = SPP; c.use_denoising = True; c.denoising_quality = 'BALANCED'; c.use_adaptive_sampling = True; c.adaptive_threshold = .06; c.max_bounces = 4; c.diffuse_bounces = c.glossy_bounces = c.transmission_bounces = 2; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 3; c.seed = 1; r.use_persistent_data = True; r.use_motion_blur = True; r.motion_blur_shutter = .5; sc.view_settings.view_transform = 'Khronos PBR Neutral'
    # turf the club throws up
    rg = np.random.default_rng(4); ND = 90; dv = np.stack([rg.gamma(2.2, 1, ND) * 1.5 + .4, rg.normal(0, .7, ND), rg.gamma(2, .75, ND) * 1.3], 1); dp = np.array([B[0] + .02, B[1], .002]) + np.stack([rg.uniform(-.01, .05, ND), rg.normal(0, .016, ND), np.zeros(ND)], 1); ax = rg.normal(size=(ND, 3)); ax /= np.linalg.norm(ax, axis=1, keepdims=True); a2 = np.cross(ax, rg.normal(size=(ND, 3))); a2 /= np.linalg.norm(a2, axis=1, keepdims=True); soil = rg.random(ND) < .35; dl = np.where(soil, rg.uniform(.003, .007, ND), rg.uniform(.010, .022, ND)); dw = np.where(soil, dl, .0028); spin = rg.uniform(-50, 50, ND)
    def debris(t):
        d = np.clip(t - T7 - .001, 0, None); dr = math.exp(-2.2 * d); q = dp + dv * (1 - dr) / 2.2 + np.array([0, 0, -4.9]) * d * d; q[:, 2] = np.maximum(q[:, 2], -.01) if d > 0 else -.3; a = (spin * d)[:, None]; u = ax * np.cos(a) + a2 * np.sin(a); w = a2 * np.cos(a) - ax * np.sin(a); l, k = dl[:, None] / 2, dw[:, None] / 2; return np.stack([q - u * l - w * k, q - u * l + w * k, q + u * l + w * k * .3, q + u * l - w * k * .3], 1).reshape(-1, 3)
    me = course.raw('bits', debris(0), (np.arange(ND) * 4)[:, None] + np.arange(4), bpy.data.materials['blade']); me.materials.append(G.mat('soil', '#6B4A33', .95)); me.polygons.foreach_set('material_index', soil.astype(np.int32)); bits = bpy.data.objects.new('bits', me); sc.collection.objects.link(bits); va = me.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')
def proj(p): q = w2c(sc, co, Vector(p)); return [round(q.x, 5), round(1 - q.y, 5), round(q.z, 3)]
def linear():
    for o in bpy.data.objects:
        if o.animation_data and o.animation_data.action:
            for la in o.animation_data.action.layers:
                for s in la.strips:
                    for b in s.channelbags:
                        for f in b.fcurves:
                            for k in f.keyframe_points: k.interpolation = 'LINEAR'
def setup(i):
    F = i / FPS; s, t, sp, p, a, l = at(F); co.location = p; co.rotation_euler = (a - p).to_track_quat('-Z', 'Y').to_euler(); cam.lens = l; cam.shift_x = 0 if PO else s.get('sx', 0); cam.dof.aperture_fstop = s['f']; cam.dof.focus_distance = (Vector(s['s']) - p).dot((a - p).normalized())
    if SPP:
        for o in bpy.data.objects:
            if o.animation_data: o.animation_data_clear()
        sp = max(sp, .001); up = min(1, max(0, t - T7 - .045) * 2); g.pose(t, sp, look=B if t < T7 + .04 else (60, -2, 5 + 7 * up)); h = sp / FPS * .5; ball.hide_render = t - T7 > .6
        for u in (0, 1): ball.location = ballat(t + h * (u - .5)); ball.rotation_euler = (0, -max(0, t + h * (u - .5) - T7) * 500, 0); ball.keyframe_insert('location', frame=.75 + .5 * u); ball.keyframe_insert('rotation_euler', frame=.75 + .5 * u)
        linear(); me.vertices.foreach_set('co', debris(t).astype(np.float32).ravel()); va.data.foreach_set('vector', ((debris(t + 1e-4) - debris(t)) * 1e4 * sp).astype(np.float32).ravel()) if t > T7 + .002 else va.data.foreach_set('vector', np.zeros(ND * 12, np.float32)); me.update()
    sc.frame_set(1); bpy.context.view_layer.update(); return s, t
if __name__ == '__main__':
    for i in ([int(x) for x in os.environ["FR"].split(",")] if os.environ.get("FR") else range(F0, min(F1, N), ST)):
        fp = os.path.abspath(f'{OUT}/f{i:04d}')
        if SPP and os.path.exists(fp + '.png') and os.path.exists(fp + '.json'): continue
        T0 = time.time(); s, t = setup(i); d = {'shot': s['n'], 't': round(t, 5), 'j': {k: proj(v) for k, v in body(S.state(t)).items()}}
        if s['n'] == 'fly': d['ball'] = [proj(ballat(T7 + (t - T7) * k / 24)) for k in range(25)]
        if SPP: r.filepath = fp + '.part.png'; bpy.ops.render.render(write_still=True); os.replace(fp + '.part.png', fp + '.png')
        json.dump(d, open(fp + '.json', 'w')); print(i, s['n'], round(t, 4), round(time.time() - T0, 1), flush=True)
