# Builds the viewer's figure: the MakeHuman base mesh (CC0, from the Anny / MPFB2 data) as a plain mannequin.
# usage: python3 -I prep.py <anny/data/mpfb2> <out.json>
# 1. an average build, half way between the male and the female shape on the shoulders' side of male
# 2. smoothed, so it reads as a mannequin and not as a person: face, chest and navel melt away
# 3. fingers curled round a grip and baked in, so 22 bones are left
import sys, json, gzip, os, base64
import numpy as np
root, out = sys.argv[1], sys.argv[2]
V, F, grp = [], [], None
for ln in open(os.path.join(root, '3dobjs/base.obj')):
    if ln.startswith('v '): V.append([float(x) for x in ln.split()[1:4]])
    elif ln.startswith('g '): grp = ln.split()[1]
    elif ln.startswith('f '): F.append((grp, [int(t.split('/')[0]) - 1 for t in ln.split()[1:]]))
V = np.array(V)
def target(path, w):
    with gzip.open(os.path.join(root, 'targets/macrodetails', path + '.target.gz'), 'rt') as fh:
        for ln in fh:
            if ln.startswith('#') or not ln.strip(): continue
            p = ln.split(); V[int(p[0])] += w * np.array([float(p[1]), float(p[2]), float(p[3])])
for g, w in (('male', 0.82), ('female', 0.18)):
    target(f'caucasian-{g}-young', w)
    target(f'universal-{g}-young-averagemuscle-averageweight', w)
V *= 0.1
groups = json.load(open(os.path.join(root, 'mesh_metadata/basemesh_vertex_groups.json')))
verts_of = lambda name: [i for a, b in groups[name] for i in range(a, b + 1)]
rig = json.load(open(os.path.join(root, 'rigs/standard/rig.mixamo.json')))['bones']
def pos(d):
    if d['strategy'] == 'CUBE': return V[verts_of(d['cube_name'])].mean(0)
    if d['strategy'] == 'MEAN': return V[d['vertex_indices']].mean(0)
    return V[d['vertex_index']]
order = []
def visit(n):
    if n in order: return
    p = rig[n]['parent']
    if p: visit(p)
    order.append(n)
for n in rig: visit(n)
nm = [n.replace('mixamorig:', '') for n in order]
par = [order.index(rig[n]['parent']) if rig[n]['parent'] else -1 for n in order]
head = np.array([pos(rig[n]['head']) for n in order])
N = 13380
W = json.load(open(os.path.join(root, 'rigs/standard/weights.mixamo.json')))['weights']
wt = np.zeros((N, len(order)))
for n, lst in W.items():
    if n in order:
        for i, w in lst:
            if i < N: wt[i, order.index(n)] = w
wt[wt.sum(1) == 0, 0] = 1
wt /= wt.sum(1, keepdims=True)
faces = [ids for g, ids in F if g == 'body' and max(ids) < N]
used = np.zeros(N, bool)
for ids in faces: used[ids] = True
P = V[:N].copy()
B = {n: i for i, n in enumerate(nm)}
# neighbours along the quads' edges
nb = [set() for _ in range(N)]
for ids in faces:
    for a, b in zip(ids, ids[1:] + ids[:1]): nb[a].add(b); nb[b].add(a)
I = np.concatenate([[i] * len(s) for i, s in enumerate(nb)]).astype(int); K = np.concatenate([list(s) for s in nb if s]).astype(int)
deg = np.bincount(I, minlength=N).clip(1)
def lap(p):
    s = np.zeros_like(p); np.add.at(s, I, p[K]); return s / deg[:, None] - p
# how much each part is smoothed: the head and trunk a lot, hands and feet hardly
main = np.array([nm[i] for i in wt.argmax(1)])
amt = np.full(N, 0.35)
amt[np.isin(main, ['Head'])] = 1.0
amt[np.isin(main, ['Neck', 'Spine', 'Spine1', 'Spine2', 'Hips', 'LeftShoulder', 'RightShoulder'])] = 0.8
hand = np.array(['Hand' in m for m in main]); amt[hand] = 0.0
for _ in range(20):
    s = np.zeros(N); np.add.at(s, I, amt[K]); amt = 0.5 * amt + 0.5 * s / deg
