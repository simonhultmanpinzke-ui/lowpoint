# compose.py <layers dir> <out prefix> <workers> <variants> [from] [to]: puts made-up golfers into scenes, films them with a made-up phone (shake, noise,
# sharpening, video compression) and cuts out what the clubhead finder will see, with a margin to turn and move it -> <out>.x.u8 (n,4,N,N), <out>.y.npy (n,16), <out>.m.json
import sys,os,json,glob,subprocess,tempfile,numpy as np,cv2
from multiprocessing import Pool
from layers import load
cv2.setNumThreads(1)
BALL=bool(os.environ.get('BALL')) # for the second finder: most pictures from round the ball, and more of them blurred
N=256; SIDE=1.6*256/224; S=330.; CW,CH=1000,980; GX,GY=500,770 # canvas, where the golfer's hips are across and feet are down
PH=sorted(glob.glob('../bg/fl/flower_photos/*/*.jpg')); OI=sorted(glob.glob('../bg/oi/g/*.jpg'))
def photo(r,W,H):
    I=cv2.imread(OI[r.integers(len(OI))] if r.random()<.8 else PH[r.integers(len(PH))],0); z=max(W/I.shape[1],H/I.shape[0])*r.uniform(1,2.2)
    if r.random()<.4: # many small copies: leaves and clutter
        z*=r.uniform(.3,.7); I=cv2.resize(I,None,fx=z,fy=z,interpolation=cv2.INTER_AREA if z<1 else cv2.INTER_LINEAR); I=np.hstack([I,I[:,::-1]]*(W//I.shape[1]+2)); I=np.vstack([I,I[::-1]]*(H//I.shape[0]+2))
    else: I=cv2.resize(I,None,fx=z,fy=z)
    y=r.integers(I.shape[0]-H+1); x=r.integers(I.shape[1]-W+1); I=I[y:y+H,x:x+W].astype(np.float32)
    if r.random()<.5: I=cv2.GaussianBlur(I,(0,0),r.uniform(.6,4))
    return I
def fractal(r,W,H,sy=1.):
    o=np.zeros((H,W),np.float32)
    for z,a in ((2,.5),(5,.8),(14,1.),(50,1.),(160,1.)):
        o+=a*r.uniform(.2,1)*cv2.resize(r.standard_normal((max(2,int(H/z/sy)+2),W//z+2)).astype(np.float32),(W,H),interpolation=cv2.INTER_LINEAR)
    return o/ (o.std()+1e-6)
def tone(r,I,lo=None,hi=None):
    a,b=np.percentile(I,[2,98]); lo=r.uniform(0,130) if lo is None else lo; hi=lo+r.uniform(15,125) if hi is None else hi; return np.clip(lo+(I-a)/(b-a+1)*(hi-lo),0,255)
def lines(r,I,n,wmin,wmax,vert=None):
    H,W=I.shape
    for _ in range(n):
        v=float(r.uniform(0,255)); w=int(r.integers(wmin,wmax+1)); a=r.uniform(.25,1.)
        if vert is None: p=(int(r.integers(W)),int(r.integers(H))); th=r.uniform(0,np.pi); l=r.uniform(40,700); q=(int(p[0]+l*np.cos(th)),int(p[1]+l*np.sin(th)))
        elif vert: x=int(r.integers(W)); p=(x,int(r.integers(-200,H//2))); q=(x+int(r.normal()*12),int(r.integers(H//2,H+200)))
        else: y=int(r.integers(H)); p=(-10,y); q=(W+10,y+int(r.normal()*60))
        J=I.copy(); cv2.line(J,p,q,v,w,cv2.LINE_AA); I=I*(1-a)+J*a
    return I
def whole(r,W,H):
    I=cv2.imread(OI[r.integers(len(OI))],0); I=I[:,::-1] if r.random()<.5 else I; z=max(W/I.shape[1],H/I.shape[0])*r.uniform(1,1.45); I=cv2.resize(I,None,fx=z,fy=z,interpolation=cv2.INTER_AREA if z<1 else cv2.INTER_CUBIC); y=I.shape[0]-H-int(r.uniform(0,.35)*(I.shape[0]-H)); x=r.integers(I.shape[1]-W+1); I=I[y:y+H,x:x+W].astype(np.float32)
    if r.random()<.35: I=cv2.GaussianBlur(I,(0,0),r.uniform(.6,3))
    return I
def scene(r):
    W,H=CW,CH; hz=int(GY-r.uniform(.05,1.15)*S); k=r.random()
    if r.random()<.42: return clutter(r,whole(r,W,H),hz,r.random()<.45)
    top=tone(r,photo(r,W,H)) if k<.72 else np.clip(r.uniform(60,250)+fractal(r,W,H)*r.uniform(0,14)+np.linspace(-1,1,H)[:,None]*r.uniform(-40,40),0,255)
    k=r.random(); lo=r.uniform(20,190)
    gnd=np.clip(lo+fractal(r,W,H,r.uniform(.4,1))*r.uniform(1,16)+np.linspace(-1,1,H)[:,None]*r.uniform(-30,30),0,255) if k<.7 else tone(r,photo(r,W,H))
    I=top.astype(np.float32); m=np.clip((np.arange(H)-hz)/r.uniform(1,12)+.5,0,1)[:,None]; I=I*(1-m)+gnd*m
    return clutter(r,I,hz,True)
def clutter(r,I,hz,much):
    W,H=CW,CH
    if r.random()<.45: # a mat, or a bay's floor
        x0=GX+r.uniform(-1.4,-.2)*S; x1=GX+r.uniform(.3,1.6)*S; y0=GY-r.uniform(.02,.25)*S; y1=GY+r.uniform(.05,.4)*S; dx=r.uniform(-.2,.4)*S; P=np.array([[x0+dx,y0],[x1-dx*.6,y0],[x1,y1],[x0,y1]],np.int32); J=I.copy(); cv2.fillPoly(J,[P],float(r.uniform(15,200)),cv2.LINE_AA); J+=fractal(r,W,H)*r.uniform(0,6); a=r.uniform(.6,1); M=np.zeros((H,W),np.float32); cv2.fillPoly(M,[P],a,cv2.LINE_AA); I=I*(1-M)+J*M
        if r.random()<.5: cv2.polylines(I,[P],True,float(r.uniform(0,255)),int(r.integers(1,4)),cv2.LINE_AA)
    if r.random()<.35: # a net or a fence behind
        s1=r.uniform(5,26); a=r.uniform(.05,.5); v=float(r.choice([10,235])); J=I.copy(); y1=int(hz+r.uniform(-.1,.2)*S); sl=r.uniform(0,.3)
        for i in range(-60,int(W/s1)+60): x=int(i*s1); cv2.line(J,(x,0),(x+int(sl*y1),y1),v,1,cv2.LINE_AA)
        for i in range(int(y1/s1)+1): cv2.line(J,(0,int(i*s1)),(W,int(i*s1)),v,1,cv2.LINE_AA)
        I=I*(1-a)+J*a
    if not much: return np.clip(I,0,255)
    if r.random()<.6: I=lines(r,I,int(r.integers(1,6)),1,12,True)
    if r.random()<.5: I=lines(r,I,int(r.integers(1,5)),1,10,False)
    if r.random()<.5: I=lines(r,I,int(r.integers(1,7)),1,5)
    for _ in range(int(r.integers(0,5))): # bags, baskets, balls, signs
        x,y=r.uniform(0,W),r.uniform(hz-.4*S,GY+.35*S); w,h=r.uniform(.02,.3,2)*S; v=float(r.uniform(0,255)); q=(int(x),int(y)); 
        if r.random()<.5: cv2.ellipse(I,q,(int(w/2)+1,int(h/2)+1),r.uniform(0,180),0,360,v,-1,cv2.LINE_AA)
        else: cv2.fillPoly(I,[np.round(cv2.boxPoints((q,(w,h),r.uniform(-20,20)))).astype(np.int32)],v,cv2.LINE_AA)
    for _ in range(int(r.integers(0,12)) if r.random()<.5 else 0): cv2.circle(I,(int(r.uniform(0,W)),int(r.uniform(GY-.25*S,GY+.35*S))),int(r.integers(1,5)),float(r.uniform(120,255)),-1,cv2.LINE_AA)
    if r.random()<.5: I=cv2.GaussianBlur(I,(0,0),r.uniform(.4,2.5))
    return np.clip(I,0,255)
def put(I,y0,x0,lum,al,gain=1.,off=0.): # premultiplied layer over I in place
    r=np.flatnonzero(al.any(1)); c=np.flatnonzero(al.any(0))
    if not len(r) or not len(c): return
    a,b,d,e=r[0],r[-1]+1,c[0],c[-1]+1; al=al[a:b,d:e]; lum=lum[a:b,d:e]; y0+=a; x0+=d # only where the layer is
    h,w=al.shape; ys=slice(max(0,y0),min(I.shape[0],y0+h)); xs=slice(max(0,x0),min(I.shape[1],x0+w))
    if ys.stop<=ys.start or xs.stop<=xs.start: return
    a=al[ys.start-y0:ys.stop-y0,xs.start-x0:xs.stop-x0].astype(np.float32)/255.; l=lum[ys.start-y0:ys.stop-y0,xs.start-x0:xs.stop-x0].astype(np.float32)
    I[ys,xs]=I[ys,xs]*(1-a)+l*gain+a*off
def wander(r,n,sd,slow): # a smooth random path
    if sd<=0: return np.zeros(n)
    k=max(2,int(n/slow)); p=r.standard_normal(k+4)*sd; x=np.linspace(1,k+1,n); i=np.floor(x).astype(int); u=x-i; a,b,c,d=p[i-1],p[i],p[i+1],p[np.minimum(i+2,k+3)]; return b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)))
def film(L,r,others):
    j,G,C,Sh=L; n=len(G); H,W=Sh.shape[1:]; P=j['P']; bg=scene(r).astype(np.float32); y0=GY-int(H-.27*S); x0=GX-W//2
    gg,go,cg,co=r.uniform(.45,1.6),r.uniform(-6,25),r.uniform(.5,1.5),r.uniform(-10,20); ks=(r.uniform(.5,.88) if BALL and r.random()<.4 else r.uniform(0,.75)) if r.random()<(.8 if BALL else .75) else 0.
    if r.random()<.25: Sh=[cv2.GaussianBlur(s,(0,0),4) for s in Sh]
    # the phone: held or on a stand
    q=r.random(); sd=0 if q<.45 else r.uniform(.3,1.6) if q<.8 else r.uniform(2,11); sx,sy=wander(r,n,sd,8)+wander(r,n,sd*2.5 if q>.8 else 0,45),wander(r,n,sd,8)+wander(r,n,sd*1.6 if q>.8 else 0,45); sr=wander(r,n,0 if q<.45 else .15 if q<.8 else .5,30); ze=np.exp(wander(r,n,0 if q<.8 else .01,45))
    roll=r.normal()*2; other=None
    if others is not None and r.random()<.6: oz=r.uniform(.15,.75); other=(others,oz,int(r.uniform(0,CW-60)),int(GY-r.uniform(.0,.35)*S),r.integers(0,60),r.random()<.5,r.uniform(.4,1.4))
    # what the picture shows: the golfer near the middle, cut off here and there
    a,b=(r.uniform(.3,.75,2) if r.random()<.5 else r.uniform(.5,1.45,2)); fx0=int(GX-a*S); fx1=int(GX+b*S); fy0=int(GY-r.uniform(1.02,2.1)*S); fy1=int(GY+r.uniform(.03,.5)*S); fx0,fx1,fy0,fy1=max(0,fx0),min(CW,fx1),max(0,fy0),min(CH,fy1)
    fx1-=(fx1-fx0)%2; fy1-=(fy1-fy0)%2; z=r.uniform(.6,1.25) if r.random()<.8 else r.uniform(.4,.7); OW,OH=2*int((fx1-fx0)*z/2),2*int((fy1-fy0)*z/2)
    gam=np.exp(r.normal()*.25); con=r.uniform(.7,1.15); br=r.uniform(-15,15); nz=r.uniform(0,7) if r.random()<.6 else 0.; un=r.uniform(0,1.3) if r.random()<.6 else 0.; bl=r.uniform(.3,1.1) if r.random()<.35 else 0.
    front=None
    if r.random()<.06: s1=r.uniform(14,40); front=np.zeros((CH,CW),np.float32); [cv2.line(front,(int(i*s1),0),(int(i*s1),CH),1.,1,cv2.LINE_AA) for i in range(int(CW/s1)+1)]; [cv2.line(front,(0,int(i*s1)),(CW,int(i*s1)),1.,1,cv2.LINE_AA) for i in range(int(CH/s1)+1)]; front*=r.uniform(.1,.35)
    marks=[]
    if r.random()<.1: # lines and rings a coach drew on it, or a caption
        for _ in range(int(r.integers(1,5))): marks.append((r.random(),r.uniform(.2,.8,4),float(r.choice([20,90,150,230,255])),int(r.integers(1,5))))
    glare=None
    if r.random()<.14: gy,gx=np.mgrid[0:OH,0:OW].astype(np.float32); u=r.uniform([0,0],[OW,.6*OH]); q0=r.uniform(.15,.6)*OH; g=np.exp(-((gx-u[0])**2+(gy-u[1])**2)/(2*q0*q0)); glare=(g*r.uniform(.2,.75)+r.uniform(0,.35)).clip(0,.9),float(r.uniform(190,255))
    lut=np.clip(((np.arange(4096)/4095.)**gam-.5)*con*255+127+br,0,255).astype(np.float32); F=[];M=[]
    for k in range(n):
        I=bg.copy()
        if other:
            (oj,oG,oC,oS),oz,ox,oy,o0,ofl,og=other; q2=int((k+o0)%len(oG)); al=np.dstack([oG[q2],oC[q2]]).astype(np.float32); al=cv2.resize(al,None,fx=oz,fy=oz,interpolation=cv2.INTER_AREA); al=al[:,::-1] if ofl else al; put(I,oy-int(al.shape[0]*(1-.27*S/oS.shape[1])),ox-al.shape[1]//2,al[:,:,0],al[:,:,1],og); put(I,oy-int(al.shape[0]*(1-.27*S/oS.shape[1])),ox-al.shape[1]//2,al[:,:,2],al[:,:,3],og)
        if ks: s=Sh[k].astype(np.float32)/255.; I[y0:y0+H,x0:x0+W]*=1-ks*s[:CH-y0]
        put(I,y0,x0,G[k,:,:,0],G[k,:,:,1],gg,go); put(I,y0,x0,C[k,:,:,0],C[k,:,:,1],cg,co)
        if front is not None: I=I*(1-front)+20*front
        A=cv2.getRotationMatrix2D((GX,GY-.6*S),roll+sr[k],ze[k]); A[0,2]+=sx[k]; A[1,2]+=sy[k]; I=cv2.warpAffine(I,A,(CW,CH),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT); M.append(A)
        I=I[fy0:fy1,fx0:fx1]
        if (OW,OH)!=(I.shape[1],I.shape[0]): I=cv2.resize(I,(OW,OH),interpolation=cv2.INTER_AREA if z<1 else cv2.INTER_LINEAR)
        if glare is not None: I=I*(1-glare[0])+glare[1]*glare[0]
        if bl: I=cv2.GaussianBlur(I,(0,0),bl)
        I=lut[np.clip(I*(4095/255.),0,4095).astype(np.int32)]
        if nz: I=I+r.standard_normal(I.shape).astype(np.float32)*nz
        if un: I=I+un*(I-cv2.GaussianBlur(I,(0,0),1.2))
        I=np.clip(I,0,255).astype(np.uint8)
        for q0,b,v,w in marks:
            a0=(int(b[0]*OW),int(b[1]*OH)); a1=(int(b[2]*OW),int(b[3]*OH))
            if q0<.6: cv2.line(I,a0,a1,v,w,cv2.LINE_AA)
            elif q0<.85: cv2.circle(I,a0,int(b[2]*.25*OH),v,w,cv2.LINE_AA)
            else: cv2.putText(I,'SWING 1',a0,cv2.FONT_HERSHEY_SIMPLEX,.4+b[2],v,w,cv2.LINE_AA)
        F.append(I)
    F=np.stack(F); crf=int(r.integers(16,36)); q=r.random()
    if q<.03: F[1:]=((F[1:].astype(np.uint16)+F[:-1])//2).astype(np.uint8) # two pictures melted into one, as when a film's speed was changed
    elif q<.06: F[2::4]=F[1::4][:len(F[2::4])] # the same picture twice

    if r.random()<.93:
        with tempfile.NamedTemporaryFile(suffix='.mp4') as t:
            subprocess.run(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','gray','-s',f'{OW}x{OH}','-r',str(j['fps']),'-i','-','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-crf',str(crf),'-preset',r.choice(['ultrafast','veryfast','fast']),t.name],input=F.tobytes(),check=True)
            F=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-threads','1','-i',t.name,'-f','rawvideo','-pix_fmt','gray','-'],capture_output=True,check=True).stdout,np.uint8).reshape(-1,OH,OW)
    at=lambda k,p:(((M[k]@np.array([p[0]+x0,p[1]+y0,1.]))-[fx0,fy0])*[OW/(fx1-fx0),OH/(fy1-fy0)])
    return F,at,S*OW/(fx1-fx0)
def cut(I,cx,cy,side): # N x N, area averaged; what lies outside the picture is 0
    x0=int(round(cx-side/2)); y0=int(round(cy-side/2)); s=int(round(side)); H,W=I.shape[-2:]; o=np.zeros((s,s),np.uint8); a,b,c,d=max(0,y0),min(H,y0+s),max(0,x0),min(W,x0+s)
    if b>a and d>c: o[a-y0:b-y0,c-x0:d-x0]=np.maximum(1,I[a:b,c:d])
    return cv2.resize(o,(N,N),interpolation=cv2.INTER_AREA if s>=N else cv2.INTER_LINEAR),x0,y0,s
def zc(j,f): # how much of the club points at the camera: 1 straight at it, -1 straight away
    V=np.array(j['cam']['view']).reshape(4,4).T; e=lambda p:V@np.array([p[0],p[2],p[1],1.]); a,b=e(f['X']['b'])[:3],e(f['X']['h'])[:3]; return (b[2]-a[2])/np.linalg.norm(b-a)
def samples(L,r,others,per):
    j=L[0]; F,at,Sv=film(L,r,others); n=len(F); fr=j['frames']; a=max(0,int(j['P']['P1'])-8); w=r.integers(2)
    ks=np.linspace(a,n-1,21).round().astype(int); plate=np.median(F[np.linspace(a+.5*(n-a)/21,n-1-.5*(n-a)/21,21).round().astype(int)],0).astype(np.uint8)
    if not BALL:
        mv=np.array([f['mv']/max(1e-6,j['shutter'])/j['fps'] for f in fr]); p=.25+np.minimum(1.6,mv/40.)+.8*np.array([f['hid']>.2 for f in fr]); p[:a]*=.2; p/=p.sum(); ks=r.choice(n,size=min(per,n),replace=False,p=p)
    else: # two in three from just before the ball to just past it
        mv=np.array([f['mv']/max(1e-6,j['shutter'])/j['fps'] for f in fr]); p=.4+np.minimum(1.6,mv/40.)+.6*np.array([f['hid']>.2 for f in fr]); p[:a]*=.6; p[int(min(n-1,j['P']['P9'])):]*=1.5; p/=p.sum(); P=j['P']; f0,f1=P['P5']+.25*(P['P6']-P['P5']),P['P8']+.6*(P['P9']-P['P8']); fz=[k for k in range(n) if f0<=k<=f1+.5]; fz=fz if len(fz)<=per*2//3 else sorted(r.choice(fz,per*2//3,replace=False)); p[fz]=0; p/=p.sum(); ks=np.r_[np.array(fz,int),r.choice(n,size=min(per-len(fz),n-len(fz)),replace=False,p=p)]
    X=[];Y=[]
    for k in ks:
        f=fr[k]; hw=np.array([(f['j']['lwr'][i]+f['j']['rwr'][i])/2 for i in (0,1)]); fast=min(1.,mv[k]/60.); e=r.standard_normal(2)*S*(.018+.035*fast)*(3.5 if r.random()<.06 else 1); c=at(k,hw+e); side=SIDE*Sv*np.exp(r.normal()*.09)
        d=2 if j['fps']>=50 and r.random()<.35 else 1; q=[k,max(0,k-d),min(n-1,k+d)]; T=[cut(F[i],c[0],c[1],side) for i in q]+[cut(plate,c[0],c[1],side)]; _,x0,y0,s=T[0]; g=lambda p:(at(k,p)-[x0,y0])*N/s; H,W=F.shape[1:]
        v=at(k,f['head']); inn=float(-2<=v[0]<W+2 and -2<=v[1]<H+2); vb=at(k,f['butt']); X.append(np.stack([t[0] for t in T])); Y.append([*g(f['head']),*g(f['hosel']),*g(f['butt']),f['hid'],inn,mv[k]*Sv/S*N/s,s/N,j['view']=='dtl',float(0<=vb[0]<W and 0<=vb[1]<H),k,Sv*N/s,zc(j,f),np.hypot(*(np.array(f['X']['h'])[[0,1]]-np.array(f['X']['b'])[[0,1]]))])
    return np.stack(X),np.array(Y,np.float32)
def job(a):
    f,seed,per,ot=a
    try:
        L=load(f)
        if L is None: return None
        r=np.random.default_rng(seed); O=load(ot) if ot and r.random()<.35 else None; X,Y=samples(L,r,O,per); return os.path.basename(f),X,Y
    except Exception as e:
        import traceback; traceback.print_exc(); return None
if __name__=='__main__':
    d,out,wk,var=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); fs=sorted(f[:-5] for d in d.split(',') for f in glob.glob(d+'/*.json') if os.path.exists(f[:-5]+'.bin') and os.path.getmtime(f)>=os.path.getmtime(f[:-5]+'.bin')-1); lo,hi=(int(sys.argv[5]),int(sys.argv[6])) if len(sys.argv)>6 else (0,10**9)
    sd=lambda f:int(''.join(c for c in os.path.basename(f) if c.isdigit())); fs=[f for f in fs if lo<=sd(f)<hi]; per=int(os.environ.get('PER','36')); jobs=[(f,sd(f)*1000+v+int(os.environ.get('SEED','0'))*10**6,per,fs[(i*7+v*13+3)%len(fs)]) for v in range(var) for i,f in enumerate(fs)]; np.random.default_rng(1).shuffle(jobs); jobs=[(a,int(b),int(c),d2) for a,b,c,d2 in jobs]
    ys=[];me=[];nn=0
    with Pool(wk,maxtasksperchild=20) as P, open(out+'.x.u8','wb') as fx:
        for z in P.imap_unordered(job,jobs,chunksize=1):
            if z is None: continue
            fx.write(z[1].tobytes()); ys.append(z[2]); me+= [z[0]]*len(z[2]); nn+=1
    np.save(out+'.y.npy',np.concatenate(ys)); json.dump(me,open(out+'.m.json','w')); print(nn,'films',len(me),'samples')
