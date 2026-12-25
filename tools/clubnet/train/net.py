import os; os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL','2'); os.environ.setdefault('TF_ENABLE_ONEDNN_OPTS','1')
import json, tensorflow as tf, numpy as np, keras
from keras import layers as K
N=224; OUT=N//2
def prep(x):
    """x: uint8 (b,4,N,N): the frame, the one before, the one after, the scene; 0 is off the picture -> (b,N,N,5) float"""
    x=tf.cast(x,tf.float32); on=tf.cast(x[:,0:1]>0,tf.float32); n=tf.reduce_sum(on,[1,2,3],keepdims=True)+1.; m=tf.reduce_sum(x[:,0:1]*on,[1,2,3],keepdims=True)/n; s=tf.sqrt(tf.reduce_sum(tf.square(x[:,0:1]-m)*on,[1,2,3],keepdims=True)/n)+10.
    a=(x[:,0:1]-m)/s*on; d=(x[:,0:1]-x[:,1:4])/s*2.*on; return tf.transpose(tf.concat([a,d,on],1),[0,2,3,1])
fine=lambda h:tf.nn.depth_to_space(h,2)
def cbr(x,ch,k=3,s=1,dw=False,name=None):
    if dw: x=K.DepthwiseConv2D(k,s,'same',use_bias=False)(x); x=K.BatchNormalization(momentum=.98)(x); x=K.ReLU()(x); k=1; s=1
    x=K.Conv2D(ch,k,s,'same',use_bias=False)(x); x=K.BatchNormalization(momentum=.98)(x); return K.ReLU()(x)
def res(x,ch):
    y=cbr(x,ch); y=K.Conv2D(ch,3,1,'same',use_bias=False)(y); y=K.BatchNormalization(momentum=.98)(y); return K.ReLU()(K.Add()([x,y]))
def model(w=1.,n=N):
    c=lambda v:int(8*round(v*w/8)); i=K.Input((n,n,5)); s1=cbr(i,c(16),3,2); s2=cbr(cbr(s1,c(24),3,2),c(32)); s3=res(cbr(s2,c(48),3,2),c(48)); s4=res(cbr(s3,c(80),3,2),c(80)); s5=res(cbr(s4,c(128),3,2),c(128))
    g=K.GlobalAveragePooling2D()(s5); g=K.Dense(64,activation='relu')(g); no=K.Dense(3,name='none')(g); vis=K.Dense(2,name='vis')(g) # is it to be seen; how far it points at the camera
    up=lambda x:K.UpSampling2D(2,interpolation='bilinear')(x)
    x=K.Add()([up(cbr(s5,c(80),1)),cbr(s4,c(80),1)]); x=cbr(x,c(64)); x=K.Add()([up(cbr(x,c(48),1)),cbr(s3,c(48),1)]); x=cbr(x,c(48)); x=K.Add()([up(cbr(x,c(32),1)),cbr(s2,c(32),1)]); x=cbr(x,c(48)); h=K.Conv2D(12,1,name='heat',dtype='float32')(x) # four places in each
    return keras.Model(i,[h,K.Activation('linear',dtype='float32')(no),K.Activation('linear',dtype='float32')(vis)])
def export(m,f,bits=16):
    """the net as the app runs it (src/engine/clubnet.js): f.json, the layers in order; f.bin, their weights"""
    ops=[];B=[];pos=[0];buf={};nb=[0]
    def new(shape): nb[0]+=1; return nb[0]-1
    def put(a): # one scale per channel out (the last axis) and whole numbers of 8 bits, or halves
        a=np.asarray(a,np.float32); o=pos[0]
        if bits==8 and a.ndim>1: s=np.abs(a).reshape(-1,a.shape[-1]).max(0)/127+1e-12; q=np.clip(np.round(a/s),-127,127).astype(np.int8).tobytes(); d=s.astype(np.float32).tobytes()+q+b'\0'*(-len(q)%4); r=[o,list(a.shape),8]
        else: d=a.astype(np.float16).tobytes(); d+=b'\0'*(-len(d)%4); r=[o,list(a.shape),16]
        B.append(d); pos[0]+=len(d); return r
    users={}
    for l in m.layers:
        for n in l._inbound_nodes:
            for t in n.input_tensors: users.setdefault(id(t),[]).append(l)
    prod={}
    for l in m.layers:
        ins=l.input if isinstance(l.input,list) else [l.input]; out=l.output; sh=list(out.shape[1:]) if not isinstance(out,list) else None; k=type(l).__name__
        if k=='InputLayer': buf[id(out)]=new(sh); ops.append(dict(op='in',o=buf[id(out)],s=sh)); continue
        i=[buf[id(t)] for t in ins]
        if k in('Conv2D','DepthwiseConv2D'):
            W=[np.asarray(w) for w in l.get_weights()]; op=dict(op='conv' if k=='Conv2D' else 'dw',i=i,o=new(sh),s=sh,k=l.kernel_size[0],st=l.strides[0],relu=0,W=W[0],b=W[1] if len(W)>1 else np.zeros(sh[-1],np.float32)); ops.append(op); buf[id(out)]=op['o']; prod[op['o']]=op
        elif k=='BatchNormalization':
            op=prod[i[0]]; g,b,mu,va=[np.asarray(w) for w in l.get_weights()]; z=g/np.sqrt(va+l.epsilon); op['W']=op['W']*(z[None,None,None,:] if op['op']=='conv' else z[None,None,:,None]); op['b']=(op['b']-mu)*z+b; buf[id(out)]=i[0]
        elif k=='ReLU': prod[i[0]]['relu']=1; buf[id(out)]=i[0]
        elif k=='Activation': buf[id(out)]=i[0]
        elif k=='Add': op=dict(op='add',i=i,o=new(sh),s=sh,relu=0); ops.append(op); buf[id(out)]=op['o']; prod[op['o']]=op
        elif k=='UpSampling2D': op=dict(op='up',i=i,o=new(sh),s=sh); ops.append(op); buf[id(out)]=op['o']
        elif k=='Concatenate': op=dict(op='cat',i=i,o=new(sh),s=sh); ops.append(op); buf[id(out)]=op['o']
        elif k=='GlobalAveragePooling2D': op=dict(op='gap',i=i,o=new(sh),s=sh); ops.append(op); buf[id(out)]=op['o']
        elif k=='Dense': W=[np.asarray(w) for w in l.get_weights()]; op=dict(op='fc',i=i,o=new(sh),s=sh,relu=int(l.activation.__name__=='relu'),W=W[0],b=W[1]); ops.append(op); buf[id(out)]=op['o']
        else: raise Exception(k)
    J=[]
    for op in ops:
        q={k:v for k,v in op.items() if k not in('W','b')}
        if 'W' in op:
            W=op['W']; q['W']=put(W[...,0] if op['op']=='dw' else W); q['b']=put(np.asarray(op['b'],np.float32))
        J.append(q)
    json.dump(dict(n=int(m.input.shape[1]),ops=J,out=[buf[id(t)] for t in m.outputs]),open(f+'.json','w'),separators=(',',':')); open(f+'.bin','wb').write(b''.join(B)); return pos[0]
def macs(m):
    t=0
    for l in m.layers:
        if isinstance(l,K.DepthwiseConv2D): o=l.output.shape; t+=o[1]*o[2]*o[3]*l.kernel_size[0]**2
        elif isinstance(l,K.Conv2D): o=l.output.shape; t+=o[1]*o[2]*o[3]*l.input.shape[-1]*l.kernel_size[0]*l.kernel_size[1]
    return t/1e6
