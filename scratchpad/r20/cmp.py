import json, math, sys
d = json.loads(json.loads(open(sys.argv[1]).read())['val'])
t = json.load(open(sys.argv[2]))['frames']
P = d['P']
dist = lambda a, b: math.hypot(a[0]-b[0], a[1]-b[1]) if a and b else float('nan')
def seg(name, a, b):
    rows = [f for f in d['frames'] if a <= f['i'] <= b]
    def m(fn):
        v = [fn(f) for f in rows]; v = [x for x in v if x == x]
        return sum(v)/len(v) if v else float('nan')
    tt = lambda f: t[f['i']]
    print(f"{name:10s} n={len(rows):3d} drawnGrip-butt {m(lambda f: dist(f['dg'], tt(f)['butt'])):5.1f}  rawGrip-butt {m(lambda f: dist(f['cg'], tt(f)['butt'])):5.1f}  "
          f"leadWr-true {m(lambda f: dist(f['lw'], tt(f)['lwr'])):5.1f}  trailWr-true {m(lambda f: dist(f['rw'], tt(f)['rwr'])):5.1f}  "
          f"drawnGrip-leadDot {m(lambda f: dist(f['dg'], f['lw'])):5.1f}  butt-trueLeadWr {m(lambda f: dist(tt(f)['butt'], tt(f)['lwr'])):5.1f}  head {m(lambda f: dist(f['dh'], tt(f)['head'])):5.1f}")
seg('address', 0, P['P2'])
seg('back', P['P2'], P['P4'])
seg('down', P['P4'], P['P7'])
seg('through', P['P7'], P['P10'])
if len(sys.argv) > 3:
    for f in d['frames']:
        if P['P4'] - 2 <= f['i'] <= P['P7'] + 2:
            T = t[f['i']]
            r = lambda p: f"({p[0]:5.0f},{p[1]:5.0f})" if p else '   -   '
            print(f['i'], 'drawn', r(f['dg']), 'butt', r(T['butt']), 'lw', r(f['lw']), 'tlw', r(T['lwr']), 'rw', r(f['rw']), 'trw', r(T['rwr']), 'conf', f['conf'], 'len', f['len'])