amt[hand] = np.minimum(amt[hand], 0.15)
q0 = P.copy()
for it in range(46): # Taubin: shrink, then grow back, so it smooths without losing volume
    P = P + 0.6 * amt[:, None] * lap(P); P = P - 0.615 * amt[:, None] * lap(P)
# close neighbours in space, not along the mesh: melts toes together and flattens the chest
used_i = np.where(used)[0]
def blur(p, sel, rad, times=1):
    q = p.copy()
    for _ in range(times):
        src = q[used_i]
        for i in np.where(sel & used)[0]:
            d2 = ((src - q[i]) ** 2).sum(1); m = d2 < (2.2 * rad) ** 2; w = np.exp(-d2[m] / (2 * rad * rad))
            p[i] = (src[m] * w[:, None]).sum(0) / w.sum()
        q = p.copy()
    return p
def soft(sel, n=14): # 0..1, fading out over the edge of a region
    a = sel.astype(float)
    for _ in range(n):
        t = np.zeros(N); np.add.at(t, I, a[K]); a = 0.5 * a + 0.5 * t / deg
    return a
def normals(p):
    t = np.array([[f[0], f[k], f[k + 1]] for f in faces for k in range(1, len(f) - 1)]); fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); n = np.zeros_like(p)
    for c in range(3): np.add.at(n, t[:, c], fn)
    return n / np.linalg.norm(n, axis=1, keepdims=True).clip(1e-12)
# the head: an egg with only a hint of a nose
hd = main == 'Head'; up = head[B['Head']]
top, chin = P[hd][:, 1].max(), P[hd & (P[:, 2] > up[2] + 0.07)][:, 1].min()
sk = hd & (P[:, 1] > (top + chin) / 2)
c = np.array([0, (top + chin) / 2, (P[sk][:, 2].max() + P[sk][:, 2].min()) / 2 + 0.004]); rad = np.array([np.quantile(np.abs(P[sk][:, 0]), 0.93), (top - chin) / 2 + 0.002, (P[sk][:, 2].max() - P[sk][:, 2].min()) / 2 * 0.97])
d = P - c; u = d / np.linalg.norm(d, axis=1, keepdims=True).clip(1e-9); low = np.clip(-u[:, 1], 0, 1)
E = c + u / np.sqrt(((u / rad) ** 2).sum(1, keepdims=True)) * np.c_[1 - 0.22 * low ** 1.2, np.ones(N), 1 - 0.2 * low ** 1.4]
E[:, 2] += 0.022 * low ** 1.5 # the chin sits forward of the middle of the skull
E[:, 2] += np.exp(-((u[:, 0] / 0.12) ** 2 + ((u[:, 1] + 0.1) / 0.19) ** 2)) * (u[:, 2] > 0) * 0.011
wh = soft(hd & ((P[:, 1] > up[1] - 0.004) | (P[:, 2] > up[2] + 0.045)), 6)[:, None]; wh = np.clip(wh * 1.7 - 0.15, 0, 1)
P = P * (1 - wh) + E * wh
join = (wh[:, 0] > 0.01) & (wh[:, 0] < 0.995) | (np.isin(main, ['Neck']) & (P[:, 1] > up[1] - 0.05)); ja = np.clip(soft(join, 4) * 1.4, 0, 1)[:, None]
for it in range(60): P = P + 0.5 * ja * lap(P)
# the feet: a plain shoe, swept along the foot: round at the heel and the toe, flat underneath
lo = P[used][:, 1].min()
shoe = np.zeros(N); LAST = {}
for side in ('Left', 'Right'):
    an, tb = head[B[side + 'Foot']], head[B[side + 'ToeBase']]
    f = np.array([m.startswith(side) and ('Foot' in m or 'Toe' in m) for m in main])
    ax = np.array([tb[0] - an[0], 0, tb[2] - an[2]]); ax /= np.linalg.norm(ax); sx = np.array([ax[2], 0, -ax[0]])
    pts = P[f]; al = pts @ ax; a0, a1 = al.min(), al.max(); L = a1 - a0; q = pts @ sx; mid = lambda t0, t1: (lambda m: (q[m].max() + q[m].min()) / 2)((al - a0 > t0 * L) & (al - a0 < t1 * L))
    c_heel, c_ball = mid(0.02, 0.25), mid(0.6, 0.8)
    a0 -= 0.007; L += 0.016
    def prof(t, c_heel=c_heel, c_ball=c_ball): # middle line, half width, top
        e = np.clip((t - 0.2) / 0.45, 0, 1); e = e * e * (3 - 2 * e); g = np.clip((t - 0.66) / 0.34, 0, 1)
        return c_heel + (c_ball - c_heel) * e, 0.0345 + 0.0165 * e - 0.004 * g, 0.098 - 0.034 * np.clip((t - 0.22) / 0.5, 0, 1) - 0.014 * g
    LAST[side] = (ax, sx, a0, L, prof)
    i = np.where(f | ((soft(f, 3) > 0) & (P[:, 1] < an[1] + 0.02)))[0]; p = P[i]
    t = (p @ ax - a0) / L; tc = np.clip(t, 0.15, 0.80); mc, hw, tp = prof(tc)
    rz = np.where(t < 0.5, 0.15, 0.20) * L; dy = p[:, 1] - (lo + tp * 0.42); dx = p @ sx - mc; dz = (t - tc) * L
    ry = np.where(dy > 0, tp * 0.58, tp * 0.42); m = 2.6; r = ((np.abs(dx) / hw) ** m + (np.abs(dy) / ry) ** m + (np.abs(dz) / rz) ** m) ** (1 / m); r = np.maximum(r, 1e-3)
    nx, ny, nz = mc + dx / r, lo + tp * 0.42 + dy / r, a0 + tc * L + dz / r
    new = nx[:, None] * sx + nz[:, None] * ax; new[:, 1] = np.maximum(ny, lo)
    w = np.clip((an[1] + 0.012 - p[:, 1]) / 0.03, 0, 1); w = w * w * (3 - 2 * w); shoe[i] = np.maximum(shoe[i], w)
    P[i] = p * (1 - w[:, None]) + new * w[:, None]
