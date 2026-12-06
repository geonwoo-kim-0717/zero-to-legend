import sys, os, glob, numpy as np, cv2
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
A = [np.array(Image.open(f)) for f in sorted(glob.glob(f'{src}/frame-*.png'))]
U = np.zeros(A[0].shape[:2], bool)
for a in A: U |= a[..., 3] > 128
n, lab, st, _ = cv2.connectedComponentsWithStats(U.astype(np.uint8), 8)
U = np.isin(lab, [k for k in range(1, n) if st[k, 4] > 400])
ys, xs = np.nonzero(U); y0, y1, x0, x1 = max(0, ys.min() - 8), ys.max() + 9, max(0, xs.min() - 8), xs.max() + 9
for i, a in enumerate(A):
    c = a[y0:y1, x0:x1].copy(); c[~U[y0:y1, x0:x1], 3] = 0
    Image.fromarray(c).save(f'{out}/frame-{i + 1:04d}.png')
print(out, c.shape)
