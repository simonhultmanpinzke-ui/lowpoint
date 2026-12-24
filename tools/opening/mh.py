"""MakeHuman (CC0) people: body, clothes, shoes, hair -> numpy meshes with UVs and skin weights. Metres, Y up, facing +Z."""
import numpy as np, gzip, json, struct, os
O = os.path.dirname(os.path.abspath(__file__))
MP = os.path.join(O, '../anny_dl/x/anny/data/mpfb2'); AR = os.path.join(O, 'dl/ara/x/package/assets')
def pack(f):
    b = gzip.decompress(open(os.path.join(AR, 'proxies', f + '.pack'), 'rb').read()); assert b[:4] == b'MHP1'
    n = struct.unpack('<I', b[4:8])[0]; H = json.loads(b[8:8 + n]); at = (8 + n + 3) // 4 * 4
    T = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2', 'Int32Array': '<i4'}
    for base in (8 + n, at):
        try: A = {a['name']: np.frombuffer(b, T[a['type']], a['length'], base + a['offset']).copy() for a in H['arrays']}
        except ValueError: continue
        if A['refs'].max() < 19158: return H['meta'], A
    raise ValueError(f)
def base():
    V, UV, F, FT, G, g = [], [], [], [], [], None
    for ln in open(os.path.join(MP, '3dobjs/base.obj')):
        if ln.startswith('v '): V.append([float(x) for x in ln.split()[1:4]])
        elif ln.startswith('vt '): UV.append([float(x) for x in ln.split()[1:3]])
        elif ln.startswith('g '): g = ln.split()[1]
        elif ln.startswith('f '):
            t = [q.split('/') for q in ln.split()[1:]]; F.append([int(q[0]) - 1 for q in t]); FT.append([int(q[1]) - 1 for q in t]); G.append(g)
    return np.array(V), np.array(UV), F, FT, G
def target(V, path, w):
    with gzip.open(os.path.join(MP, 'targets', path + '.target.gz'), 'rt') as fh:
        for ln in fh:
            if ln.startswith('#') or not ln.strip(): continue
            p = ln.split(); V[int(p[0])] += w * np.array([float(q) for q in p[1:4]])
def fit(V, meta, A):
    s = np.array([abs(V[a][i] - V[b][i]) / d for i, (a, b, d) in enumerate(meta['scale'])])
    r = A['refs'].reshape(-1, 3).astype(int); w = A['weights'].reshape(-1, 3); o = A['offsets'].reshape(-1, 3)
    return (V[r] * w[:, :, None]).sum(1) + o * s, r, w
def polys(A):
    out, uv, k = [], [], 0
    fs, fv, fu = A['faceSizes'], A['faceVerts'], A['faceUVs']; step = 4 if len(fv) == 4 * len(fs) else None
    for i, n in enumerate(int(q) for q in fs):
        a = i * step if step else k; out.append([int(q) for q in fv[a:a + n]]); uv.append([int(q) for q in fu[a:a + n]]); k += n
    return out, uv
def weights(n, rig='mixamo'):
    W = json.load(open(os.path.join(MP, f'rigs/standard/weights.{rig}.json')))['weights']; names = list(W); M = np.zeros((n, len(names)))
    for j, b in enumerate(names):
        for i, w in W[b]:
            if i < n: M[i, j] = w
    s = M.sum(1, keepdims=True); return names, np.divide(M, s, out=np.zeros_like(M), where=s > 0)
