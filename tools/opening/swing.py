"""A professional 7-iron swing, built from how tour players stand at P1 to P10 (src/data/reference.js) and joined by smooth curves.
Metres; x to the target, y away from the ball (the golfer faces -y), z up. Right-handed, 1.80 m tall. state(t): every joint, the club, all turns."""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
R = np.radians
#       P1    P2    P3    P4    P5    P6     P7    P8    P9    P9b   P10   hold
T = [0.00, 0.34, 0.49, 0.75, 0.880, 0.952, 0.994, 1.040, 1.090, 1.25, 1.67, 2.55]
NAMES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P9b', 'P10', 'end']; P = dict(zip(NAMES, T))
PRE = 3.0  # still at address this long before the club moves
class Curve:
    """through every knot, still at the ends; no overshoot past the top"""
    def __init__(s, v, kind='c'):
        v = np.asarray(v, float); t = np.array(T); s.f = CubicSpline(t, v, axis=0, bc_type='clamped') if kind == 'c' else PchipInterpolator(t, v, axis=0); s.a, s.b = v[0], v[-1]
    def __call__(s, t): return s.f(np.clip(t, T[0], T[-1]))
K = {
    # pelvis: turn (+ away from the target), lean of its axis toward the ball and toward the target, place
    'hturn': Curve([0, 14, 30, 46, 6, -26, -40, -50, -62, -82, -92, -92], 'p'),
    'hfwd': Curve([20, 19, 18, 17, 20, 17, 11, 8, 5, 1, 0, 0]), 'hside': Curve([0, 1, 1, 1, 2, -4, -9, -9, -7, -2, 0, 0]),
    'px': Curve([0, -.008, -.012, -.010, .045, .078, .100, .115, .130, .160, .178, .178], 'p'), 'pb': Curve([-.105, -.105, -.105, -.10, -.095, -.085, -.07, -.06, -.045, -.02, -.01, -.01], 'p'),
    'pz': Curve([.925, .922, .915, .900, .880, .893, .908, .925, .940, .945, .945, .945], 'p'),
    # chest: turn, lean of its axis toward the ball and toward the target
    'cturn': Curve([0, 38, 68, 93, 50, 15, -10, -42, -76, -112, -124, -117], 'p'),
    'cfwd': Curve([39, 38, 37, 34, 36, 35, 31, 27, 19, 5, 0, 0]), 'cside': Curve([-10, -5, -2, 1, -7, -18, -26, -28, -22, -8, -3, -3]),
    # the base of the neck, from the middle of the feet
    'nx': Curve([-.018, -.022, -.030, -.036, -.022, -.024, -.028, -.030, -.010, .075, .150, .152], 'p'), 'nb': Curve([.225, .222, .218, .210, .232, .232, .215, .20, .165, .07, .03, .03], 'p'),
    # the head: stays on the ball, then comes up with the chest to follow it
    'fturn': Curve([-2, 6, 14, 20, 12, 8, 8, 0, -22, -72, -92, -86], 'p'), 'fdown': Curve([44, 44, 44, 44, 46, 47, 47, 46, 40, 12, 2, 2], 'p'), 'froll': Curve([-3, -5, -8, -10, -14, -16, -18, -22, -24, -12, -3, -3]),
    # both hands together: which way they lie from the lead shoulder (made from the places below), how far out
    'reach': Curve([.625, .635, .635, .600, .615, .625, .628, .632, .600, .420, .345, .345], 'p'),
    # the shaft: its angle round the swing plane (-90 at the ball, 0 to the target, -180 away from it), and the plane's slope
    'phi': None, 'slope': Curve([60, 60, 62, 60, 48, 53, 62, 58, 54, 40, 24, 24], 'p'),
    'roll': Curve([0, 72, 88, 92, 86, 62, 0, -62, -88, -92, -92, -92], 'p'),
    # feet: how far the trail heel is up, how far each foot has turned
    'theel': Curve([0, 0, 0, 0, 4, 12, 22, 32, 44, 68, 78, 78], 'p'), 'tspin': Curve([0, 0, 0, 0, 2, 6, 12, 20, 32, 62, 74, 74], 'p'), 'lspin': Curve([0, 0, 0, 0, 0, 0, 0, 4, 8, 18, 22, 22], 'p'), 'lroll': Curve([0, 0, 1, 3, 0, 0, 0, -3, -7, -14, -16, -16], 'p'),
}
K['phi'] = Curve([-94, -180, -262, -347, -280, -186, -101, 0, 78, 190, 236, 226], 'c')
HANDS = [(.045, .345, .770), (-.300, .350, .830), (-.430, .190, 1.270), (-.370, -.050, 1.690), (-.390, .200, 1.180), (-.120, .360, .800), (.175, .360, .780), (.400, .330, .900), (.560, .100, 1.270), (.330, -.140, 1.560), (.200, -.270, 1.660), (.215, -.245, 1.615)]
rz = lambda a: np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
def axis(fwd, side):  # an axis leaned toward the ball and toward the target, degrees
    v = np.array([np.tan(R(side)), -np.tan(R(fwd)), 1.0]); return v / np.linalg.norm(v)
