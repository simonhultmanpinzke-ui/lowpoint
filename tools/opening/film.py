"""Films the opening. python film.py p|l width height samples outdir first last step"""
import bpy, sys, math, os, json, time, numpy as np; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import hero, world
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as w2c
OR, W, HH, SPP, OUT, F0, F1, ST = sys.argv[1], *map(int, sys.argv[2:5]), sys.argv[5], *map(int, sys.argv[6:9]); FPS = 30; os.makedirs(OUT, exist_ok=True); PO = OR == 'p'
P = hero.key; B0 = hero.S['ball']; B = Vector((B0[0], -B0[2], B0[1])); T7 = P['P7']
def ez(u): u = min(max(u, 0), 1); return u * u * (3 - 2 * u)
def pch(xs, ys, x):
    from scipy.interpolate import PchipInterpolator as I
    return float(I(xs, ys)(min(max(x, xs[0]), xs[-1])))
b = lambda x, y, z: (B.x + x, B.y + y, z)
# each shot: from, to (s); the swing's clock; the camera: place, aim, lens (mm on a 36 mm tall frame), f-number, what is sharp
SH = [
    dict(n='ball', a=0, b=1.25, t=([0, .55, .85, 1.25], [.36, .392, .43, .62]), c=[(b(.52, -.66, .085), b(.0, .10, .125 if PO else .07)), (b(.36, -.50, .060), b(-.03, .10, .115 if PO else .06))], l=(50, 50) if PO else (44, 46), sx=0, f=2.4, s=tuple(B)),
    dict(n='rise', a=1.25, b=2.65, t=([1.25, 2.65], [.60, 1.04]), c=[((2.05, -2.55, .28), (.0, -.15, 1.05 if PO else .98)), ((1.60, -3.0, .50), (.0, -.15, 1.12 if PO else 1.02))], l=(31, 34) if PO else (43, 47), f=2.8, s=(0, -.1, 1.2)),
    dict(n='top', a=2.65, b=4.75, t=([2.65, 3.45, 4.15, 4.75], [.98, P['P4'] - .012, P['P4'] + .05, 1.385]), c=[((-.45, -5.7, 1.05), (0, -.12, 1.10)), ((.35, -4.9, 1.22), (0, -.12, 1.14))], l=(48, 50) if PO else (66, 70), f=2.0, s=(0, -.1, 1.2)),
    dict(n='hit', a=4.75, b=5.55, t=([4.75, 5.15, 5.55], [1.434, T7 - .0006, 1.496]), c=[(b(.62, -.50, .075), b(-.02, .04, .105 if PO else .06)), (b(.56, -.52, .085), b(.02, .04, .10 if PO else .06))], l=(44, 47) if PO else (42, 45), f=3.2, sun=(118, 17), s=tuple(B)),
    dict(n='fly', a=5.55, b=6.85, t=([5.55, 6.1, 6.85], [1.488, 1.68, 1.965]), c=[((-4.1, -1.75, .42), (.6, -.52, 1.42 if PO else 1.12)), ((-4.35, -1.95, .60), (.6, -.50, 1.58 if PO else 1.25))], l=(33, 34) if PO else (46, 47), sx=0, f=4, sun=(22, 13), s=(0, 0, 1.2)),
    dict(n='pose', a=6.85, b=8.8, t=([6.85, 7.5, 8.8], [1.88, 1.985, 2.02]), c=[((2.75, -2.35, .55), (.13, 0, .84 if PO else 1.06)), ((2.35, -2.05, .72), (.13, 0, .86 if PO else 1.08))], l=(33, 33) if PO else (45, 46), sx=-.17, f=2.2, s=(.15, 0, 1.5)),
]
END = 8.8; N = int(END * FPS)
def at(F):
    s = next((s for s in SH if s['a'] <= F < s['b']), SH[-1]); u = (F - s['a']) / (s['b'] - s['a']); T = lambda x: pch(*s['t'], x); h = 1 / 240; sp = (T(min(F + h, s['b'])) - T(max(F - h, s['a']))) / (min(F + h, s['b']) - max(F - h, s['a']))
    v = u * .75 + ez(u) * .25; mix = lambda p, q: Vector(p).lerp(Vector(q), v); (p0, a0), (p1, a1) = s['c']; near = .12 if s['n'] in ('ball', 'hit') else 1
    sh = lambda k: Vector([math.sin(F * w + k * 1.7 + i * 2.1) * g for i, (w, g) in enumerate(((1.9, .0045), (2.7, .004), (3.3, .003)))]) * near
    return s, T(F), sp, mix(p0, p1) + sh(0), mix(a0, a1) + sh(3), s['l'][0] + (s['l'][1] - s['l'][0]) * v
