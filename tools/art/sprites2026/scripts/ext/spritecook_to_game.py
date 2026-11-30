"""Shrink several SpriteCook animations of one unit to game pixels with PixelOE, on ONE shared canvas and scale
(so body position and size match across walk / attack). usage: sc2game_set.py H ref out_dir name=prefix ..."""
import sys, glob, os, numpy as np, cv2
from PIL import Image
from pixeloe.legacy.pixelize import pixelize
H, ref, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; os.makedirs(out, exist_ok=True)
sets = [a.split('=') for a in sys.argv[4:]]
fr = {n: [np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(f'{p}_[0-9][0-9].png'))] for n, p in sets}
allm = [f[..., 3] > 128 for v in fr.values() for f in v]
y0 = min(np.nonzero(x)[0].min() for x in allm); y1 = max(np.nonzero(x)[0].max() for x in allm) + 1
x0 = min(np.nonzero(x)[1].min() for x in allm); x1 = max(np.nonzero(x)[1].max() for x in allm) + 1
s = (H - 2) / ref
for n, v in fr.items():
    for i, f in enumerate(v):
        c = f[y0:y1, x0:x1]; up = 4 * s
        c = cv2.resize(c, (round(c.shape[1] * up), round(c.shape[0] * up)), interpolation=cv2.INTER_AREA)
        al = c[..., 3] > 128; bgr = cv2.cvtColor(np.ascontiguousarray(c[..., :3]), cv2.COLOR_RGB2BGR); bgr[~al] = (40, 24, 26)
        r = pixelize(bgr, mode='contrast', target_size=((c.shape[0] / 4) * (c.shape[1] / 4)) ** 0.5, patch_size=4, thickness=1, no_upscale=True)
        a = cv2.resize(al.astype(np.float32), (r.shape[1], r.shape[0]), interpolation=cv2.INTER_AREA) > 0.45
        nl, lab, st, _ = cv2.connectedComponentsWithStats(a.astype(np.uint8), connectivity=8)
        if nl > 2: a = np.isin(lab, [k for k in range(1, nl) if st[k, 4] >= 3])
        hsv = cv2.cvtColor(r, cv2.COLOR_BGR2HSV).astype(float); hsv[..., 1] = np.clip(hsv[..., 1] * 1.25, 0, 255); hsv[..., 2] = np.clip((hsv[..., 2] - 40) * 1.15 + 50, 0, 255)
        rgb = cv2.cvtColor(cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR), cv2.COLOR_BGR2RGB)
        o = np.zeros((r.shape[0] + 2, r.shape[1] + 2, 4), np.uint8); o[1:-1, 1:-1, :3] = rgb; o[1:-1, 1:-1, 3] = a * 255
        mm = o[..., 3] > 0; ring = np.zeros_like(mm); ring[1:] |= mm[:-1]; ring[:-1] |= mm[1:]; ring[:, 1:] |= mm[:, :-1]; ring[:, :-1] |= mm[:, 1:]; ring &= ~mm; o[ring] = (7, 6, 15, 255)
        # feet on the bottom row: trim empty rows below the lowest opaque row of the whole set later
        Image.fromarray(o).save(f'{out}/{n}_{i:02d}.png')
print(o.shape[:2])