def frame(turn, fwd, side):
    """columns: to the lead side, forward (out of the chest), up the axis. Turn + is away from the target"""
    u = axis(fwd, side); l = rz(-R(turn)) @ np.array([1.0, 0, 0])
    # turned about its own leaning axis: the level line is carried onto the plane across the axis by the shortest way
    z = np.array([0, 0, 1.0]); c = np.cross(z, u); s = np.linalg.norm(c)
    if s > 1e-9: k = c / s; th = np.arctan2(s, u @ z); l = l * np.cos(th) + np.cross(k, l) * np.sin(th) + k * (k @ l) * (1 - np.cos(th))
    f = np.cross(l, u); f = -f if f @ np.cross(l, u) < 0 else f; return np.stack([l, np.cross(l, u) * 1.0, u], 1)
UA, FA, TH, SH, SP = .295, .255, .445, .435, .565  # upper arm, forearm, thigh, shin, spine
HW, SW, SDROP = .098, .185, .055; ANK = .085; STANCE = .225
def ik(a, b, l1, l2, pole):
    d = b - a; D = np.linalg.norm(d); D2 = min(D, (l1 + l2) * .9995); u = d / D; x = (l1 * l1 - l2 * l2 + D2 * D2) / (2 * D2); o = pole - u * (pole @ u); o /= np.linalg.norm(o); m = a + u * x + o * np.sqrt(max(0, l1 * l1 - x * x)); return m, a + u * D2, np.degrees(np.pi - np.arccos(np.clip((l1 * l1 + l2 * l2 - D2 * D2) / (2 * l1 * l2), -1, 1)))
def torso(t):
    g = lambda k: float(K[k](t)); Hp = frame(g('hturn'), g('hfwd'), g('hside')); Ch = frame(g('cturn'), g('cfwd'), g('cside')); p = np.array([g('px'), -g('pb'), g('pz')]); n = np.array([g('nx'), -g('nb'), 0]); n[2] = p[2] + np.sqrt(SP ** 2 - (n[0] - p[0]) ** 2 - (n[1] - p[1]) ** 2)
    c = n - Ch[:, 2] * SDROP; return p, Hp, n, Ch, c + Ch[:, 0] * SW, c - Ch[:, 0] * SW
# the hands' way, seen from the chest: that is what moves smoothly
_d = []
for t, h in zip(T, HANDS):
    p, Hp, n, Ch, ls, rs = torso(t); v = np.array([h[0], -h[1], h[2]]) - ls; _d.append(Ch.T @ (v / np.linalg.norm(v)))
ARM = Curve(_d)
def waggle(t):  # before the swing the wrists lift the club off the ground once and set it down again
    u = (t + .68) / .58; return -13 * np.sin(np.pi * u) ** 2 if 0 < u < 1 else 0
