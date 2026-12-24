"""The cartoon course: soft hills, mown stripes, round trees, fat clouds. x to the target, y behind the golfer, z up."""
import bpy, bmesh, numpy as np, math; from mathutils import Vector; from sdf import *; from golfer import mat, new, lin
GZ = -.006; SUN = Vector((.50, -.66, .62)).normalized()
def nodes(m): return m.node_tree.nodes, m.node_tree.links
def grass_mat(blade):
    m = mat('blade' if blade else 'turf', (0, 0, 0), .9, spec=.12); N, L = nodes(m); b = N['Principled BSDF']; P = N.new('ShaderNodeNewGeometry').outputs['Position']; s = N.new('ShaderNodeSeparateXYZ'); L.new(P, s.inputs[0])
    def math_(op, a, v): x = N.new('ShaderNodeMath'); x.operation = op; L.new(a, x.inputs[0]); x.inputs[1].default_value = v; return x.outputs[0]
    si = math_('SINE', math_('MULTIPLY', s.outputs['Y'], math.pi / 2.6), 0); r = N.new('ShaderNodeMapRange'); L.new(si, r.inputs['Value']); [r.inputs[i].__setattr__('default_value', v) for i, v in ((1, -.15), (2, .15))]
    x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(r.outputs[0], x.inputs['Factor']); x.inputs['A'].default_value = (*lin('#5FA83A'), 1); x.inputs['B'].default_value = (*lin('#79BE48'), 1); c = x.outputs['Result']
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = .35; L.new(P, n.inputs['Vector']); y = N.new('ShaderNodeMix'); y.data_type = 'RGBA'; y.blend_type = 'MULTIPLY'; y.inputs['Factor'].default_value = 1; L.new(c, y.inputs['A']); q = N.new('ShaderNodeValToRGB'); q.color_ramp.elements[0].position = .35; q.color_ramp.elements[1].position = .65; q.color_ramp.elements[0].color = (.86, .92, .82, 1); q.color_ramp.elements[1].color = (1.06, 1.03, .98, 1); L.new(n.outputs[0], q.inputs[0]); L.new(q.outputs[0], y.inputs['B']); c = y.outputs['Result']
    if blade:
        h = N.new('ShaderNodeMapRange'); [h.inputs[i].__setattr__('default_value', v) for i, v in ((1, 0), (2, .024), (3, .95), (4, 2.1))]; oc = N.new('ShaderNodeSeparateXYZ'); L.new(N.new('ShaderNodeTexCoord').outputs['Object'], oc.inputs[0]); L.new(oc.outputs['Z'], h.inputs['Value']); z = N.new('ShaderNodeMix'); z.data_type = 'RGBA'; z.blend_type = 'MULTIPLY'; z.inputs['Factor'].default_value = 1; L.new(c, z.inputs['A']); hc = N.new('ShaderNodeCombineColor'); [L.new(h.outputs[0], hc.inputs[i]) for i in range(3)]; L.new(hc.outputs[0], z.inputs['B']); c = z.outputs['Result']
        t = N.new('ShaderNodeBsdfTranslucent'); L.new(c, t.inputs['Color']); k = N.new('ShaderNodeMixShader'); k.inputs[0].default_value = .35; L.new(b.outputs[0], k.inputs[1]); L.new(t.outputs[0], k.inputs[2]); L.new(k.outputs[0], N['Material Output'].inputs[0])
    L.new(c, b.inputs['Base Color']); return m
