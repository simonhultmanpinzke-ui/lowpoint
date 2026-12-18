import json,subprocess,sys
from PIL import Image, ImageDraw
D=json.load(open(sys.argv[1])); lm=D['lm']; out=sys.argv[2]
ks=[60,66,70,74,78,82,86,90,94,98]
T0=3.4701368-64*0.0333667
tiles=[]
C={11:(40,120,255),13:(40,120,255),15:(40,120,255),12:(255,90,170),14:(255,90,170),16:(255,90,170),23:(0,200,255),24:(255,160,0),0:(255,255,255)}
for k in ks:
    fn=f'top/s{k}.png'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-ss',str(T0+k*0.0333667),'-i','../testdata/golfdb_test.mp4','-frames:v','1','-vf','scale=354:492',fn])
    im=Image.open(fn).convert('RGB').crop((40,60,280,380)).resize((480,640)); g=ImageDraw.Draw(im)
    P=lambda j:((lm[k][j][0]-40)*2,(lm[k][j][1]-60)*2)
    for a,b in [(11,13),(13,15),(12,14),(14,16),(11,12),(11,23),(12,24),(23,24)]:
        g.line([*P(a),*P(b)],fill=C.get(a,(255,255,255)),width=2)
    for j,c in C.items():
        x,y=P(j); g.ellipse([x-5,y-5,x+5,y+5],fill=c,outline=(0,0,0))
    g.text((6,6),f"{k} v {lm[k][11][3]:.2f} {lm[k][12][3]:.2f} {lm[k][13][3]:.2f} {lm[k][14][3]:.2f}",fill=(255,255,0))
    tiles.append(im)
o=Image.new('RGB',(480*5,640*2))
for i,im in enumerate(tiles): o.paste(im,((i%5)*480,(i//5)*640))
o.resize((1800,960)).save(out)
