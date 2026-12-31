# compose_arm.py <layers dirs, comma separated> <out prefix> <workers> <variants>: the scenes and the phone of compose.py; cuts out the golfer from the hips to the hands,
# with where shoulders, elbows, wrists, hips and the end of the grip are -> <out>.x.u8 (n,4,N,N), <out>.y.npy (n,32), <out>.m.json
import compose as C; from compose import *
NAMES=['lsh','rsh','lel','rel','lwr','rwr','lhip','rhip']; SIDE_A=.95*256/224
def dress(L,r): # other clothes and skin: the greys of the golfer mapped anew, shade and cloth laid over him; the shape stays
    j,G,C,Sh=L; q=r.random()
    if q<.4: x=np.array([0,50,100,150,200,255.]); lut=np.interp(np.arange(256),x,r.uniform(5,250,6)) if r.random()<.5 else np.interp(np.arange(256),x,np.sort(r.uniform(5,250,6)))
    else: lut=(np.arange(256)/255.)**np.exp(r.normal()*.4)*255
    n,H,W=G.shape[:3]; sh=np.ones((H,W),np.float32)
    if r.random()<.6: sh+=fractal(r,W,H)*r.uniform(0,.14)
    if r.random()<.5: a=r.uniform(0,2*np.pi); y,x=np.mgrid[0:H,0:W].astype(np.float32); sh+=(np.cos(a)*(x-W/2)+np.sin(a)*(y-H/2))/H*r.uniform(0,.8)
    if r.random()<.15: u=r.uniform(4,24); a=r.uniform(0,np.pi); y,x=np.mgrid[0:H,0:W].astype(np.float32); sh+=np.sign(np.sin((np.cos(a)*x+np.sin(a)*y)*2*np.pi/u))*r.uniform(.03,.25)
    sh=np.clip(sh,.3,1.9); lut=lut.astype(np.float32); D=G.copy()
    for k in range(n):
        al=G[k,:,:,1]; ys=np.flatnonzero(al.any(1)); xs=np.flatnonzero(al.any(0))
        if not len(ys): continue
        s=(slice(ys[0],ys[-1]+1),slice(xs[0],xs[-1]+1)); a=al[s].astype(np.float32); l=np.clip(G[k][s][...,0]*255./np.maximum(a,1),0,255).astype(np.uint8); D[k][s+(0,)]=np.clip(lut[l]*sh[s]*a/255.,0,a).astype(np.uint8)
    return j,D,C,Sh
def samples(L,r,others,per):
    L=dress(L,r); j=L[0]; F,at,Sv=film(L,r,others); n=len(F); fr=j['frames']; P=j['P']; a=max(0,int(P['P1'])-4)
    plate=np.median(F[np.linspace(a+.5*(n-a)/21,n-1-.5*(n-a)/21,21).round().astype(int)],0).astype(np.uint8)
    J=np.array([[f['j'][q] for q in NAMES]+[f['butt']] for f in fr],float); w=np.r_[np.hypot(*np.diff(J[:,4:6].mean(1),axis=0).T),0]; p=.35+np.minimum(1.6,w/(S*.03)); p[:a]*=.1; p/=p.sum(); ks=r.choice(n,size=min(per,n),replace=False,p=p); X=[];Y=[]
    for k in ks:
        hw=J[k,4:6].mean(0); sm=J[k,0:2].mean(0); fast=min(1.,w[k]/(.12*S)); c0=.5*(hw+sm)+r.standard_normal(2)*S*(.02+.03*fast)*(3 if r.random()<.05 else 1); c=at(k,c0); side=SIDE_A*Sv*np.exp(r.normal()*.08)
        d=2 if j['fps']>=50 and r.random()<.35 else 1; q=[k,max(0,k-d),min(n-1,k+d)]; T=[cut(F[i],c[0],c[1],side) for i in q]+[cut(plate,c[0],c[1],side)]; _,x0,y0,s=T[0]; H,W=F.shape[1:]; pts=np.array([at(k,p) for p in J[k]]); inn=(pts[:,0]>=0)&(pts[:,0]<W)&(pts[:,1]>=0)&(pts[:,1]<H)
        X.append(np.stack([t[0] for t in T])); Y.append(np.r_[((pts-[x0,y0])*N/s).ravel(),inn.astype(float),j['view']=='dtl',fast,k/n,Sv*N/s,f0(j,k)])
    return np.stack(X),np.array(Y,np.float32)
def f0(j,k): P=j['P']; q=[P[f'P{i}'] for i in range(1,11)]; return float(np.interp(k,q,range(1,11)))
C.samples=samples
if __name__=='__main__':
    ds,out,wk,var=sys.argv[1].split(','),sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); fs=[f[:-5] for d in ds for f in sorted(glob.glob(d+'/*.json')) if os.path.exists(f[:-5]+'.bin')]; lim=int(os.environ.get('LIM','0'))
    sd=lambda f:int(''.join(c for c in os.path.basename(f) if c.isdigit())); per=int(os.environ.get('PER','30')); jobs=[(f,sd(f)*1000+v+(500 if 'fo' in os.path.basename(f) else 0)+int(os.environ.get('SEED','0'))*10**6,per,fs[(i*7+v*13+3)%len(fs)]) for v in range(var) for i,f in enumerate(fs)]; np.random.default_rng(1).shuffle(jobs); jobs=[(a,int(b),int(c),d2) for a,b,c,d2 in jobs]; jobs=jobs[:lim] if lim else jobs
    ys=[];me=[]; nn=0
    with Pool(wk,maxtasksperchild=20) as P, open(out+'.x.u8','wb') as fx:
        for z in P.imap_unordered(job,jobs,chunksize=1):
            if z is None: continue
            fx.write(z[1].tobytes()); ys.append(z[2]); me+=[z[0]]*len(z[2]); nn+=1
            if nn%100==0: np.save(out+'.y.npy',np.concatenate(ys)); json.dump(me,open(out+'.m.json','w')); print(nn,len(me),flush=True)
    np.save(out+'.y.npy',np.concatenate(ys)); json.dump(me,open(out+'.m.json','w')); print(nn,'films',len(me),'samples')
