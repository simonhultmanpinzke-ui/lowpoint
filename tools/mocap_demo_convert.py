"""CMU mocap golf swing -> Tourline demo (33 MediaPipe-style landmarks in golf coordinates + a modelled club).

Golf frame: X toward the target, Y toward the ball, Z up, metres. Origin between the ankles at address, on the ground.
The capture (CMU subject 64) is an upright amateur practice swing without a club, so:
  1. tempo: the downswing is sped up (smooth window) and everything resampled at 120 fps
  2. turn: up to 14 degrees more thorax turn at the top, gone again by the delivery position
  3. posture: the trunk is hinged forward to a tour-like address spine angle; through impact the spine angle is held
     (the capture stands up), which is solved so the club meets the ball
  4. club: lead-arm double pendulum in the plane through the ball line and the hands; the club meets the ball exactly
     at address and impact; the trail hand is moved onto the grip and the trail arm re-solved
  5. scaled to a 1.80 m player
"""
import sys, json, base64, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from bvh import parse, fk

TRIAL = sys.argv[1] if len(sys.argv) > 1 else '04'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'demo.json'
SPINE_TARGET = 37.0      # address spine tilt from vertical (DTL), degrees
EXTRA_TURN = 14.0        # extra thorax turn at the top, degrees
ARM_HANG = 0.8           # share of the hinge the arms undo (they keep hanging)
FPS = 120
UNIT = 0.0254 / 0.45
HEIGHT = 1.80
ss = lambda a, b, x: (lambda u: u * u * (3 - 2 * u))(np.clip((x - a) / (b - a), 0, 1))

j, d, ft = parse(__import__('os').environ.get('CMU_BVH_DIR', '.') + f'/64_{TRIAL}.bvh')
P, R = fk(j, d)
P = P * UNIT
names = [x[0] for x in j]; par = [x[1] for x in j]
I = {n: i for i, n in enumerate(names)}
# stature from the T-pose: eye level sits about 0.936 of standing height; the eyes are ~2 cm above Head_end here
tp = P[0]
stature = (tp[I['Head_end'], 1] + 0.02 - min(tp[I['LeftToeBase_end'], 1], tp[I['RightToeBase_end'], 1])) / 0.936
SCALE = HEIGHT / stature
P = P[3:] * SCALE; R = R[3:]
n = len(P); fs = 1 / ft
print('capture stature', round(stature, 3), 'scale', round(SCALE, 3))

