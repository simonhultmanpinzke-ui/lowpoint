# train.py <name> <steps> <data prefixes, comma separated, each with :weight> : the clubhead finder
import sys,time,threading,queue,numpy as np,cv2
from net import *
cv2.setNumThreads(1); M0=256; E=os.environ.get
name,steps,data=sys.argv[1],int(sys.argv[2]),sys.argv[3].split(','); B=int(E('B','32')); LR=float(E('LR','2e-3')); W=float(E('W','1')); init=E('INIT'); warm=int(E('WARM','300'))
if E('BF','1')=='1': keras.mixed_precision.set_global_policy('mixed_bfloat16')
def hash_(s):
    h=0
    for c in s: h=(h*131+ord(c))%1000003
    return h
D=[]
for q in data:
    p,_,wt=q.partition(':'); Y=np.load(p+'.y.npy'); X=np.memmap(p+'.x.u8',np.uint8,'r').reshape(len(Y),4,M0,M0); M=np.array(json.load(open(p+'.m.json'))); D.append((X,Y,M,float(wt or 1)))
hold=[np.array([hash_(m)%25==0 for m in d[2]]) for d in D]; TR=[np.flatnonzero(~h) for h in hold]; VA=[np.flatnonzero(h) for h in hold]; pr=np.array([d[3] for d in D]); pr/=pr.sum()
gx=np.arange(OUT)+.5
def sample(rng,i,k,aug,X,T,V,q): # X (4,N,N) T (3,OUT*OUT+1) V (2)
    x=D[k][0][i]; y=D[k][1][i].copy(); x=np.moveaxis(np.asarray(x),0,-1); f=M0/2; P=y[:6].reshape(3,2)
    if aug: sc=np.exp(rng.normal()*.09)*1.; th=np.deg2rad(rng.normal()*4); sh=rng.uniform(-13,13,2); fl=-1. if rng.random()<.5 else 1.
    else: sc=1.;th=0.;sh=np.zeros(2);fl=1.
    A=sc*np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])@np.diag([fl,1.]); b=N/2+sh-A@np.array([f,f]); H=np.c_[A,b] # stored crop -> what the net sees
    if aug or True: x=cv2.warpAffine(x,H,(N,N),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0))
    P=P@A.T+b; x=np.moveaxis(x,-1,0)
    if aug:
        x=x.copy()
        if rng.random()<.4:
            g=np.exp(rng.normal()*.3); l=np.clip((np.arange(256)/255.)**g*255*rng.uniform(.75,1.15)+rng.uniform(-12,12),1,255).astype(np.uint8)
            if rng.random()<.06: l=np.clip(256-l.astype(int),1,255).astype(np.uint8)
            l[0]=0; x=l[x]
        u=rng.random()
        if u<.05: x[1]=x[0]
        elif u<.1: x[2]=x[0]
        elif u<.16: x[3]=x[0]
        elif u<.2: x[[1,2]]=x[[2,1]]
        if rng.random()<.2: # something passes in front, or a mark is drawn on the film
            w,h=rng.integers(4,34,2); a,c=rng.integers(0,N-h),rng.integers(0,N-w); x[:,a:a+h,c:c+w]=np.where(x[:,a:a+h,c:c+w]>0,rng.integers(1,255),0)
    X[q]=x; T[q]=0
    for c in range(3):
        px,py=P[c]/2
        if -1<=px<OUT+1 and -1<=py<OUT+1: g=np.exp(-.5*((gx-py)/.8)**2)[:,None]*np.exp(-.5*((gx-px)/.8)**2)[None]; s=g.sum(); T[q,c,:-1]=(g/s).ravel() if s>1e-6 else 0; T[q,c,-1]=0 if s>1e-6 else 1
        else: T[q,c,-1]=1
    V[q]=(float(y[7]>.5 and y[6]<.6),y[14]); return P
def batch(rng,idx,di,aug=True):
    n=len(idx); X=np.empty((n,4,N,N),np.uint8); T=np.zeros((n,3,OUT*OUT+1),np.float32); V=np.zeros((n,2),np.float32); P=np.stack([sample(rng,i,k,aug,X,T,V,q) for q,(i,k) in enumerate(zip(idx,di))]); return X,T,V,P
m=model(W); print('MMACs',round(macs(m),1),'params',m.count_params(),'learnt from',[len(t) for t in TR],'held back',[len(t) for t in VA],flush=True)
if init: m.load_weights(init)
sched=keras.optimizers.schedules.CosineDecay(LR*.05,max(1,steps-warm),alpha=.02,warmup_target=LR,warmup_steps=warm); opt=keras.optimizers.AdamW(sched,weight_decay=1e-4,clipnorm=5.)
ema=[tf.Variable(v,trainable=False) for v in m.weights]
def losses(x,T,V,tr):
    h,no,vi=m(prep(x),training=tr); h=fine(h); b=tf.shape(h)[0]; L=tf.concat([tf.reshape(tf.transpose(h,[0,3,1,2]),[b,3,OUT*OUT]),no[:,:,None]],-1); lp=tf.nn.log_softmax(L); ce=-tf.reduce_sum(T*lp,-1); ent=tf.reduce_sum(tf.math.xlogy(T,T),-1)
    dz=tf.abs(vi[:,1:]-V[:,1:]); return ce+ent,tf.nn.sigmoid_cross_entropy_with_logits(V[:,:1],vi[:,:1]),tf.where(dz<.2,2.5*dz*dz,dz-.1),lp,vi
