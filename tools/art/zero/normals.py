"""Zero remodel: copy the 64px frames into src/assets/zero/ and write a normal map (<name>_n.png) for each.

Normal map convention matches the city maps on main: flat = (127,127,254), R = +x right, G = +y up, alpha copied.
Height = low rounded body volume + high-pass of the pixel shading weighted per material,
so suit folds, seams, gloves, boots, hair and skin each show their own surface.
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

def normal(a, k_vol=2.2, k_det=5.0):
    """Body volume plus surface detail.
    vol: rounded limbs from the distance to the silhouette edge (kept low so it does not wash the detail out).
    detail: high-pass of the pixel shading, so suit folds, seams, belt, glove knuckles, boot soles and hair strands
    each get their own slope. Strength per material: suit full, gloves/boots/belt a bit less, skin soft, goggles flat.
    The 1px dark outline is not treated as a groove: it takes the height of the body pixel next to it."""
    m = a[..., 3] > 0
    rgb = a[..., :3].astype(np.float32)
    hsv = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2HSV).astype(np.float32)
    lum = (0.3 * rgb[..., 0] + 0.55 * rgb[..., 1] + 0.15 * rgb[..., 2]) / 255
    edge = m & (lum < 0.09)                                   # outline colour (7,6,15)
    inner = m & ~edge
    # fill outline pixels from the nearest body pixel so they do not read as trenches
    if inner.any():
        idx = cv2.distanceTransformWithLabels((~inner).astype(np.uint8), cv2.DIST_L2, 3, labelType=cv2.DIST_LABEL_PIXEL)[1]
        ys, xs = np.nonzero(inner); lut = np.zeros((idx.max() + 1, 2), int); lut[idx[inner]] = np.stack([ys, xs], 1)
        src = lut[idx]; lum = np.where(edge, lum[src[..., 0], src[..., 1]], lum)
    d = cv2.distanceTransform(np.pad(m.astype(np.uint8), 1), cv2.DIST_L2, 3)[1:-1, 1:-1]
    vol = np.sqrt(np.minimum(d, 3.0) / 3.0)
    hp = lum - cv2.GaussianBlur(lum, (0, 0), 1.6)            # local shading = folds and seams
    h_, s_, v_ = hsv[..., 0], hsv[..., 1] / 255, hsv[..., 2] / 255
    skin = m & (h_ >= 5) & (h_ <= 22) & (s_ > 0.25) & (v_ > 0.45)
    goggle = m & (h_ >= 80) & (h_ <= 100) & (s_ > 0.4)
    dark = m & (v_ < 0.3) & ~edge                               # gloves, boots, belt, undersuit
    w = np.ones_like(lum); w[dark] = 0.8; w[skin] = 0.45; w[goggle] = 0.15
    h = k_vol * cv2.GaussianBlur(vol, (3, 3), 0.6) + k_det * hp * w
    h[~m] = 0
    gx = np.zeros_like(h); gy = np.zeros_like(h)
    gx[:, 1:-1] = (h[:, 2:] - h[:, :-2]) / 2; gy[1:-1] = (h[2:] - h[:-2]) / 2   # central differences: keeps 1px detail
    nx, ny, nz = -gx, gy, np.ones_like(h)
    l = np.sqrt(nx**2 + ny**2 + nz**2)
    n = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    o = np.zeros_like(a); o[..., :3] = np.clip(n * 255, 0, 255).astype(np.uint8); o[..., 3] = a[..., 3]
    o[~m, :3] = (127, 127, 254)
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
