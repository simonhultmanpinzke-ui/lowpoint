"""the stills the app shows before, instead of and beside the film. python stills.py framesdir p|l outdir"""
import sys, json; from PIL import Image
D, o, OUT = sys.argv[1:]; S = json.load(open(f'{OUT}/open-{o}.json'))['shots']; f = lambda s: round(s * 30)
for name, i in [('', f(S['pose'][1]) - 1), ('-first', 0), ('-hit', f(S['hit'][0]))] + ([('-top', f(S['top'][0]) + 30)] if o == 'p' else []): Image.open(f'{D}/f{i:04d}.png').convert('RGB').save(f'{OUT}/open-{o}{name}.jpg', quality=86, optimize=True, progressive=True)