def ballat(t):
    d = t - T7
    if d <= 0: return B.copy()
    v = 52 * d; return B + Vector((v * .955, v * .012, v * .29 - 4.9 * d * d))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; T0 = time.time()
H = hero.Hero(); world.grass(7); world.ground(); world.trees(); world.bushes(); world.gallery(); world.sky(1.15, 6.5); ball = world.ball()
# a soft light by the camera lifts the shadow side a little
fl = bpy.data.lights.new('fill', 'AREA'); fl.energy = 95; fl.size = 4; fl.color = (.82, .90, 1); fo = bpy.data.objects.new('fill', fl); fo.location = (-1.6, -7.5, 3.4); fo.rotation_euler = (Vector((0, 0, 1)) - fo.location).to_track_quat('-Z', 'Y').to_euler(); fo.visible_camera = False; fo.visible_glossy = False; sc.collection.objects.link(fo)
# what the club throws up
rg = np.random.default_rng(4); ND = 900; dv = np.stack([rg.gamma(2.2, 1.0, ND) * 1.5 + .3, rg.normal(0, .8, ND), rg.gamma(2, .75, ND) * 1.25], 1); dp = np.array([B.x - .005, B.y, -.004]) + np.stack([rg.uniform(-.005, .05, ND), rg.normal(0, .016, ND), np.zeros(ND)], 1); dax = rg.normal(size=(ND, 3)); dax /= np.linalg.norm(dax, axis=1, keepdims=True); dax2 = np.cross(dax, rg.normal(size=(ND, 3))); dax2 /= np.linalg.norm(dax2, axis=1, keepdims=True); soil = rg.random(ND) < .42; dl = np.where(soil, rg.uniform(.001, .0045, ND), rg.uniform(.006, .015, ND)); dw = np.where(soil, dl, .0012); spin = rg.uniform(-60, 60, ND); td = T7 + .0012 + rg.uniform(0, .004, ND)
def debris(t):
    d = np.clip(t - td, 0, None)[:, None]; dr = np.exp(-2.2 * d); c = dp + dv * (1 - dr) / 2.2 + np.array([0, 0, -4.9]) * d * d; c[:, 2] = np.where(d[:, 0] > 0, np.maximum(c[:, 2], -.004), -.3); a = spin[:, None] * d; u = dax * np.cos(a) + dax2 * np.sin(a); w = -dax * np.sin(a) + dax2 * np.cos(a)
    return np.stack([c - u * dl[:, None] / 2 - w * dw[:, None], c - u * dl[:, None] / 2 + w * dw[:, None], c + u * dl[:, None] / 2 + w * dw[:, None], c + u * dl[:, None] / 2 - w * dw[:, None]], 1).reshape(-1, 3)
db = world.obj('debris', debris(0), (np.arange(ND) * 4)[:, None] + np.arange(4), bpy.data.materials['blade']); db.data.materials.append(hero.mat('soil', (.05, .032, .018), .95)); db.data.polygons.foreach_set('material_index', soil.astype(int)); db.shape_key_add(name='rest'); dk = [db.shape_key_add(name=k) for k in 'ABC']
for i, k in enumerate(dk):
    for f, v in ((.75, i == 0), (1, i == 1), (1.25, i == 2)): k.value = float(v); k.keyframe_insert('value', frame=f)
