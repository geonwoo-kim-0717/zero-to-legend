import os, glob, numpy as np
from PIL import Image
from pxlib import px, bh
D = ['n', 'ne', 'nw', 'e', 'w', 'se', 's']
H = (80 - 2) * 0.97
for d in D:
    run = [np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(f'loop_run_{d}/cycle/frame-*.png'))]
    s = H / np.median([bh(f) for f in run])          # same per-direction scale as the run (same start image per direction)
    cyc = [np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(f'loop_walk_{d}/cycle/frame-*.png'))]
    L = len(cyc); fr = [cyc[round(k * L / 12) % L] for k in range(12)]
    for k, o in enumerate(px(fr, s)): Image.fromarray(o).save(f'out/zero_walk_{d}_{k:02d}.png')
    print(d, L, round(s, 3))
