"""The cartoon golfer: posed by swing.py, every shape made from distance fields. Clothes and arms are made anew for each picture; head, shoes, collar and club are solid."""
import bpy, numpy as np, math, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swing as S; from sdf import *; from mathutils import Matrix
lin = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5))
EMBER, VIOLET, CREAM, WHITE, INK, SKIN, HAIR = '#F0592B', '#6A4CE0', '#F3ECDC', '#FAF8F2', '#17151C', '#F4B490', '#5A3120'
def mat(name, col, rough=.6, sheen=0, sss=0, coat=0, metal=0, bump=0, bs=900, spec=.4):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; c = lin(col) if isinstance(col, str) else col; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Specular IOR Level'].default_value = spec; b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = .4; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .12
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (1, .32, .16); b.inputs['Subsurface Scale'].default_value = .022
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bs; n.inputs['Detail'].default_value = 2; g = nt.nodes.new('ShaderNodeBump'); g.inputs['Strength'].default_value = bump; g.inputs['Distance'].default_value = .001; tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs['Fac'], g.inputs['Height']); nt.links.new(g.outputs['Normal'], b.inputs['Normal'])
    return m
def setmesh(me, v, f):
    me.clear_geometry(); me.from_pydata(v.tolist(), [], f.tolist()); me.shade_smooth(); me.update()
def new(name, v, f, m, sub=0):
    me = bpy.data.meshes.new(name); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(m); setmesh(me, v, f); return o
def M4(o, B):
    M = np.eye(4); M[:3, :3] = B; M[:3, 3] = o; return M
def rot(a, k): k = nrm(k); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def seg(a, b, ref): z = nrm(b - a); x = ref - z * (ref @ z); x = nrm(x); return np.stack([x, np.cross(z, x), z], 1)
HEAD = dict(c=.146, k=1.12); SHOE = 1.16  # the middle of the skull, above the base of the head
# ---- the body's cross-sections: along the spine, 0 at the hips, 1 at the neck: half-width, half-depth, forward shift
SEC = np.array([[-.32, .090, .080, -.004], [-.16, .128, .106, -.012], [.0, .140, .114, -.012], [.16, .134, .104, -.004], [.30, .137, .104, .004], [.48, .156, .114, .010], [.66, .180, .126, .012], [.80, .180, .118, .004], [.92, .120, .086, -.006], [1.02, .066, .062, -.008], [1.10, .058, .058, -.006]])
class Body:
    """the trunk as a stack of ovals that twist from the hips to the chest"""
    def __init__(s, st):
        s.p, s.n = st['p'], st['n']; s.L = np.linalg.norm(s.n - s.p); s.ax = (s.n - s.p) / s.L; S_ = np.linspace(-.4, 1.2, 81); s.s = S_
        def smooth(u): u = np.clip(u, 0, 1); return u * u * (3 - 2 * u)
        w = smooth((S_ - .02) / .72); Hp, Ch = st['Hp'], st['Ch']; D = Ch @ Hp.T; ang = math.acos(np.clip((np.trace(D) - 1) / 2, -1, 1)); k = np.array([D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1]]); k = nrm(k) if np.linalg.norm(k) > 1e-6 else np.array([0, 0, 1.0]); s.tw = ang * np.sign(k[2])
        Fr = np.stack([rot(ang * u, k) @ Hp for u in w]); s.lat, s.fwd = Fr[:, :, 0], Fr[:, :, 1]; c0 = s.p; c1 = s.p + Hp[:, 2] * s.L * .38; c2 = s.n - Ch[:, 2] * s.L * .22; c3 = s.n; u = np.clip(S_, 0, 1)[:, None]; s.c = (1 - u) ** 3 * c0 + 3 * u * (1 - u) ** 2 * c1 + 3 * u * u * (1 - u) * c2 + u ** 3 * c3 + np.where(S_ < 0, S_, np.where(S_ > 1, S_ - 1, 0))[:, None] * s.L * s.ax
        from scipy.interpolate import PchipInterpolator as I; s.sec = np.stack([I(SEC[:, 0], SEC[:, i])(np.clip(S_, SEC[0, 0], SEC[-1, 0])) for i in (1, 2, 3)], 1)
    def loc(s, P):
        q = (P - s.p) @ s.ax / s.L; i = np.clip((q + .4) / .02, 0, 79.999); k = i.astype(int); u = (i - k)[:, None]; g = lambda A: A[k] * (1 - u) + A[k + 1] * u; r = P - g(s.c); se = g(s.sec); return q, np.einsum('ij,ij->i', r, g(s.lat)), np.einsum('ij,ij->i', r, g(s.fwd)) - se[:, 2], se[:, 0], se[:, 1]
    def d(s, P, e=2.35):
        q, x, y, a, b = s.loc(P); k = (np.abs(x / a) ** e + np.abs(y / b) ** e) ** (1 / e); m = np.sqrt((x * x + y * y) / np.maximum(k * k, 1e-9)); return q, (k - 1) * np.where(k > .05, m, b) * .92, x, y
