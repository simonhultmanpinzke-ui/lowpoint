import os
D = os.path.dirname(os.path.abspath(__file__))

ARROW = '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>'
UPRIGHT = '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M8 7h9v9"/></svg>'
USER = '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-5 8-5s6.5 1 8 5"/></svg>'
HOUSE = '<svg class="ico" viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><path d="M3.5 11L12 3.8l8.5 7.2V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/></svg>'
DOC = '<svg class="ico" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>'

PUTT = '''<svg viewBox="0 0 160 140" class="putt" overflow="visible">
<defs><filter id="bl"><feGaussianBlur stdDeviation="2.6"/></filter></defs>
<ellipse cx="126" cy="40" rx="11" ry="5" fill="#000" stroke="rgba(255,255,255,.3)"/>
<path d="M126 40V6" stroke="#EDEDEF" stroke-width="1.6"/><path d="M126 6l18 6-18 6z" fill="#FF4A1F"/>
<path d="M26 122C44 92 98 92 126 40" fill="none" stroke="#FF4A1F" stroke-width="7" opacity=".45" filter="url(#bl)" stroke-linecap="round"/>
<path d="M26 122C44 92 98 92 126 40" fill="none" stroke="#FF4A1F" stroke-width="2.4" stroke-linecap="round"/>
<circle cx="113" cy="62" r="5.5" fill="#fff"/></svg>'''

def page(title, body, extra_css=''):
    return f'''<!doctype html><html><head><meta charset="utf-8"><title>{title}</title>
<link rel="stylesheet" href="mock.css"><style>{extra_css}</style></head><body>
<header class="bar"><div class="wm">Low<em>point</em></div>
<div class="bar-r"><span class="lv">1</span><span class="pill ink">Plans</span><span class="me">{USER}</span></div></header>
<section class="home-top"><div class="date mono"><i></i>Saturday, Dec 12</div>
<h1 class="greet">Up <em>late?</em></h1>
<p class="sub"><b>Your first lesson is on us.</b> The full in-depth one.</p></section>
{body}
<nav class="tabbar"><span class="tab on">{HOUSE} Home</span><span class="tab">{DOC} Lessons</span><span class="tab">{USER} Me</span></nav>
</body></html>'''

# H1: two tiles side by side, picture on top and the words underneath
h1_css = '''
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 30px 20px 0; }
.tile { display: block; }
.tile-media { position: relative; height: 300px; border-radius: 26px; overflow: hidden; }
.tile-media img { position: absolute; height: 250px; left: 50%; top: 18px; transform: translateX(-53%); }
.tile-media .putt { position: absolute; inset: 22% 10% 26% 8%; width: 82%; }
.tile-media .go { position: absolute; right: 12px; bottom: 12px; width: 40px; height: 40px; }
.tile-cap { padding: 14px 4px 0; }
.tile-word { font-size: 30px; font-weight: 600; letter-spacing: -0.045em; line-height: 1; }
.tile-cap .mono { margin-top: 8px; color: var(--ink-2); font-size: 9.5px; line-height: 1.5; }
'''
h1 = f'''<div class="tiles">
<div class="tile"><div class="tile-media night"><img src="img/golfer-02.png"><span class="go white">{UPRIGHT}</span></div>
<div class="tile-cap"><div class="tile-word">Swing</div><div class="mono">Face on +<br>down the line</div></div></div>
<div class="tile"><div class="tile-media night">{PUTT}<span class="go white">{UPRIGHT}</span></div>
<div class="tile-cap"><div class="tile-word">Putt</div><div class="mono">Stroke, face, path</div></div></div>
</div>'''

# H2: swing is the big card, putt is a slim row under it
h2_css = '''
.hero { position: relative; margin: 26px 20px 0; height: 330px; border-radius: 30px; overflow: hidden; }
.hero img { position: absolute; right: -128px; top: 40px; height: 270px; }
.hero .mono { position: absolute; left: 22px; top: 22px; color: rgba(250,250,250,.62); }
.hero-word { position: absolute; left: 20px; bottom: 18px; font-size: 64px; font-weight: 600; letter-spacing: -0.06em; line-height: .9; }
.hero .go { position: absolute; right: 18px; bottom: 20px; width: 52px; height: 52px; }
.row { display: flex; align-items: center; gap: 14px; margin: 12px 20px 0; padding: 10px 12px 10px 10px; border-radius: 26px; background: var(--fill); }
.thumb { width: 76px; height: 76px; border-radius: 18px; display: grid; place-items: center; flex: none; overflow: hidden; }
.thumb .putt { width: 62px; }
.row-t { flex: 1; }
.row-word { font-size: 30px; font-weight: 600; letter-spacing: -0.045em; line-height: 1; }
.row .mono { margin-top: 7px; color: var(--ink-2); font-size: 9.5px; }
'''
h2 = f'''<div class="hero night"><img src="img/golfer-02.png"><div class="mono">Face on + down the line</div>
<div class="hero-word">Swing</div><span class="go white">{ARROW}</span></div>
<div class="row"><div class="thumb night">{PUTT}</div><div class="row-t"><div class="row-word">Putt</div><div class="mono">Stroke, face, path</div></div><span class="go ink">{ARROW}</span></div>'''

# H3: one picture, then two clear buttons
h3_css = '''
.stage { position: relative; margin: 24px 20px 0; height: 300px; border-radius: 30px; overflow: hidden; }
.stage img { position: absolute; left: 50%; top: 10px; height: 288px; transform: translateX(-47%); }
.btns { display: grid; gap: 10px; margin: 14px 20px 0; }
.bb { display: flex; align-items: center; gap: 14px; height: 74px; border-radius: 37px; padding: 0 12px 0 28px; }
.bb.ink { background: var(--ink); color: #fff; }
.bb.soft { background: var(--fill); color: var(--ink); }
.bb-ico { width: 52px; height: 52px; border-radius: 50%; overflow: hidden; flex: none; position: relative; }
.bb-ico img { position: absolute; height: 150px; left: 50%; top: -10px; transform: translateX(-50%); }
.bb-ico .putt { position: absolute; inset: 9px; width: 34px; }
.bb-t { flex: 1; }
.bb-word { font-size: 22px; font-weight: 600; letter-spacing: -0.035em; line-height: 1; }
.bb .mono { margin-top: 6px; font-size: 9.5px; opacity: .62; }
.bb .go { width: 48px; height: 48px; }
'''
h3 = f'''<div class="stage night"><img src="img/golfer-02.png"></div>
<div class="btns">
<div class="bb ink"><span class="bb-t"><div class="bb-word">Swing</div><div class="mono">Face on + down the line</div></span><span class="go white">{ARROW}</span></div>
<div class="bb soft"><span class="bb-t"><div class="bb-word">Putt</div><div class="mono">Stroke, face, path</div></span><span class="go ink">{ARROW}</span></div>
</div>'''

for name, body, css in [('home-h1', h1, h1_css), ('home-h2', h2, h2_css), ('home-h3', h3, h3_css)]:
    open(os.path.join(D, name + '.html'), 'w').write(page(name, body, css))
print('ok')
