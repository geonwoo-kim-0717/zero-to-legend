"""Zero remodel: copy the 64px frames into src/assets/zero/ and write a normal map (<name>_n.png) for each.

Normal map convention matches the city maps on main: flat = (127,127,254), R = +x right, G = +y up, alpha copied.
Height = rounded body volume from the silhouette (distance to the edge) + a little luminance detail,
so the light wraps around the limbs and the suit folds catch it.
Usage: python3 tools/art/zero/normals.py <frames root with run/<dir>/ and dash/<dir>/>
"""
import sys, os, glob
import numpy as np, cv2
from PIL import Image
SRC = sys.argv[1]
DST = os.path.join(os.path.dirname(__file__), '../../../src/assets/zero')
DIR = {'front': 's', 'front_diagonal': 'se', 'side': 'e', 'back_diagonal': 'ne', 'back': 'n'}

def fix_green(a):
    """Chroma spill left inside the body: green pixels become the median of their non-green neighbours."""
    hsv = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2HSV)
    g = (a[..., 3] > 0) & (hsv[..., 0] >= 35) & (hsv[..., 0] <= 80) & (hsv[..., 1] > 70)
    out = a.copy()
    for y, x in zip(*np.nonzero(g)):
        nb = [a[j, i, :3] for j in range(max(0, y-2), min(a.shape[0], y+3)) for i in range(max(0, x-2), min(a.shape[1], x+3))
              if a[j, i, 3] > 0 and not g[j, i]]
        if nb: out[y, x, :3] = np.median(np.array(nb), 0)
    return out, int(g.sum())

def normal(a, k=3.2, detail=0.35):
    m = (a[..., 3] > 0).astype(np.uint8)
    d = cv2.distanceTransform(np.pad(m, 1), cv2.DIST_L2, 3)[1:-1, 1:-1]
    vol = np.sqrt(np.minimum(d, 4.0) / 4.0)                 # rounded: steep at the edge, flat inside
    lum = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    h = cv2.GaussianBlur(vol, (3, 3), 0.7) + detail * cv2.GaussianBlur(lum, (3, 3), 0.6)
    h[m == 0] = 0
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) / 8
    nx, ny, nz = -gx * k, gy * k, np.ones_like(h)            # G up: a top edge (height rising downward) points up
    l = np.sqrt(nx**2 + ny**2 + nz**2)
    n = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    o = np.zeros_like(a); o[..., :3] = np.clip(n * 255, 0, 255).astype(np.uint8); o[..., 3] = a[..., 3]
    o[m == 0, :3] = (127, 127, 254)
    return o

os.makedirs(DST, exist_ok=True)
spill = 0
for f in sorted(glob.glob(os.path.join(SRC, '*', '*', '*.png'))):
    kind, d = f.split(os.sep)[-3:-1]
    n = int(os.path.basename(f)[-6:-4])
    a = np.array(Image.open(f).convert('RGBA'))
    a, s = fix_green(a); spill += s
    name = f'zero_{kind}_{DIR[d]}_{n:02d}'
    Image.fromarray(a).save(os.path.join(DST, name + '.png'))
    Image.fromarray(normal(a)).save(os.path.join(DST, name + '_n.png'))
print('frames', len(glob.glob(os.path.join(DST, '*_n.png'))), 'green spill pixels fixed', spill)