def raw(name, V, F, m, coll=None):
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F if isinstance(F, list) else F.tolist()); me.materials.append(m); me.shade_smooth(); return me
def grass(radius=5.0, seed=3, per=900):
    """short fat blades round the golfer; past them the mown turf is one smooth colour"""
    r = np.random.default_rng(seed); m = grass_mat(True); A = .25; tiles = []
    for k in range(4):
        n = per; x, y = r.uniform(-A / 2, A / 2, (2, n)); h = r.uniform(.014, .026, n); a = r.uniform(0, 6.283, n); w = r.uniform(.0018, .0032, n); ln = h * r.uniform(.15, .8, n); d = np.stack([np.cos(a), np.sin(a)], 1); q = np.stack([-d[:, 1], d[:, 0]], 1); V = np.zeros((n, 7, 3))
        for i, (u, ww) in enumerate(((0, .8), (0, -.8), (.4, 1), (.4, -1), (.75, .7), (.75, -.7), (1, 0))): V[:, i, :2] = np.stack([x, y], 1) + d * (ln * u ** 1.8)[:, None] + q * (w * ww)[:, None]; V[:, i, 2] = h * u * (1 - .15 * u)
        b = (np.arange(n) * 7)[:, None]; F = (b + [0, 1, 3, 2]).tolist() + (b + [2, 3, 5, 4]).tolist() + (b + [4, 5, 6]).tolist(); tiles.append(raw(f'tile{k}', V.reshape(-1, 3), F, m))
    c = bpy.data.collections.new('grass'); bpy.context.scene.collection.children.link(c); k = int(radius / A) + 1
    for i in range(-k, k + 1):
        for j in range(-k, k + 1):
            R = math.hypot(i * A, j * A)
            if R > radius: continue
            o = bpy.data.objects.new('g', tiles[r.integers(4)]); o.location = (i * A + .4, j * A - .3, GZ); o.rotation_euler = (0, 0, r.integers(4) * math.pi / 2); f = 1 - max(0, R / radius - .6) / .4; o.scale = (1.03, 1.03, r.uniform(.85, 1.1) * (.15 + .85 * f)); c.objects.link(o)
def zat(X, Y):
    X, Y = np.asarray(X, float), np.asarray(Y, float); d = np.hypot(X, Y); u = np.clip((d - 14) / 70, 0, 1); u = u * u * (3 - 2 * u); fair = np.exp(-(Y / 26) ** 2) * (X > -20); hill = 2.6 * np.sin(X * .031 + .6) * np.cos(Y * .035 + .4) + 1.2 * np.sin(Y * .07 + X * .02) + 9 * np.clip((np.abs(Y) - 45) / 160, 0, 1) + 6 * np.clip((X - 190) / 160, 0, 1)
    return GZ + u * hill * (1 - .75 * fair)
def ground():
    n = 220; g = np.linspace(-1, 1, n); s = np.sign(g) * np.abs(g) ** 2.1 * 420; X, Y = np.meshgrid(s, s, indexing='ij'); V = np.stack([X, Y, zat(X, Y)], -1).reshape(-1, 3); i, j = np.mgrid[0:n - 1, 0:n - 1]; a = (i * n + j).ravel(); o = bpy.data.objects.new('ground', raw('ground', V, np.stack([a, a + n, a + n + 1, a + 1], 1), grass_mat(False))); bpy.context.scene.collection.objects.link(o)
def leafmat(name, lo, hi):
    """lighter at the top, darker underneath"""
    m = mat(name, (0, 0, 0), .85, spec=.15); N, L = nodes(m); tc = N.new('ShaderNodeTexCoord'); s = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], s.inputs[0]); r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .1; r.color_ramp.elements[1].position = .95; r.color_ramp.elements[0].color = (*lin(lo), 1); r.color_ramp.elements[1].color = (*lin(hi), 1); L.new(s.outputs['Z'], r.inputs[0]); h = N.new('ShaderNodeHueSaturation'); oi = N.new('ShaderNodeObjectInfo'); mr = N.new('ShaderNodeMapRange'); mr.inputs[3].default_value = .80; mr.inputs[4].default_value = 1.18; L.new(oi.outputs['Random'], mr.inputs[0]); L.new(mr.outputs[0], h.inputs['Value']); L.new(r.outputs[0], h.inputs['Color']); L.new(h.outputs[0], N['Principled BSDF'].inputs['Base Color']); return m