def bounds(pts, pad): p = np.array(pts); return p.min(0) - pad, p.max(0) + pad
def hand(P, c, d, fn, side, r=1.0):
    """a fist round the grip. d: along the shaft to the head; side +1: the lead hand (palm on the target side), -1: the trail hand"""
    t = np.cross(d, fn); t = t if t @ np.array([0, 0, 1]) > -9 else t; o = fn * side; pt = lambda along, th, rad: c + d * along + (o * math.cos(math.radians(th)) + t * math.sin(math.radians(th))) * rad
    D = None; R = .030
    for i in range(4):
        al = (-.036 + .0245 * i) * r; fr = (.0128, .0140, .0138, .0130)[i] if side > 0 else (.0130, .0138, .0140, .0128)[i]; ths = (62, 18, -40, -95, -150, -188); rr = (.040, .040, .035, .030, .030, .029); f = chain(P, [pt(al, a, q) for a, q in zip(ths, rr)], [fr * 1.08, fr * 1.06, fr, fr * .98, fr * .95, fr * .86], .006); D = f if D is None else smin(D, f, .0045)
    Mx = np.stack([d, (o * math.cos(math.radians(45)) + t * math.sin(math.radians(45))), np.cross(d, (o * math.cos(math.radians(45)) + t * math.sin(math.radians(45))))], 1); D = smin(D, box(P, pt(-.004, 48, .034), (.049, .021, .034), .019, Mx), .014)
    th = chain(P, [pt(-.036, 78, .034), pt(.004, 104, .035), pt(.036, 112, .031), pt(.056, 112, .028)], [.021, .0175, .0150, .0128], .012); return smin(D, th, .008), pt(-.030, 50, .034)
