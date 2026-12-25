# sheet.py <out.jpg> <prefix> [shots] [cols] [width]: a run's screenshots side by side
import sys,os
from PIL import Image,ImageDraw
out,pre=sys.argv[1:3]; N=(sys.argv[3] if len(sys.argv)>3 else 'P1,P2,P3,P4,P5,P6,P7,P8,P9,P10').split(','); cols=int(sys.argv[4]) if len(sys.argv)>4 else 5; w=int(sys.argv[5]) if len(sys.argv)>5 else 330
d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'shots'); I=[]
for n in N:
    f=f'{d}/{pre}-{n}.png'
    if not os.path.exists(f): continue
    a=Image.open(f).convert('RGB'); a=a.resize((w,round(a.height*w/a.width)),Image.LANCZOS); ImageDraw.Draw(a).text((6,4),n,fill=(255,80,80)); I.append(a)
h=max(a.height for a in I); r=(len(I)+cols-1)//cols; S=Image.new('RGB',(cols*(w+4),r*(h+4)),(40,40,40))
for i,a in enumerate(I): S.paste(a,((i%cols)*(w+4),(i//cols)*(h+4)))
S.save(out,quality=88); print(out,S.size)