def puffs(rng, n, R, squash, small, h, k):
    """a heap of soft balls with smaller ones on its skin"""
    B = [((0, 0, 0), R * .72)]
    for i in range(n): a = i * 2.4 + rng.normal(0, .2); e = math.asin(1 - 2 * (i + .5) / n); d = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)]); B.append((d * R * np.array([.62, .62, .62 * squash]) * rng.uniform(.85, 1.1), R * small * rng.uniform(.8, 1.2)))
    G = Grid((-R * 1.35,) * 3, (R * 1.35,) * 3, h); d = None
    for c, r in B: q = ball(G.P, c, r); d = q if d is None else smin(d, q, k)
    P = G.P; d = d + .030 * R * np.sin(P[:, 0] * 7.3 / R + 1) * np.sin(P[:, 1] * 6.7 / R) * np.sin(P[:, 2] * 7.9 / R + 2); return G.mesh(d)
def trees(seed=5):
    r = np.random.default_rng(seed); g1, g2 = leafmat('leafA', '#2F7D3B', '#7CC24A'), leafmat('leafB', '#256B45', '#55AB57'); bark = mat('bark', '#7A5238', .9); T = []
    for i in range(4): v, f = puffs(r, 13, 1.0, .8, .42, .06, .10); T.append(raw(f'round{i}', v, f, (g1, g2)[i % 2]))
    G = Grid((-1, -1, -1.6), (1, 1, 1.6), .05); d = None
    for z, w in ((-1.1, .62), (-.55, .52), (0, .41), (.5, .29), (.95, .17)): q = ell(G.P, (0, 0, z), (w, w, .50)); d = q if d is None else smin(d, q, .22)
    v, f = G.mesh(d); T.append(raw('tall', v, f, g2)); tr = Grid((-.2, -.2, -1.2), (.2, .2, 1.1), .03); v, f = tr.mesh(cap(tr.P, (0, 0, -1.1), (0, 0, 1), .11, .075)); tk = raw('trunk', v, f, bark); c = bpy.data.collections.new('trees'); bpy.context.scene.collection.children.link(c); at = []
    for x in np.arange(-60, 300, 7.0):
        for y in (r.uniform(44, 54), r.uniform(60, 85), -r.uniform(40, 54), -r.uniform(58, 84)): at.append((x + r.uniform(-3, 3), y))
    for y in np.arange(-60, 64, 6.5): at += [(-r.uniform(36, 48), y), (-r.uniform(54, 70), y), (r.uniform(250, 300), y * 1.6)]
    for x, y in at:
        z = float(zat(x, y)); k = r.uniform(3.0, 4.6); tall = r.random() < .16 and not (abs(x) < 26 and y < 62); o = bpy.data.objects.new('t', T[4] if tall else T[r.integers(4)]); o.scale = (k * .62, k * .62, k * 1.15) if tall else (k * r.uniform(.95, 1.15), k * r.uniform(.95, 1.15), k * .95); H = k * (2.05 if tall else 1.55); o.location = (x, y, z + H); o.rotation_euler = (0, 0, r.uniform(0, 6.28)); c.objects.link(o)
        q = bpy.data.objects.new('k', tk); q.scale = (k * .8, k * .8, H * .5); q.location = (x, y, z + H * .45); c.objects.link(q)
