"""The film's frames and joint positions into what the app plays. python pack.py framesdir w h out.json"""
import sys, json, glob, numpy as np, swing as S
D, W, H, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; fs = [json.load(open(f)) for f in sorted(glob.glob(D + '/f*.json'))]; P = S.P
names = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'ltoe', 'rtoe', 'club']; shots = {}
for i, f in enumerate(fs): shots.setdefault(f['shot'], [i, i])[1] = i + 1
yaw = lambda s, a, b: np.degrees(np.arctan2(s[a][1] - s[b][1], s[a][0] - s[b][0])); top, ad = S.state(P['P4']), S.state(0); turn = lambda a, b: abs((yaw(top, a, b) - yaw(ad, a, b) + 180) % 360 - 180)
ts = np.linspace(P['P7'] - .012, P['P7'], 5); mph = np.mean([np.linalg.norm(S.state(t + 5e-4)['head'] - S.state(t - 5e-4)['head']) / 1e-3 / .44704 for t in ts])
T = [f['t'] for f in fs]; h = next(k for k in range(*shots['hit']) if T[k] >= P['P7']); r = lambda x: round(x, 4)
o = {'w': W, 'h': H, 'fps': 30, 'end': len(fs) / 30, 'hit': r((h - (T[h] - P['P7']) / (T[h] - T[h - 1])) / 30), 'shots': {k: [r(a / 30), r(b / 30)] for k, (a, b) in shots.items()}, 'names': names,
     'joints': [[r(v) for n in names for v in fs[k]['j'][n][:2]] for k in range(*shots['top'])], 'flight': 25, 'flightAt': [[r(v) for p in fs[k]['ball'] for v in p[:2]] for k in range(*shots['fly'])],
     'nums': {'chest': round(float(turn('lsh', 'rsh'))), 'hip': round(float(turn('lhip', 'rhip'))), 'tempo': round((P['P4'] - P['P1']) / (P['P7'] - P['P4']), 1), 'mph': round(float(mph))}}
json.dump(o, open(OUT, 'w'), separators=(',', ':')); print(OUT, o['shots'], o['hit'], o['nums'], len(json.dumps(o)))
