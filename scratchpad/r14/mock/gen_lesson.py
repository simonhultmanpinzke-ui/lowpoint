import os
D = os.path.dirname(os.path.abspath(__file__))

USER = '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-5 8-5s6.5 1 8 5"/></svg>'
PLUS = '<svg class="ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'
PLAY = '<svg viewBox="0 0 24 24" style="width:18px;height:18px;fill:currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>'
PLAYS = '<svg viewBox="0 0 24 24" style="width:11px;height:11px;fill:currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>'
CHL = '<svg class="ico" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>'
CHR = '<svg class="ico" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>'
CHD = '<svg class="ico" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'
LAYERS = '<svg class="ico" viewBox="0 0 24 24"><path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/></svg>'
FLAME = '<svg viewBox="0 0 24 24" style="width:13px;height:13px;fill:#FF4A1F"><path d="M12 2c1 4 5 5.5 5 10.5A5 5 0 0 1 7 12.5c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-9z"/></svg>'
ARROW = '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>'

CSS = '''
.tabsrow { display: flex; align-items: center; gap: 10px; padding: 4px 20px 0; }
.seg { display: inline-flex; padding: 4px; border-radius: 999px; background: var(--fill); }
.seg span { height: 34px; padding: 0 14px; border-radius: 999px; display: inline-flex; align-items: center; font: 500 14px var(--sans); color: var(--ink-2); }
.seg span.on { background: var(--ink); color: #fff; font-weight: 600; }
.tabsrow .seg { flex: 1; justify-content: space-between; }
.sq { width: 42px; height: 42px; border-radius: 50%; background: var(--fill); display: grid; place-items: center; flex: none; }

/* section heads */
.sec { padding: 0 20px; }
.kick { display: flex; align-items: center; gap: 10px; color: var(--ink-2); }
.kick b { font: 500 10.5px var(--mono); color: var(--ink); }
.h2 { text-wrap: balance; margin: 10px 0 0; font-size: 38px; line-height: 1; letter-spacing: -0.05em; font-weight: 600; }
.h2 em { color: var(--ink-2); }
.lede { margin: 8px 0 0; font-size: 16px; color: var(--ink-2); }

/* score */
.score { margin: 16px 20px 0; border-radius: 30px; padding: 22px 22px 8px; }
.sc-chip { display: flex; align-items: center; gap: 10px; font-size: 13px; color: rgba(250,250,250,.7); }
.sc-chip .mono { background: var(--tracer); color: #fff; padding: 5px 10px; border-radius: 999px; font-size: 9.5px; }
.sc-hero { display: flex; align-items: center; gap: 18px; margin-top: 20px; }
.ring { position: relative; width: 118px; height: 118px; flex: none; }
.ring svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.ring b { position: absolute; inset: 0; display: grid; place-items: center; font-size: 50px; font-weight: 600; letter-spacing: -0.05em; }
.verdict { font-size: 32px; line-height: 1; }
.sc-line { margin-top: 10px; font-size: 14.5px; line-height: 1.4; color: rgba(250,250,250,.72); }
.sc-line b { color: #fff; }
.tri { display: flex; gap: 3px; height: 8px; margin-top: 22px; }
.tri i { border-radius: 4px; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 14px; }
.stats div { display: flex; flex-direction: column; gap: 4px; }
.stats b { font-size: 24px; font-weight: 600; letter-spacing: -0.03em; display: flex; align-items: center; gap: 7px; }
.stats b i { width: 8px; height: 8px; border-radius: 50%; }
.stats span { font-size: 12.5px; color: rgba(250,250,250,.62); }
.sc-rows { margin-top: 18px; }
.sc-row { display: flex; align-items: center; justify-content: space-between; min-height: 54px; border-top: 1px solid rgba(255,255,255,.1); font-size: 14.5px; }
.sc-row .mono { color: rgba(250,250,250,.55); font-size: 9.5px; }
.sel { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px 0 16px; border-radius: 999px; background: rgba(255,255,255,.1); font-weight: 600; }
.lost { padding: 4px 0 14px; border-top: 1px solid rgba(255,255,255,.1); }
.lost .mono { display: block; padding: 14px 0 8px; color: rgba(250,250,250,.55); font-size: 9.5px; }
.lost p { display: flex; justify-content: space-between; margin: 0; padding: 6px 0; font-size: 14.5px; }
.lost p span { color: rgba(250,250,250,.5); }
.lost p b { color: #FF7A55; font-weight: 600; }
.foot { font-size: 12px; color: rgba(250,250,250,.5); padding: 2px 0 12px; line-height: 1.45; }

/* fix card */
.fx { margin: 16px 20px 0; border-radius: 28px; background: #fff; box-shadow: 0 0 0 1px var(--hair), 0 12px 30px -18px rgba(0,0,0,.18); overflow: hidden; }
.fx-media { position: relative; height: 250px; background: #222; }
.fx-media img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; display: block; }
.pchip { position: absolute; left: 14px; top: 14px; height: 28px; padding: 0 11px; border-radius: 14px; background: rgba(10,10,10,.62); color: #fff; font: 600 13px var(--sans); display: inline-flex; align-items: center; backdrop-filter: blur(8px); }
.watch { position: absolute; right: 14px; bottom: 14px; height: 38px; padding: 0 16px 0 13px; border-radius: 19px; background: #fff; color: var(--ink); font: 600 14px var(--sans); display: inline-flex; align-items: center; gap: 8px; }
.fx-body { padding: 18px 20px 6px; }
.fx-tags { display: flex; align-items: center; gap: 10px; color: var(--ink-2); }
.qf { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border-radius: 12px; background: var(--fill); color: var(--ink); }
.qf i { display: inline-flex; gap: 2px; } .qf i s { width: 3px; height: 10px; background: var(--ink); border-radius: 1px; text-decoration: none; } .qf i s.o { background: #CFCFD4; }
.fx h3 { margin: 12px 0 0; font-size: 24px; line-height: 1.08; letter-spacing: -0.035em; font-weight: 600; }
.fx-fix { margin: 12px 0 0; font-size: 16.5px; line-height: 1.42; }
.fx-fix .mono { color: var(--tracer); margin-right: 6px; font-weight: 500; }
.drill { margin: 16px 0 0; padding: 2px 0 0 14px; border-left: 2px solid var(--ink); }
.drill .mono { color: var(--ink-2); font-size: 9.5px; }
.drill p { margin: 6px 0 0; font-size: 15px; line-height: 1.45; color: var(--ink); }
.drill .feel { font-family: var(--serif); font-style: italic; font-size: 18px; color: var(--ink-2); line-height: 1.3; }
.meas { margin: 18px 0 0; padding: 14px 0 4px; border-top: 1px solid var(--hair); }
.meas-top { display: flex; align-items: baseline; gap: 8px; font-size: 13.5px; color: var(--ink-2); }
.meas-top b { color: var(--ink); font-size: 15px; margin-left: auto; font-weight: 600; }
.gauge { position: relative; height: 30px; margin-top: 6px; }
.gauge .tr { position: absolute; left: 0; right: 0; top: 13px; height: 4px; border-radius: 2px; background: var(--fill-2); }
.gauge .band { position: absolute; top: 11px; height: 8px; border-radius: 4px; background: #BFE8CB; }
.gauge .you { position: absolute; top: 7px; width: 16px; height: 16px; margin-left: -8px; border-radius: 50%; background: var(--ink); box-shadow: 0 0 0 3px #fff; }
.gauge .mk { position: absolute; top: 21px; font: 500 9px var(--mono); color: var(--ink-3); margin-left: -3px; }
.links { display: flex; gap: 18px; padding: 10px 0 14px; font-size: 14px; font-weight: 600; }
.links span { display: inline-flex; align-items: center; gap: 2px; }
.links .ico { width: 14px; height: 14px; }

/* coach note */
.note { margin: 30px 20px 0; padding: 4px 0 4px 18px; border-left: 2px solid var(--tracer); }
.note .mono { color: var(--ink-2); font-size: 9.5px; }
.note p { margin: 8px 0 0; font-family: var(--serif); font-style: italic; font-size: 21px; line-height: 1.22; }

/* player */
.player { margin: 16px 20px 0; }
.player .seg { width: 100%; justify-content: space-between; }
.video { position: relative; margin-top: 10px; border-radius: 26px; overflow: hidden; height: 430px; background: #222; }
.video img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 40%; display: block; }
.layer-btn { position: absolute; right: 12px; top: 12px; width: 38px; height: 38px; border-radius: 50%; background: rgba(10,10,10,.55); color: #fff; display: grid; place-items: center; backdrop-filter: blur(8px); }
.ctrl { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.playb { width: 48px; height: 48px; border-radius: 50%; background: var(--ink); color: #fff; display: grid; place-items: center; flex: none; }
.track { position: relative; flex: 1; height: 32px; }
.track .ln { position: absolute; left: 0; right: 0; top: 14px; height: 4px; border-radius: 2px; background: var(--fill-2); }
.track .done { position: absolute; left: 0; top: 14px; height: 4px; border-radius: 2px; background: var(--ink); }
.track .knob { position: absolute; top: 7px; width: 18px; height: 18px; margin-left: -9px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px var(--ink), 0 2px 6px rgba(0,0,0,.2); }
.track .p { position: absolute; top: 28px; font: 500 9.5px var(--mono); color: var(--ink-3); transform: translateX(-50%); }
.track .p.on { color: var(--ink); font-weight: 600; }
.track .tk { position: absolute; top: 12px; width: 1px; height: 8px; background: #B9B9BF; }
.speed { height: 36px; padding: 0 12px; border-radius: 18px; background: var(--fill); font: 600 13px var(--sans); display: inline-flex; align-items: center; flex: none; }
.vread { position: absolute; left: 12px; bottom: 12px; height: 30px; padding: 0 12px; border-radius: 15px; background: rgba(10,10,10,.62); color: #fff; font: 600 12.5px var(--sans); display: inline-flex; align-items: center; backdrop-filter: blur(8px); }
.pseg { display: grid; grid-template-columns: repeat(10, 1fr); gap: 2px; margin-top: 12px; padding: 4px; border-radius: 999px; background: var(--fill); }
.pseg span { height: 32px; border-radius: 16px; display: grid; place-items: center; font: 600 12.5px var(--sans); color: var(--ink-2); }
.pseg span.on { background: var(--ink); color: #fff; }
.readout { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 4px; font-size: 13px; color: var(--ink-2); }
.step { width: 34px; height: 34px; border-radius: 50%; background: var(--fill); display: grid; place-items: center; color: var(--ink); }

/* body numbers */
.body { margin: 20px 20px 0; }
.body-h { display: flex; align-items: baseline; gap: 10px; font-weight: 600; font-size: 16px; }
.body-h span { font-weight: 400; font-size: 13px; color: var(--ink-2); }
.bgrid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 20px; margin-top: 8px; }
.bgrid div { display: flex; justify-content: space-between; align-items: baseline; padding: 11px 0; border-bottom: 1px solid var(--hair); font-size: 13.5px; color: var(--ink-2); }
.bgrid b { color: var(--ink); font-weight: 600; font-size: 15px; }
.bgrid small { font-size: 11px; color: var(--ink-3); margin-left: 4px; font-weight: 400; }
.fold { display: flex; align-items: center; justify-content: space-between; margin: 20px 20px 0; padding: 0 18px; height: 60px; border-radius: 20px; background: var(--fill); font-weight: 600; font-size: 15.5px; }
.fold span span { font-weight: 400; font-size: 13px; color: var(--ink-2); margin-left: 8px; }

/* next */
.next { margin: 0 20px; }
.nx { display: grid; grid-template-columns: 34px 1fr; gap: 14px; padding: 18px 0; border-bottom: 1px solid var(--hair); }
.nx i { width: 32px; height: 32px; border-radius: 50%; background: var(--ink); color: #fff; display: grid; place-items: center; font: 600 14px var(--sans); font-style: normal; }
.nx h4 { margin: 4px 0 0; font-size: 20px; letter-spacing: -0.03em; font-weight: 600; }
.nx p { margin: 6px 0 0; font-size: 15px; line-height: 1.45; color: var(--ink-2); }
.nx .pill { margin-top: 14px; height: 46px; padding: 0 22px; font-size: 15px; }
.about { display: flex; align-items: center; gap: 6px; margin: 4px 20px 0; height: 54px; font-size: 15px; font-weight: 600; }
.spacer { height: 120px; }
'''

