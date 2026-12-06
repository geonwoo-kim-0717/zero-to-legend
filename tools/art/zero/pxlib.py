import os, glob, numpy as np, cv2
from PIL import Image
from pixeloe.legacy.pixelize import pixelize
D = ['n', 'ne', 'nw', 'e', 'w', 'se', 'sw', 's']
TARGET = 80
def px(frames, s):
    m = [f[..., 3] > 128 for f in frames]
    ys0 = min(np.nonzero(x)[0].min() for x in m); ys1 = max(np.nonzero(x)[0].max() for x in m) + 1
    xs0 = min(np.nonzero(x)[1].min() for x in m); xs1 = max(np.nonzero(x)[1].max() for x in m) + 1
    res = []
    for f in frames:
        c = f[max(0, ys0 - 2):ys1 + 2, max(0, xs0 - 2):xs1 + 2]; up = 4 * s
        c = cv2.resize(c, (round(c.shape[1] * up), round(c.shape[0] * up)), interpolation=cv2.INTER_CUBIC if up > 1 else cv2.INTER_AREA)
        al = c[..., 3] > 128; bgr = cv2.cvtColor(np.ascontiguousarray(c[..., :3]), cv2.COLOR_RGB2BGR); bgr[~al] = (30, 20, 26)
        r = pixelize(bgr, mode='contrast', target_size=((c.shape[0] / 4) * (c.shape[1] / 4)) ** 0.5, patch_size=4, thickness=1, no_upscale=True)
        a = cv2.resize(al.astype(np.float32), (r.shape[1], r.shape[0]), interpolation=cv2.INTER_AREA) > 0.45
        n, lab, st, _ = cv2.connectedComponentsWithStats(a.astype(np.uint8), connectivity=8)
        if n > 2: a = np.isin(lab, [k for k in range(1, n) if st[k, 4] >= 6])
        hsv = cv2.cvtColor(r, cv2.COLOR_BGR2HSV).astype(float); hsv[..., 1] = np.clip(hsv[..., 1] * 1.2, 0, 255); hsv[..., 2] = np.clip((hsv[..., 2] - 30) * 1.15 + 40, 0, 255)
        rgb = cv2.cvtColor(cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR), cv2.COLOR_BGR2RGB)
        o = np.zeros((r.shape[0] + 2, r.shape[1] + 2, 4), np.uint8); o[1:-1, 1:-1, :3] = rgb; o[1:-1, 1:-1, 3] = a * 255
        mm = o[..., 3] > 0; ring = np.zeros_like(mm); ring[1:] |= mm[:-1]; ring[:-1] |= mm[1:]; ring[:, 1:] |= mm[:, :-1]; ring[:, :-1] |= mm[:, 1:]; ring &= ~mm; o[ring] = (7, 6, 15, 255)
        res.append(o)
    return res
def bh(a): ys = np.nonzero(a[..., 3] > 128)[0]; return ys.max() - ys.min() + 1
