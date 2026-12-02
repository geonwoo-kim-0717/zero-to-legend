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
# idle: the sheet cells (start pose of the clips)
sheet = np.array(Image.open('sheet_clean.png').convert('RGB')); bg = np.all(sheet == (255, 0, 255), -1); H, W = bg.shape
CELL = {'nw': (0, 0), 'n': (0, 1), 'ne': (0, 2), 'e': (1, 0), 'w': (1, 2), 'sw': (2, 0), 's': (2, 1), 'se': (2, 2)}
idle = {}
for d, (r, c) in CELL.items():
    y0, y1, x0, x1 = r * H // 3, (r + 1) * H // 3, c * W // 3, (c + 1) * W // 3
    m = cv2.morphologyEx((~bg[y0:y1, x0:x1]).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    rgba = np.dstack([sheet[y0:y1, x0:x1], m * 255]).astype(np.uint8); idle[d] = rgba
si = (TARGET - 2) / np.median([bh(a) for a in idle.values()])
# walk / run: sprite-gen aligned cycles; one scale for both, from the walk heights relative to the idle pose
cyc = {st: {d: [np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(f'loop_{st}_{d}/cycle/frame-*.png'))] for d in D} for st in ['walk', 'run']}
wh = np.median([bh(f) for d in D for f in cyc['walk'][d]])
sv = (TARGET - 2) * 0.97 / wh
for d in D:
    o = px([np.array(Image.open(f'cells_walk/{d}/frame-0001.png').convert('RGBA'))], sv)[0];  # idle = the clip's start pose (same tone and scale as walk/run)
    os.makedirs('out', exist_ok=True); Image.fromarray(o).save(f'out/idle_{d}_00.png')
    for st in ['walk', 'run']:
        L = len(cyc[st][d]); fr = [cyc[st][d][round(k * L / 12) % L] for k in range(12)]
        for k, o in enumerate(px(fr, sv)): Image.fromarray(o).save(f'out/{st}_{d}_{k:02d}.png')
    print(d, 'idle', o.shape if False else '', 'walk', len(cyc['walk'][d]), 'run', len(cyc['run'][d]))
print('scales idle', round(si, 3), 'video', round(sv, 3))
