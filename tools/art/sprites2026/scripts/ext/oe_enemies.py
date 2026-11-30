"""Enemies a little larger (+2 px up to 22 px, +3 px above) with PixelOE colours, motion kept.

Per unit: every finished frame (base, _w2, _aim) is rescaled with rescale.py (mode colour, no mixed pixel sizes).
The source picture is pixelated with PixelOE into the rescaled base's body box (same silhouette). Then each frame
pixel that came from the base -- unchanged, or moved by the rig (found by 3x3 patch match within 3 px) -- takes the
PixelOE colour from the matching spot; pixels the rig drew by hand (muzzle flashes, slash arcs) keep their colour.
usage (PixelOE venv python): oe_enemies.py out_dir [unit ...]"""
import sys, os, numpy as np, cv2
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
from rescale import rescale
from process import remove_bg
from pixeloe.legacy.pixelize import pixelize
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..', '..'))
A = os.path.join(ROOT, 'src', 'assets'); S = os.path.join(HERE, '..', '..', 'sources')
OUTL = np.array([7, 6, 15])
SRC = {'drone': 'drone_v2', 'guard_baton': 'zone3/guard_baton', 'guard_charger': 'zone3/guard_charger',
       'guard_rifle': 'zone3/guard_rifle', 'guard_shotgun': 'zone3/guard_shotgun'}
UNITS = ['thug', 'gunner', 'psycho', 'corrupt_cop', 'sec_bot', 'drone', 'kamikaze', 'rat_bot', 'glitch_ghost',
         'sniper_turret', 'guard_baton', 'guard_charger', 'guard_rifle', 'guard_shotgun',
         'c_dampener', 'c_firewall', 'c_insulator', 'c_mirror', 'c_prism', 'c_thorn']

def source(u):
    p = os.path.join(S, SRC.get(u, ('counters/' + u) if u.startswith('c_') else u) + '.png')
    rgb = np.asarray(Image.open(p).convert('RGB'), np.float32)
    if u == 'kamikaze':   # dark body on a dark vignette: key a fixed colour, keep the big parts
        m = (np.linalg.norm(rgb - [19, 24, 48], axis=2) > 28).astype(np.uint8); m[:6] = m[-6:] = 0; m[:, :6] = m[:, -6:] = 0
        n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
        fg = cv2.morphologyEx(np.isin(lab, [k for k in range(1, n) if st[k, 4] > 150]).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    else:
        fg, _ = remove_bg(rgb, 20)
    ys, xs = np.nonzero(fg)
    return rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1].astype(np.uint8), fg[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

def oe_fill(u, B):
    body = (B[..., 3] > 0) & ~np.all(B[..., :3] == OUTL, -1)
    ys, xs = np.nonzero(body); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    bw, bh = x1 - x0, y1 - y0
    c, al = source(u)
    c = cv2.resize(c, (bw * 4, bh * 4), interpolation=cv2.INTER_AREA)
    al = cv2.resize(al.astype(np.float32), (bw * 4, bh * 4)) > 0.5
    bgr = cv2.cvtColor(c, cv2.COLOR_RGB2BGR); bgr[~al] = (40, 24, 26)
    r = pixelize(bgr, mode='contrast', target_size=(bw * bh) ** 0.5, patch_size=4, thickness=1, no_upscale=True)
    r = cv2.resize(r, (bw, bh), interpolation=cv2.INTER_NEAREST)
    a = cv2.resize(al.astype(np.float32), (bw, bh), interpolation=cv2.INTER_AREA) > 0.45
    hsv = cv2.cvtColor(r, cv2.COLOR_BGR2HSV).astype(float)
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.25, 0, 255); hsv[..., 2] = np.clip((hsv[..., 2] - 40) * 1.15 + 50, 0, 255)
    rgb = cv2.cvtColor(cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR), cv2.COLOR_BGR2RGB)
    O = np.zeros(B.shape[:2] + (3,), np.uint8); have = np.zeros(B.shape[:2], bool)
    O[y0:y1, x0:x1] = rgb; have[y0:y1, x0:x1] = a
    miss = body & ~have     # base pixels the source does not cover (rig-drawn legs): nearest source colour
    if miss.any():
        _, lab = cv2.distanceTransformWithLabels((~have).astype(np.uint8), cv2.DIST_L2, 3, labelType=cv2.DIST_LABEL_PIXEL)
        hy, hx = np.nonzero(have); lut = np.zeros((lab.max() + 1, 2), int); lut[lab[have]] = np.stack([hy, hx], 1)
        my, mx = np.nonzero(miss); src = lut[lab[my, mx]]; O[my, mx] = O[src[:, 0], src[:, 1]]
    if u.startswith('guard_') or u.startswith('c_'):
        # these were hue-mapped to the game palette (dark armour, red thorn...): keep the current colour of every
        # pixel and add only the PixelOE shading detail (value minus its local mean)
        hb = cv2.cvtColor(np.ascontiguousarray(B[..., :3]), cv2.COLOR_RGB2HSV).astype(float)
        vo = cv2.cvtColor(O, cv2.COLOR_RGB2HSV)[..., 2].astype(float)
        det = vo - cv2.GaussianBlur(vo, (0, 0), 1.2)
        hb[..., 2] = np.clip(hb[..., 2] + 0.9 * det, 0, 255)
        T = cv2.cvtColor(hb.astype(np.uint8), cv2.COLOR_HSV2RGB); O = np.where(body[..., None], T, O)
    return O, body