def bar(lv='2'):
    return f'''<header class="bar"><div class="wm">Low<em>point</em></div>
<div class="bar-r"><span class="lv">{lv}</span><span class="streak">{FLAME}<b>1</b></span><span class="pill ink">Plans</span><span class="me">{USER}</span></div></header>
<div class="tabsrow"><div class="seg"><span class="on">Lesson</span><span>Numbers</span><span>Briefing</span><span>Plan</span></div><span class="sq">{PLUS}</span></div>'''

def ring(size=118, w=9):
    r = (size - w) / 2; c = 2 * 3.14159 * r
    return f'''<div class="ring" style="width:{size}px;height:{size}px"><svg viewBox="0 0 {size} {size}" width="{size}" height="{size}">
<circle cx="{size/2}" cy="{size/2}" r="{r}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="{w}"/>
<circle cx="{size/2}" cy="{size/2}" r="{r}" fill="none" stroke="#FF4A1F" stroke-width="{w}" stroke-linecap="round" stroke-dasharray="{c*0.67:.1f} {c:.1f}"/></svg><b>67</b></div>'''

TRI = '<div class="tri"><i style="flex:16;background:var(--good)"></i><i style="flex:9;background:var(--mid)"></i><i style="flex:11;background:var(--bad)"></i></div>'
STATS = '''<div class="stats"><div><b><i style="background:var(--good)"></i>16</b><span>tour level</span></div>
<div><b><i style="background:var(--mid)"></i>9</b><span>close</span></div><div><b><i style="background:var(--bad)"></i>11</b><span>off the range</span></div></div>'''
LOST = '''<div class="lost"><span class="mono">Where the points went</span>
<p>Pelvis turn <span>· P8</span><b style="margin-left:auto">−4</b></p><p>Chest turn <span>· P8</span><b style="margin-left:auto">−3</b></p><p>Lead knee flex <span>· P7</span><b style="margin-left:auto">−3</b></p>
<div class="foot" style="padding-top:8px">Video measures to about ±2 points.</div></div>'''
JUDGED = f'''<div class="sc-row"><span class="mono">Judged as</span><span class="sel">7 iron {CHD}</span></div>
<div class="foot">The tour ranges and the score are for this club. Change it if the swing was hit with another.</div>'''

