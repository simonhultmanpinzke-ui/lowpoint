"""Smooth shapes from distance fields: say how far every point of a grid is from the surface, then take the skin at zero."""
import numpy as np; from skimage.measure import marching_cubes
class Grid:
    def __init__(s, lo, hi, h):
        s.lo, s.h = np.asarray(lo, float), h; n = np.maximum(np.ceil((np.asarray(hi) - s.lo) / h).astype(int) + 1, 4); s.n = n; ax = [s.lo[i] + h * np.arange(n[i]) for i in range(3)]; s.P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3).astype(np.float32)
    def mesh(s, d):
        v, f, _, _ = marching_cubes(d.reshape(s.n).astype(np.float32), 0.0); return v * s.h + s.lo, f[:, ::-1]
    def band(s, f, m=4):
        """the same skin, but only points near it are worked out in full: f(points) gives the distance"""
        n = s.n; k = [np.unique(np.r_[np.arange(0, x, m), x - 1]) for x in n]; G = s.P.reshape(*n, 3); dc = f(G[np.ix_(*k)].reshape(-1, 3)).reshape([len(x) for x in k]); a = np.abs(dc); sh = tuple(x - 1 for x in dc.shape); lo = np.full(sh, 9.0); 
        for i in (0, 1):
            for j in (0, 1):
                for l in (0, 1): lo = np.minimum(lo, a[i:sh[0] + i, j:sh[1] + j, l:sh[2] + l])
        near = lo < s.h * m * 1.25; ix = [np.minimum(np.arange(x) // m, len(q) - 2) for x, q in zip(n, k)]; M = near[np.ix_(*ix)]; M = M | False
        for ax in range(3): M = M | np.roll(M, 1, ax) | np.roll(M, -1, ax)
        d = dc[np.ix_(*ix)].astype(np.float32).copy(); d[M] = f(G[M]); return s.mesh(d)
nrm = lambda v: np.asarray(v, float) / np.linalg.norm(v)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def cap(P, a, b, r1, r2=None):
    r2 = r1 if r2 is None else r2; a, b = np.asarray(a, np.float32), np.asarray(b, np.float32); ab = b - a; h = np.clip((P - a) @ ab / max(ab @ ab, 1e-9), 0, 1); h = h.astype(np.float32); return np.linalg.norm(P - a - h[:, None] * ab, axis=1) - (r1 + (r2 - r1) * h)
def ball(P, c, r): return np.linalg.norm(P - np.asarray(c, np.float32), axis=1) - r
def ell(P, c, r, M=None):
    q = P - np.asarray(c, np.float32); q = q @ np.asarray(M, np.float32) if M is not None else q; r = np.asarray(r, np.float32); k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def box(P, c, half, r, M=None):
    q = P - np.asarray(c, np.float32); q = q @ np.asarray(M, np.float32) if M is not None else q; q = np.abs(q) - (np.asarray(half, np.float32) - r); return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
def chain(P, pts, rs, k=.02):
    d = None
    for i in range(len(pts) - 1): c = cap(P, pts[i], pts[i + 1], rs[i], rs[i + 1]); d = c if d is None else smin(d, c, k)
    return d
def plane(P, p, n): return (P - np.asarray(p, np.float32)) @ np.asarray(n, np.float32)
