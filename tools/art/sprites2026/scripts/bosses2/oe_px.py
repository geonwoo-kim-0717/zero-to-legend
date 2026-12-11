"""Game-pixel conversion for boss clips with PixelOE, the same recipe as ext/spritecook_to_game.py (cyberpsycho, enemy redo):
source -> 4x game size -> pixelize(contrast, patch 4, thickness 1) -> saturation x1.25 and lifted value -> drop blobs < 3 px
-> 1 px dark outline (7,6,15). Used by boss_vid.py and boss_vid_norm.py instead of a hand-made median/palette step."""
import numpy as np, cv2
from scipy import ndimage
from pixeloe.legacy.pixelize import pixelize

def oe(a, x0, y0, cs, W, Hc):
    """a: source RGBA uint8 (alpha 0/255). Output pixel (x,y) covers source [x0+x*cs, x0+(x+1)*cs) x [y0+y*cs, ...).
    Returns an Hc x W RGBA uint8 frame."""
    # background pixels still hold the magenta key colour: fill them with the nearest body colour so scaling
    # cannot blend pink into the edge, and pull the magenta spill out of body pixels within 3 px of the edge
    fg = a[..., 3] > 0; c = a[..., :3].astype(np.int32).copy()
    d, (iy, ix) = ndimage.distance_transform_edt(~fg, return_indices=True); c = c[iy, ix]
    near = fg & (ndimage.distance_transform_edt(fg) <= 3)
    ex = np.minimum(c[..., 0], c[..., 2]) - c[..., 1]; ex = np.where(near & (ex > 0), ex, 0)
    c[..., 0] -= ex; c[..., 2] -= ex; c = np.clip(c, 0, 255).astype(np.uint8)
    q = cs / 4   # source px per 4x pixel
    M = np.float32([[q, 0, x0], [0, q, y0]])
    rgb = cv2.warpAffine(c, M, (W * 4, Hc * 4), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    al = cv2.warpAffine(a[..., 3].astype(np.float32) / 255, M, (W * 4, Hc * 4), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                        borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR); bgr[al <= 0.5] = (40, 24, 26)
    r = pixelize(bgr, mode='contrast', target_size=(Hc * W) ** 0.5, patch_size=4, thickness=1, no_upscale=True)
    if r.shape[:2] != (Hc, W): r = cv2.resize(r, (W, Hc), interpolation=cv2.INTER_NEAREST)
    m = cv2.resize(al, (W, Hc), interpolation=cv2.INTER_AREA) > 0.45
    nl, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    if nl > 2: m = np.isin(lab, [k for k in range(1, nl) if st[k, 4] >= 3])
    hsv = cv2.cvtColor(r, cv2.COLOR_BGR2HSV).astype(float)
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.25, 0, 255); hsv[..., 2] = np.clip((hsv[..., 2] - 40) * 1.15 + 50, 0, 255)
    out = cv2.cvtColor(cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR), cv2.COLOR_BGR2RGB)
    o = np.zeros((Hc, W, 4), np.uint8); o[..., :3] = out; o[..., 3] = m * 255
    # magenta key colour bleeding into the edge
    R, G, B = [o[..., c].astype(int) for c in range(3)]; o[(o[..., 3] > 0) & (R - G > 40) & (B - G > 30) & (B > 70)] = 0
    al2 = o[..., 3] > 0; ring = np.zeros_like(al2)
    ring[1:] |= al2[:-1]; ring[:-1] |= al2[1:]; ring[:, 1:] |= al2[:, :-1]; ring[:, :-1] |= al2[:, 1:]
    o[ring & ~al2] = (7, 6, 15, 255); o[o[..., 3] == 0] = 0
    return o