def score_panel():
    return f'''<section class="score night">
<div class="sc-chip"><span class="mono">In-depth lesson</span>Your first lesson, on us</div>
<div class="sc-hero">{ring()}<div><div class="verdict"><em>Plenty to gain</em></div><div class="sc-line"><b>16 of 36</b> measurements at tour level</div></div></div>
{TRI}{STATS}<div class="sc-rows">{LOST}{JUDGED}</div></section>'''

FIXES = [
    dict(img='fix1c', area='Body', title='Upper body leans toward the target at the top (reverse pivot)', m='Head sway', v='1.9 in', tour='tour −3.0 in to 0.0 in',
         band=(30, 30), you=79, T=47, A=45, fix='Let the chest move over the trail leg as you turn.',
         drill='Make backswings with a club across your shoulders: the trail shoulder should end over the trail heel.', feel='Turn behind the ball.', more=False),
    dict(img='fix1c', area='Rotation', title='Short shoulder turn', m='Chest turn', v='51.2°', tour='tour 85.0° to 105°',
         band=(56, 25), you=14, T=67, A=76, fix='Let the pelvis turn about 45° and keep turning the chest until your back faces the target.',
         drill='Cross-arm turns: hold a club across your chest in posture and turn until the shaft points at the ball line behind you.', feel='Back to the target, lead shoulder under the chin.', more=True),
    dict(img='fix3c', area='Arms &amp; wrists', title='Lead arm bends at the top', m='Lead elbow bend', v='55.1°', tour='tour 0.0° to 22.0°',
         band=(7, 32), you=86, T=14, A=17, fix='Stop the backswing when the lead arm wants to bend.',
         drill='Three-quarter swings holding a towel under the lead armpit; keep the lead arm long without locking it.', feel='Push the hands away from the trail shoulder at the top.', more=False),
]

