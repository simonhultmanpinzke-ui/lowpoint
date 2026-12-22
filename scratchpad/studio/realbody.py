# the body dots on single frames: thin = as MediaPipe read them, thick = as the app uses them: realbody.py <result> <view> <video> <raw.json> <out.png> f1,f2,..
import json,sys,subprocess,math
from PIL import Image,ImageDraw
name,view,vid,rawf,out,fs=sys.argv[1:7]; R=json.load(open('/home/claude/lowpoint/scratchpad/studio/results/%s.json'%name)); V=R['views'][view]; tr=V['tr']; idx=tr['idx']; raw=json.load(open(rawf))
L=sorted({min(idx,key=lambda i:abs(i-int(x))) for x in fs.split(',')}); T='/tmp/mk/rb_'; subprocess.run('rm -f '+T+'*.png',shell=True)
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',vid,'-vf',"select='"+'+'.join('eq(n\\,%d)'%x for x in L)+"'",'-vsync','0',T+'%03d.png'],check=True)
im0=Image.open(T+'001.png'); qt=im0.width/tr['W']; qr=im0.width/raw['W'] if max(abs(raw['lm'][0][11][0]),abs(raw['lm'][0][11][1]))>2 else im0.width; qy=qr if qr!=im0.width else im0.height
LEAD=[(11,13),(13,15),(11,23),(23,25),(25,27)]; TRAIL=[(12,14),(14,16),(12,24),(24,26),(26,28)]; X=[(11,12),(23,24)]
cols=min(4,len(L)); rows=math.ceil(len(L)/cols); cw=520; ch=640; S=Image.new('RGB',(cols*cw,rows*ch))
for i,f in enumerate(L):
    im=Image.open(T+'%03d.png'%(i+1)).convert('RGB'); j=idx.index(f); t=[[p[0]*qt,p[1]*qt] for p in tr['lm'][j]]; r=[[p[0]*qr,p[1]*qy] for p in raw['lm'][f]]
    b=[t[k] for k in (0,11,12,13,14,15,16,23,24,25,26)]; x0=min(p[0] for p in b); x1=max(p[0] for p in b); y0=min(p[1] for p in b); y1=max(p[1] for p in b); cx,cy=(x0+x1)/2,(y0+y1)/2; h=max((y1-y0)*1.15,(x1-x0)*1.15*ch/cw); w=h*cw/ch; x0,y0=cx-w/2,cy-h/2; k=ch/h
    im=im.crop((int(x0),int(y0),int(x0+w),int(y0+h))).resize((cw,ch),Image.LANCZOS); d=ImageDraw.Draw(im); P=lambda p:((p[0]-int(x0))*k,(p[1]-int(y0))*k)
    for E,c1,c2 in ((LEAD,(255,60,60),(255,170,170)),(TRAIL,(60,110,255),(170,200,255)),(X,(255,210,0),(255,240,170))):
        for a,b in E: d.line(P(r[a])+P(r[b]),fill=c2,width=1); d.line(P(t[a])+P(t[b]),fill=c1,width=3)
    for q in (11,13,15): x,y=P(t[q]); d.ellipse([x-5,y-5,x+5,y+5],outline=(255,0,0),width=2)
    for q in (12,14,16): x,y=P(t[q]); d.ellipse([x-5,y-5,x+5,y+5],outline=(0,60,255),width=2)
    d.text((6,6),'%d'%f,fill=(255,60,0)); S.paste(im,((i%cols)*cw,(i//cols)*ch))
S.save(out)
