# train_arm.py <name> <steps> <data prefixes[:weight],...>: where shoulders, elbows, wrists, hips and the grip's end are, in a close-up of the golfer; learnt from compose_arm.py's films. Every golfer plays right-handed here: a left-handed one is shown to it in a mirror, so that it can tell the lead arm by where it is
import sys,time,threading,queue,shutil
from net import *; import cv2
cv2.setNumThreads(1); M0=256; E=os.environ.get; J=9; WJ=np.array([1.2,1.2,1.5,1.5,1.5,1.5,.5,.5,.5],np.float32)
def armnet(w=1.,n=N):
    c=lambda v:int(8*round(v*w/8)); i=K.Input((n,n,5)); s1=cbr(i,c(16),3,2); s2=cbr(cbr(s1,c(24),3,2),c(32)); s3=res(cbr(s2,c(48),3,2),c(48)); s4=res(res(cbr(s3,c(80),3,2),c(80)),c(80)); s5=res(res(cbr(s4,c(128),3,2),c(128)),c(128))
    g=K.GlobalAveragePooling2D()(s5); g=K.Dense(64,activation='relu')(g); no=K.Dense(J,name='none')(g)
    up=lambda x:K.UpSampling2D(2,interpolation='bilinear')(x)
    x=K.Add()([up(cbr(s5,c(80),1)),cbr(s4,c(80),1)]); x=cbr(x,c(80)); x=K.Add()([up(cbr(x,c(64),1)),cbr(s3,c(64),1)]); x=cbr(x,c(64)); x=K.Add()([up(cbr(x,c(40),1)),cbr(s2,c(40),1)]); x=cbr(x,c(56)); h=K.Conv2D(4*J,1,name='heat',dtype='float32')(x)
    return keras.Model(i,[h,K.Activation('linear',dtype='float32')(no)])