def gauge(f):
    b0, bw = f['band']
    return f'''<div class="gauge"><div class="tr"></div><div class="band" style="left:{b0}%;width:{bw}%"></div>
<span class="mk" style="left:{f['T']}%">T</span><span class="mk" style="left:{f['A']}%">A</span><div class="you" style="left:{f['you']}%"></div></div>'''

QF = '<span class="qf mono"><i><s></s><s></s><s class="o"></s></i>Quick fix</span>'

def fix_card(f, style='', media_h=250):
    more = f'<span>More on this drill {CHR}</span>' if f['more'] else ''
    return f'''<article class="fx" style="{style}"><div class="fx-media" style="height:{media_h}px"><img src="img/{f['img']}.png"><span class="pchip">P4</span><span class="watch">{PLAYS} Watch</span></div>
<div class="fx-body"><div class="fx-tags">{QF}<span class="mono">{f['area']}</span></div>
<h3>{f['title']}</h3>
<p class="fx-fix"><span class="mono">Fix</span>{f['fix']}</p>
<div class="drill"><span class="mono">Drill</span><p>{f['drill']}</p><p class="feel">Feel: “{f['feel']}”</p></div>
<div class="meas"><div class="meas-top">{f['m']}<b>{f['v']}</b><span>· {f['tour']}</span></div>{gauge(f)}</div>
<div class="links"><span>Why it matters {CHR}</span>{more}</div></div></article>'''

