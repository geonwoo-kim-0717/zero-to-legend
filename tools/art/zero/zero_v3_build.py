import os, glob, numpy as np
from PIL import Image
from pxlib import px, bh
D = ['n', 'ne', 'nw', 'e', 'w', 'se', 's']
H = (80 - 2) * 0.97
out = 'out'; os.makedirs(out, exist_ok=True)
for d in D:
    cyc = [np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(f'loop_run_{d}/cycle/frame-*.png'))]
    s = H / np.median([bh(f) for f in cyc])                     # per-direction scale: the sheet cells and the single clip differ in source size
    first = np.array(Image.open(f'cells_run/{d}/frame-0001.png').convert('RGBA'))
    Image.fromarray(px([first], s)[0]).save(f'{out}/zero_idle_{d}_00.png')
    L = len(cyc); fr = [cyc[round(k * L / 12) % L] for k in range(12)]
    for k, o in enumerate(px(fr, s)): Image.fromarray(o).save(f'{out}/zero_run_{d}_{k:02d}.png')
    print(d, L, round(s, 3))
