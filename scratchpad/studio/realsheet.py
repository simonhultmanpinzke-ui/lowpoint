# frames of a kept analysis with the club as drawn: realsheet.py <result> <view> <video> <out.png> [count | f1,f2,..] [crop]
import json,sys,subprocess,math
from PIL import Image,ImageDraw
name,view,vid,out=sys.argv[1:5]; R=json.load(open('results/%s.json'%name)); V=R['views'][view]; tr=V['tr']; idx=tr['idx']; s=tr['scale']; P=V['events']['P']
fr=lambda p: idx[P[p]['k']] if P.get(p) and isinstance(P[p].get('k'),int) else None
print('address',idx[V['addrK']],{p:fr(p) for p in P},'fs',V.get('fs'),'impact by',V['events'].get('impMethod') or V['events'].get('method'))
arg=sys.argv[5] if len(sys.argv)>5 else '24'
if ',' in arg: L=[int(x) for x in arg.split(',')]
else:
    n=int(arg); a=fr('P1') or idx[0]; b=fr('P10') or idx[-1]; L=[round(a+(b-a)*i/(n-1)) for i in range(n)]
have=set(idx); L=[min(idx,key=lambda i:abs(i-x)) for x in L]; L=sorted(set(L))
sel='+'.join('eq(n\\,%d)'%x for x in L); T='/tmp/mk/rs_'; subprocess.run('rm -f '+T+'*.png',shell=True)
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',vid,'-vf',"select='"+sel+"'",'-vsync','0',T+'%03d.png'],check=True)
D=tr['clubDisp']; C=tr['club']; W,H=Image.open(T+'001.png').size; q=1/s*(W/R['srcW'] if R.get('srcW') else 1)
xs=[];ys=[]
for d in D:
    if d: 
        for p in (d['head'],d['grip']): xs.append(p[0]*q); ys.append(p[1]*q)
x0,x1,y0,y1=max(0,min(xs)-60),min(W,max(xs)+60),max(0,min(ys)-60),min(H,max(ys)+60)
if len(sys.argv)>6: x0,y0,x1,y1=[float(v) for v in sys.argv[6].split(',')]
cols=min(8,len(L)) if x1-x0<1.4*(y1-y0) else min(6,len(L)); cw=1900//cols; k=cw/(x1-x0); ch=int((y1-y0)*k); rows=math.ceil(len(L)/cols); S=Image.new('RGB',(cols*cw,rows*ch))
for i,f in enumerate(L):
    im=Image.open(T+'%03d.png'%(i+1)).convert('RGB').crop((int(x0),int(y0),int(x1),int(y1))).resize((cw,ch),Image.LANCZOS); d=ImageDraw.Draw(im); j=idx.index(f); c=D[j]; r=C[j]
    if c:
        g=[(c['grip'][0]*q-x0)*k,(c['grip'][1]*q-y0)*k]; h=[(c['head'][0]*q-x0)*k,(c['head'][1]*q-y0)*k]; d.line(g+h,fill=(0,220,255),width=1); d.ellipse([h[0]-4,h[1]-4,h[0]+4,h[1]+4],outline=(0,255,120) if r and r.get('seen') else (255,60,60),width=1)
    lab=[p for p in P if fr(p)==f]; d.text((3,3),'%d %s %.2f'%(f,' '.join(lab),(r or {}).get('conf') or 0),fill=(255,60,0)); S.paste(im,((i%cols)*cw,(i//cols)*ch))
S.save(out); print(S.size)