NOTE = '''<div class="note"><span class="mono">Coach’s note</span><p>Your pelvis turn at P4 is already tour level, so leave it alone. These are quick fixes: put them in on your next range session, then film again from the same spots.</p></div>'''

def track():
    xs = [3, 12, 21, 38, 47, 54, 62, 74, 83, 95]
    ticks = ''.join(f'<i class="tk" style="left:{x}%"></i>' for x in xs)
    return f'<div class="track"><div class="ln"></div><div class="done" style="width:38%"></div>{ticks}<div class="knob" style="left:38%"></div></div>'

def player(video_h=430):
    ps = ''.join(f'<span class="{"on" if i == 4 else ""}">P{i}</span>' for i in range(1, 11))
    return f'''<div class="player"><div class="seg"><span class="on">Face on</span><span>Down line</span><span>3D</span><span>All</span></div>
<div class="video" style="height:{video_h}px"><img src="img/playerc.png"><span class="layer-btn">{LAYERS}</span><span class="vread">P4 · −217 ms</span></div>
<div class="pseg">{ps}</div>
<div class="ctrl"><span class="step">{CHL}</span><span class="playb">{PLAY}</span><span class="step">{CHR}</span>{track()}<span class="speed">1/8×</span></div></div>'''

BODY = [('X-factor', '10.0°', ''), ('Pelvis turn', '41.1°', 'closed'), ('Pelvis sway', '1.9 in', 'to target'), ('Pelvis thrust', '1.6 in', 'to ball'),
        ('Pelvis lift', '−1.6 in', 'down'), ('Chest turn', '51.2°', 'closed'), ('Chest sway', '1.4 in', 'to target'), ('Chest thrust', '1.8 in', 'to ball'),
        ('Chest lift', '−0.4 in', 'down'), ('Forward bend', '−3.4°', ''), ('Side bend', '−39.3°', 'to lead')]

def body_open():
    cells = ''.join(f'<div>{n}<b>{v}<small>{u}</small></b></div>' for n, v, u in BODY)
    return f'<section class="body"><div class="body-h">Your body at this frame<span>follows the player</span></div><div class="bgrid">{cells}</div></section>'

BODY_FOLD = f'<div class="fold"><span>Your body at this frame<span>follows the player</span></span>{CHD}</div>'

def nxt():
    return f'''<section class="sec" style="margin-top:44px"><div class="kick"><b>03</b><span class="mono">Then</span></div><h2 class="h2">What’s <em>next</em></h2></section>
<section class="next"><div class="nx"><i>1</i><div><h4>Practise</h4><p>Two weeks of short daily sessions on your drills. Ticking one off keeps your streak going.</p><span class="pill ink">Open your plan</span></div></div>
<div class="nx"><i>2</i><div><h4>Film again</h4><p>From the same camera spots once the fixes feel natural. Your free re-check is open until December 26.</p></div></div></section>
<div class="about">{CHR} About this analysis</div><div class="spacer"></div>'''

FOCUS_HEAD = '''<section class="sec" style="margin-top:40px"><div class="kick"><b>01</b><span class="mono">Your focus</span></div>
<h2 class="h2">Three things to work on</h2><p class="lede">Three quick fixes.</p></section>'''
SWING_HEAD = '''<section class="sec" style="margin-top:44px"><div class="kick"><b>02</b><span class="mono">Your swing</span></div></section>'''

def page(title, body, css=''):
    return f'''<!doctype html><html><head><meta charset="utf-8"><title>{title}</title><link rel="stylesheet" href="mock.css">
<style>{CSS}{css}</style></head><body>{bar()}{body}</body></html>'''

# A1: one clean scroll, same order as today
a1 = score_panel() + FOCUS_HEAD + ''.join(fix_card(f) for f in FIXES) + NOTE + SWING_HEAD + player() + body_open() + nxt()

