import sys
from PIL import Image
d=sys.argv[1]; names=sys.argv[2].split(','); out=sys.argv[3]; h=int(sys.argv[4]) if len(sys.argv)>4 else 1400
ims=[Image.open(f'{d}/{n}.png') for n in names]
ims=[i.crop((0,0,i.width,min(i.height,h))) for i in ims]
W=sum(i.width for i in ims)+10*len(ims); H=max(i.height for i in ims)
s=Image.new('RGB',(W,H),(128,128,128)); x=0
for i in ims: s.paste(i,(x,0)); x+=i.width+10
s.thumbnail((2400,2400)); s.save(out)
