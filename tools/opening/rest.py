# Builds a skinned human (CC0 MakeHuman mesh from the anny wheel) for the test renderer.
# usage: python3 -I prep.py <anny/data/mpfb2> <out.json> [gender=male] [muscle] [weight]
import sys, json, gzip, os, base64
import numpy as np
root, out = sys.argv[1], sys.argv[2]
gender = sys.argv[3] if len(sys.argv) > 3 else 'male'
muscle = sys.argv[4] if len(sys.argv) > 4 else 'averagemuscle'
weight = sys.argv[5] if len(sys.argv) > 5 else 'averageweight'
V, F, grp = [], [], None
for ln in open(os.path.join(root, '3dobjs/base.obj')):
    if ln.startswith('v '): V.append([float(x) for x in ln.split()[1:4]])
    elif ln.startswith('g '): grp = ln.split()[1]
    elif ln.startswith('f '):
        ids = [int(t.split('/')[0]) - 1 for t in ln.split()[1:]]
        F.append((grp, ids))
V = np.array(V)
def target(path, w):
    with gzip.open(os.path.join(root, 'targets/macrodetails', path + '.target.gz'), 'rt') as fh:
        for ln in fh:
            if ln.startswith('#') or not ln.strip(): continue
            p = ln.split(); i = int(p[0]); V[i] += w * np.array([float(p[1]), float(p[2]), float(p[3])])
target(f'caucasian-{gender}-young', 1.0)
target(f'universal-{gender}-young-averagemuscle-averageweight', 0.4); target(f'universal-{gender}-young-maxmuscle-averageweight', 0.6)
V *= 0.1  # decimetres to metres
groups = json.load(open(os.path.join(root, 'mesh_metadata/basemesh_vertex_groups.json')))
def verts_of(name):
    return [i for a, b in groups[name] for i in range(a, b + 1)]
rig = json.load(open(os.path.join(root, 'rigs/standard/rig.mixamo.json')))['bones']
def pos(d):
    if d['strategy'] == 'CUBE': return V[verts_of(d['cube_name'])].mean(0)
    if d['strategy'] == 'MEAN': return V[d['vertex_indices']].mean(0)
    if d['strategy'] == 'VERTEX': return V[d['vertex_index']]
    raise ValueError(d['strategy'])
names = list(rig)
order = []
def visit(n):
    if n in order: return
    p = rig[n]['parent']
    if p: visit(p)
    order.append(n)
for n in names: visit(n)
bones = [{'name': n.replace('mixamorig:', ''), 'parent': order.index(rig[n]['parent']) if rig[n]['parent'] else -1,
          'head': pos(rig[n]['head']).round(5).tolist(), 'tail': pos(rig[n]['tail']).round(5).tolist()} for n in order]
W = json.load(open(os.path.join(root, 'rigs/standard/weights.mixamo.json')))['weights']
N = 13380
wt = np.zeros((N, len(order)), np.float32)
for n, lst in W.items():
    if n not in order: continue
    b = order.index(n)
    for i, w in lst:
        if i < N: wt[i, b] = w
wt[wt.sum(1) == 0, 0] = 1
top = np.argsort(-wt, 1)[:, :4]
tw = np.take_along_axis(wt, top, 1); tw /= tw.sum(1, keepdims=True)
tris = []
for g, ids in F:
    if g != 'body' or max(ids) >= N: continue
    for k in range(1, len(ids) - 1): tris += [ids[0], ids[k], ids[k + 1]]
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
json.dump({'n': N, 'pos': b64(V[:N].astype(np.float32)), 'idx': b64(np.array(tris, np.uint32)), 'si': b64(top.astype(np.uint8)), 'sw': b64(tw.astype(np.float32)), 'bones': bones}, open(out, 'w'))
B = {b['name']: b for b in bones}
body = V[:N]
print('height', body[:, 1].max() - body[:, 1].min(), 'min', body.min(0), 'max', body.max(0))
for n in ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase']: print(n, B[n]['head'], B[n]['tail'])
print('tris', len(tris) // 3, 'bones', len(bones))