# A2: one fix at a time, in a row you swipe through
a2_css = '''
.deck-h { display: flex; align-items: flex-end; justify-content: space-between; }
.deck-nav { display: flex; align-items: center; gap: 8px; font: 600 13px var(--sans); color: var(--ink-2); }
.deck { display: flex; gap: 12px; padding: 0 20px; overflow: hidden; margin-top: 16px; }
.deck .fx { flex: none; width: 322px; margin: 0; }
.dots { display: flex; justify-content: center; gap: 6px; margin-top: 16px; }
.dots i { width: 6px; height: 6px; border-radius: 3px; background: var(--fill-2); } .dots i.on { width: 22px; background: var(--ink); }
'''
deck_head = f'''<section class="sec" style="margin-top:40px"><div class="kick"><b>01</b><span class="mono">Your focus</span></div>
<div class="deck-h"><h2 class="h2">Three things<br>to work on</h2><div class="deck-nav"><span class="go soft" style="width:40px;height:40px">{CHL}</span><span class="go ink" style="width:40px;height:40px">{CHR}</span></div></div>
<p class="lede">Three quick fixes.</p></section>'''
a2 = score_panel() + deck_head + '<div class="deck">' + ''.join(fix_card(f, media_h=230) for f in FIXES) + '</div><div class="dots"><i class="on"></i><i></i><i></i></div>' + NOTE + SWING_HEAD + player() + BODY_FOLD + nxt()

# A3: the video first; the score is a strip and the fixes are rows that open in place
a3_css = '''
.strip { display: flex; align-items: center; gap: 14px; margin: 20px 20px 0; padding: 14px 16px; border-radius: 24px; }
.strip .ring b { font-size: 26px; }
.strip .verdict { font-size: 24px; }
.strip .sc-line { margin-top: 4px; font-size: 13px; }
.strip .tri { margin-top: 10px; height: 6px; }
.strip > div:nth-child(2) { flex: 1; }
.rows { margin: 14px 20px 0; border-radius: 26px; box-shadow: 0 0 0 1px var(--hair); overflow: hidden; }
.rw { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-top: 1px solid var(--hair); }
.rw:first-child { border-top: 0; }
.rw img { width: 62px; height: 62px; border-radius: 14px; object-fit: cover; object-position: 50% 25%; flex: none; }
.rw-t { flex: 1; }
.rw-t b { display: block; font-size: 15.5px; line-height: 1.2; letter-spacing: -0.02em; }
.rw-t span { display: block; margin-top: 5px; font-size: 12.5px; color: var(--ink-2); }
.rw-t span b { display: inline; font-size: 12.5px; color: var(--ink); }
.open { padding: 0 16px 16px; }
.open .fx-fix { margin-top: 2px; }
.open .gauge { margin-top: 10px; }
.mini-cta { display: flex; gap: 10px; margin-top: 14px; }
'''
def row(f, opened=False):
    head = f'''<div class="rw"><img src="img/{f['img']}.png"><div class="rw-t"><b>{f['title']}</b><span>{f['m']} <b>{f['v']}</b> · {f['tour']}</span></div>{CHD if not opened else '<svg class="ico" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>'}</div>'''
    if not opened: return head
    return head + f'''<div class="open"><div class="fx-tags" style="margin-bottom:10px">{QF}<span class="mono">{f['area']}</span></div>
<p class="fx-fix"><span class="mono">Fix</span>{f['fix']}</p>{gauge(f)}
<div class="drill"><span class="mono">Drill</span><p>{f['drill']}</p><p class="feel">Feel: “{f['feel']}”</p></div>
<div class="mini-cta"><span class="pill ink">{PLAYS} Watch</span><span class="pill soft">Why it matters</span></div></div>'''

strip = f'''<div class="strip night">{ring(76, 7)}<div><div class="verdict"><em>Plenty to gain</em></div><div class="sc-line"><b>16 of 36</b> measurements at tour level</div>{TRI}</div>{CHD}</div>'''
a3 = '<div style="margin-top:14px"></div>' + player(400).replace('<div class="player">', '<div class="player" style="margin-top:6px">') + strip + \
     '''<section class="sec" style="margin-top:34px"><div class="kick"><b>01</b><span class="mono">Your focus</span></div><h2 class="h2">Three things to work on</h2><p class="lede">Three quick fixes.</p></section>''' + \
     '<div class="rows">' + row(FIXES[0], True) + row(FIXES[1]) + row(FIXES[2]) + '</div>' + NOTE + BODY_FOLD + nxt()

for name, body, css in [('lesson-a1', a1, ''), ('lesson-a2', a2, a2_css), ('lesson-a3', a3, a3_css)]:
    open(os.path.join(D, name + '.html'), 'w').write(page(name, body, css))
print('ok')
