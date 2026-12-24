import bpy, numpy as np, os, mh
TX = os.path.join(mh.AR, 'textures')
B2 = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)  # Y up, facing +Z -> Z up, facing -Y
_base = None
def shape(targets):
    global _base
    if _base is None: _base = mh.base()
    V = _base[0].copy()
    for t, w in targets: mh.target(V, t, w)
    return V
def mesh(name, P, F, uv=None, FT=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(B2(P).tolist(), [], F)
    if uv is not None:
        L = me.uv_layers.new(name='UVMap'); L.data.foreach_set('uv', np.concatenate([np.asarray(uv)[t] for t in FT]).ravel())
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); return ob
def img(f, data=False):
    im = bpy.data.images.load(os.path.join(TX, f), check_existing=True)
    if data: im.colorspace_settings.name = 'Non-Color'
    return im
def group(ob, names, M):
    for j, n in enumerate(names):
        i = np.nonzero(M[:, j] > 0.001)[0]
        if len(i) == 0: continue
        g = ob.vertex_groups.new(name=n.replace('mixamorig:', ''))
        for k in i: g.add([int(k)], float(M[k, j]), 'REPLACE')
def simple(name, tex=None, nor=None, rough=0.6, alpha=False, tint=None, sss=0, bump=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    if tex:
        t = N.new('ShaderNodeTexImage'); t.image = img(tex); out = t.outputs['Color']
        if tint:
            x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = 1; L.new(out, x.inputs['A']); x.inputs['B'].default_value = tint; out = x.outputs['Result']
        L.new(out, b.inputs['Base Color'])
        if alpha: L.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if nor:
        t = N.new('ShaderNodeTexImage'); t.image = img(nor, True); n = N.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value = bump; L.new(t.outputs['Color'], n.inputs['Color']); L.new(n.outputs['Normal'], b.inputs['Normal'])
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (1, 0.35, 0.2); b.inputs['Subsurface Scale'].default_value = 0.008
    return m
def build(outfit='male_casualsuit04', shoes='shoes01', hair='short02', skin='young_caucasian_male', eyes='darkbrown', brow='eyebrow001', targets=None, at=0.0):
    V = shape(targets or [('macrodetails/caucasian-male-young', 1), ('macrodetails/universal-male-young-averagemuscle-averageweight', 0.4), ('macrodetails/universal-male-young-maxmuscle-averageweight', 0.6)])
    _, UV, F, FT, G = _base; names, W = mh.weights(len(V)); obs = {}; hide = set()
    def prox(kind, f, mat):
        meta, A = mh.pack(f); P, r, w = mh.fit(V, meta, A); f2, u2 = mh.polys(A); ob = mesh(kind, P * 0.1, f2, A['uvs'].reshape(-1, 2), u2); M = (W[r] * w[:, :, None]).sum(1); M = np.clip(M, 0, None); M /= np.maximum(M.sum(1, keepdims=True), 1e-9)
        group(ob, names, M); ob.data.materials.append(mat); hide.update(int(i) for i in A.get('deleteVerts', [])); obs[kind] = ob; return ob
    prox('outfit', 'outfit_' + outfit, simple('cloth', f'outfit_{outfit}.jpg', f'outfit_{outfit}_normal.jpg' if os.path.exists(os.path.join(TX, f'outfit_{outfit}_normal.jpg')) else None, 0.85))
    prox('shoes', 'shoes_' + shoes, simple('shoe', f'outfit_{shoes}.jpg', None, 0.5))
    if hair: prox('hair', 'hair_' + hair, simple('hair', f'hair_{hair}.png', None, 0.5, True))
    prox('eyes', 'eyes_high-poly', simple('eye', f'eyes_{eyes}.png', None, 0.12, True))
    prox('brow', 'eyebrows_' + brow, simple('brow', f'eyebrows_{brow}.png', None, 0.8, True)); prox('lash', 'eyelashes_eyelashes01', simple('lash', 'eyelashes_eyelashes01.png', None, 0.8, True))
    keep = [i for i, g in enumerate(G) if g == 'body' and not all(v in hide for v in F[i])]
    body = mesh('body', V * 0.1, [F[i] for i in keep], UV, [FT[i] for i in keep]); group(body, names, W); body.data.materials.append(simple('skin', f'skin_{skin}.jpg', None, 0.5, sss=0.25)); obs['body'] = body
    for o in obs.values(): o.location.x += at
    return V, obs
