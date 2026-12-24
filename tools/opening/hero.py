"""The opening's golfer: MakeHuman body (CC0) dressed for golf, moved by swing.json. Blender coordinates: x to the target, -y toward the ball, z up."""
import bpy, bmesh, numpy as np, os, json, mh, person
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree
O = os.path.dirname(os.path.abspath(__file__)); S = json.load(open(O + '/swing.json')); FPS = S['fps']; BN = S['bones']; NB = len(BN)
REST = np.array(S['rest']); SC = S['scale']; Q = np.array([f['q'] for f in S['F']]); P = np.array([f['p'] for f in S['F']]); CM = np.array([f['club'] for f in S['F']]).reshape(-1, 4, 4).transpose(0, 2, 1)
if np.linalg.det(CM[0][:3, :3]) < 0: CM[:, :3, 0] *= -1; MIR = -1
else: MIR = 1
for k in range(1, len(Q)):
    s = np.sign((Q[k] * Q[k - 1]).sum(1)); s[s == 0] = 1; Q[k] *= s[:, None]
T3B = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
key = S['P']
def lerpf(A, t): x = np.clip(t * FPS, 0, len(A) - 1.001); k = int(x); u = x - k; return A[k] * (1 - u) + A[k + 1] * u
def bones(t):
    q = lerpf(Q, t); q = q / np.linalg.norm(q, axis=1, keepdims=True); return q, lerpf(P, t)
def rotm(q):
    x, y, z, w = q.T; return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)
def qmul(a, b):
    ax, ay, az, aw = a.T; bx, by, bz, bw = b.T
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)
def skin(V, W, t, mixq=0.6):
    """V rest (metres, three coordinates, already scaled), W n x bones"""
    q, p = bones(t); R = rotm(q); tr = p - np.einsum('bij,bj->bi', R, REST)
    A = np.einsum('nb,bij->nij', W, R); lin = np.einsum('nij,nj->ni', A, V) + W @ tr
    # dual quaternions keep the volume of a twisted joint
    d = 0.5 * qmul(np.concatenate([tr, np.zeros((NB, 1))], 1), q); main = q[W.argmax(1)]; sg = np.sign(main @ q.T); sg[sg == 0] = 1; Ws = W * sg
    qr = Ws @ q; qd = Ws @ d; n = np.linalg.norm(qr, axis=1, keepdims=True); qr /= n; qd /= n
    cj = qr * np.array([-1, -1, -1, 1]); tt = 2 * qmul(qd, cj)[:, :3]; v = qr[:, :3]; w = qr[:, 3:]; dq = V + 2 * np.cross(v, np.cross(v, V) + w * V) + tt
    return lin * (1 - mixq) + dq * mixq
def mat(name, col, rough=.5, metal=0, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    for a, v in k.items(): b.inputs[a.replace('_', ' ')].default_value = v
    return m
def lin(h): c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]; return tuple(((x + .055) / 1.055) ** 2.4 if x > .04 else x / 12.92 for x in c)
def bump(m, scale, strength, dist=.001, kind='ShaderNodeTexNoise'):
    N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; t = N.new(kind); t.inputs['Scale'].default_value = scale; c = N.new('ShaderNodeTexCoord'); L.new(c.outputs['Generated' if 0 else 'UV'], t.inputs['Vector']); u = N.new('ShaderNodeBump'); u.inputs['Strength'].default_value = strength; u.inputs['Distance'].default_value = dist; L.new(t.outputs[0], u.inputs['Height'])
    if b.inputs['Normal'].is_linked: L.new(b.inputs['Normal'].links[0].from_socket, u.inputs['Normal'])
    L.new(u.outputs['Normal'], b.inputs['Normal'])