def offset(F, B):
    best, bo = -1, (0, 0)
    for dy in range(0, F.shape[0] - B.shape[0] + 1):
        for dx in range(0, F.shape[1] - B.shape[1] + 1):
            sub = F[dy:dy + B.shape[0], dx:dx + B.shape[1]]
            s = int(np.all(sub == B, -1)[B[..., 3] > 0].sum())
            if s > best: best, bo = s, (dy, dx)
    return bo

def transfer(F, B, O, body, R=3):
    oy, ox = offset(F, B); out = F.copy(); H, W = B.shape[:2]
    Fp = np.pad(F[..., :3].astype(int), ((1, 1), (1, 1), (0, 0))); Bp = np.pad(B[..., :3].astype(int), ((1, 1), (1, 1), (0, 0)))
    kept = 0
    for y, x in zip(*np.nonzero(F[..., 3] > 0)):
        if np.all(F[y, x, :3] == OUTL): continue
        by, bx = y - oy, x - ox
        if 0 <= by < H and 0 <= bx < W and body[by, bx] and np.all(F[y, x] == B[by, bx]):
            out[y, x, :3] = O[by, bx]; continue
        best, bm = None, None
        for j in range(max(0, by - R), min(H, by + R + 1)):
            for i in range(max(0, bx - R), min(W, bx + R + 1)):
                if not body[j, i] or not np.all(B[j, i, :3] == F[y, x, :3]): continue
                d = np.abs(Fp[y:y + 3, x:x + 3] - Bp[j:j + 3, i:i + 3]).sum() + 3 * (abs(j - by) + abs(i - bx))
                if best is None or d < best: best, bm = d, (j, i)
        if bm: out[y, x, :3] = O[bm]
        else: kept += 1
    return out, kept

if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for u in sys.argv[2:] or UNITS:
        base = np.asarray(Image.open(f'{A}/{u}.png').convert('RGBA')); s = base.shape[0]
        f = (s + (2 if s <= 22 else 3)) / s
        B = rescale(base, f); O, body = oe_fill(u, B)
        rep = []
        for suf in ['', '_w2', '_aim']:
            p = f'{A}/{u}{suf}.png'
            if not os.path.exists(p): continue
            F = B if suf == '' else rescale(np.asarray(Image.open(p).convert('RGBA')), f)
            o, kept = transfer(F, B, O, body)
            Image.fromarray(o, 'RGBA').save(f'{out}/{u}{suf}.png'); rep.append(f'{suf or "base"} {o.shape[1]}x{o.shape[0]} kept {kept}')
        print(u, s, '->', B.shape[0], '|', ', '.join(rep))