def smooth(x, w=5):
    k = np.ones(w) / w
    pad = np.pad(x, ((w // 2, w // 2),) + ((0, 0),) * (x.ndim - 1), mode='edge')
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 0, pad)

# ---- events in the capture
lh = P[:, I['LeftHand']]
spd = smooth(np.linalg.norm(np.gradient(lh, axis=0), axis=1) * fs, 9)
kPeak = int(np.argmax(spd)); hy = lh[:, 1]
kGo = int(np.argmax(spd > 0.5))
kTA = kGo
while kTA > 1 and spd[kTA - 1] > 0.15: kTA -= 1
kTop = kGo + int(np.argmax(hy[kGo:kPeak]))
kA = max(0, kTA - int(0.15 * fs))
kImp = kTop + int(np.argmin(hy[kTop:min(n, kTop + int(0.6 * fs))]))
kFin = kImp + 10
while kFin < n - 1 and spd[kFin] > 0.35: kFin += 1
print('capture: address', kA, 'takeaway', kTA, 'top', kTop, 'impact', kImp, 'finish', kFin)

# ---- golf axes
up = np.array([0, 1.0, 0])
T = P[kA, I['LeftFoot']] - P[kA, I['RightFoot']]; T[1] = 0; T /= np.linalg.norm(T)
F = np.cross(T, up)
o = (P[kA, I['LeftFoot']] + P[kA, I['RightFoot']]) / 2
G = np.stack([(P - o) @ T, (P - o) @ F, (P - o) @ up], axis=-1)
Rg = np.stack([T, F, up])

# ---- tempo: faster downswing, resampled at FPS
dsw, bsw = kImp - kTop, kTop - kTA
g0 = max(1.0, (bsw / fs) / 0.80)          # whole motion: backswing about 0.8 s
gain = max(1.0, 3.0 * dsw / bsw)           # downswing on top of that: 3:1
w = np.ones(n); c0, c1 = kTop - 0.2 * dsw, kImp + 0.7 * dsw
for k in range(n):
    w[k] = 1 + (g0 - 1) * ss(kTA - 0.3 * fs, kTA, k) * (1 - ss(kFin, kFin + 0.4 * fs, k))
    if c0 <= k <= c1: w[k] *= 1 + (gain - 1) * np.sin(np.pi * (k - c0) / (c1 - c0)) ** 0.6
Tc = np.concatenate([[0], np.cumsum(1 / w[:-1])]) / fs
k0, k1 = max(0, kA - int(0.4 * fs)), min(n - 1, kFin + int(0.9 * fs))
tOut = np.arange(Tc[k0], Tc[k1], 1 / FPS)
src = np.interp(tOut, Tc, np.arange(n))
i0 = np.floor(src).astype(int); i1 = np.minimum(i0 + 1, n - 1); fr = (src - i0)[:, None, None]
G = G[i0] * (1 - fr) + G[i1] * fr
Ro = R[np.round(src).astype(int)]
m = len(G)
at = lambda k: int(np.argmin(np.abs(src - k)))
oA, oTop, oImp, oFin = at(kA), at(kTop), at(kImp), at(kFin)
print('gain', round(gain, 2), 'backswing', round(Tc[kTop] - Tc[kTA], 2), 's  downswing', round(Tc[kImp] - Tc[kTop], 2), 's  frames', m,
      'address', oA, 'top', oTop, 'impact', oImp, 'finish', oFin)

def desc(root):
    out = {root}; ch = True
    while ch:
        ch = False
        for i, p in enumerate(par):
            if p in out and i not in out: out.add(i); ch = True
    return sorted(out)
upper = desc(I['LowerBack'])
head_set = [I['Neck1'], I['Head'], I['Head_end']]
thorax = [i for i in desc(I['Spine1']) if i not in head_set]

def rotate(points, pivot, axis, ang):
    axis = axis / np.linalg.norm(axis); c, s = np.cos(ang), np.sin(ang)
    v = points - pivot
    return pivot + v * c + np.cross(axis, v) * s + np.outer(v @ axis, axis) * (1 - c)

# ---- extra thorax turn in the backswing (head stays)
sh = G[:, I['LeftArm']] - G[:, I['RightArm']]
turn = np.degrees(np.unwrap(np.arctan2(sh[:, 1], sh[:, 0])))
turn -= turn[oA]
for k in range(m):
    if k <= oA: continue
    if k <= oTop: amt = ss(0.2, 1.0, turn[k] / turn[oTop])
    else: amt = 1 - ss(0.0, 0.55, (k - oTop) / (oImp - oTop))
    if amt <= 0: continue
    ax = G[k, I['Neck']] - G[k, I['LowerBack']]
    G[k, thorax] = rotate(G[k, thorax], G[k, I['Spine1']], ax, np.radians(EXTRA_TURN * amt) * np.sign(turn[oTop]))
sh = G[:, I['LeftArm']] - G[:, I['RightArm']]
turn2 = np.degrees(np.unwrap(np.arctan2(sh[:, 1], sh[:, 0])))
print('shoulder turn at top', round(turn[oTop], 1), '->', round(turn2[oTop] - turn2[oA], 1))

# ---- spine tilt: hinge forward about the target line through the hip centre
def tilt_of(Gk):
    hc = (Gk[I['LeftUpLeg']] + Gk[I['RightUpLeg']]) / 2; v = Gk[I['Neck']] - hc
    return np.degrees(np.arctan2(v[1], v[2]))
tilt0 = tilt_of(G[oA]); dT = SPINE_TARGET - tilt0
base = np.array([dT * (1 if k <= oImp else 1 - 0.7 * ss(oImp, oFin + 0.4 * FPS, k)) for k in range(m)])
def hinge(Gin, k, deg):
    hc = (Gin[k, I['LeftUpLeg']] + Gin[k, I['RightUpLeg']]) / 2
    Gin[k, upper] = rotate(Gin[k, upper], hc, np.array([-1.0, 0, 0]), np.radians(deg))  # + leans toward the ball
for k in range(m): hinge(G, k, base[k])
print('address spine tilt', round(tilt0, 1), '->', round(tilt_of(G[oA]), 1), ' impact', round(tilt_of(G[oImp]), 1))
# a rigid hinge swings the arms back toward the thighs; in a real hip hinge they keep hanging
armL = desc(I['LeftArm']); armR = desc(I['RightArm'])
for k in range(m):
    G[k, head_set] = rotate(G[k, head_set], G[k, I['Neck1']].copy(), np.array([-1.0, 0, 0]), np.radians(-0.5 * base[k]))
def hang(k):
    if k <= oA: return ARM_HANG
    if k <= oTop: return ARM_HANG - (ARM_HANG - 0.35) * ss(oA, oTop, k)
    if k <= oImp: return 0.35 + (ARM_HANG - 0.35) * ss(oTop, oTop + 0.75 * (oImp - oTop), k)
    return ARM_HANG * (1 - 0.8 * ss(oImp, oFin, k))
for k in range(m):
    a = -base[k] * hang(k)
    for ch, shj in ((armL, 'LeftArm'), (armR, 'RightArm')):
        G[k, ch] = rotate(G[k, ch], G[k, I[shj]].copy(), np.array([-1.0, 0, 0]), np.radians(a))

# ---- ground
legs = [I[s + nm] for s in ('Left', 'Right') for nm in ('Foot', 'ToeBase', 'ToeBase_end')]
G[:, :, 2] -= G[oA, legs, 2].min() - 0.035

# ---- hand geometry
def hand_axes(Gk, side):
    W = Gk[I[side + 'Hand']]
    al = Gk[I[side + 'HandIndex1_end']] - W
    if np.linalg.norm(al) < 1e-4: al = W - Gk[I[side + 'ForeArm']]
    al = al / np.linalg.norm(al)
    th = Gk[I[('L' if side == 'Left' else 'R') + 'Thumb_end']] - W
    lat = th - al * (th @ al)
    lat = lat / (np.linalg.norm(lat) + 1e-9)
    return W, al, lat
GRIP_IN = 0.065 * SCALE / 1.0   # wrist -> where the shaft passes through the lead palm
def fore_dir(Gk, side):
    v = Gk[I[side + 'Hand']] - Gk[I[side + 'ForeArm']]; return v / np.linalg.norm(v)
def lead_grip(Gk):
    return Gk[I['LeftHand']] + fore_dir(Gk, 'Left') * GRIP_IN

# ---- ball and club length from the address hands: 7-iron, lie in DTL ~60 degrees, hands 3 cm ahead
BUTT = 0.04           # lead-palm grip point to the butt end
FACE_Z = 0.021        # clubface centre height (ball centre)
gA = lead_grip(G[oA])
LIE = np.radians(60.0)
dxA = 0.03
dz = gA[2] - FACE_Z; dy = dz / np.tan(LIE)
Lp = float(np.sqrt(dxA ** 2 + dy ** 2 + dz ** 2))      # lead grip -> face centre
ball = np.array([gA[0] - dxA, gA[1] + dy, FACE_Z])
L = Lp + BUTT
print('club length', round(L, 3), 'm (', round(L / 0.0254, 1), 'in )  ball', np.round(ball, 3))

def plane_basis(g):
    e2 = np.array([0, g[1] - ball[1], g[2] - ball[2]]); return np.array([1.0, 0, 0]), e2 / np.linalg.norm(e2)
def contact_phi(g):
    """in-plane club angle that puts the face centre on the ball (None if out of reach)"""
    e1, e2 = plane_basis(g); D = np.linalg.norm([g[1] - ball[1], g[2] - ball[2]])
    c = (ball[0] - g[0]) / Lp; s2 = -D / Lp
    return np.arctan2(s2, c), c * c + s2 * s2

# ---- hold the spine angle through impact: extra hinge eps(t), solved so the club reaches the ball at impact
def window(k):
    if k <= oTop: return 0.0
    if k <= oImp: return ss(oTop, oTop + 0.6 * (oImp - oTop), k)
    return 1 - ss(oImp + 0.03 * FPS, oFin, k)
def reach_err(eps):
    Gt = G.copy(); hinge(Gt, oImp, eps)
    _, r = contact_phi(lead_grip(Gt[oImp])); return r - 1   # 0 when the grip is exactly one club away
lo, hi = -6.0, 14.0
if reach_err(lo) * reach_err(hi) < 0:
    for _ in range(50):
        mid = (lo + hi) / 2
        if reach_err(lo) * reach_err(mid) <= 0: hi = mid
        else: lo = mid
    eps = (lo + hi) / 2
else:
    eps = lo if abs(reach_err(lo)) < abs(reach_err(hi)) else hi
print('spine angle held through impact: +', round(eps, 2), 'deg  residual', round(reach_err(eps), 4))
for k in range(m):
    if window(k) > 0: hinge(G, k, eps * window(k))
print('impact spine tilt now', round(tilt_of(G[oImp]), 1))

# ---- club: lead-arm double pendulum in the plane through the ball line and the hands
grips = np.array([lead_grip(G[k]) for k in range(m)])
phiA = np.zeros(m)
for k in range(m):
    e1, e2 = plane_basis(grips[k]); arm = G[k, I['LeftHand']] - G[k, I['LeftArm']]
    phiA[k] = np.arctan2(arm @ e2, arm @ e1)
phiA = np.unwrap(phiA)
dirb = np.sign(phiA[oTop] - phiA[oA])
wrapnear = lambda x, ref: x + 2 * np.pi * np.round((ref - x) / (2 * np.pi))
cA, _ = contact_phi(grips[oA]); cI, rI = contact_phi(grips[oImp])
cA = wrapnear(cA, phiA[oA]); cI = wrapnear(cI, phiA[oImp])
lagA = (cA - phiA[oA]) * dirb; lagI = (cI - phiA[oImp]) * dirb
parallel = wrapnear(0.0, phiA[oTop] + dirb * np.radians(100))
lagTop = float(np.clip((parallel - dirb * np.radians(18) - phiA[oTop]) * dirb, np.radians(80), np.radians(104)))
lagHold = lagTop + np.radians(6)
lagFin = np.radians(float(sys.argv[4]) if len(sys.argv) > 4 else -140)
psi = (phiA - phiA[oA]) * dirb
oFinA = oFin + int(0.15 * FPS)
lag = np.zeros(m)
# release: held lag until late in the downswing, then a cubic that leaves impact at the release rate (fastest at the ball);
# after impact the club keeps passing the arms and folds up exponentially
RATE = np.radians(float(sys.argv[3]) if len(sys.argv) > 3 else 1100) / FPS   # lag change per frame at impact
kR = oTop + int(0.62 * (oImp - oTop))
def herm(t, p0, p1, m0, m1):
    t2, t3 = t * t, t * t * t
    return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1
for k in range(m):
    if k <= oA:   # soled at the ball while the body settles
        ck, _ = contact_phi(grips[k]); lag[k] = (wrapnear(ck, phiA[k]) - phiA[k]) * dirb
    elif k <= oTop: lag[k] = lagA + (lagTop - lagA) * ss(0.04, 0.72, max(0.0, psi[k]) / psi[oTop])
    elif k <= kR: lag[k] = lagTop + (lagHold - lagTop) * ss(oTop, kR, k)
    elif k <= oImp:
        span = oImp - kR; t = (k - kR) / span
        lag[k] = herm(t, lagHold, lagI, 0.0, -RATE * span)
    else:
        tau = (lagI - lagFin) / RATE
        lag[k] = lagFin + (lagI - lagFin) * np.exp(-(k - oImp) / tau)
phiC = phiA + dirb * lag
s = np.zeros((m, 3)); tang = np.zeros((m, 3))
for k in range(m):
    e1, e2 = plane_basis(grips[k])
    s[k] = np.cos(phiC[k]) * e1 + np.sin(phiC[k]) * e2
    tang[k] = (-np.sin(phiC[k]) * e1 + np.cos(phiC[k]) * e2) * (-dirb)
face_c = grips + Lp * s
# the face skims the turf, never under it (outside a 2-frame strike window)
def face_z(k, lg):
    ph = phiA[k] + dirb * lg; e1, e2 = plane_basis(grips[k])
    return (grips[k] + Lp * (np.cos(ph) * e1 + np.sin(ph) * e2))[2]
fix = np.zeros(m)
for k in range(m):
    if k <= oA + 2 or abs(k - oImp) <= 1 or face_z(k, lag[k]) >= FACE_Z - 1e-4: continue
    lo_, hi_ = lag[k], lag[k] + dirb * 0 + np.radians(40) * (1 if face_z(k, lag[k] + np.radians(1)) > face_z(k, lag[k]) else -1)
    for _ in range(40):
        mid = (lo_ + hi_) / 2
        if face_z(k, mid) < FACE_Z: lo_ = mid
        else: hi_ = mid
    fix[k] = hi_ - lag[k]
if np.any(fix):
    # spread the correction smoothly so the club does not kink
    ker = np.exp(-0.5 * (np.arange(-12, 13) / 5.0) ** 2)
    sm = np.zeros(m)
    for k in np.nonzero(fix)[0]:
        for i, wv in zip(range(k - 12, k + 13), ker):
            if oA + 2 < i < m and abs(i - oImp) > 1: sm[i] = sm[i] if abs(sm[i]) >= abs(fix[k] * wv) else fix[k] * wv
    lag = lag + sm
    print('turf clamp: frames', int(np.count_nonzero(fix)), 'max', round(np.degrees(np.abs(fix).max()), 1), 'deg')
    phiC = phiA + dirb * lag
    for k in range(m):
        e1, e2 = plane_basis(grips[k])
        s[k] = np.cos(phiC[k]) * e1 + np.sin(phiC[k]) * e2
        tang[k] = (-np.sin(phiC[k]) * e1 + np.cos(phiC[k]) * e2) * (-dirb)
    face_c = grips + Lp * s
butt = grips - BUTT * s
print('lag (deg) address', round(np.degrees(lagA), 1), 'top', round(np.degrees(lagTop), 1), 'impact', round(np.degrees(lagI), 1))
print('face centre to ball: address', round(np.linalg.norm(face_c[oA] - ball) * 1000, 1), 'mm  impact', round(np.linalg.norm(face_c[oImp] - ball) * 1000, 1), 'mm')
print('lowest face centre', round(face_c[:, 2].min(), 3), 'at', int(np.argmin(face_c[:, 2])), ' shaft lean at impact', round(np.degrees(np.arctan2(grips[oImp, 0] - ball[0], grips[oImp, 2] - ball[2])), 1))
axis = -s
face = tang / np.linalg.norm(tang, axis=1)[:, None]
toe = np.cross(axis, face)
# head speed check
hv = np.linalg.norm(np.gradient(face_c, axis=0), axis=1) * FPS
print('face speed at impact', round(hv[oImp], 1), 'm/s (', round(hv[oImp] * 2.237, 1), 'mph )  max', round(hv.max(), 1), 'at', int(np.argmax(hv)))

# ---- trail hand on the grip, trail arm re-solved
def two_bone(A, C, l1, l2, pole):
    dv = C - A; D = min(np.linalg.norm(dv), (l1 + l2) * 0.9995); dn = dv / np.linalg.norm(dv)
    x = (l1 * l1 - l2 * l2 + D * D) / (2 * D); h = np.sqrt(max(0.0, l1 * l1 - x * x))
    pv = pole - A; pv = pv - dn * (pv @ dn); pv /= np.linalg.norm(pv) + 1e-9
    return A + dn * x + pv * h
rl1 = np.linalg.norm(G[oA, I['RightForeArm']] - G[oA, I['RightArm']])
rl2 = np.linalg.norm(G[oA, I['RightHand']] - G[oA, I['RightForeArm']])
rhand = [I[nm] for nm in ('RightHand', 'RightFingerBase', 'RightHandIndex1', 'RightHandIndex1_end', 'RThumb', 'RThumb_end')]
for k in range(m):
    W, al, lat = hand_axes(G[k], 'Right')
    target = grips[k] + 0.085 * SCALE * s[k]
    wr = target - GRIP_IN * al
    sh_, el0 = G[k, I['RightArm']], G[k, I['RightForeArm']]
    # keep the wrist reachable
    dv = wr - sh_; Dm = (rl1 + rl2) * 0.999
    if np.linalg.norm(dv) > Dm: wr = sh_ + dv / np.linalg.norm(dv) * Dm
    G[k, rhand] += wr - W
    G[k, I['RightForeArm']] = two_bone(sh_, wr, rl1, rl2, el0 + (el0 - (sh_ + W) / 2) * 0.5)

# ---- 33 landmarks
def lm33(k):
    g = G[k]; out = np.zeros((33, 3))
    Rk = Rg @ Ro[k][I['Head']]
    left, upv, fwd = Rk[:, 0], Rk[:, 1], Rk[:, 2]
    # the hinge and turn corrections rotated the head joints' positions but not their frames: rebuild the up axis
    upv2 = g[I['Head_end']] - g[I['Head']]; upv2 /= np.linalg.norm(upv2)
    fwd = fwd - upv2 * (fwd @ upv2); fwd /= np.linalg.norm(fwd); left = np.cross(fwd, upv2); upv = upv2  # golf axes are left-handed: this is the golfer's left
    sc = SCALE
    hc = g[I['Head_end']] + upv * 0.03 * sc
    out[0] = hc + fwd * 0.095 * sc - upv * 0.025 * sc
    for i, (lx, ux, fx) in zip(range(1, 7), [(0.018, 0.012, 0.085), (0.032, 0.012, 0.082), (0.045, 0.012, 0.074), (-0.018, 0.012, 0.085), (-0.032, 0.012, 0.082), (-0.045, 0.012, 0.074)]):
        out[i] = hc + (left * lx + upv * ux + fwd * fx) * sc
    out[7] = hc + left * 0.075 * sc; out[8] = hc - left * 0.075 * sc
    out[9] = hc + (left * 0.022 - upv * 0.06 + fwd * 0.085) * sc; out[10] = hc + (-left * 0.022 - upv * 0.06 + fwd * 0.085) * sc
    out[11], out[12] = g[I['LeftArm']], g[I['RightArm']]
    out[13], out[14] = g[I['LeftForeArm']], g[I['RightForeArm']]
    for side, (wi, pk, ix, tb) in (('Left', (15, 17, 19, 21)), ('Right', (16, 18, 20, 22))):
        # hands wrap the grip: knuckles run along the shaft, the pinky toward the butt, the thumb down the grip
        W = g[I[side + 'Hand']]; fa = fore_dir(g, side)
        al = fa + 0.3 * s[k]; al /= np.linalg.norm(al)
        sp = s[k] - al * (s[k] @ al); sp /= np.linalg.norm(sp) + 1e-9
        out[wi] = W
        out[ix] = W + (al * 0.085 + sp * 0.022) * sc
        out[pk] = W + (al * 0.075 - sp * 0.028) * sc
        out[tb] = W + (al * 0.06 + sp * 0.05) * sc
    out[23], out[24] = g[I['LeftUpLeg']], g[I['RightUpLeg']]
    out[25], out[26] = g[I['LeftLeg']], g[I['RightLeg']]
    out[27], out[28] = g[I['LeftFoot']], g[I['RightFoot']]
    for side, hl, tl in (('Left', 29, 31), ('Right', 30, 32)):
        A, Tt = g[I[side + 'Foot']], g[I[side + 'ToeBase_end']]
        fd = Tt - A; fd[2] = 0; fd /= np.linalg.norm(fd) + 1e-9
        out[hl] = A - fd * 0.06 * sc + np.array([0, 0, -0.05 * sc])
        out[tl] = Tt
    return out
LM = np.stack([lm33(k) for k in range(m)])

# ---- P1..P10
def first_cross(f, a, b):
    for k in range(a + 1, b + 1):
        if f(k - 1) < 0 <= f(k): return k
    return None
hz = lambda k: face_c[k, 2] - butt[k, 2]  # >0 when the head is above the butt
Ps = {'P1': oA}
Ps['P2'] = first_cross(lambda k: hz(k) + 0.0, oA, oTop)
Ps['P3'] = first_cross(lambda k: LM[k, 15, 2] - LM[k, 11, 2], oA, oTop)
Ps['P4'] = oTop
Ps['P5'] = first_cross(lambda k: LM[k, 11, 2] - LM[k, 15, 2], oTop, oImp)
Ps['P6'] = first_cross(lambda k: -hz(k), oTop, oImp)
Ps['P7'] = oImp
Ps['P8'] = first_cross(hz, oImp, oFin)
Ps['P9'] = first_cross(lambda k: LM[k, 16, 2] - LM[k, 12, 2], oImp, m - 1)
Ps['P10'] = min(m - 1, oFinA)
print('positions', Ps)

mEnd = min(m, Ps['P10'] + int(0.45 * FPS))
LM, butt, face_c, toe, face = LM[:mEnd], butt[:mEnd], face_c[:mEnd], toe[:mEnd], face[:mEnd]; m = mEnd
# ---- pack: 33 landmarks + butt + face centre + toe + face, 0.5 mm steps
q = np.concatenate([LM.reshape(m, -1), butt, face_c, toe * 0.1, face * 0.1], axis=1)
qi = np.round(q * 2000).astype(np.int16)
payload = {
    'fps': FPS, 'frames': m, 'stride': int(qi.shape[1]), 'scale': 0.0005, 'P': Ps,
    'ball': [round(float(x), 4) for x in ball], 'club': '7i', 'len': round(float(L), 3), 'lp': round(float(Lp), 3),
    'speed': round(float(hv[oImp]), 1),
    'source': 'CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), subject 64, trial ' + TRIAL + '; posture, tempo and club modelled by Tourline',
    'data': base64.b64encode(qi.tobytes()).decode(),
}
json.dump(payload, open(OUT, 'w'))
print('wrote', OUT, round(len(json.dumps(payload)) / 1024), 'KB')
