"""The film's frames and joint positions into what the app plays. python pack.py jsondir w h out.json"""
import sys, json, glob, math
D, W, H, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; fs = [json.load(open(f)) for f in sorted(glob.glob(D + '/f*.json'))]; S = json.load(open('swing.json')); P = S['P']; F = S['F']; at = lambda k: F[round(P[k] * S['fps'])]['j']
names = ['head', 'neck', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhip', 'rhip', 'lknee', 'rknee', 'lank', 'rank', 'ltoe', 'rtoe', 'club']; shots = {}
for i, f in enumerate(fs): shots.setdefault(f['shot'], [i, i])[1] = i + 1
yaw = lambda j, a, b: math.degrees(math.atan2(j[a][1] - j[b][1], j[a][0] - j[b][0])); turn = lambda a, b: abs(yaw(at('P4'), a, b) - yaw(at('P1'), a, b))
i = round(P['P7'] * S['fps']); mph = sum(math.dist(F[k]['headC'], F[k - 1]['headC']) * S['fps'] / .44704 for k in range(i - 3, i + 1)) / 4
T = [f['t'] for f in fs]; h = next(k for k in range(shots['hit'][0], shots['hit'][1]) if T[k] >= P['P7']); r = lambda x: round(x, 4)
o = {'w': W, 'h': H, 'fps': 30, 'end': len(fs) / 30, 'hit': r((h - (T[h] - P['P7']) / (T[h] - T[h - 1])) / 30), 'shots': {k: [r(a / 30), r(b / 30)] for k, (a, b) in shots.items()}, 'names': names,
     'joints': [[r(v) for n in names for v in fs[k]['j'][n][:2]] for k in range(*shots['top'])], 'flight': 25, 'flightAt': [[r(v) for p in fs[k]['ball'] for v in p[:2]] for k in range(*shots['fly'])],
     'nums': {'chest': round(turn('lsh', 'rsh')), 'hip': round(turn('lhip', 'rhip')), 'tempo': round((P['P4'] - P['P1']) / (P['P7'] - P['P4']), 1), 'mph': round(mph)}}
json.dump(o, open(OUT, 'w'), separators=(',', ':')); print(OUT, o['shots'], o['hit'], o['nums'], len(json.dumps(o)))
