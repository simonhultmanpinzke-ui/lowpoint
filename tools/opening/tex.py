import numpy as np, os, mh
from PIL import Image
from scipy import ndimage as nd
TX=os.path.join(mh.AR,'textures'); a=np.asarray(Image.open(TX+'/outfit_male_casualsuit01.jpg').convert('RGB')).astype(np.float32)/255
H,W=a.shape[:2]; y,x=np.mgrid[0:H,0:W]; x=x/W; y=y/H
lum=a@np.array([.2126,.7152,.0722],np.float32); ln=lum**2.2
pants=(x>.36)&(x<.715)
def hp(L,s): return L/np.maximum(nd.gaussian_filter(L,s),1e-3)
sat=a.max(2)-a.min(2)
belt=pants&(sat<.10)&(lum<.24); belt=nd.binary_opening(belt,iterations=3); lab,n=nd.label(belt); sz=nd.sum(belt,lab,range(1,n+1)); keep=[i+1 for i in np.argsort(-sz)[:12] if sz[i]>1200]; belt=np.isin(lab,keep); belt=nd.binary_closing(belt,iterations=9); bw=nd.gaussian_filter(belt.astype(np.float32),1.2)[...,None]
s=np.clip(hp(lum,46),.6,1.2)**.75; shirt=np.stack([.93*s,.93*s,.94*s],-1)
lp=nd.median_filter(lum,17); lum2=np.where((lum>lp*1.12)|(lum<lp*.80),lp,lum); p=np.clip(hp(nd.gaussian_filter(lum2,.6),40),.7,1.14)**.8; pc=np.stack([.175*p,.19*p,.225*p],-1)
buckle=(a[...,0]>.45)&(a[...,0]-a[...,2]>.12)&pants&(y<.05)
out=np.where(pants[...,None],pc,shirt); out=out*(1-bw)+(a*np.array([.95,.9,.85]))*bw
out[buckle]=[.75,.75,.76]
Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8)).save('tx/outfit.png'); Image.fromarray((belt*255).astype(np.uint8)).resize((512,512)).save('tx/belt.png')
Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8)).resize((900,900)).save('tx/prev.jpg')
# the shoes: a plain white leather lace-up with a dark sole; the scanned trainers carry makers' marks, so they are not used
b=np.asarray(Image.open(TX+'/outfit_shoes01.jpg').convert('RGB')).astype(np.float32)/255; H,W=b.shape[:2]; y,x=np.mgrid[0:H,0:W]; x=x/W; y=y/H; L=b@np.array([.2126,.7152,.0722],np.float32); L=L**1.6
d=np.clip(L/np.maximum(nd.gaussian_filter(L,38),2e-3),.35,1.3)**.62; up=np.stack([.86*d,.86*d,.845*d],-1)
from PIL import ImageDraw
sole=(y<.32); e=lambda v:np.clip(v,0,1)[...,None]
# the welt runs round the outside of the upper: how far in from the edge of the piece
piece=(L>.0025)&(y>.29); piece=nd.binary_fill_holes(nd.binary_opening(piece,iterations=2)); di=nd.distance_transform_edt(piece)/W; w=e((.046-di)/.006)*(y>.29)[...,None]; dk=np.stack([.10*d,.105*d,.12*d],-1); out=up*(1-w)+dk*w
lace=(np.hypot((x-.45),(y-.61)*1.)<.075)&(b.max(2)<.33); lb=nd.gaussian_filter(lace.astype(np.float32),1.5)[...,None]; out=out*(1-lb)+np.array([.60,.60,.60])*lb*np.clip(d,.6,1.2)[...,None]
hole=(((x-.64)/.12)**2+((y-.645)/.115)**2)<1; out[hole]=.10; sole_c=np.stack([.09*d,.095*d,.11*d],-1); out=np.where(sole[...,None],sole_c,out); sock=(x>.83)&(y<.27); out[sock]=.8
Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8)).save('tx/shoes.png'); Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8)).resize((900,900)).save('tx/shprev.jpg')
