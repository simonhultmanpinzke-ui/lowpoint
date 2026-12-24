"""Grade: haze, bloom, flare, tone, grain. python post.py indir outdir [files...]"""
import sys, os, glob, json, numpy as np, OpenEXR
from PIL import Image
from scipy import ndimage as nd
IN, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True); from concurrent.futures import ProcessPoolExecutor as X
def rd(f):
    with OpenEXR.File(f, separate_channels=True) as e:
        c = e.parts[0].channels if len(e.parts) == 1 else {k: v for p in e.parts for k, v in p.channels.items()}
        g = lambda s: np.asarray(next(v.pixels for k, v in c.items() if k.endswith(s)), np.float32); return np.stack([g('Combined.' + k) for k in 'RGB'], -1), next((np.asarray(v.pixels, np.float32) for k, v in c.items() if 'Mist' in k), None)
def tone(x):  # a filmic curve (Hable-like) per channel, some of the hue kept
    a, b, c, d, e = 2.51, .03, 2.43, .59, .14; f = lambda v: np.clip((v * (a * v + b)) / (v * (c * v + d) + e), 0, 1); L = x.max(-1, keepdims=True) + 1e-6; return .72 * f(x) + .28 * (x / L) * f(L)
def one(f):
    n = os.path.basename(f)[:-4]; C, M = rd(f); J = json.load(open(f[:-4] + '.json')); H, W = C.shape[:2]; sc = H / 844; C = np.clip(np.nan_to_num(C), 0, 60)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); sx, sy, sz = J['sun']; sx *= W; sy *= H; R = np.hypot(x - sx, y - sy) / max(H, W); on = sz > 0; glow = np.exp(-R / .22) if on else np.zeros((H, W), np.float32)
    haze = np.array([1.0, .66, .42]) * .62 + glow[..., None] * np.array([1.6, .85, .36]) * .6; el = np.degrees(np.arctan((J['hor'] - y / H) / J['f'])); near = np.clip(M, 0, 1) ** .72 * .62; far = .56 * np.exp(-(np.clip(el, 0, 90) / 24) ** 2); m = nd.gaussian_filter(np.where(M < .995, near, np.maximum(far, 0)), 1.6 * sc)[..., None]; C = C * (1 - m) + haze * m
    fly = J['shot'] == 'fly'; C = C * (1.42 if not fly else .98)
    if fly: C = C * np.array([1.06, .94, .80])
    br = np.clip(C - 1.0, 0, 8); bl = sum(w * nd.gaussian_filter(br, (s * sc, s * sc, 0)) for s, w in ((4, .16), (16, .12), (54, .10))); C = C + bl * np.array([1.05, .95, .82])
    if on:
        vis = J.get('vis', 1); C += glow[..., None] ** 1.6 * np.array([1.0, .52, .22]) * .30 * vis
    if fly:
        sky = nd.gaussian_filter((M >= .995).astype(np.float32), 2 * sc); C += (np.exp(-(R / .021) ** 2) * 9 + np.exp(-R / .05) * 1.1)[..., None] * np.array([1.0, .80, .50]) * (sky * .9 + .1)[..., None]
    v = 1 - .30 * np.clip(np.hypot((x / W - .5) * (.9 if W < H else 1.05), (y / H - .5) * 1.0) * 1.35, 0, 1) ** 2.2; C *= v[..., None]
    T = tone(C * .82); g = np.where(T <= .0031308, 12.92 * T, 1.055 * T ** (1 / 2.4) - .055)
    L = g.mean(-1, keepdims=True); g = L + (g - L) * 1.06; g += (1 - L) ** 3 * np.array([-.004, .004, .016]) + L ** 2 * np.array([.012, .002, -.014])
    bl = nd.gaussian_filter(g, (1.1, 1.1, 0)); g = g + .28 * (g - bl)
    r = np.random.default_rng(int(n[1:])); gr = nd.gaussian_filter(r.normal(size=(H, W)), .6) * .017; g += (gr * (1 - .55 * L[..., 0]))[..., None]
    Image.fromarray((np.clip(g, 0, 1) * 255 + r.uniform(0, 1, g.shape)).clip(0, 255).astype(np.uint8)).save(f'{OUT}/{n}.png')
if __name__ == '__main__':
    fs = sys.argv[3:] or [f for f in sorted(glob.glob(IN + '/f*.exr')) if not os.path.exists(f'{OUT}/{os.path.basename(f)[:-4]}.png')]
    with X(4) as p: list(p.map(one, fs))
