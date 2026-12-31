# fit_lean.py <feat.json>: fits src/engine/armlean.js, how far the close look and the body model put each arm joint beside where one sees it, face on, by the pose.
# feat.json: one entry a marked moment (bench/track/marks/arms.json), { c: clip, view, set: 'dev' or 'held', P, dot, net: { Ls, Ts, Le, Te, Lw, Tw: [x, y] }, hipL, hipT }: the marks, the body
# model's dots and the reader's likeliest places, in golfer's heights from the middle of the hips, as for a right-handed golfer. Only the tuning swings ('dev') are fitted to.
import sys,json,numpy as np,os
R=json.load(open(sys.argv[1]));J=['Ls','Ts','Le','Te','Lw','Tw']
A=lambda r,j:np.array(r['dot'][j][:2])
def base(r):
    h=(A(r,'Lw')+A(r,'Tw'))/2;s=(A(r,'Ls')+A(r,'Ts'))/2;return 3*h[0],3*(h[1]-s[1]),6*(r['hipL'][0]-r['hipT'][0]),4*(r['dot']['Ls'][0]-r['dot']['Ts'][0])
def q2(v): return [1]+list(v)+[v[i]*v[k] for i in range(len(v)) for k in range(i,len(v))]
def ridge(X,Y,l):
    L=l*np.eye(X.shape[1]);L[0,0]=1e-3;w=np.ones(len(X))
    for _ in range(8):
        W=X*w[:,None];B=np.linalg.solve(X.T@W+L,W.T@Y);e=np.hypot(*(Y-X@B).T);w=1/(1+(e/.03)**2)
    return B
lam=.5;D0=[r for r in R if r['view']=='fo' and r['set']=='dev'];f=lambda r:base(r)[:3];V=np.array([f(r) for r in D0]);lo,hi=V.min(0),V.max(0);out={}
for src in('net','dot'):
    out[src]=[]
    for j in J:
        D=[r for r in D0 if j in r['P'] and r[src][j]];X=np.array([q2(f(r)) for r in D]);Y=np.array([np.array(r['P'][j])-np.array(r[src][j][:2]) for r in D]);B=ridge(X,Y,lam);out[src].append([[round(float(v),3) for v in B[:,c]] for c in(0,1)])
s=lambda a:json.dumps(a).replace('0.','.') if 0 else json.dumps(a)
n=len({r['c'] for r in D0})
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../src/engine/armlean.js'),'w').write(f'''// Where the close look (armeye.js) and the body model put each arm joint, face on, against where one sees it.
//
// Both miss in a way that goes with the pose, not with the golfer: at the top the body model turns the shoulders two thirds of the way and leaves them a hand's width out, at the finish the
// close look puts the trail shoulder low. How far, by where the hands are and how the hips stand, was fitted to {len(D0)} moments of {n} real swings marked by hand (tools/clubnet/README.md),
// and holds on swings kept aside. In golfer's heights, as for a right-handed golfer. Down the line the misses do not go with the pose.
export const LEAN = {{
  lo: {json.dumps([round(float(v),2) for v in lo])}, hi: {json.dumps([round(float(v),2) for v in hi])}, // (the poses that were marked: no further out than that)
  seen: {json.dumps(out['net'])},
  dots: {json.dumps(out['dot'])},
}};

/** what the pose is told by: the hands from the middle of the hips and from the shoulders' height, and how wide the hips stand; with their products */
export function poseOf(f, sd, S, sx) {{
  const m = (a, b, c) => (f[a][c] + f[b][c]) / 2, v = [3 * sx * (m(15, 16, 0) - m(23, 24, 0)) / S, 3 * (m(15, 16, 1) - m(11, 12, 1)) / S, 6 * sx * (f[sd.leadHip][0] - f[sd.trailHip][0]) / S].map((a, i) => Math.max(LEAN.lo[i], Math.min(LEAN.hi[i], a)));
  const out = [1, ...v]; for (let i = 0; i < 3; i++) for (let k = i; k < 3; k++) out.push(v[i] * v[k]); return out;
}}
/** how far to move joint i of a source, [right, down] in golfer's heights */
export const leanOf = (B, X) => [0, 1].map((c) => X.reduce((s, x, q) => s + x * B[c][q], 0));
''')
print(lo,hi,len(D0),n)
