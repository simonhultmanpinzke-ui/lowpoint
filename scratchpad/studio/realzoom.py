# big pictures of single frames with the club as drawn: realzoom.py <result> <view> <video> <out.png> f1,f2,.. [half-size px]
import json,sys,subprocess,math
from PIL import Image,ImageDraw
name,view,vid,out,fs=sys.argv[1:6]; R=json.load(open('results/%s.json'%name)); V=R['views'][view]; tr=V['tr']; idx=tr['idx']; q=1/tr['scale']
L=sorted({min(idx,key=lambda i:abs(i-int(x))) for x in fs.split(',')}); T='/tmp/mk/rz_'; subprocess.run('rm -f '+T+'*.png',shell=True)
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',vid,'-vf',"select='"+'+'.join('eq(n\\,%d)'%x for x in L)+"'",'-vsync','0',T+'%03d.png'],check=True)
q*=Image.open(T+'001.png').width/R['srcW'] if R.get('srcW') else 1
cols=min(4,len(L)); rows=math.ceil(len(L)/cols); cw=470; S=Image.new('RGB',(cols*cw,rows*cw))
for i,f in enumerate(L):
    im=Image.open(T+'%03d.png'%(i+1)).convert('RGB'); j=idx.index(f); c=tr['clubDisp'][j]; r=tr['club'][j]
    g=[v*q for v in c['grip']]; h=[v*q for v in c['head']]; cx,cy=(g[0]+h[0])/2,(g[1]+h[1])/2; R0=max(60,abs(g[0]-h[0])/2+50,abs(g[1]-h[1])/2+50); x0,y0=cx-R0,cy-R0; k=cw/(2*R0)
    im=im.crop((int(x0),int(y0),int(x0+2*R0),int(y0+2*R0))).resize((cw,cw),Image.LANCZOS); d=ImageDraw.Draw(im); P=lambda p:[(p[0]-int(x0))*k,(p[1]-int(y0))*k]
    d.line(P(g)+P(h),fill=(0,220,255),width=1); a,b=P(h); d.ellipse([a-5,b-5,a+5,b+5],outline=(0,255,120) if r.get('seen') else (255,60,60),width=1); a,b=P(g); d.ellipse([a-3,b-3,a+3,b+3],outline=(255,255,0),width=1)
    for J,col in ((15,(255,120,220)),(16,(120,200,255))): 
        a,b=P([tr['lm'][j][J][0]*q,tr['lm'][j][J][1]*q]); d.ellipse([a-2,b-2,a+2,b+2],fill=col)
    d.text((4,4),'%d %s %.2f'%(f,'seen' if r.get('seen') else 'not',r.get('conf') or 0),fill=(255,60,0)); S.paste(im,((i%cols)*cw,(i//cols)*cw))
S.save(out)
