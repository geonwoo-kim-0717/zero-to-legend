import sys, os, glob, numpy as np, cv2
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
fs = sorted(glob.glob(f'{src}/frame-*.png')); A = [np.array(Image.open(f)) for f in fs]
U = np.zeros(A[0].shape[:2], bool)
for a in A: U |= a[..., 3] > 128
n, lab, st, _ = cv2.connectedComponentsWithStats(U.astype(np.uint8), 8)
U = np.isin(lab, [k for k in range(1, n) if st[k, 4] > 400])          # drop the Flow sparkle mark and specks
def bands(p, k=3):
    on = p > 0; runs = []; i = 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and on[j]: j += 1
            runs.append([i, j]); i = j
        else: i += 1
    while len(runs) > k:                                                   # merge the closest gap
        g = [runs[t + 1][0] - runs[t][1] for t in range(len(runs) - 1)]; t = int(np.argmin(g))
        runs[t] = [runs[t][0], runs[t + 1][1]]; del runs[t + 1]
    return runs
cols = bands(U.sum(0)); ys = np.nonzero(U.any(1))[0]; Y0, Y1 = ys.min(), ys.max() + 1
rows = [[Y0 + (Y1 - Y0) * k // 3, Y0 + (Y1 - Y0) * (k + 1) // 3] for k in range(3)]   # figures' motion touches between rows: split the sheet height in thirds; print('cols', cols, 'rows', rows)
NAME = {(0, 0): 'ne', (0, 1): 'n', (0, 2): 'nw', (1, 0): 'e', (1, 2): 'w', (2, 0): 'se', (2, 1): 's', (2, 2): 'sw'}  # this sheet: every cell faces the empty center
for (r, c), nm in NAME.items():
    (y0, y1), (x0, x1) = rows[r], cols[c]; pad = 8
    x0, x1 = max(0, x0 - pad), min(U.shape[1], x1 + pad)
    os.makedirs(f'{out}/{nm}', exist_ok=True)
    for i, a in enumerate(A):
        c_ = a[y0:y1, x0:x1].copy(); m = U[y0:y1, x0:x1]; c_[~m, 3] = 0
        Image.fromarray(c_).save(f'{out}/{nm}/frame-{i + 1:04d}.png')
print('ok')
