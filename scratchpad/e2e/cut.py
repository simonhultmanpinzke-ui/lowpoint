"""Cut the recorded demo: normal speed for interaction, fast-forward through loading and analysis."""
import json, subprocess, sys, os

d = sys.argv[1]
m = dict(json.load(open(os.path.join(d, 'marks.json'))))
src = os.path.join(d, 'session.webm')
out = os.path.join(d, 'tourline-demo.mp4')

# (start, end, speed)
segs = [
    (0.0, m['import'] + 1.7, 1),                 # home, import, Continue
    (m['import'] + 1.7, m['mark'] - 0.8, 20),    # loading the marking screen
    (m['mark'] - 0.8, m['processing'], 1),       # marking screen, Analyse, first seconds of analysis
    (m['processing'], m['workspace'] - 0.5, 30), # analysis progress
    (m['workspace'] - 0.5, m['end'], 1),         # the workspace and every tab
]
tmp = []
for i, (a, b, sp) in enumerate(segs):
    f = os.path.join(d, f'_seg{i}.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.2f}', '-to', f'{b:.2f}', '-i', src,
                    '-vf', f'setpts=(PTS-STARTPTS)/{sp},fps=30,format=yuv420p', '-an',
                    '-c:v', 'libx264', '-preset', os.environ.get('PRESET', 'slow'), '-crf', '20', '-threads', '2', f], check=True)
    tmp.append(f)
lst = os.path.join(d, '_list.txt')
open(lst, 'w').write(''.join(f"file '{os.path.basename(f)}'\n" for f in tmp))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', out], check=True)
for f in tmp + [lst]:
    os.remove(f)
dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout.strip()
print(out, dur, 's')