hero.lintan(db.data.shape_keys)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 36; cam.sensor_width = 36; cam.dof.use_dof = True; cam.dof.aperture_blades = 7; cam.clip_start = .01
r = sc.render; r.engine = 'CYCLES'; cy = sc.cycles; cy.samples = SPP; cy.use_denoising = True; cy.denoising_prefilter = 'FAST'; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .035; cy.max_bounces = 5; cy.transparent_max_bounces = 10; cy.diffuse_bounces = 2; cy.glossy_bounces = 2; cy.transmission_bounces = 2; cy.caustics_reflective = cy.caustics_refractive = False; cy.sample_clamp_indirect = 3; cy.sample_clamp_direct = 12; cy.seed = 1
r.use_persistent_data = True; r.resolution_x = W; r.resolution_y = HH; r.use_motion_blur = True; r.motion_blur_shutter = .5; r.image_settings.media_type = 'MULTI_LAYER_IMAGE'; r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; r.image_settings.color_depth = '16'; vl = sc.view_layers[0]; vl.use_pass_mist = True; ms = sc.world.mist_settings; ms.start = 6; ms.depth = 190; ms.falloff = 'LINEAR'
for o, *_ in H.parts: o.cycles.motion_steps = 2
print('ready', round(time.time() - T0, 1), 'frames', N, flush=True)
if os.environ.get('CROP'): r.use_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = map(float, os.environ['CROP'].split(','))
def proj(p): q = w2c(sc, co, Vector(p)); return [round(q.x, 5), round(1 - q.y, 5), round(q.z, 3)]
lamp = bpy.data.objects['sun']; dotn = next(n for n in sc.world.node_tree.nodes if n.type == 'VECT_MATH'); SUN0 = world.SUN.copy()
def sun(s):
    v = SUN0
    if 'sun' in s: a, e = map(math.radians, s['sun']); v = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    if (v - world.SUN).length > 1e-6: world.SUN = v.copy(); dotn.inputs[1].default_value = v; lamp.rotation_euler = v.to_track_quat('Z', 'Y').to_euler()
def setup(i):
    F = i / FPS; s, t, sp, p, a, l = at(F); sh = max(sp, .02) / FPS * .5 * .8; sun(s)
    H.pose(t, sh); co.location = p; q = (a - p).to_track_quat('-Z', 'Y'); co.rotation_euler = q.to_euler(); cam.lens = l; cam.shift_x = 0 if PO else s.get('sx', 0); cam.dof.aperture_fstop = s['f']; f = Vector(s['s']) - p; cam.dof.focus_distance = f.dot((a - p).normalized())
    ball.animation_data_clear(); d = t - T7; ball.hide_render = d > .6
    for u in (0, .25, .5, .75, 1): ball.location = ballat(t + sh * (u - .5)); ball.rotation_euler = (0, -max(0, t + sh * (u - .5) - T7) * 650, 0); ball.keyframe_insert('location', frame=.75 + .5 * u); ball.keyframe_insert('rotation_euler', frame=.75 + .5 * u)
    hero.lintan(ball)
    for tt, k in zip((t - sh / 2, t, t + sh / 2), dk): k.data.foreach_set('co', debris(tt).astype(np.float32).ravel())
    db.data.update(); sc.frame_set(1); bpy.context.view_layer.update(); return s, t
def joints(t):
    x = min(max(t * hero.FPS, 0), len(hero.S['F']) - 1.001); k = int(x); u = x - k; A, C = hero.S['F'][k], hero.S['F'][k + 1]; g = lambda p, q: (p[0] * (1 - u) + q[0] * u, -(p[1] * (1 - u) + q[1] * u), p[2] * (1 - u) + q[2] * u)
    j = {n: proj(g(A['j'][n], C['j'][n])) for n in A['j']}; j['club'] = proj(g(A['headC'], C['headC'])); return j
if __name__ == '__main__':
    for i in range(F0, min(F1, N), ST):
        fp = os.path.abspath(f'{OUT}/f{i:04d}')
        if os.path.exists(fp + '.exr') and os.path.exists(fp + '.json'): continue
        t1 = time.time(); s, t = setup(i); d = {'shot': s['n'], 't': round(t, 5), 'j': joints(t)}
        if s['n'] == 'fly': d['ball'] = [proj(ballat(T7 + (t - T7) * k / 24)) for k in range(25)]
        d['sun'] = proj(co.location + world.SUN * 500); d['ball0'] = proj(B); fw = co.matrix_world.to_quaternion() @ Vector((0, 0, -1)); hz = Vector((fw.x, fw.y, 0)).normalized(); d['hor'] = proj(co.location + hz * 1000)[1]; d['f'] = cam.lens / 36
        r.filepath = fp + '.exr'; bpy.ops.render.render(write_still=True); json.dump(d, open(fp + '.json', 'w')); print(i, s['n'], round(t, 4), round(time.time() - t1, 1), flush=True)