# the trunk: plain front and back
trunk = np.isin(main, ['Spine', 'Spine1', 'Spine2', 'Hips'])
Q = blur(P.copy(), trunk, 0.032, 2); fn = normals(Q); Q = Q + fn * 0.006; wt2 = soft(trunk, 12)[:, None]; P = P * (1 - wt2) + Q * wt2
# curl the fingers round a grip and bake it in: each joint turned about the line across the knuckles
def rot(ax, a):
    ax = ax / np.linalg.norm(ax); x, y, z = ax; C, S = np.cos(a), np.sin(a); T = 1 - C
    return np.array([[T*x*x+C, T*x*y-S*z, T*x*z+S*y], [T*x*y+S*z, T*y*y+C, T*y*z-S*x], [T*x*z-S*y, T*y*z+S*x, T*z*z+C]])
def align(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); s_ = np.linalg.norm(v)
    return np.eye(3) if s_ < 1e-6 else rot(v, np.arctan2(s_, a @ b))
def about(R3, j):
    R = np.eye(4); R[:3, :3] = R3; R[:3, 3] = j - R3 @ j; return R
M = {i: np.eye(4) for i in range(len(nm))}
grip = {}
for side in ('Left', 'Right'):
    h = head[B[side + 'Hand']]; i1 = head[B[side + 'HandIndex1']]; p1 = head[B[side + 'HandPinky1']]
    hd0 = (i1 + p1) / 2 - h; ac0 = (i1 - p1) / np.linalg.norm(i1 - p1); u = hd0 - ac0 * (hd0 @ ac0); u /= np.linalg.norm(u)
    mt = head[B[side + 'HandMiddle3']] - head[B[side + 'HandMiddle1']]; palm = np.cross(ac0, u); palm *= np.sign(palm @ (mt / np.linalg.norm(mt) - u * (mt @ u) / np.linalg.norm(mt))) or 1
    sgn = np.sign(np.cross(ac0, u) @ palm) or 1
    ring = []
    for fg in ('Index', 'Middle', 'Ring', 'Pinky'):
        T = np.eye(4)
        # fingers lie side by side first, then roll up
        f0 = head[B[f'{side}Hand{fg}2']] - head[B[f'{side}Hand{fg}1']]; flat = u * np.linalg.norm(f0)
        for k in range(1, 5):
            n = f'{side}Hand{fg}{k}'
            if n not in B: break
            j = head[B[n]]; R = rot(ac0, (1.18, 1.62, 1.05, 0)[k - 1] * sgn)
            if k == 1: R = R @ align(f0, 0.75 * flat + 0.25 * f0)
            T = T @ about(R, j); M[B[n]] = T
            if fg == 'Middle': ring.append((T @ np.r_[j, 1])[:3])
    grip[side] = np.mean(ring[:4], 0)
    # the thumb lies down the shaft, over the front of the fist
    t1, t3 = head[B[side + 'HandThumb1']], head[B[side + 'HandThumb3']]
    want = grip[side] + palm * 0.016 - u * 0.012 + ac0 * 0.045 - t1
    A = align(t3 - t1, want); T = about(A, t1)
    for k in range(1, 5):
        n = f'{side}HandThumb{k}'
        if n in B: M[B[n]] = T
