import json,gzip,struct,numpy as np
def load(f):
    j=json.load(open(f+'.json'))
    if 'bad' in j: return None
    W,H=j['W'],j['H']; N=W*H; b=open(f+'.bin','rb').read(); o=0; G=[];C=[];S=[]
    while o<len(b):
        l,=struct.unpack('<I',b[o:o+4]); a=np.frombuffer(gzip.decompress(b[o+4:o+4+l]),np.uint8); o+=4+l
        G.append(a[:2*N].reshape(H,W,2)); C.append(a[2*N:4*N].reshape(H,W,2)); S.append(a[4*N:].reshape(H,W))
    return j,np.stack(G),np.stack(C),np.stack(S)