class Golfer:
    def __init__(s):
        s.shirt = mat('shirt', EMBER, .72, sheen=.35, bump=.25, bs=1400); s.trs = mat('trousers', CREAM, .78, sheen=.25, bump=.25, bs=1200); s.skin = mat('skin', SKIN, .48, sss=.35, spec=.45); s.glove = mat('glove', WHITE, .55, bump=.2, bs=1500); s.vio = mat('violet', VIOLET, .55, sheen=.2); s.wht = mat('white', WHITE, .38, coat=.25); s.ink = mat('ink', INK, .5); s.hair = mat('hair', HAIR, .42, spec=.6); s.steel = mat('steel', (.62, .64, .68), .24, metal=1); s.dark = mat('mouth', (.16, .03, .03), .6); s.lip = mat('lip', '#D98068', .5, sss=.2)
        e = np.zeros((0, 3)), np.zeros((0, 3), int); s.soft = {k: new(k, *e, m) for k, m in dict(shirt=s.shirt, trousers=s.trs, belt=s.vio, arms=s.skin, neck=s.skin, glove=s.glove, socks=s.vio).items()}; s.solid = {}; s.makehead(); s.makeshoe(); s.makeclub(); s.makecollar()
    def add(s, bone, name, P, d, m): v, f = P.mesh(d); o = new(name, v, f, m); s.solid.setdefault(bone, []).append(o); return o
    # ---- head: x to the lead side, y out of the face, z up; the origin is the middle of the skull
    def makehead(s):
        G = Grid((-.19, -.17, -.20), (.19, .22, .21), .0032); P = G.P; ax = np.abs(P[:, 0]); Q = np.stack([ax, P[:, 1], P[:, 2]], 1)
        d = ell(P, (0, -.012, .030), (.121, .130, .122)); d = smin(d, ell(P, (0, .030, -.046), (.098, .090, .088)), .05); d = smin(d, box(P, (0, .046, -.098), (.056, .050, .032), .028), .045)  # skull, face, chin and jaw
        d = smin(d, ell(Q, (.058, .078, -.038), (.040, .036, .034)), .03); d = smax(d, -ell(Q, (.047, .150, .018), (.040, .044, .036)), .022)  # cheeks, eye hollows
        nose = smin(cap(P, (0, .108, .020), (0, .134, -.016), .010, .013), ball(P, (0, .143, -.024), .0170), .012); nose = smin(nose, ball(Q, (.0150, .131, -.029), .0095), .009); d = smin(d, nose, .014)
        ear = ell(Q, (.126, -.010, -.004), (.017, .030, .040), rot(-.35, (0, 0, 1))); ear = smax(ear, -ell(Q, (.143, -.002, .000), (.012, .018, .026), rot(-.35, (0, 0, 1))), .008); d = smin(d, ear, .010); d = s.lids(P, d)
        # the smile: a soft groove, with a corner in each cheek
        xs = np.linspace(-.040, .046, 15); sm = [(x, .0, -.079 + 9.5 * (x - .002) ** 2 + (.002 if x > .03 else 0)) for x in xs]; s.smile = []
        for x, _, z in sm:
            ys = np.linspace(.05, .16, 120); L = np.stack([np.full(120, x), ys, np.full(120, z)], 1); dd = s._skull(L); s.smile.append((x, float(np.interp(0, dd, ys)), z))
        g = chain(P, s.smile, [.0022] + [.0042] * 13 + [.0028], .003); calm = smax(d, -g, .006); s.add('head', 'calm', G, calm, s.skin)
        lipg = Grid((-.06, .04, -.10), (.07, .16, -.04), .0016); L = [(x, y - .0035, z) for x, y, z in s.smile]; s.add('head', 'calmlips', lipg, chain(lipg.P, L, [.0012] + [.0030] * 13 + [.0016], .003), s.dark)
        def mouth(P, g=0): x, z = P[:, 0], P[:, 2]; up = -.0665 + 4.2 * x * x; lo = -.0985 + 15.5 * x * x; return smax(smax(z - up, lo - z, .004) - g, .055 - P[:, 1], .004)
        hole = smax(mouth(P), -(d + .014), .003); s.add('head', 'grin', G, smax(d, -hole, .005), s.skin); m = Grid((-.065, .02, -.115), (.065, .16, -.035), .0016); ds = s._skull(m.P); up = -.0665 + 4.2 * m.P[:, 0] ** 2
        s.add('head', 'grinteeth', m, smax(smax(np.abs(ds + .0085) - .0030, mouth(m.P, .001), .002), up - .0145 - m.P[:, 2], .003), s.wht); s.add('head', 'grindark', m, smax(np.abs(ds + .0150) - .0022, mouth(m.P, .004), .002), s.dark); s.add('head', 'grintongue', m, smax(smax(np.abs(ds + .0112) - .0028, mouth(m.P, .001), .002), smin(m.P[:, 2] + .0850 + 6 * m.P[:, 0] ** 2, m.P[:, 2] * 0 + .02, .002), .003), mat('tongue', '#D9605A', .4, sss=.2))
        # eyes
        EY = np.array([.0445, .092, .010]); ER = .0360; s.EY, s.ER = EY, ER; gz = nrm((0, 1, -.10))
        for sd in (1, -1):
            c = EY * [sd, 1, 1]; g = Grid(c - .042, c + .042, .0021); s.add('head', 'eye', g, ball(g.P, c, ER), mat('eye', '#FFFFFF', .12, coat=.6))
            look = nrm(gz + np.array([-.05 * sd, 0, 0])); e = Grid(c - .042, c + .042, .0012); r = np.linalg.norm(np.cross(e.P - c, look), axis=1); fr = (e.P - c) @ look
            for nme, rad, up, col in (('iris', .0200, .0009, '#5B3A22'), ('pupil', .0118, .0016, '#0B0A10')): s.add('head', nme, e, smax(np.abs(ball(e.P, c, ER + up * .5)) - up * .5 - .0004, smax(r - rad, -fr, .001), .0012), mat(nme, col, .1, coat=1))
            hl = c + nrm(look + np.array([.20, 0, .24])) * (ER + .0016); s.add('head', 'glint', e, ball(e.P, hl, .0036), mat('glint', (1, 1, 1), .2)); 
            up_ = nrm((.03 * sd, -.30, 1)); l = Grid(c - .048, c + .048, .0020)
            lash = [c + rot(a * sd, (0, -1, 0)) @ np.array([0, 0, 0]) for a in (0,)]; an = np.linspace(-1.05, 1.15, 13); pl = []
            for a in an:
                dirv = np.array([math.sin(a) * sd, math.cos(a), 0]); u = up_; w = dirv - u * (dirv @ u); w = nrm(w); pl.append(c + u * .0165 + w * math.sqrt((ER + .0052) ** 2 - .0165 ** 2))
            s.add('head', 'lash', l, chain(l.P, pl, [.0010] + [.0020] * 6 + [.0026] * 5 + [.0016], .002), s.ink)
            b = [np.array([sd * x, y, z]) for x, y, z in ((.019, .124, .064), (.041, .127, .0745), (.064, .115, .0755), (.086, .091, .062))]; bg = Grid(np.min(b, 0) - .02, np.max(b, 0) + .02, .0020); s.add('head', 'brow', bg, chain(bg.P * 1.0, b, [.0070, .0088, .0076, .0040], .010), s.hair)
        # hair: sides and back under the band, a swept top above it
        H = Grid((-.18, -.19, -.13), (.18, .19, .25), .0034); P = H.P; Q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], 1); base = smin(ell(P, (0, -.020, .034), (.130, .137, .128)), ell(P, (0, -.055, -.020), (.112, .090, .078)), .04); face = ell(P, (0, .120, -.035), (.112, .105, .112)); base = smax(base, -face, .012); base = smax(base, -(P[:, 2] + .058 + .30 * (P[:, 1] + .1)), .022); base = smax(base, smax(P[:, 1] - .070, -np.abs(P[:, 2] - .07) - .1, .01), .01) if False else base; base = smax(base, smin(P[:, 1] - .060, .108 - P[:, 2], .01), .012); base = smax(base, -ell(Q, (.140, .006, -.018), (.034, .036, .046)), .010); base = smin(base, cap(Q, (.121, .034, .02), (.116, .040, -.030), .011, .006), .012)
        rng = np.random.default_rng(3); top = None
        for i, (x0, y0, z0, x1, y1, z1, x2, y2, z2, r) in enumerate([(-.07, -.02, .115, -.05, .07, .172, .045, .118, .178, .036), (-.03, -.05, .125, .00, .05, .188, .085, .085, .172, .036), (.03, -.06, .12, .06, .02, .176, .118, .045, .140, .033), (-.085, -.04, .095, -.095, .045, .150, -.035, .112, .160, .031), (.0, -.10, .11, .05, -.06, .165, .115, -.02, .135, .034), (-.06, -.10, .10, -.02, -.09, .160, .06, -.085, .150, .034), (.02, -.135, .07, .05, -.13, .115, .095, -.09, .112, .030), (-.08, -.09, .07, -.10, -.03, .12, -.075, .05, .150, .030)]):
            u = np.linspace(0, 1, 9)[:, None]; c = (1 - u) ** 2 * np.array([x0, y0, z0]) + 2 * u * (1 - u) * np.array([x1, y1, z1]) + u * u * np.array([x2, y2, z2]); rr = r * np.array([.8, .95, 1, 1, .95, .82, .62, .38, .12]); l = chain(P, c, rr * 1.06, .016); m = c[4]; ax_ = nrm(c[-1] - c[0]); e1 = nrm(np.cross(ax_, (0, 0, 1))); e2 = np.cross(e1, ax_); q_ = P - m; an = np.arctan2(q_ @ e2, q_ @ e1); pr = np.linalg.norm(np.cross(q_, ax_), axis=1); l = l + .0012 * np.sin(an * 11 + i) * np.clip((pr - .012) / .016, 0, 1); top = l if top is None else smin(top, l, .015)
        s.add('head', 'hair', H, smin(base, top, .012), s.hair)
        # the visor: a band round the head and a curved peak
        V = Grid((-.19, -.20, .03), (.19, .30, .18), .0026); P = V.P; n = nrm((0, -.16, 1)); c0 = np.array([0, -.015, .096]); z = (P - c0) @ n; rr = np.sqrt((P[:, 0] / .131) ** 2 + ((P[:, 1] + .012) / .141) ** 2); shell = np.abs(rr - 1) * .134 - .0045; band = smax(shell, np.abs(z) - .0185, .005)
        s.add('head', 'band', V, band, s.vio); y = P[:, 1] - .10; dome = z + .016 + 1.9 * P[:, 0] ** 2 + .22 * np.maximum(y, 0) + .3 * np.maximum(y, 0) ** 2; out = np.sqrt((P[:, 0] / .118) ** 2 + ((P[:, 1] - .070) / .150) ** 2) - 1; peak = smax(smax(np.abs(dome) - .0038, out * .11, .006), -(rr - .985) * .134, .004); s.add('head', 'peak', V, smax(peak, -(P[:, 1] - .015), .004), s.vio)
        # the app's mark on the band: a ring over a dot
        def on(x, zz): yy = .141 * math.sqrt(1 - (x / .131) ** 2) - .012; p = np.array([x, yy + .0055, 0]); p[2] = .096 + zz + .16 * (p[1] + .015); return p
        k = Grid((-.03, .10, .07), (.03, .16, .15), .0011); a = np.linspace(0, 2 * np.pi, 25); s.add('head', 'mark', k, np.minimum(chain(k.P, [on(.0095 * math.cos(q), .0035 + .0095 * math.sin(q)) for q in a], [.0026] * 25, .001), ball(k.P, on(0, -.0130), .0036)), s.wht)
    def lids(s, P, d):
        """a shell of skin over each eye, open in an almond, grown into the face"""
        for sd in (1, -1):
            c = np.array([.0445 * sd, .092, .010]); q = P - c; R = np.linalg.norm(q, axis=1); up_ = nrm((.03 * sd, -.30, 1)); lo_ = nrm((.05 * sd, .30, 1)); gap = smax(q @ up_ - .0170, -(q @ lo_) - .0185, .004); d = smin(d, R - (.0360 + .0052), .010); d = smax(d, -smax(gap, -(q[:, 1] - .004), .003), .003)
        return d
    def _skull(s, P):
        ax = np.abs(P[:, 0]); Q = np.stack([ax, P[:, 1], P[:, 2]], 1); d = ell(P, (0, -.012, .030), (.121, .130, .122)); d = smin(d, ell(P, (0, .030, -.046), (.098, .090, .088)), .05); d = smin(d, box(P, (0, .046, -.098), (.056, .050, .032), .028), .045); return smin(d, ell(Q, (.058, .078, -.038), (.040, .036, .034)), .03)
    # ---- shoe: x across, y to the toe, z up; the origin is the ankle, the ground is at -ANK
    def makeshoe(s):
        for sd, bn in ((1, 'lf'), (-1, 'rf')):
            G = Grid((-.085, -.12, -.09), (.085, .235, .07), .0030); P = G.P * [sd, 1, 1]; g = -S.ANK; y = P[:, 1]; w = np.interp(y, [-.09, -.03, .05, .12, .18, .215], [.040, .043, .044, .053, .047, .030]); cx = np.interp(y, [-.09, .05, .14, .21], [0, .002, -.002, -.010]); x = P[:, 0] - cx; lx = np.maximum(np.abs(x) - (w - .018), 0); ly = np.maximum(np.maximum(-.062 - y, y - .182), 0); r = np.sqrt(lx ** 2 + ly ** 2) - .028; z = P[:, 2] - g
            sole = smax(r, np.abs(z - .013) - .013, .006); topz = np.interp(y, [-.09, -.05, .0, .035, .08, .14, .20], [.088, .098, .100, .096, .078, .058, .046]); up = smax(smax(r + .003, z - topz, .034), .012 - z, .006); hole = smax(np.sqrt((x / .034) ** 2 + ((y + .008) / .050) ** 2) * .034 - .034, .082 - z, .006); up = smax(up, -hole, .008)
            s.add(bn, 'sole', G, sole, s.wht); s.add(bn, 'upper', G, up, s.wht); 
            tab = smax(smax(np.abs(up) - .0022, y + .050, .003), np.abs(z - .058) - .026, .004); s.add(bn, 'tab', G, tab, s.vio); st = smax(np.abs(r) - .0016, np.abs(z - .0185) - .0032, .002); s.add(bn, 'line', G, st, s.vio)
            la = None
            for yy in (.048, .066, .084, .102):
                zz = np.interp(yy, [.035, .08, .14], [.096, .0785, .060]) + g - .001; c = [np.array([sx * .021, yy + abs(sx) * .005, zz - .0062 * sx * sx]) for sx in (-1, -.5, 0, .5, 1)]; q = chain(P, c, [.0034] * 5, .002); la = q if la is None else np.minimum(la, q)
            s.add(bn, 'laces', G, la, s.vio)
    # ---- club: z down the shaft from the hands, x out of the face, y up the face (toward the toe is -y… the heel is at the shaft)
    def makeclub(s):
        C = S.CLUB; G = Grid((-.02, -.02, -.13), (.02, .02, .16), .0022); s.add('club', 'grip', G, cap(G.P, (0, 0, -.105), (0, 0, .135), .0150, .0118), s.ink); g = Grid((-.012, -.012, .12), (.012, .012, C), .0021); s.add('club', 'shaft', g, cap(g.P, (0, 0, .13), (0, 0, C - .03), .0062, .0052), s.steel); g = Grid((-.012, -.012, C - .11), (.012, .012, C - .02), .0016); s.add('club', 'ferrule', g, cap(g.P, (0, 0, C - .095), (0, 0, C - .07), .0072, .0076), s.ink)
        g = Grid((-.03, -.105, C - .075), (.03, .03, C + .02), .0018); P = g.P; toe = -P[:, 1]; z = P[:, 2] - C; lo = np.radians(32); xx = P[:, 0] * math.cos(lo) - z * math.sin(lo) - .006; hgt = np.interp(toe, [0, .02, .085], [.020, .032, .056]); low = z - .004; hi = -(z + hgt); out = smax(smax(low, hi, .012), smax(toe - .086, -toe - .012, .010), .016); th = np.abs(xx) - np.interp(z, [-.05, -.012, .004], [.0035, .0055, .0095]); hd = smax(out, th, .004); hd = smin(hd, cap(P, (0, 0, C - .072), (0, 0, C - .012), .0078, .0082), .010); s.add('club', 'iron', g, hd, s.steel)
        lines = None
        for k in range(5):
            zz = C - .010 - k * .0075; x = (0.0055 + (zz - C) * math.sin(lo) + .006) / math.cos(lo) + .0005; q = cap(P, (x, -.022, zz), (x, -.058, zz), .0010); lines = q if lines is None else np.minimum(lines, q)
        s.add('club', 'lines', g, lines, s.ink)
    # ---- collar and buttons: the chest's frame, origin at the base of the neck
    def makecollar(s):
        G = Grid((-.13, -.12, -.09), (.13, .15, .06), .0026); P = G.P; y = P[:, 1] + .004; r = np.sqrt((P[:, 0] / 1.04) ** 2 + y ** 2); th = np.arctan2(np.abs(P[:, 0]), y); z = P[:, 2] - .16 * -y; front = np.exp(-(th / .75) ** 2); fold = np.abs(r - (.074 - .62 * np.minimum(z - .020, 0) * .9)) - .0045; d = smax(smax(fold, z - .022, .008), -(z + .020 + .030 * front), .004); d = smax(d, -(np.abs(P[:, 0]) - .004 - .50 * np.maximum(.018 - z, 0) * (y > 0)) * .85 + np.where(y > 0, 0, -1), .003); s.add('chest', 'collar', G, d, s.shirt)
    def bones(s, st):
        B = [('hips', M4(st['p'], st['Hp']), st['p'] - st['Hp'][:, 2] * .05, st['p'] + st['Hp'][:, 2] * .12, .13), ('chest', M4(st['n'], st['Ch']), st['n'] - st['Ch'][:, 2] * .28, st['n'] - st['Ch'][:, 2] * .05, .15), ('head', M4(st['hb'], st['Hd']), st['hb'], st['hb'] + st['Hd'][:, 2] * .1, .06)]
        for k in 'lr':
            sh, el, wr, hi, kn, an = (st[k + j] for j in ('sh', 'el', 'wr', 'hip', 'kn', 'an')); B += [(k + 'u', M4(sh, seg(sh, el, wr - sh)), sh, el, .045), (k + 'f', M4(el, seg(el, wr, sh - el)), el, wr, .037), (k + 't', M4(hi, seg(hi, kn, an - hi + st['Hp'][:, 1] * -.3)), hi, kn, .08), (k + 's', M4(kn, seg(kn, an, st[k + 'f'])), kn, an, .06)]
        B.append(('club', M4(st['hands'], np.stack([st['face'], np.cross(st['shaft'], st['face']), st['shaft']], 1)), st['hands'] - st['shaft'] * .09, st['hands'] + st['shaft'] * .1, .035)); return B
    USE = dict(shirt=('hips', 'chest', 'lu', 'ru'), trousers=('hips', 'lt', 'ls', 'rt', 'rs'), belt=('hips', 'chest'), arms=('lu', 'lf', 'ru', 'rf', 'club'), neck=('chest', 'head'), glove=('lf', 'club'), socks=('ls', 'rs'))
    def velocity(s, k, v, A, C, dt):
        W, D = [], []
        for (n, a, p, q, r_), (_, c, *_) in zip(A, C):
            if n not in s.USE[k]: continue
            W.append(np.exp(-np.maximum(cap(v, p, q, r_), 0) / .022)); M = c @ np.linalg.inv(a); D.append(v @ (M[:3, :3] - np.eye(3)).T + M[:3, 3])
        W = np.array(W) + 1e-9; W /= W.sum(0); return np.einsum('bi,bij->ij', W, np.array(D)) / dt
    def pose(s, t, speed=0, grin=None, look=None, fps=30):
        """speed: how fast the swing's clock runs in the film, for the blur; look: the point the eyes follow"""
        grin = t > S.P['P9'] if grin is None else grin
        st = S.state(t); s.st = st; V = {}; B = Body(st)
        # trousers
        pts = [st[k] for k in ('lhip', 'rhip', 'lkn', 'rkn', 'lan', 'ran')] + [st['p'] + B.ax * .14]; hf, U = st['Hp'][:, 1], st['Ch'][:, 2]; J = lambda k, *n: [st[k + x] for x in n]
        def trousers(P):
            q, d, *_ = B.d(P); d = smax(d, (q - .185) * B.L, .006); d = smax(d, -(q + .20) * B.L, .05)
            for i, k in enumerate('lr'):
                h, kn, an = J(k, 'hip', 'kn', 'an'); sd = nrm(kn - an); hem = an + sd * .035; hb = nrm(h - kn); leg = cap(P, h - hb * .015, kn, .086, .063); shin = smax(cap(P, kn, hem - sd * .03, .063, .064), -plane(P, hem, sd), .004); shin = smax(shin, -smax(cap(P, hem - sd * .05, hem + sd * .03, .046), plane(P, hem + sd * .02, sd), .01), .004); d = smin(d, smin(leg, shin, .012), .040 if i == 0 else .030)
                d = smin(d, ell(P, h - hf * .047 - hb * .005 - st['Hp'][:, 2] * .01, (.071, .062, .080), st['Hp']), .05)
            return d
        V['trousers'] = Grid(*bounds(pts, .15), .0070).band(trousers)
        q0 = B.p + B.ax * B.L * .19
        def belt(P): q, d, *_ = B.d(P); return smax(np.abs(d - .001) - .008, np.abs(q - .188) * B.L - .0165, .005)
        V['belt'] = Grid(q0 - .21, q0 + .21, .0045).band(belt)
        pts = [st['n'], st['p'] + B.ax * .08, *(st[k + 'sh'] for k in 'lr'), *(st[k + 'sh'] + (st[k + 'el'] - st[k + 'sh']) * .7 for k in 'lr')]; tw = np.clip(B.tw, -1.3, 1.3)
        def shirt(P):
            q, d, x, y = B.d(P); d = d - .010 * np.exp(-((q - .255) / .055) ** 2)  # a little loose above the belt
            d = d + .0032 * tw * np.sin(np.arctan2(y, x) * 3 + q * 26 * np.sign(tw)) * np.exp(-((q - .42) / .20) ** 2)  # folds that wind with the turn
            d = smax(d, -(q - .195) * B.L, .010); d = smax(d, (q - 1.0) * B.L, .010)
            for k in 'lr':
                a, e = J(k, 'sh', 'el'); u = nrm(e - a); end = a + u * .175; d = smin(d, cap(P, st['n'] - U * .058, a, .066, .066), .045); sl = smax(cap(P, a, end, .068, .071), plane(P, end, u), .005); sl = smax(sl, -smax(cap(P, end - u * .06, end + u * .05, .060, .063), -plane(P, end - u * .045, u), .01), .004); d = smin(d, sl, .035)
            return d
        V['shirt'] = Grid(*bounds(pts, .15), .0062).band(shirt)
        # arms, trail hand, glove
        shd, fn = st['shaft'], st['face']; hl, hr = st['hands'] - shd * .046, st['hands'] + shd * .046; pc = []
        for k in 'lr':
            a, e, w = J(k, 'sh', 'el', 'wr'); u, f = nrm(e - a), nrm(w - e); pc.append(Grid(*bounds([a, e, w], .07), .0055).band(lambda P: chain(P, [a + u * .06, a + u * .17, e - u * .02, e + f * .07, e + f * .17, w], [.046, .048, .041, .0455, .036, .0295], .02)))
        def fist(h, sd, w, e, ext):
            def F(P): D, heel = hand(P, h, shd, fn, sd); f = nrm(w - e); return smin(D, chain(P, [w - f * ext, w, heel], [.0335 if ext < .05 else .0305, .0310, .0290], .015), .018)
            return Grid(h - .115, h + .115, .0031).band(F)
        V['glove'] = fist(hl, 1, st['lwr'], st['lel'], .030); pc.append(fist(hr, -1, st['rwr'], st['rel'], .055)); n = np.cumsum([0] + [len(p[0]) for p in pc]); V['arms'] = np.concatenate([p[0] for p in pc]), np.concatenate([p[1] + m for p, m in zip(pc, n)])
        # neck and socks
        hb, H = st['hb'], st['Hd']; hc = hb + H[:, 2] * HEAD['c']; V['neck'] = Grid(*bounds([st['n'], hc], .1), .0055).band(lambda P: chain(P, [st['n'] - U * .06, st['n'] + U * .01, hb + H[:, 2] * .05 - H[:, 1] * .015], [.080, .061, .062], .02)); so = []
        for k in 'lr': an = st[k + 'an']; u = nrm(st[k + 'kn'] - an); G = Grid(*bounds([an, an + u * .1], .06), .005); so.append(G.mesh(cap(G.P, an - st[k + 'u'] * .01, an + u * .10, .036, .040)))
        V['socks'] = np.concatenate([so[0][0], so[1][0]]), np.concatenate([so[0][1], so[1][1] + len(so[0][0])])
        e = 1e-3; b0, b1 = s.bones(S.state(t - e)), s.bones(S.state(t + e))
        for k, (v, f) in V.items():
            me = s.soft[k].data; setmesh(me, v, f)
            if speed: a = me.attributes.get('velocity') or me.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', (s.velocity(k, v, b0, b1, 2 * e) * speed).astype(np.float32).ravel())
        Z = lambda st: dict(head=M4(st['hb'] + st['Hd'][:, 2] * HEAD['c'], st['Hd']), chest=M4(st['n'], st['Ch']), lf=M4(st['lan'], np.stack([np.cross(st['lf'], st['lu']), st['lf'], st['lu']], 1)), rf=M4(st['ran'], np.stack([np.cross(st['rf'], st['ru']), st['rf'], st['ru']], 1)), club=M4(st['hands'], np.stack([st['face'], np.cross(st['shaft'], st['face']), st['shaft']], 1)))
        half = speed / fps * .25; Zs = [Z(st)] if not speed else [Z(S.state(t - half)), Z(st), Z(S.state(t + half))]
        eye = np.eye(4)
        if look is not None:
            M = Zs[len(Zs) // 2]['head']; c = np.array([0, s.EY[1], s.EY[2]]); q = nrm((M[:3, :3].T @ (np.asarray(look) - M[:3, 3])) / HEAD['k'] - c); g0 = nrm((0, 1, -.10)); k = np.cross(g0, q); a = math.asin(min(1, np.linalg.norm(k))); eye[:3, :3] = rot(min(a, .42), k) if a > 1e-4 else eye[:3, :3]
        for i, Z_ in enumerate(Zs):
            for b, M in Z_.items():
                for o in s.solid[b]:
                    K = np.eye(4)
                    if b == 'head':
                        K[:3, :3] *= HEAD['k']; n = o.name; o.hide_render = (n.startswith('grin') and not grin) or (n.startswith('calm') and grin)
                        if n.split('.')[0] in ('iris', 'pupil', 'glint'): c = s.EY * [1 if '.' not in n else -1, 1, 1]; T_, U_ = np.eye(4), np.eye(4); T_[:3, 3] = c; U_[:3, 3] = -c; K = K @ T_ @ eye @ U_
                    if b in ('lf', 'rf'): K[:3, :3] *= SHOE; K[2, 3] = S.ANK * (SHOE - 1)
                    o.matrix_world = Matrix((M @ K).tolist())
                    if speed: o.rotation_mode = 'QUATERNION'; f = 1 + (i - 1) * .25; o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f); o.keyframe_insert('scale', frame=f)
        return st