P4 = np.c_[P, np.ones(N)]
Q = np.zeros((N, 3))
for b in range(len(nm)):
    w = wt[:, b]
    if w.any(): Q += w[:, None] * (P4 @ M[b].T)[:, :3]
P = Q
KEEP = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [s + x for s in ('Left', 'Right') for x in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase')]
def keep_of(i):
    while nm[i] not in KEEP: i = par[i]
    return KEEP.index(nm[i])
w2 = np.zeros((N, len(KEEP)))
for b in range(len(nm)): w2[:, keep_of(b)] += wt[:, b]
NT, NA = 26, 26
solid = []
for side in ('Left', 'Right'):
    ax, sx, a0, L, prof = LAST[side]; pv, fv, wv = [], [], []
    ts = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0, 1, NT + 1))
    for t in ts:
        tc = min(max(t, 0.15), 0.80); mc, hw, tp = prof(np.float64(tc)); e = abs(t - tc) / (0.15 if t < 0.5 else 0.20); k = max(0.0, 1 - e ** 2.6) ** (1 / 2.6)
        up_ = tp * (1 if t <= 0.80 else 1 - 0.12 * e); th = np.arange(NA) / NA * 2 * np.pi
        for a_ in th:
            C, S = np.cos(a_), np.sin(a_); x = hw * k * np.sign(C) * abs(C) ** (2 / 2.7); yc = up_ * 0.40; y = yc + (up_ * 0.60 * k * abs(S) ** (2 / 2.2) if S > 0 else -yc * min(1, k * 1.25) * abs(S) ** (2 / 4.5))
            q = (mc + x) * sx + (a0 + t * L) * ax; q[1] = lo + max(0, y); pv.append(q)
            b_ = np.clip((t - 0.60) / 0.16, 0, 1); b_ = b_ * b_ * (3 - 2 * b_); wv.append(b_)
    for i_ in range(NT):
        for j_ in range(NA):
            a_, b_ = i_ * NA + j_, i_ * NA + (j_ + 1) % NA; fv += [[a_, b_, a_ + NA], [b_, b_ + NA, a_ + NA]]
    pv = np.array(pv); fv = np.array(fv); wv = np.array(wv)
    nn = np.cross(pv[fv[:, 1]] - pv[fv[:, 0]], pv[fv[:, 2]] - pv[fv[:, 0]])
    if ((pv[fv].mean(1) - pv.mean(0)) * nn).sum() < 0: fv = fv[:, [0, 2, 1]]; nn = -nn
    solid.append((side, pv, fv, wv, nn))
extra = {s + 'Index1': head[B[s + 'HandIndex1']].round(5).tolist() for s in ('Left', 'Right')}
extra.update({s + 'Pinky1': head[B[s + 'HandPinky1']].round(5).tolist() for s in ('Left', 'Right')})
extra.update({s + 'Grip': grip[s].round(5).tolist() for s in ('Left', 'Right')})
tris = []
for ids in faces:
    for k in range(1, len(ids) - 1): tris.append([ids[0], ids[k], ids[k + 1]])
