"""how close the club comes to the body: shaft and head against shoulders (sleeve), head, back"""
import numpy as np, swing as S; from sdf import cap, ball; from golfer import Body, HEAD
for t in np.r_[np.arange(.45, .92, .04), np.arange(1.04, 2.5, .05)]:
    s = S.state(t); u = np.linspace(.16, 1, 40)[:, None]; P = s['hands'] + s['shaft'] * S.CLUB * u; H = P[-1] + np.cross(s['shaft'], s['face']) * np.linspace(-.02, .09, 6)[:, None] * -1; P = np.r_[P, H]; U = s['Ch'][:, 2]; d = {}
    d['yoke'] = min(cap(P, s['n'] - U * .058, s[k + 'sh'], .072, .072).min() for k in 'lr'); d['sleeve'] = min(cap(P, s[k + 'sh'], s[k + 'el'], .068, .05).min() for k in 'lr'); d['torso'] = Body(s).d(P)[1].min(); c = s['hb'] + s['Hd'][:, 2] * HEAD['c']; d['head'] = ball(P, c, .15).min(); d['hair/visor'] = 0
    lf = [cap(np.array([s['lel'], s['lwr'], (s['lel'] + s['lwr']) / 2, s['rel'], s['rwr'], (s['rel'] + s['rwr']) / 2]), c, c, .15 + .04).min()]
    print(round(t, 3), {k: round(float(v) * 100, 1) for k, v in d.items() if k != 'hair/visor'}, 'arms-head', round(float(lf[0]) * 100, 1))