TARGETS = [('macrodetails/caucasian-male-young', 1), ('macrodetails/universal-male-young-averagemuscle-averageweight', .4), ('macrodetails/universal-male-young-maxmuscle-averageweight', .6)]
MIX = {'outfit': float(os.environ.get('MIXO', .6))}
class Hero:
    def __init__(s, skin_tex='young_caucasian_male2', shoes='shoes01', hair='short02', cap=True):
        V, obs = person.build('male_casualsuit01', shoes, hair, skin_tex, 'brown', targets=TARGETS); s.obs = obs; b2 = lambda v: np.array([v[0], v[2], -v[1]])
        R = {n: REST[i] / SC for i, n in enumerate(BN)}  # three coordinates, metres at rest
        # the shirt: short sleeves; the outfit's own shoes go
        ob = obs['outfit']; bm = bmesh.new(); bm.from_mesh(ob.data); uv = bm.loops.layers.uv.active; dead = []
        def cen(f): c = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops); return c.x, 1 - c.y
        for f in bm.faces:
            x, y = cen(f)
            if (x < .315 and y < .315) or (x > .72 and y < .195): dead.append(f)
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        hems = []
        for side, sg in (('Left', 1), ('Right', -1)):
            a, e = R[side + 'Arm'], R[side + 'ForeArm']; d = (e - a); c = a + d * .60; cb = Vector((c[0], -c[2], c[1])); db = Vector((d[0], -d[2], d[1])).normalized(); db = (db + Vector((0, 0, -.12))).normalized()
            fs = [f for f in bm.faces if (lambda q: q[0] > .72 and (q[1] < .49 or q[1] > .715))(cen(f)) and f.calc_center_median().x * sg > 0]
            geom = list({v for f in fs for v in f.verts}) + list({e_ for f in fs for e_ in f.edges}) + fs
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=cb, plane_no=db, clear_outer=True, dist=1e-5); hems.append((np.array(a), np.array(e)))
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(ob.data); bm.free()
        # the sleeves stand a little off the arm toward the hem
        co = np.array([v.co[:] for v in ob.data.vertices]); t3 = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
        uvx = np.zeros(len(co)); uvy = np.zeros(len(co)); ul = ob.data.uv_layers[0].data
        for l in ob.data.loops: uvx[l.vertex_index] = ul[l.index].uv.x; uvy[l.vertex_index] = 1 - ul[l.index].uv.y
        slv = (uvx > .72) & ((uvy < .49) | (uvy > .715))
        for a, e in hems:
            d = e - a; L = np.linalg.norm(d); d = d / L; r = t3 - a; h = r @ d; rad = r - np.outer(h, d); n = np.linalg.norm(rad, axis=1); near = slv & (np.sign(t3[:, 0]) == np.sign(a[0])); g = np.clip(h / L / .6, 0, 1) ** 1.6 * .013 * near; t3 += rad / np.maximum(n, 1e-6)[:, None] * g[:, None]
        for v, c in zip(ob.data.vertices, t3): v.co = (c[0], -c[2], c[1])
        # body: rebuilt with the arms below the sleeves
        _, UV, F, FT, G = person._base; names, W = mh.weights(len(V)); nm = [n.replace('mixamorig:', '') for n in names]; mw = np.array(nm)[W.argmax(1)]; Vm = V * .1
        show = np.zeros(len(V), bool)
        for side in ('Left', 'Right'):
            a, e = R[side + 'Arm'], R[side + 'ForeArm']; d = e - a; u = ((Vm - a) @ d) / (d @ d); arm = np.array([m.startswith(side) and ('Arm' in m or 'Hand' in m) for m in mw]); show |= arm & (u > .46)
        meta, A = mh.pack('outfit_male_casualsuit01'); hide = set(int(i) for i in A.get('deleteVerts', [])); meta2, A2 = mh.pack('shoes_' + shoes); hide |= set(int(i) for i in A2.get('deleteVerts', []))
        keep = [i for i, g in enumerate(G) if g == 'body' and not (all(v in hide for v in F[i]) and not any(show[v] for v in F[i]))]
        # skin under the shirt: all of the upper chest is there (nothing to look through at the collar), sunk a little so it never comes through the cloth
        zc = R['Spine2'][1]; tor = np.array([not ('Arm' in m or 'Hand' in m or 'Leg' in m or 'Foot' in m or 'Head' in m) for m in mw]); kept = set(keep); keep += [i for i, g in enumerate(G) if g == 'body' and i not in kept and all(tor[v] and Vm[v][1] > zc for v in F[i])]
        ofm = obs['outfit'].data; obv = BVHTree.FromPolygons([v.co[:] for v in ofm.vertices], [p.vertices[:] for p in ofm.polygons]); bn = np.zeros((len(Vm), 3))
        for i in keep:
            q = Vm[F[i]]; bn[F[i]] += np.cross(q[2] - q[0], q[-1] - q[1])
        bn /= np.maximum(np.linalg.norm(bn, axis=1, keepdims=True), 1e-12); sink = np.zeros(len(Vm)); nb = {}
        for i in keep:
            for a_, b_ in zip(F[i], F[i][1:] + F[i][:1]) if isinstance(F[i], list) else zip(list(F[i]), list(F[i][1:]) + [F[i][0]]): nb.setdefault(int(a_), set()).add(int(b_)); nb.setdefault(int(b_), set()).add(int(a_))
        for v in nb:
            if not (tor[v] or ('Arm' in mw[v] and 'Fore' not in mw[v])): continue
            c_, n_ = Vm[v], bn[v]; o_ = Vector((c_[0], -c_[2], c_[1])); d_ = Vector((n_[0], -n_[2], n_[1])); hit = obv.ray_cast(o_ - d_ * .012, d_, .06); sink[v] = 1.0 if hit[0] is not None else 0.0
        for _ in range(2): sink = np.array([min(sink[v], np.mean([sink[w_] for w_ in nb[v]])) if v in nb else 0 for v in range(len(Vm))])
        Vm = Vm.copy(); Vm -= bn * (sink * np.where(tor, .016, .006))[:, None]
        old = obs['body']; mt = old.data.materials[0]; bpy.data.objects.remove(old); body = person.mesh('body', Vm, [F[i] for i in keep], UV, [FT[i] for i in keep]); person.group(body, names, W); body.data.materials.append(mt); obs['body'] = body
        # glove on the lead hand
        glove = mat('glove', (.86, .86, .85), .55); bump(glove, 420, .25, .0006); body.data.materials.append(glove); hw = R['LeftHand']; fd = R['LeftHand'] - R['LeftForeArm']; fd = fd / np.linalg.norm(fd)
        lh = np.array([m.startswith('LeftHand') or m.startswith('LeftForeArm') for m in mw]); beyond = ((Vm - hw) @ fd) > -.012
        idx = np.zeros(len(body.data.polygons), int)
        for pi, p in enumerate(body.data.polygons):
            if all(lh[v] and beyond[v] for v in p.vertices): idx[pi] = 1
        body.data.polygons.foreach_set('material_index', idx); nor = np.zeros(len(body.data.vertices) * 3); body.data.vertices.foreach_get('normal', nor); nor = nor.reshape(-1, 3)
        gv = np.unique([v for pi, p in enumerate(body.data.polygons) if idx[pi] for v in p.vertices])
        for v in gv: body.data.vertices[int(v)].co += Vector(nor[v]) * .0012
        # skin: pores and a little shine
        N, L = mt.node_tree.nodes, mt.node_tree.links; b = N['Principled BSDF']; b.inputs['Roughness'].default_value = .48; b.inputs['Subsurface Weight'].default_value = .07; b.inputs['Specular IOR Level'].default_value = .45; bump(mt, 900, .12, .0004)
        # cloth
        m = ob.data.materials[0]; N, L = m.node_tree.nodes, m.node_tree.links
        for n in N:
            if n.type == 'TEX_IMAGE' and 'normal' not in n.image.name: n.image = bpy.data.images.load(O + '/tx/outfit.png')
            if n.type == 'NORMAL_MAP': n.inputs['Strength'].default_value = 1.5
        b = N['Principled BSDF']; b.inputs['Roughness'].default_value = .82; b.inputs['Sheen Weight'].default_value = .25; b.inputs['Sheen Roughness'].default_value = .4; bump(m, 1100, .10, .0003, 'ShaderNodeTexVoronoi')
        so = ob.modifiers.new('thick', 'SOLIDIFY'); so.thickness = .0016; so.offset = -1; so.use_rim = True
        bm = bmesh.new(); bm.from_mesh(obs['shoes'].data); lo = min(v.co.z for v in bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > lo + .125], context='VERTS'); bm.to_mesh(obs['shoes'].data); bm.free()
        sh = obs['shoes'].data.materials[0]; next(n for n in sh.node_tree.nodes if n.type == 'TEX_IMAGE').image = bpy.data.images.load(O + '/tx/shoes.png'); sh.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .42
        if cap: s.cap(R, body, obs, Vm)
        s.parts = []
        for k, o in obs.items(): s.register(o)
        s.club()
    def cap(s, R, body, obs, Vm):
        """A six-panel cap round the skull: every direction from the middle of the head out to the skin, and a little more."""
        hd = np.array([v.co[:] for v in body.data.vertices]); bv = BVHTree.FromPolygons([v.co[:] for v in body.data.vertices], [p.vertices[:] for p in body.data.polygons])
        top = hd[:, 2].max(); H = hd[(hd[:, 2] > top - .16) & (abs(hd[:, 0]) < .09)]; yf = H[:, 1].min(); ybk = H[:, 1].max(); C = Vector((0, (yf * .47 + ybk * .53), top - .105)); s.capC = C; NU, NV = 96, 26; pts = np.zeros((NV, NU, 3))
        edge = lambda a: .034 - .030 * (0.5 - 0.5 * np.cos(a))  # height of the rim over C, front (a = 0) to back
        for j in range(NU):
            a = 2 * np.pi * j / NU; dx, dy = np.sin(a), -np.cos(a)
            e = np.arctan2(edge(a), .1)
            for i in range(NV):
                el = e + (np.pi / 2 - e) * (i / (NV - 1)); d = Vector((dx * np.cos(el), dy * np.cos(el), np.sin(el))); h, n, _, r = bv.ray_cast(C + d * .4, -d); r = (h - C).length if h else .1
                pts[i, j] = [r, el, a]
        from scipy import ndimage as nd
        r = pts[..., 0]; r = nd.gaussian_filter(np.pad(r, ((4, 4), (0, 0)), 'edge'), (3, 5), mode=['nearest', 'wrap'])[4:-4]; up = np.clip((pts[..., 1] - .3) / 1.0, 0, 1)
        r = r + .0070 + .006 * np.sin(np.pi * up) ** 1.2 * (0.45 + .55 * np.cos(pts[..., 2])) - .004 * up ** 2; seam = np.minimum(np.abs(((pts[..., 2] / (np.pi / 3)) % 1) - .5) * 2, 1); r -= .0014 * (seam > .965) * np.linspace(1, .6, NV)[:, None]
        X = C[0] + r * np.cos(pts[..., 1]) * np.sin(pts[..., 2]); Y = C[1] - r * np.cos(pts[..., 1]) * np.cos(pts[..., 2]); Z = C[2] + r * np.sin(pts[..., 1]); V = np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(); F = [[i * NU + j, i * NU + (j + 1) % NU, (i + 1) * NU + (j + 1) % NU, (i + 1) * NU + j] for i in range(NV - 1) for j in range(NU)]
        cm = mat('cap', (.022, .027, .042), .8, Sheen_Weight=.3); s.capm = cm; N, L = cm.node_tree.nodes, cm.node_tree.links; tc = N.new('ShaderNodeTexCoord'); w = N.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 260; w.bands_direction = 'DIAGONAL'; L.new(tc.outputs['Object'], w.inputs['Vector']); bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = .12; bu.inputs['Distance'].default_value = .0004; L.new(w.outputs[0], bu.inputs['Height']); L.new(bu.outputs['Normal'], N['Principled BSDF'].inputs['Normal'])
        def add(name, V, F, m, th=0, sub=0):
            me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(m); g = o.vertex_groups.new(name='Head'); g.add(list(range(len(V))), 1, 'REPLACE')
            if th: q = o.modifiers.new('t', 'SOLIDIFY'); q.thickness = th; q.offset = 1 if name == 'brim' else -1
            if sub: q = o.modifiers.new('s', 'SUBSURF'); q.levels = q.render_levels = sub
            obs[name] = o; return o
        add('capd', V, F, cm, .002)
        # the peak: from the rim forward, curved down at its sides
        A = np.linspace(-1.12, 1.12, 41); BV = []; K = 10; r0 = r[0]; ang = pts[0, :, 2]
        for k in range(K + 1):
            for a in A:
                rr = np.interp(a % (2 * np.pi), np.append(ang, 2 * np.pi), np.append(r0, r0[0])); el = np.arctan2(edge(a), .1); u = k / K; ln = .066 * max(0, np.cos(a / 1.12 * np.pi / 2)) ** .55; rh = rr * np.cos(el) - .001; x = np.sin(a) * rh; y = -np.cos(a) * rh - ln * u; z = np.sin(el) * rr + .002 - .012 * u - .17 * u * ln / .066 * (x * x) / .09 * 1.0 - .02 * u * u
                BV.append([C[0] + x * (1 + .10 * u), C[1] + y, C[2] + z])
        n = len(A); add('brim', BV, [[k * n + j, (k + 1) * n + j, (k + 1) * n + j + 1, k * n + j + 1] for k in range(K) for j in range(n - 1)], cm, .0028)
        b = bpy.data.meshes.new('btn'); bb = bmesh.new(); bmesh.ops.create_uvsphere(bb, u_segments=16, v_segments=8, radius=.0075); bb.to_mesh(b); bb.free(); tp = max(V, key=lambda v: v[2]); add('button', [(v.co.x + C[0], v.co.y + C[1], v.co.z * .45 + tp[2]) for v in b.vertices], [p.vertices[:] for p in b.polygons], cm)
        # an orange mark on the front panel: a ring with a dot under it, laid on the crown
        om = mat('logo', lin('FF5A2E'), .6); rf = lambda a, el: C + Vector((np.sin(a) * np.cos(el), -np.cos(a) * np.cos(el), np.sin(el))) * (float(nd.map_coordinates(r, [[np.interp(el, pts[:, 0, 1], np.arange(NV))], [(a % (2 * np.pi)) / (2 * np.pi) * NU]], order=1, mode='nearest')[0]) + .0008)
        LV, LF = [], []; n = 36
        for ring, (cx, cy, ri, ro) in enumerate(((0, .82, .125, .185), (0, .56, 0, .05))):
            b0 = len(LV)
            for j in range(n):
                q = 2 * np.pi * j / n
                for rr in (ri, ro): LV.append(tuple(rf(cx + np.sin(q) * rr * 1.25, cy + np.cos(q) * rr)))
            LF += [[b0 + 2 * j, b0 + 2 * j + 1, b0 + 2 * ((j + 1) % n) + 1, b0 + 2 * ((j + 1) % n)] for j in range(n)]
        add('logo', LV, LF, om)
        # hair only below the rim
        ho = obs.get('hair')
        if ho:
            bm = bmesh.new(); bm.from_mesh(ho.data); dead = []
            for f in bm.faces:
                c = f.calc_center_median(); a = np.arctan2(c.x - C[0], -(c.y - C[1])); h = c.z - C[2]
                if h > edge(a) + .022 or (abs(a) < 1.0 and h > -.01): dead.append(f)
            bmesh.ops.delete(bm, geom=dead, context='FACES')
            for v in bm.verts:  # what is left near the rim is tucked in under the cap
                d = v.co - C; a = np.arctan2(d.x, -d.y);
                if d.z > edge(a) - .006:
                    el = np.arctan2(d.z, np.hypot(d.x, d.y)); rc = float(nd.map_coordinates(r, [[np.interp(el, pts[:, 0, 1], np.arange(NV))], [(a % (2 * np.pi)) / (2 * np.pi) * NU]], order=1, mode='nearest')[0]) - .0045
                    if d.length > rc: v.co = C + d * (rc / d.length)
            bm.to_mesh(ho.data); bm.free()
    def register(s, o):
        me = o.data; n = len(me.vertices); co = np.zeros(n * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); V = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) * SC; W = np.zeros((n, NB)); gi = {g.index: BN.index(g.name) for g in o.vertex_groups if g.name in BN}
        for v in me.vertices:
            for g in v.groups:
                if g.group in gi: W[v.index, gi[g.group]] += g.weight
        W[W.sum(1) == 0, BN.index('Hips')] = 1; W /= W.sum(1, keepdims=True); me.vertices.foreach_set('co', (V @ T3B.T).ravel())
        o.shape_key_add(name='rest'); ks = [o.shape_key_add(name=k) for k in 'ABC']; o.data.shape_keys.use_relative = True
        for i, k in enumerate(ks):
            for f, v in ((.75, i == 0), (1, i == 1), (1.25, i == 2)): k.value = float(v); k.keyframe_insert('value', frame=f)
        lintan(o.data.shape_keys)
        smooth = {'body': .3, 'outfit': .5}.get(o.name.split('.')[0])
        if o.name.startswith(('body', 'outfit')):
            c = o.modifiers.new('cs', 'CORRECTIVE_SMOOTH'); c.rest_source = 'ORCO'; c.iterations = 12 if o.name.startswith('outfit') else 5; c.factor = .5; c.smooth_type = 'LENGTH_WEIGHTED'
            su = o.modifiers.new('sub', 'SUBSURF'); su.levels = su.render_levels = 1
            order = ['cs', 'sub', 'thick']
            for i, nme in enumerate(order):
                j = o.modifiers.find(nme)
                if j >= 0: o.modifiers.move(j, min(i, len(o.modifiers) - 1))
        s.parts.append((o, V, W, ks))
    def club(s):
        s.clubo = bpy.data.objects.new('club', None); bpy.context.collection.objects.link(s.clubo); s.clubo.rotation_mode = 'QUATERNION'
        for i, p in enumerate(S['club']['parts']):
            V = np.array(p['pos']).reshape(-1, 3) * np.array([MIR, 1, 1]); F = np.array(p['idx'] if p['idx'] else range(len(V))).reshape(-1, 3); u, inv = np.unique(np.round(V, 6), axis=0, return_inverse=True); F = inv.reshape(-1)[F]; F = [f.tolist()[::MIR] for f in F if len(set(f.tolist())) == 3]
            me = bpy.data.meshes.new(f'club{i}'); me.from_pydata((u @ T3B.T).tolist(), [], F); me.validate(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=.6); o = bpy.data.objects.new(f'club{i}', me); bpy.context.collection.objects.link(o); o.parent = s.clubo; me.materials.append(mat(f'cl{i}', tuple(c * (.32 if p['metal'] > .5 else 1) for c in lin(p['color'])), max(.40 if p['metal'] > .5 else .3, p['rough']), p['metal']))
        s.ball = None
    def clubm(s, t): return Matrix(T3B.tolist()).to_4x4() @ Matrix(lerpm(t)) @ Matrix(T3B.T.tolist()).to_4x4()
    def pose(s, t, shutter):
        """the golfer at swing time t, with the shutter open for `shutter` seconds of the swing round it"""
        ts = [t - shutter / 2, t, t + shutter / 2]
        for o, V, W, ks in s.parts:
            for tt, k in zip(ts, ks): k.data.foreach_set('co', (skin(V, W, tt, MIX.get(o.name.split('.')[0], .6)) @ T3B.T).astype(np.float32).ravel())
            o.data.update()
        o = s.clubo; o.animation_data_clear()
        prev = None
        for i in range(9):
            u = i / 8; M = s.clubm(ts[0] + (ts[2] - ts[0]) * u); l, q, _ = M.decompose()
            if prev is not None and prev.dot(q) < 0: q.negate()
            prev = q.copy(); o.location = l; o.rotation_quaternion = q; o.keyframe_insert('location', frame=.75 + .5 * u); o.keyframe_insert('rotation_quaternion', frame=.75 + .5 * u)
        lintan(o)
def lerpm(t):
    x = np.clip(t * FPS, 0, len(CM) - 1.001); k = int(x); u = x - k; A, B = Matrix(CM[k].tolist()), Matrix(CM[k + 1].tolist()); la, qa, _ = A.decompose(); lb, qb, _ = B.decompose(); return (Matrix.Translation(la.lerp(lb, u)) @ qa.slerp(qb, u).to_matrix().to_4x4())
def lintan(idb):
    ad = idb.animation_data; act = ad.action
    try: cs = act.fcurves
    except AttributeError: cs = [c for l in act.layers for st in l.strips for b in st.channelbags for c in b.fcurves]
    for c in cs:
        for k in c.keyframe_points: k.interpolation = 'LINEAR'