@tf.function(jit_compile=E('XLA')=='1')
def step(x,T,V):
    with tf.GradientTape() as t: l,v,z,_,_=losses(x,T,V,True); w=tf.constant([1.,.5,.4]); L=tf.reduce_mean(tf.reduce_sum(l*w,1))+.3*tf.reduce_mean(v)+.6*tf.reduce_mean(z)
    opt.apply_gradients(zip(t.gradient(L,m.trainable_variables),m.trainable_variables))
    return tf.reduce_mean(l,0),tf.reduce_mean(v),tf.reduce_mean(z)
@tf.function
def emaup(d):
    for a,b in zip(ema,m.weights): a.assign(a*d+tf.cast(b,a.dtype)*(1-d))
ev=tf.function(lambda x,T,V:losses(x,T,V,False))
def test(): # share of heads found within 4 net pixels (5 cm) of the truth, by how fast they go, on films not learnt from
    keep=[v.numpy() for v in m.weights]; [v.assign(e) for v,e in zip(m.weights,ema)]; o=[]
    for k,(X,Y,_,_) in enumerate(D):
        r=np.random.default_rng(5); I=VA[k] if len(VA[k])<=640 else np.sort(r.choice(VA[k],640,replace=False))
        if not len(I): continue
        Er=[];l=0;Z=[];Vi=[]
        for a in range(0,len(I),32):
            j=I[a:a+32]; x,T,V,P=batch(r,j,[k]*len(j),False); q,_,_,lp,vi=ev(tf.constant(x),tf.constant(T),tf.constant(V)); lp=lp.numpy()[:,:,:-1]; b=lp.argmax(-1); Q=np.stack([(b%OUT+.5)*2,(b//OUT+.5)*2],-1); Er.append(np.hypot(*np.moveaxis(Q-P,-1,0))); l+=q.numpy().sum(0); vi=vi.numpy(); Z.append(np.c_[vi[:,1],V[:,1]]); Vi.append(np.c_[vi[:,0]>0,V[:,0]>.5])
        e=np.concatenate(Er); y=Y[I]; z=np.concatenate(Z); vi=np.concatenate(Vi); sl=y[:,8]<6; hid=(y[:,6]>.5)|(y[:,7]<.5); f=lambda s,c=0:f'{np.mean(e[s,c]<4)*100:.0f}' if s.any() else '-'; far=np.abs(z[:,1])>.35
        o.append(f'[{data[k].split("/")[-1]}] ce {np.round(l/len(I),2)} head slow {f(~hid&sl)} fast {f(~hid&~sl)} hidden/off {f(hid)} hosel {f(hid|True,1)} grip {f(hid|True,2)} seen {np.mean(vi[:,0]==vi[:,1])*100:.0f} depth {np.mean(np.abs(z[:,0]-z[:,1])):.2f} its sign {np.mean((z[far,0]>0)==(z[far,1]>0))*100:.0f}')
    [v.assign(k) for v,k in zip(m.weights,keep)]; return ' '.join(o)
Q=queue.Queue(8)
def feed(seed):
    rng=np.random.default_rng(seed)
    while True: di=rng.choice(len(D),B,p=pr); idx=[TR[k][rng.integers(len(TR[k]))] for k in di]; Q.put(batch(rng,idx,di)[:3])
for q in range(int(E('FEED','2'))): threading.Thread(target=feed,args=(int(E('SEED','0'))*10+q,),daemon=True).start()
def save():
    keep=[w.numpy() for w in m.weights]; [w.assign(e) for w,e in zip(m.weights,ema)]; m.save_weights(name+'.weights.h5'); export(m,name); [w.assign(k) for w,k in zip(m.weights,keep)]
t0=time.time(); al=None; wait=0
for s in range(1,steps+1):
    t1=time.time(); x,T,V=Q.get(); wait+=time.time()-t1; l,v,z=step(tf.constant(x),tf.constant(T),tf.constant(V)); emaup(tf.constant(min(.998,(1+s)/(10+s)))); a=np.r_[l.numpy(),v.numpy(),z.numpy()]; al=a if s==1 else al*.98+a*.02
    if s==1: t0=time.time()
    if s in (20,100) or s%500==0: print(s,np.round(al,3),f'{(time.time()-t0)/s*1000:.0f} ms/step, {wait/s*1000:.0f} waiting',flush=True)
    if s%int(E('TEST','2000'))==0 or s==steps: print('  test',test(),flush=True); save(); [__import__('shutil').copy(name+e,f'{name}_{s}{e}') for e in ('.bin','.json','.weights.h5')]