def clouds(seed=2):
    r = np.random.default_rng(seed); m = mat('cloud', '#B9BDC8', 1, spec=0); b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (.86, .91, 1, 1); b.inputs['Emission Strength'].default_value = .62; T = []
    for i in range(4):
        G = Grid((-1.9, -.8, -.45), (1.9, .8, 1.0), .055); d = None
        for j in range(11): x = -1.25 + 2.5 * j / 10; R = .20 + .36 * math.exp(-((x - .3 * (i - 1.5) / 1.5) / .75) ** 2) * r.uniform(.8, 1.2); q = ball(G.P, (x, r.uniform(-.2, .2), R * .55 * r.uniform(.6, 1.3)), R); d = q if d is None else smin(d, q, .07)
        d = smax(d, -.02 - G.P[:, 2], .12); v, f = G.mesh(d); T.append(raw(f'cl{i}', v, f, m))
    for a, e, D, k, i in ((97, 17, 330, 52, 0), (74, 27, 360, 46, 1), (118, 29, 340, 40, 2), (50, 14, 380, 58, 3), (140, 13, 350, 50, 1), (12, 17, 420, 62, 0), (-14, 26, 380, 44, 2), (28, 33, 380, 40, 3), (165, 24, 360, 48, 0), (-40, 15, 380, 56, 1), (195, 15, 360, 52, 2), (88, 42, 340, 36, 3), (2, 44, 360, 36, 1)):
        a, e = math.radians(a), math.radians(e); o = bpy.data.objects.new('cloud', T[i]); o.location = (D * math.cos(a) * math.cos(e), D * math.sin(a) * math.cos(e), D * math.sin(e)); o.scale = (k, k * .8, k * .78); o.rotation_euler = (0, 0, a + math.pi / 2); o.visible_shadow = False; bpy.context.scene.collection.objects.link(o)
def flag(x=150, y=-6):
    z = float(zat(x, y)); m = mat('pole', '#FFFFFF', .4); G = Grid((-.1, -.1, 0), (.1, .1, 5), .03); v, f = G.mesh(cap(G.P, (0, 0, .1), (0, 0, 4.6), .05)); o = new('pole', v, f, m); o.location = (x, y, z)
    n = 24; u = np.linspace(0, 1, n); V = np.array([[a * 1.9 * 0, -a * 1.9, h + .10 * math.sin(a * 6) * a] for a in u for h in (4.55 - .5 * a, 3.45 + .45 * a)]); V[:, 0] = np.repeat(.16 * np.sin(u * 7), 2); i = np.arange(n - 1) * 2; me = raw('flag', V, np.stack([i, i + 1, i + 3, i + 2], 1), mat('flagc', '#F0592B', .7)); o = bpy.data.objects.new('flag', me); o.location = (x, y, z); bpy.context.scene.collection.objects.link(o)
def sky(strength=.95, sun=4.2):
    sc = bpy.context.scene; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; N, L = w.node_tree.nodes, w.node_tree.links; bg = N['Background']; bg.inputs[1].default_value = strength; tc = N.new('ShaderNodeTexCoord'); s = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], s.inputs[0]); r = N.new('ShaderNodeValToRGB'); E = r.color_ramp.elements; E[0].position = 0; E[0].color = (*lin('#D6EDFA'), 1); E[1].position = 1; E[1].color = (*lin('#2F7FD6'), 1)
    for p, c in ((.12, '#B4DDF6'), (.45, '#62ACEA')): e = E.new(p); e.color = (*lin(c), 1)
    L.new(s.outputs['Z'], r.inputs[0]); L.new(r.outputs[0], bg.inputs[0]); l = bpy.data.lights.new('sun', 'SUN'); l.energy = sun; l.angle = math.radians(2.5); l.color = (1, .94, .84); o = bpy.data.objects.new('sun', l); o.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)
def theball(r=.0225):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=r); n = 220; i = np.arange(n) + .5; ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** .5) * i; D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1); V = np.array([v.co[:] for v in bm.verts]); U = V / np.linalg.norm(V, axis=1, keepdims=True); a = np.arccos(np.clip((U @ D.T).max(1), -1, 1)); dep = .00075 * np.clip(1 - (a / .105) ** 2, 0, 1)
    for v, u, d in zip(bm.verts, U, dep): v.co = Vector(u * (r - d))
    me = bpy.data.meshes.new('ball'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(mat('ball', '#FDFCF8', .25, coat=.5)); o = bpy.data.objects.new('ball', me); bpy.context.scene.collection.objects.link(o); return o
def tee(B):
    pass
def everything(): grass(); ground(); trees(); clouds(); flag(); sky(); return theball()