tris = np.array(tris)
fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]]); fa = np.linalg.norm(fn, axis=1); mid3 = P[tris].mean(1)
bad = np.zeros(len(tris), bool)
hf = (wh[tris[:, 0], 0] > 0.9) & (wh[tris[:, 1], 0] > 0.9) & (wh[tris[:, 2], 0] > 0.9)
bad |= hf & (((mid3 - c) * fn).sum(1) <= 0)
for side in ('Left', 'Right'):
    an, tb = head[B[side + 'Foot']], head[B[side + 'ToeBase']]; sf = (shoe[tris] > 0.95).all(1) & (np.sign(mid3[:, 0]) == np.sign(an[0]))
    ax = np.array([tb[0] - an[0], 0, tb[2] - an[2]]); ax /= np.linalg.norm(ax); al = (mid3 - an) @ ax; ctr = an + ax * np.clip(al, -0.02, 0.15)[:, None]; ctr[:, 1] = lo + 0.03
    bad |= sf & (((mid3 - ctr) * fn).sum(1) <= 0)
bad |= (shoe[tris] > 0.72).all(1)
print('dropped', bad.sum(), 'faces: the feet, and the inside of the mouth')
tris = tris[~bad]; fn = fn[~bad]
# softer weights over chest, back and shoulders: big turns of the arms then bend the skin over a wider strip
soften = np.isin(main, ['Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'Hips', 'LeftUpLeg', 'RightUpLeg'])
for it in range(9):
    s2 = np.zeros_like(w2); np.add.at(s2, I, w2[K]); s2 /= deg[:, None]; w2[soften] = 0.5 * w2[soften] + 0.5 * s2[soften]
w2 /= w2.sum(1, keepdims=True)
nrm = np.zeros((N, 3))
for c_ in range(3): np.add.at(nrm, tris[:, c_], fn)
nrm /= np.linalg.norm(nrm, axis=1, keepdims=True).clip(1e-12)
def spread(n, sel, rad): # one shading for layers lying on top of each other
    o = n.copy(); i = np.where(sel & used)[0]; q = P[i]
    for a_ in i:
        d2 = ((q - P[a_]) ** 2).sum(1); m_ = d2 < (2 * rad) ** 2; v = (n[i[m_]] * np.exp(-d2[m_] / (2 * rad * rad))[:, None]).sum(0); o[a_] = v / max(np.linalg.norm(v), 1e-12)
    return o
nrm = spread(nrm, wh[:, 0] > 0.6, 0.006); nrm = spread(nrm, shoe > 0.5, 0.006); nrm = spread(nrm, np.isin(main, ['Spine', 'Spine1', 'Spine2', 'Hips']), 0.012)
for side, pv, fv, wv, nn in solid:
    o = len(P); nv = np.zeros_like(pv)
    for c_ in range(3): np.add.at(nv, fv[:, c_], nn)
    # the ends close in one point: give it one normal
    for ring in (range(0, NA), range(len(pv) - NA, len(pv))): nv[list(ring)] = nv[list(ring)].sum(0)
    nv /= np.linalg.norm(nv, axis=1, keepdims=True).clip(1e-12); ww = np.zeros((len(pv), len(KEEP))); ww[:, KEEP.index(side + 'ToeBase')] = wv; ww[:, KEEP.index(side + 'Foot')] = 1 - wv
    P = np.r_[P, pv]; nrm = np.r_[nrm, nv]; w2 = np.r_[w2, ww]; tris = np.r_[tris, fv + o]
json.dump({'pos': P.round(6).tolist(), 'nrm': nrm.round(4).tolist(), 'tri': tris.tolist(), 'w': w2.round(4).tolist(), 'bones': [{'name': n, 'head': head[B[n]].round(5).tolist()} for n in KEEP], 'extra': extra}, open(out, 'w'))
print('verts', N, 'tris', len(tris), 'height', P[:N][used][:, 1].max() - P[:N][used][:, 1].min())
print({n: head[B[n]].round(3).tolist() for n in KEEP})