def shaft(t):
    a, s = R(float(K['phi'](t)) + waggle(t)), R(float(K['slope'](t))); e = np.array([0, np.cos(s), np.sin(s)]); d = np.array([np.cos(a), 0, 0]) + e * np.sin(a); nrm = np.cross(np.array([1.0, 0, 0]), e); tan = np.array([-np.sin(a), 0, 0]) + e * np.cos(a); q = R(float(K['roll'](t)))
    return d, tan * np.cos(q) + nrm * np.sin(q)  # along the shaft to the head; out of the face
CLUB = .875  # from between the hands to the sole
def foot(side, t):
    """ankle, heel-to-toe direction, up; the trail foot turns on its toe"""
    s = 1 if side == 'l' else -1; flare = 22 if side == 'l' else 8; a = R(flare) * s; g = lambda k: float(K[k](t)); base = np.array([s * STANCE, 0, ANK]); f0 = np.array([np.sin(a), -np.cos(a), 0])
    if side == 'l':
        f = rz(R(g('lspin'))) @ f0; heel = base - f0 * .03; ank = heel + f * .03; r = R(g('lroll')); lat = np.cross(f, [0, 0, 1.0]); up = np.array([0, 0, 1.0]) * np.cos(r) + lat * np.sin(r) * -1; return ank + (up - [0, 0, 1]) * ANK, f, up
    ball = base + f0 * .125 - np.array([0, 0, ANK - .012]); sp = R(g('tspin')); lift = R(g('theel')); f = rz(sp) @ f0; up0 = np.array([0, 0, 1.0]); fd = f * np.cos(lift) - up0 * np.sin(lift); up = up0 * np.cos(lift) + f * np.sin(lift); ball = ball + np.array([.115, 0, 0]) * (g('theel') / 78); return ball - fd * .125 + up * (ANK - .012), fd, up
CLEAR = PchipInterpolator([0, 1.10, 1.22, 1.33, 1.44, 1.56, 1.75, 9], [0, 0, .14, .43, .47, .33, .05, 0])
def state(t):
    p, Hp, n, Ch, ls, rs = torso(t); g = lambda k: float(K[k](t)); d = ARM(t); d = Ch @ (d / np.linalg.norm(d)); hands = ls + d * g('reach'); sd, fn = shaft(t)
    # past the full follow-through the shaft swings round behind the neck, not through it
    w = CLEAR(t); sd = sd - Ch[:, 1] * w; sd /= np.linalg.norm(sd); fn = fn - sd * (fn @ sd); fn /= np.linalg.norm(fn); hands = hands + Ch[:, 0] * w * .10 - Ch[:, 1] * w * .05
    lh, rh = hands - sd * .040, hands + sd * .045
    # wrists sit on the grip's upper side, back along each forearm
    w = np.clip((t - P['P8']) / (P['P9b'] - P['P8']), 0, 1); w = w * w * (3 - 2 * w); wb = np.clip(t / P['P4'], 0, 1); wb = wb * wb * (3 - 2 * wb)
    lp = Ch @ (np.array([.55, -.35, -.75]) * (1 - w) + np.array([.35, .30, -1.0]) * w); rp = Ch @ ((np.array([-.45, -.45, -.8])) * (1 - w) + np.array([.1, .75, -.75]) * w)
    # a shoulder blade gives a little when its hand is far away
    def give(s, h): v = h - s; D = np.linalg.norm(v); return s + v / D * max(0, D - (UA + FA + .075) * .992)
    ls, rs = give(ls, lh), give(rs, rh)
    def arm(s, h, pole):
        wr = h - (h - s) / np.linalg.norm(h - s) * .075; e, wr, b = ik(s, wr, UA, FA, pole); return e, wr, b
    le, lw, lb = arm(ls, lh, lp); re, rw, rb = arm(rs, rh, rp)
    lhip, rhip = p + Hp[:, 0] * HW, p - Hp[:, 0] * HW; o = {}
    la, lf, lu = foot('l', t); ra, rf, ru = foot('r', t); lf0 = lf * [1, 1, 0]; rf0 = rf * [1, 1, 0]; hf = Hp[:, 1] * [1, 1, 0]
    lk, la2, lkb = ik(lhip, la, TH, SH, lf0 * .8 + hf * .35 + np.array([0, 0, .1])); rk, ra2, rkb = ik(rhip, ra, TH, SH, rf0 / max(np.linalg.norm(rf0), .2) * .75 + hf * .4 + np.array([0, 0, .1]))
    yaw, dn, ro = R(g('fturn')), R(g('fdown')), R(g('froll')); fwd = rz(-yaw) @ np.array([0, -np.cos(dn), -np.sin(dn)]); lat = rz(-yaw) @ np.array([1.0, 0, 0]); up = np.cross(fwd, lat) * -1; up = np.cross(lat, fwd); up = up if up[2] > 0 or up @ Ch[:, 2] > 0 else -up; lat, up = lat * np.cos(ro) + up * np.sin(ro) * -1, up * np.cos(ro) + lat * np.sin(ro)
    nk = n + (Ch[:, 2] * .55 + up * .45) * .085; return dict(p=p, Hp=Hp, n=n, Ch=Ch, lsh=ls, rsh=rs, lel=le, rel=re, lwr=lw, rwr=rw, lh=lh, rh=rh, hands=hands, shaft=sd, face=fn, head=hands + sd * CLUB, lhip=lhip, rhip=rhip, lkn=lk, rkn=rk, lan=la, ran=ra, lf=lf, lu=lu, rf=rf, ru=ru, hb=nk, Hd=np.stack([lat, fwd, up], 1), bends=(lb, rb, lkb, rkb), miss=(np.linalg.norm(lw - (lh - (lh - ls) / np.linalg.norm(lh - ls) * .075)), np.linalg.norm(rw - (rh - (rh - rs) / np.linalg.norm(rh - rs) * .075)), np.linalg.norm(la - la2), np.linalg.norm(ra - ra2)))
