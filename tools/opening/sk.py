"""flat drawing of the swing from the front and from behind, to judge it. python sk.py out.png t|P.. """
import sys, numpy as np; from PIL import Image, ImageDraw; import swing as S
def draw(t, view, W=250, H=330, k=150):
    s = S.state(t); im = Image.new('RGB', (W, H), (236, 233, 226)); g = ImageDraw.Draw(im)
    def pr(q): return ((W / 2 - 10 * (view == 'f') + (q[0] if view == 'f' else -q[1] * 1 - .25) * k), H - 28 - q[2] * k, (-q[1] if view == 'f' else -q[0]))
    L, T_, M = (70, 120, 220), (225, 100, 130), (60, 60, 66); it = []
    def cap(a, b, r1, r2, c): it.append(((pr(a)[2] + pr(b)[2]) / 2, a, b, r1, r2, c))
    n, p = s['n'], s['p']; ch = n - s['Ch'][:, 2] * .2
    cap(p, ch, .125, .15, (205, 205, 210)); cap(s['lsh'] - s['Ch'][:, 2] * .05, s['rsh'] - s['Ch'][:, 2] * .05, .085, .085, (225, 225, 230)); cap(s['lhip'], s['rhip'], .09, .09, M); cap(n, s['hb'], .05, .05, (230, 190, 160)); hd = s['hb'] + s['Hd'][:, 2] * .11; cap(hd, hd, .12, .12, (230, 190, 160)); cap(hd + s['Hd'][:, 1] * .1 + s['Hd'][:, 2] * .05, hd + s['Hd'][:, 1] * .19 + s['Hd'][:, 2] * .04, .03, .02, (200, 60, 30))
    for q, c in (('l', L), ('r', T_)):
        cap(s[q + 'sh'], s[q + 'el'], .055, .042, c); cap(s[q + 'el'], s[q + 'wr'], .042, .032, c); cap(s[q + 'wr'], s[q + 'h'], .035, .04, c); cap(s[q + 'hip'], s[q + 'kn'], .085, .06, c); cap(s[q + 'kn'], s[q + 'an'], .06, .04, c); a = s[q + 'an'] - s[q + 'u'] * .045; cap(a - s[q + 'f'] * .05, a + s[q + 'f'] * .16, .035, .035, c)
    cap(s['hands'] - s['shaft'] * .1, s['head'], .012, .008, (20, 20, 20)); cap(s['head'], s['head'] + np.cross(s['shaft'], s['face']) * .06, .02, .025, (20, 20, 20))
    for d, a, b, r1, r2, c in sorted(it, key=lambda x: x[0]):
        A, B = np.array(pr(a)[:2]), np.array(pr(b)[:2])
        for o in (1.5, 0):
            for u in np.linspace(0, 1, 26): q = A + (B - A) * u; r = (r1 + (r2 - r1) * u) * k + o; g.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=(30, 30, 34) if o else c)
    b = pr((0.0, -.80, .02)); g.ellipse([b[0] - 4, b[1] - 4, b[0] + 4, b[1] + 4], fill='white', outline='black'); return im
if __name__ == '__main__':
    ts = [(x, S.P[x]) if x in S.P else (x, float(x)) for x in sys.argv[2:]]; o = Image.new('RGB', (len(ts) * 252, 662))
    for i, (n, t) in enumerate(ts):
        for j, v in enumerate('fd'): im = draw(t, v); ImageDraw.Draw(im).text((6, 4), n, fill='black'); o.paste(im, (i * 252, j * 332))
    o.save(sys.argv[1])
