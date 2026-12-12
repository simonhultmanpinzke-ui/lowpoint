import numpy as np, re, sys

def parse(path):
    txt = open(path).read()
    head, motion = txt.split('MOTION')
    toks = head.split()
    joints = []  # (name, parent, offset, channels)
    stack = []; i = 0; cur = None
    while i < len(toks):
        t = toks[i]
        if t in ('ROOT', 'JOINT'):
            name = toks[i+1]; parent = stack[-1] if stack else -1
            joints.append([name, parent, None, []]); cur = len(joints)-1; i += 2
        elif t == 'End':
            joints.append([joints[stack[-1]][0] + '_end', stack[-1], None, []]); cur = len(joints)-1; i += 2
        elif t == '{': stack.append(cur); i += 1
        elif t == '}': stack.pop(); i += 1
        elif t == 'OFFSET':
            joints[cur][2] = np.array([float(x) for x in toks[i+1:i+4]]); i += 4
        elif t == 'CHANNELS':
            n = int(toks[i+1]); joints[cur][3] = toks[i+2:i+2+n]; i += 2+n
        else: i += 1
    lines = motion.strip().split('\n')
    nf = int(lines[0].split()[1]); ft = float(lines[1].split()[2])
    data = np.array([[float(x) for x in l.split()] for l in lines[2:2+nf]])
    return joints, data, ft

def rot(axis, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    if axis == 'X': return np.array([[1,0,0],[0,c,-s],[0,s,c]])
    if axis == 'Y': return np.array([[c,0,s],[0,1,0],[-s,0,c]])
    return np.array([[c,-s,0],[s,c,0],[0,0,1]])

def fk(joints, data):
    nf = len(data); nj = len(joints)
    P = np.zeros((nf, nj, 3)); R = np.zeros((nf, nj, 3, 3))
    for f in range(nf):
        ci = 0
        for j, (name, parent, off, ch) in enumerate(joints):
            vals = data[f, ci:ci+len(ch)]; ci += len(ch)
            Rl = np.eye(3); pos = off.copy()
            for c, v in zip(ch, vals):
                if c.endswith('position'): pos = pos + {'X':np.array([v,0,0]),'Y':np.array([0,v,0]),'Z':np.array([0,0,v])}[c[0]] - (off if False else 0)
                else: Rl = Rl @ rot(c[0], v)
            if parent < 0:
                # root: position channels are absolute
                pv = np.array([vals[ch.index('Xposition')], vals[ch.index('Yposition')], vals[ch.index('Zposition')]]) if 'Xposition' in ch else off
                P[f, j] = pv; R[f, j] = Rl
            else:
                P[f, j] = P[f, parent] + R[f, parent] @ off
                R[f, j] = R[f, parent] @ Rl
    return P, R

if __name__ == '__main__':
    j, d, ft = parse(sys.argv[1])
    print(len(j), d.shape, ft)
    print([x[0] for x in j])