if __name__=='__main__':
    name,steps,data=sys.argv[1],int(sys.argv[2]),sys.argv[3].split(','); B=int(E('B','32')); LR=float(E('LR','2e-3')); W=float(E('W','1')); init=E('INIT'); warm=int(E('WARM','300'))
    if E('BF','1')=='1': keras.mixed_precision.set_global_policy('mixed_bfloat16')
    def hash_(s):
        h=0
        for c in s: h=(h*131+ord(c))%1000003
        return h
    D=[]
    for q in data:
        p,_,wt=q.partition(':'); Y=np.load(p+'.y.npy'); X=np.memmap(p+'.x.u8',np.uint8,'r')[:len(Y)*4*M0*M0].reshape(len(Y),4,M0,M0); M=np.array(json.load(open(p+'.m.json'))); D.append((X,Y,M,float(wt or 1)))
    hold=[np.array([hash_(m)%25==0 for m in d[2]]) for d in D]; TR=[np.flatnonzero(~h) for h in hold]; VA=[np.flatnonzero(h) for h in hold]; pr=np.array([d[3] for d in D]); pr/=pr.sum(); gx=np.arange(OUT)+.5
    def sample(rng,i,k,aug,X,T,q):
        x=D[k][0][i]; y=D[k][1][i]; x=np.moveaxis(np.asarray(x),0,-1); f=M0/2; P=y[:2*J].reshape(J,2); vis=y[2*J:3*J]
        if aug: sc=np.exp(rng.normal()*.1); th=np.deg2rad(rng.normal()*6); sh=rng.uniform(-14,14,2); fl=1.
        else: sc=1.;th=0.;sh=np.zeros(2);fl=1.
        A=sc*np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])@np.diag([fl,1.]); b=N/2+sh-A@np.array([f,f]); H=np.c_[A,b]; x=cv2.warpAffine(x,H,(N,N),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)); P=P@A.T+b; x=np.moveaxis(x,-1,0)
        if aug:
            x=x.copy()
            if rng.random()<.4:
                l=np.clip((np.arange(256)/255.)**np.exp(rng.normal()*.3)*255*rng.uniform(.75,1.15)+rng.uniform(-12,12),1,255).astype(np.uint8)
                if rng.random()<.06: l=np.clip(256-l.astype(int),1,255).astype(np.uint8)
                l[0]=0; x=l[x]
            u=rng.random()
            if u<.08: x[1]=x[0]
            elif u<.16: x[2]=x[0]
            elif u<.26: x[3]=x[0]
            elif u<.3: x[1]=x[0]; x[2]=x[0]; x[3]=x[0]
            elif u<.34: x[[1,2]]=x[[2,1]]
            if rng.random()<.2: w,h=rng.integers(4,34,2); a,c=rng.integers(0,N-h),rng.integers(0,N-w); x[:,a:a+h,c:c+w]=np.where(x[:,a:a+h,c:c+w]>0,rng.integers(1,255),0)
        X[q]=x; T[q]=0
        for c in range(J):
            px,py=P[c]/2
            if vis[c]>.5 and -1<=px<OUT+1 and -1<=py<OUT+1: g=np.exp(-.5*((gx-py)/1.)**2)[:,None]*np.exp(-.5*((gx-px)/1.)**2)[None]; s=g.sum(); T[q,c,:-1]=(g/s).ravel() if s>1e-6 else 0; T[q,c,-1]=0 if s>1e-6 else 1
            else: T[q,c,-1]=1
        return P
    def batch(rng,idx,di,aug=True):
        n=len(idx); X=np.empty((n,4,N,N),np.uint8); T=np.zeros((n,J,OUT*OUT+1),np.float32); P=np.stack([sample(rng,i,k,aug,X,T,q) for q,(i,k) in enumerate(zip(idx,di))]); return X,T,P
    m=armnet(W); print('MMACs',round(macs(m),1),'params',m.count_params(),'learnt from',[len(t) for t in TR],'held back',[len(t) for t in VA],flush=True)
    if init: m.load_weights(init)
    sched=keras.optimizers.schedules.CosineDecay(LR*.05,max(1,steps-warm),alpha=.02,warmup_target=LR,warmup_steps=warm); opt=keras.optimizers.AdamW(sched,weight_decay=1e-4,clipnorm=5.); ema=[tf.Variable(v,trainable=False) for v in m.weights]
    def losses(x,T,tr):
        h,no=m(prep(x),training=tr); h=fine4(h); b=tf.shape(h)[0]; L=tf.concat([tf.reshape(tf.transpose(h,[0,3,1,2]),[b,J,OUT*OUT]),no[:,:,None]],-1); lp=tf.nn.log_softmax(L); ce=-tf.reduce_sum(T*lp,-1); ent=tf.reduce_sum(tf.math.xlogy(T,T),-1); return ce+ent,lp
    fine4=lambda h:tf.nn.depth_to_space(h,2)
    @tf.function
    def step(x,T):
        with tf.GradientTape() as t: l,_=losses(x,T,True); L=tf.reduce_mean(tf.reduce_sum(l*WJ,1))/3.
        opt.apply_gradients(zip(t.gradient(L,m.trainable_variables),m.trainable_variables)); return tf.reduce_mean(l,0)
    @tf.function
    def emaup(d):
        for a,b in zip(ema,m.weights): a.assign(a*d+tf.cast(b,a.dtype)*(1-d))
    ev=tf.function(lambda x,T:losses(x,T,False))
    def test():
        keep=[v.numpy() for v in m.weights]; [v.assign(e) for v,e in zip(m.weights,ema)]; o=[]
        for k,(X,Y,_,_) in enumerate(D):
            r=np.random.default_rng(5); I=VA[k] if len(VA[k])<=640 else np.sort(r.choice(VA[k],640,replace=False)); Er=[];l=0
            for a in range(0,len(I),32): j=I[a:a+32]; x,T,P=batch(r,j,[k]*len(j),False); q,lp=ev(tf.constant(x),tf.constant(T)); lp=lp.numpy()[:,:,:-1]; b=lp.argmax(-1); Q=np.stack([(b%OUT+.5)*2,(b//OUT+.5)*2],-1); Er.append(np.hypot(*np.moveaxis(Q-P,-1,0))); l+=q.numpy().sum(0)
            e=np.concatenate(Er); y=Y[I]; cm=178/y[:,30][:,None]; e=e*cm; v=y[:,18:27]>.5; o.append(f'[{data[k].split("/")[-1]}] ce {np.round(l/len(I),2)} middle cm '+' '.join(f'{np.median(e[v[:,c],c]):.1f}/{np.quantile(e[v[:,c],c],.9):.0f}' for c in range(J))+f' over 6cm {np.mean(e[:,:6][v[:,:6]]>6)*100:.0f}%')
        [v.assign(k) for v,k in zip(m.weights,keep)]; return ' '.join(o)
    Q=queue.Queue(8)
    def feed(seed):
        rng=np.random.default_rng(seed)
        while True: di=rng.choice(len(D),B,p=pr); idx=[TR[k][rng.integers(len(TR[k]))] for k in di]; Q.put(batch(rng,idx,di)[:2])
    for q in range(int(E('FEED','2'))): threading.Thread(target=feed,args=(int(E('SEED','0'))*10+q,),daemon=True).start()
    def save():
        keep=[w.numpy() for w in m.weights]; [w.assign(e) for w,e in zip(m.weights,ema)]; m.save_weights(name+'.weights.h5'); export(m,name); d=json.load(open(name+'.json')); d['side']=.95; json.dump(d,open(name+'.json','w')); [w.assign(k) for w,k in zip(m.weights,keep)]
    t0=time.time(); al=None; wait=0
    for s in range(1,steps+1):
        t1=time.time(); x,T=Q.get(); wait+=time.time()-t1; l=step(tf.constant(x),tf.constant(T)); emaup(tf.constant(min(.998,(1+s)/(10+s)))); a=l.numpy(); al=a if s==1 else al*.98+a*.02
        if s==1: t0=time.time()
        if s in (20,100) or s%500==0: print(s,np.round(al,2),f'{(time.time()-t0)/s*1000:.0f} ms/step, {wait/s*1000:.0f} waiting',flush=True)
        if s%int(E('TEST','1500'))==0 or s==steps: print('  test',test(),flush=True); save(); [shutil.copy(name+e,f'{name}_{s}{e}') for e in ('.bin','.json','.weights.h5')]
