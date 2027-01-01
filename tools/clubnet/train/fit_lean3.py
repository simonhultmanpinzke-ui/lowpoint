# lean3.py <feat.json> <key>: as fit_lean.py, for a third reader -> lean3.json { fo: [...6 joints], dtl: [...] } in the order Ls Ts Le Te Lw Tw
import sys,json,numpy as np
R=json.load(open(sys.argv[1]));key=sys.argv[2];J=['Ls','Ts','Le','Te','Lw','Tw'];A=lambda r,j:np.array(r['dot'][j][:2])
def base(r): h=(A(r,'Lw')+A(r,'Tw'))/2;s=(A(r,'Ls')+A(r,'Ts'))/2;return 3*h[0],3*(h[1]-s[1]),6*(r['hipL'][0]-r['hipT'][0])
q2=lambda v:[1]+list(v)+[v[i]*v[k] for i in range(3) for k in range(i,3)]
def ridge(X,Y,l):
    L=l*np.eye(X.shape[1]);L[0,0]=1e-3;w=np.ones(len(X))
    for _ in range(8): W=X*w[:,None];B=np.linalg.solve(X.T@W+L,W.T@Y);e=np.hypot(*(Y-X@B).T);w=1/(1+(e/.03)**2)
    return B
LAM={'fo':.2,'dtl':.5};o={}
LO={'fo':([-1.12,-.75,-.48],[.82,1.16,.79]),'dtl':([-.27,-.6,-.62],[.83,1.0,.69])}
for v in ('fo','dtl'):
    D0=[r for r in R if r['view']==v and r['set']=='dev'];o[v]=[]
    for j in J:
        D=[r for r in D0 if j in r['P'] and r[key].get(j)];X=np.array([q2(np.clip(base(r),*LO[v])) for r in D]);Y=np.array([np.array(r['P'][j])-np.array(r[key][j][:2]) for r in D]);B=ridge(X,Y,LAM[v]);o[v].append([[round(float(x),3) for x in B[:,c]] for c in (0,1)])
json.dump(o,open('../loop/lean3.json','w'));print({k:len(v) for k,v in o.items()})
