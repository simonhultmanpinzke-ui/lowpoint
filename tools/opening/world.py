"""The course: grass, trees, gallery, sky. Blender coordinates: x to the target, y behind the golfer, z up."""
import bpy, bmesh, numpy as np, math, os, person, hero, mh
from mathutils import Vector, Matrix
O = os.path.dirname(os.path.abspath(__file__)); GZ = -.009
SUN = Vector((.62, .78, .27)).normalized()  # toward the sun: low, behind the golfer and a little down the fairway
def obj(name, V, F, m=None, smooth=False, coll=None):
    me = bpy.data.meshes.new(name); me.from_pydata(V if isinstance(V, list) else V.tolist(), [], F if isinstance(F, list) else F.tolist())
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if m: me.materials.append(m)
    o = bpy.data.objects.new(name, me); (coll or bpy.context.scene.collection).objects.link(o); return o
def ramp_noise(N, L, scale, c0, c1, vec, detail=3):
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; L.new(vec, n.inputs['Vector']); r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .65; r.color_ramp.elements[0].color = (*c0, 1); r.color_ramp.elements[1].color = (*c1, 1); L.new(n.outputs[0], r.inputs[0]); return r.outputs[0]
def grass_mat(blade):
    m = bpy.data.materials.new('blade' if blade else 'turf'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; g = N.new('ShaderNodeNewGeometry'); P = g.outputs['Position']
    col = ramp_noise(N, L, .9, (.050, .115, .018), (.085, .165, .028), P); fine = ramp_noise(N, L, 26, (.72, .74, .6), (1.18, 1.12, 1.0), P, 2)
    def mul(a, c, f=1.0):
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = f; L.new(a, x.inputs['A']); L.new(c, x.inputs['B']); return x.outputs['Result']
    # mown stripes along the line of play
    s = N.new('ShaderNodeSeparateXYZ'); L.new(P, s.inputs[0]); w = N.new('ShaderNodeMath'); w.operation = 'MULTIPLY'; w.inputs[1].default_value = math.pi / 2.3; L.new(s.outputs['Y'], w.inputs[0]); si = N.new('ShaderNodeMath'); si.operation = 'SINE'; L.new(w.outputs[0], si.inputs[0]); st = N.new('ShaderNodeMapRange'); st.inputs['From Min'].default_value = -.12; st.inputs['From Max'].default_value = .12; st.inputs['To Min'].default_value = .78; st.inputs['To Max'].default_value = 1.12; L.new(si.outputs[0], st.inputs['Value']); cb = N.new('ShaderNodeCombineColor'); [L.new(st.outputs[0], cb.inputs[i]) for i in range(3)]
    c = mul(mul(col, fine), cb.outputs[0])
    if blade:
        h = N.new('ShaderNodeMapRange'); h.inputs['From Min'].default_value = GZ; h.inputs['From Max'].default_value = GZ + .02; h.inputs['To Min'].default_value = .42; h.inputs['To Max'].default_value = 1.35; L.new(s.outputs['Z'], h.inputs['Value']); hc = N.new('ShaderNodeCombineColor'); [L.new(h.outputs[0], hc.inputs[i]) for i in range(3)]; c = mul(c, hc.outputs[0])
        t = N.new('ShaderNodeBsdfTranslucent'); y = N.new('ShaderNodeMix'); y.data_type = 'RGBA'; y.blend_type = 'MULTIPLY'; y.inputs['Factor'].default_value = 1; y.inputs['B'].default_value = (1.9, 1.75, .8, 1); L.new(c, y.inputs['A']); L.new(y.outputs['Result'], t.inputs['Color']); x = N.new('ShaderNodeMixShader'); x.inputs[0].default_value = .42; L.new(b.outputs[0], x.inputs[1]); L.new(t.outputs[0], x.inputs[2]); L.new(x.outputs[0], N['Material Output'].inputs['Surface']); b.inputs['Roughness'].default_value = .42; b.inputs['Specular IOR Level'].default_value = .35
    else: b.inputs['Roughness'].default_value = .95; b.inputs['Specular IOR Level'].default_value = .1; n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60; L.new(P, n.inputs['Vector']); u = N.new('ShaderNodeBump'); u.inputs['Strength'].default_value = .7; u.inputs['Distance'].default_value = .02; L.new(n.outputs[0], u.inputs['Height']); L.new(u.outputs[0], b.inputs['Normal'])
    L.new(c, b.inputs['Base Color']); return m
def grass(radius=9, seed=3, per=3400):
    r = np.random.default_rng(seed); bm = grass_mat(True); A = .2; tiles = []
    for k in range(5):
        n = per; x = r.uniform(-A / 2, A / 2, n); y = r.uniform(-A / 2, A / 2, n); h = r.uniform(.011, .021, n) * (1 + .35 * (r.random(n) < .06)); a = r.uniform(0, 6.283, n); w = r.uniform(.0007, .0013, n); ln = h * r.uniform(.1, .75, n); d = np.stack([np.cos(a), np.sin(a)], 1); q = np.stack([-d[:, 1], d[:, 0]], 1); V = np.zeros((n, 5, 3))
        for i, (u, ww) in enumerate(((0, 1), (0, -1), (.55, .85), (.55, -.85), (1, 0))): V[:, i, :2] = np.stack([x, y], 1) + d * (ln * u ** 1.8)[:, None] + q * (w * ww)[:, None]; V[:, i, 2] = h * u * (1 - .15 * u)
        b = (np.arange(n) * 5)[:, None]; F = (b + np.array([0, 1, 3, 2])).tolist() + (b + np.array([2, 3, 4])).tolist(); me = bpy.data.meshes.new(f'tile{k}'); me.from_pydata(V.reshape(-1, 3).tolist(), [], F); me.materials.append(bm); tiles.append(me)
    c = bpy.data.collections.new('grass'); bpy.context.scene.collection.children.link(c); m = int(radius / A)
    for i in range(-m, m + 1):
        for j in range(-m, m + 1):
            x, y = i * A + .8, j * A - .3
            if (i * A) ** 2 + (j * A) ** 2 > radius ** 2: continue
            o = bpy.data.objects.new('g', tiles[r.integers(5)]); o.location = (x, y, GZ); o.rotation_euler = (0, 0, r.integers(4) * math.pi / 2); o.scale = (1.04, 1.04, r.uniform(.85, 1.1)); c.objects.link(o)
def ground():
    n = 140; g = np.linspace(-1, 1, n); s = np.sign(g) * np.abs(g) ** 2.2 * 320; X, Y = np.meshgrid(s, s, indexing='ij'); d = np.hypot(X, Y); Z = GZ + np.clip((d - 11) / 60, 0, 1) ** 1.5 * (1.1 * np.sin(X * .045 + 1) * np.cos(Y * .06) + .6 * np.sin(Y * .11)) - .5 * np.clip((X - 25) / 60, 0, 1); Z += np.clip((Y - 13) / 14, 0, 1) * 1.6
    V = np.stack([X, Y, Z], -1).reshape(-1, 3); i, j = np.mgrid[0:n - 1, 0:n - 1]; a = (i * n + j).ravel(); return obj('ground', V, np.stack([a, a + n, a + n + 1, a + 1], 1), grass_mat(False), True)
def zat(x, y):
    d = math.hypot(x, y); return GZ + min(max((d - 11) / 60, 0), 1) ** 1.5 * (1.1 * math.sin(x * .045 + 1) * math.cos(y * .06) + .6 * math.sin(y * .11)) - .5 * min(max((x - 25) / 60, 0), 1) + min(max((y - 13) / 14, 0), 1) * 1.6
def tree(name, seed, h, conifer=False):
    """limbs that fork from the trunk, with the leaves in clumps along them, so the outline is loose and the sky shows through"""
    r = np.random.default_rng(seed); lm = bpy.data.materials.get('leaf') or leaf(); bark = bpy.data.materials.get('bark') or hero.mat('bark', (.05, .035, .022), .95); limbs, P, nor, S0 = [], [], [], []
    def clump(c, rad, n, flat=.6, size=1.0):
        d = r.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); q = r.random((n, 1)) ** .42 * (1 + .35 * r.normal(size=(n, 1)).clip(-1, 2)); P.append(np.asarray(c) + d * q * rad * np.array([1, 1, flat])); S0.append(np.full(n, size))
    top = np.array([0, 0, h])
    if conifer:
        limbs.append(((0, 0, 0), (0, 0, h * .98), h * .016, h * .002)); z = .10
        while z < .97:
            n = int(r.integers(5, 8)); L = h * (.030 + .19 * (1 - z) ** .85); a0 = r.uniform(0, 6.28)
            for i in range(n):
                a = a0 + i * 6.283 / n + r.normal(0, .3); z1 = z; z = min(z + r.uniform(-.022, .022), .975); l = L * r.uniform(.5, 1.15); m = max(3, int(l / (h * .020))); dr = r.uniform(.18, .42) * (1.1 - z)
                for k in range(m):
                    u = (k + .6) / m; q = l * u; c = (math.cos(a) * q, math.sin(a) * q, z * h - dr * q + .16 * q * u); clump(c, h * (.0095 + .017 * (1 - u) * (1 - z * .6)) + .05, 70, .42, .62)
                limbs.append(((0, 0, z * h), (math.cos(a) * l * .8, math.sin(a) * l * .8, z * h - dr * l * .7), h * .0024, h * .0008)); z = z1
            z += .021 + .010 * r.random()
    else:
        fork = h * r.uniform(.24, .32); limbs.append(((0, 0, 0), (0, 0, fork), h * .026, h * .018)); wide = r.uniform(.30, .37)
        for i in range(9):
            a = i * 2.4 + r.normal(0, .25); up = r.uniform(.15, 1.25) if i else 1.45; l = h * r.uniform(.36, .50) * (1 if up > .6 else .80); d = np.array([math.cos(a) * math.cos(up), math.sin(a) * math.cos(up), math.sin(up)]); s = np.array([0, 0, fork * r.uniform(.82, 1.05)]); e = s + d * l * np.array([wide / .33, wide / .33, 1.18]); limbs.append((s, e, h * .013, h * .004))
            for j in range(7):
                u = r.uniform(.42, 1.02); q = s + (e - s) * u; t = d * .5 + r.normal(size=3) * np.array([.8, .8, .55]); t /= np.linalg.norm(t); ll = h * r.uniform(.07, .15); f = q + t * ll; limbs.append((q, f, h * .0036, h * .0012))
                for k in range(5): clump(q + (f - q) * r.uniform(.35, 1.15) + r.normal(size=3) * h * .018, h * r.uniform(.026, .052), 150, .62)
    P = np.concatenate(P); S0 = np.concatenate(S0)[:, None]; m = len(P); a = r.normal(size=(m, 3)) * np.array([1, 1, .6]); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(a, r.normal(size=(m, 3))); b /= np.linalg.norm(b, axis=1, keepdims=True); s = r.uniform(.075, .15, (m, 1)) * h / 13 * S0
    Q = np.stack([P - a * s, P + b * s * .55, P + a * s, P - b * s * .55], 1).reshape(-1, 3); o = obj(name, Q, (np.arange(m) * 4)[:, None] + np.arange(4), lm); me = o.data
    bm = bmesh.new(); bm.from_mesh(me); q0 = len(bm.faces)
    for s, e, r1, r2 in limbs:
        s, e = Vector(s), Vector(e); d = e - s; bmesh.ops.create_cone(bm, segments=6, radius1=r1, radius2=r2, depth=d.length, matrix=Matrix.Translation((s + e) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    bm.faces.ensure_lookup_table()
    for f in list(bm.faces)[q0:]: f.material_index = 1
    bm.to_mesh(me); bm.free(); me.materials.append(bark); bpy.context.scene.collection.objects.unlink(o); print(name, m, flush=True); return me
def leaf():
    m = bpy.data.materials.new('leaf'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; g = N.new('ShaderNodeNewGeometry'); oi = N.new('ShaderNodeObjectInfo'); c = ramp_noise(N, L, .5, (.018, .045, .010), (.05, .085, .018), g.outputs['Position']); r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (.8, .95, .75, 1); r.color_ramp.elements[1].color = (1.45, 1.05, .7, 1); L.new(oi.outputs['Random'], r.inputs[0]); x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = 1; L.new(c, x.inputs['A']); L.new(r.outputs[0], x.inputs['B']); c = x.outputs['Result']; L.new(c, b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; t = N.new('ShaderNodeBsdfTranslucent'); y = N.new('ShaderNodeMix'); y.data_type = 'RGBA'; y.blend_type = 'MULTIPLY'; y.inputs['Factor'].default_value = 1; y.inputs['B'].default_value = (1.7, 1.5, .55, 1); L.new(c, y.inputs['A']); L.new(y.outputs['Result'], t.inputs['Color']); s = N.new('ShaderNodeMixShader'); s.inputs[0].default_value = .36; L.new(b.outputs[0], s.inputs[1]); L.new(t.outputs[0], s.inputs[2]); L.new(s.outputs[0], N['Material Output'].inputs['Surface']); return m
def trees(seed=5):
    r = np.random.default_rng(seed); T = [tree('oak1', 1, 13), tree('oak2', 2, 15), tree('oak3', 3, 11), tree('pine1', 4, 19, True), tree('pine2', 5, 16, True)]
    c = bpy.data.collections.new('trees'); bpy.context.scene.collection.children.link(c); at = []
    for x in np.arange(-70, 260, 5.5): at.append((x + r.uniform(-2, 2), r.uniform(36, 48))); at.append((x + r.uniform(-2, 2), r.uniform(50, 66))); at.append((x + r.uniform(-2, 2), -r.uniform(38, 60)))
    for y in np.arange(-40, 45, 6.0): at.append((-r.uniform(42, 60), y)); at.append((r.uniform(230, 262), y * 1.4 + r.uniform(-2, 2)))
    for x, y in at:
        a = math.atan2(y, x) - math.atan2(SUN.y, SUN.x)
        if abs(a) < .085 and y > 0: continue  # a gap the sun shines through
        o = bpy.data.objects.new('t', T[r.choice(5, p=[.26, .24, .2, .17, .13])]); k = r.uniform(.8, 1.2); o.scale = (k * r.uniform(.9, 1.15), k * r.uniform(.9, 1.15), k); o.rotation_euler = (0, 0, r.uniform(0, 6.28)); o.location = (x, y, zat(x, y) - .2); o.visible_shadow = False; c.objects.link(o)
def bushes(seed=11):
    r = np.random.default_rng(seed); me = tree('bush', 21, 6); lo = min(v.co.z for v in me.vertices if v.co.z > 1.2); c = bpy.data.collections['trees']
    for x in np.arange(-70, 230, 3.1):
        for y0 in (34,):
            y = y0 + r.uniform(-2, 2) * 1.0; o = bpy.data.objects.new('b', me); k = r.uniform(.8, 1.3); o.scale = (k * 1.5, k * 1.2, k * .95); o.rotation_euler = (0, 0, r.uniform(0, 6)); o.location = (x + r.uniform(-1, 1), y, zat(x, y) - 1.9 * k); o.visible_shadow = False; c.objects.link(o)
def gallery(seed=8):
    r = np.random.default_rng(seed); M = [('macrodetails/caucasian-male-young', 1), ('macrodetails/universal-male-young-averagemuscle-averageweight', 1)]; W = [('macrodetails/caucasian-female-young', 1), ('macrodetails/universal-female-young-averagemuscle-averageweight', 1)]
    kinds = [('male_casualsuit04', 'shoes01', 'short01', 'young_african_male', M), ('male_casualsuit05', 'shoes02', 'short03', 'middleage_caucasian_male', M), ('male_casualsuit06', 'shoes02', 'short04', 'young_asian_male', M), ('male_casualsuit03', 'shoes03', 'short02', 'old_caucasian_male', M), ('male_casualsuit01', 'shoes01', 'short01', 'middleage_african_male', M), ('female_casualsuit01', 'shoes04', 'ponytail01', 'young_caucasian_female', W), ('female_casualsuit02', 'shoes01', 'bob01', 'middleage_asian_female', W), ('male_casualsuit02', 'shoes04', 'short02', 'young_caucasian_male', M)]
    R = {n: hero.REST[i] / hero.SC for i, n in enumerate(hero.BN)}; cols = []
    base = bpy.context.scene.collection
    for i, (of, sh, ha, sk, tg) in enumerate(kinds):
        before = set(bpy.data.objects); V, obs = person.build(of, sh, ha, sk, 'brown', targets=tg); c = bpy.data.collections.new(f'fan{i}'); lo = min(v.co.z for v in obs['shoes'].data.vertices); clap = i % 3 == 1
        for o in obs.values():
            me = o.data; co = np.array([v.co[:] for v in me.vertices]); gi = {g.index: g.name for g in o.vertex_groups}
            for side, sg in (('Left', 1), ('Right', -1)):
                w = np.zeros(len(co)); f = np.zeros(len(co))
                for v in me.vertices:
                    for g in v.groups:
                        nm = gi[g.group]
                        if nm.startswith(side) and ('Arm' in nm or 'Hand' in nm): w[v.index] += g.weight
                        if nm.startswith(side) and ('ForeArm' in nm or 'Hand' in nm): f[v.index] += g.weight
                a = R[side + 'Arm']; e = R[side + 'ForeArm']; S = np.array([a[0], -a[2], a[1]]); E = np.array([e[0], -e[2], e[1]])
                d = co - E; q = f * (1.75 if clap else .25); co = E + np.stack([d[:, 0] - (np.abs(d[:, 0]) * .55 * sg * np.minimum(f, 1) if clap else 0), d[:, 1] * np.cos(q) + d[:, 2] * np.sin(q), -d[:, 1] * np.sin(q) + d[:, 2] * np.cos(q)], 1)
                th = w * sg * .72; d = co - S; co = S + np.stack([d[:, 0] * np.cos(th) + d[:, 2] * np.sin(th), d[:, 1], -d[:, 0] * np.sin(th) + d[:, 2] * np.cos(th)], 1)
            if o is obs['outfit']:
                m = me.materials[0]; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; src = b.inputs['Base Color'].links[0].from_socket; oi = N.new('ShaderNodeObjectInfo'); hs = N.new('ShaderNodeHueSaturation'); L.new(oi.outputs['Random'], hs.inputs['Hue']); wn = N.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '1D'; L.new(oi.outputs['Random'], wn.inputs['W']); sc_ = N.new('ShaderNodeSeparateColor'); L.new(wn.outputs['Color'], sc_.inputs[0]); mr = N.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0; mr.inputs['To Max'].default_value = .32; L.new(sc_.outputs[0], mr.inputs['Value']); L.new(mr.outputs[0], hs.inputs['Saturation']); m2 = N.new('ShaderNodeMapRange'); m2.inputs['To Min'].default_value = .5; m2.inputs['To Max'].default_value = 2.6; L.new(sc_.outputs[1], m2.inputs['Value']); L.new(m2.outputs[0], hs.inputs['Value']); L.new(src, hs.inputs['Color']); L.new(hs.outputs[0], b.inputs['Base Color'])
            co[:, 2] -= lo; me.vertices.foreach_set('co', co.ravel()); me.update()
            for cc in list(o.users_collection): cc.objects.unlink(o)
            c.objects.link(o)
        cols.append(c)
    for row in range(5):
        for x in np.arange(-17, 27, .62):
            if r.random() < .10: continue
            X = x + r.uniform(-.16, .16) + row * .3; Y = 14.2 + row * .95 + r.uniform(-.2, .2); e = bpy.data.objects.new('fan', None); e.instance_type = 'COLLECTION'; e.instance_collection = cols[r.integers(len(cols))]; k = r.uniform(.93, 1.05); e.scale = (k * r.choice([-1, 1]), k, k); e.location = (X, Y, zat(X, Y)); e.rotation_euler = (0, 0, math.atan2(-X, 14) * -.7 * -1 + r.uniform(-.3, .3)); base.objects.link(e)
    # the rope
    wm = hero.mat('stake', (.75, .75, .72), .6); rope = hero.mat('rope', (.7, .68, .6), .9)
    for x in np.arange(-19, 30, 3.2):
        bm = bmesh.new(); bmesh.ops.create_cone(bm, segments=8, radius1=.018, radius2=.018, depth=.95, matrix=Matrix.Translation((x, 13.1, zat(x, 13.1) + .47))); me = bpy.data.meshes.new('stk'); bm.to_mesh(me); bm.free(); me.materials.append(wm); base.objects.link(bpy.data.objects.new('stk', me))
        cu = bpy.data.curves.new('rp', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .009; sp = cu.splines.new('POLY'); sp.points.add(12)
        for i in range(13): u = i / 12; xx = x + 3.2 * u; sp.points[i].co = (xx, 13.1, zat(xx, 13.1) + .9 - .14 * 4 * u * (1 - u), 1)
        cu.materials.append(rope); base.objects.link(bpy.data.objects.new('rp', cu))
def sky(strength=1.0, sun=5.0):
    sc = bpy.context.scene; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; N, L = w.node_tree.nodes, w.node_tree.links; bg = N['Background']; bg.inputs[1].default_value = strength
    tc = N.new('ShaderNodeTexCoord'); s = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], s.inputs[0]); r = N.new('ShaderNodeValToRGB'); E = r.color_ramp.elements; E[0].position = 0; E[0].color = (1.0, .66, .38, 1); E[1].position = 1; E[1].color = (.075, .16, .36, 1)
    for p, c in ((.07, (.98, .72, .50)), (.18, (.62, .62, .66)), (.38, (.24, .37, .60))): e = E.new(p); e.color = (*c, 1)
    L.new(s.outputs['Z'], r.inputs[0])
    # the glow round the sun
    d = N.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; L.new(tc.outputs['Generated'], d.inputs[0]); d.inputs[1].default_value = SUN; p = N.new('ShaderNodeMath'); p.operation = 'POWER'; p.use_clamp = True; mx = N.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'; mx.inputs[1].default_value = 0; L.new(d.outputs['Value'], mx.inputs[0]); L.new(mx.outputs[0], p.inputs[0]); p.inputs[1].default_value = 9; g = N.new('ShaderNodeMix'); g.data_type = 'RGBA'; g.blend_type = 'ADD'; L.new(p.outputs[0], g.inputs['Factor']); L.new(r.outputs[0], g.inputs['A']); g.inputs['B'].default_value = (1.7, .95, .42, 1)
    # thin streaks of cloud
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.2, 1.2, 9); L.new(tc.outputs['Generated'], mp.inputs[0]); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.9; n.inputs['Detail'].default_value = 7; L.new(mp.outputs[0], n.inputs['Vector']); mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .5; mr.inputs['From Max'].default_value = .78; mr.inputs['To Max'].default_value = .55; L.new(n.outputs[0], mr.inputs['Value']); c = N.new('ShaderNodeMix'); c.data_type = 'RGBA'; L.new(mr.outputs[0], c.inputs['Factor']); L.new(g.outputs['Result'], c.inputs['A']); c.inputs['B'].default_value = (1.5, .98, .72, 1); L.new(c.outputs['Result'], bg.inputs[0])
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = sun; l.angle = math.radians(1.2); l.color = (1, .73, .46); o = bpy.data.objects.new('sun', l); o.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)
def ball():
    r = .02135; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=r); n = 336; i = np.arange(n) + .5; ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** .5) * i; D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1); V = np.array([v.co[:] for v in bm.verts]); U = V / np.linalg.norm(V, axis=1, keepdims=True); a = np.arccos(np.clip((U @ D.T).max(1), -1, 1)); w = .088; dep = np.clip(1 - (a / w) ** 2, 0, 1) * .00032
    for v, u, d in zip(bm.verts, U, dep): v.co = Vector(u * (r - d))
    me = bpy.data.meshes.new('ball'); bm.to_mesh(me); bm.free(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); m = hero.mat('ball', (.86, .86, .84), .22, Subsurface_Weight=.12, Coat_Weight=.4); m.node_tree.nodes['Principled BSDF'].inputs['Subsurface Scale'].default_value = .004; me.materials.append(m); o = bpy.data.objects.new('ball', me); bpy.context.scene.collection.objects.link(o); return o