# how far out the hands are: as far as the lead elbow's bend at that moment lets them (straight from the takeaway to past impact)
BEND = [7, 6, 7, 12, 10, 7, 5, 6, 16, 74, 108, 108]
for _ in range(6):
    v = []
    for t, b, r in zip(T, BEND, [float(K['reach'](t)) for t in T]):
        s_ = state(t); now = np.linalg.norm(s_['lwr'] - s_['lsh']); w_ = np.sqrt(UA ** 2 + FA ** 2 + 2 * UA * FA * np.cos(R(b))); v.append(r + (w_ - np.linalg.norm(s_['lh'] - s_['lsh']) + .075))
    K['reach'] = Curve(v, 'p')
if __name__ == '__main__':
    np.set_printoptions(precision=2, suppress=True); mph = lambda t: np.linalg.norm(state(t + 5e-4)['head'] - state(t - 5e-4)['head']) / 1e-3 / .44704
    for nme, t in P.items():
        s = state(t); a = (s['hands'] - s['lsh']); tilt = np.degrees(np.arcsin((s['lsh'] - s['rsh'])[2] / (2 * SW))); el = np.degrees(np.arcsin(a[2] / np.linalg.norm(a))); sa = np.degrees(np.arccos(np.clip(a @ -s['shaft'] / np.linalg.norm(a), -1, 1)))
        hd = s['hb'] + s['Hd'][:, 2] * .1; print(f"{nme:4} {t:.3f} elbows {s['bends'][0]:4.0f} {s['bends'][1]:4.0f}  knees {s['bends'][2]:4.0f} {s['bends'][3]:4.0f}  shoulders tilt {tilt:4.0f}  lead arm up {el:4.0f}  arm-shaft {sa:4.0f}  hands {s['hands']} club {s['head']} head {hd}  mph {mph(t):5.1f}  miss {np.array(s['miss'])}")
    ts = np.linspace(.8, 1.3, 26); print('mph', [round(mph(t)) for t in ts])
