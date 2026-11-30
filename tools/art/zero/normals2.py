"""제로 노멀맵 다시 만들기 (11/30 사용자 요청: 옷·피부·주름·옷의 겹·신발 구분은 또렷하게, 자글자글하지 않게).

재질을 원래 색(보라 옷 시절 그림)으로 먼저 나눈 뒤, 재질마다 따로 둥글린다.
  - 몸 전체 부피: 실루엣 가장자리에서 안쪽으로 둥글게 (낮게)
  - 재질별 부피: 옷·피부·머리·고글·장갑/신발/속옷을 각자 둥글려, 재질 경계(옷의 겹)에 골이 생긴다
  - 주름: 명암의 고주파를 한 번 부드럽게 푼 것만, 옷에 가장 세게, 피부는 약하게, 고글은 평평
  - 1px 검은 외곽선은 골로 치지 않고 옆 몸 픽셀 높이를 쓴다
형식은 도시 노멀맵과 같다: 평평 = (127,127,254), R = +x 오른쪽, G = +y 위, 알파 복사.

사용: python3 tools/art/zero/normals2.py <원본(보라) 그림 폴더> <출력 폴더>
  원본 폴더의 zero_*.png(_n 제외)마다 <출력>/<이름>_n.png 를 쓴다.
"""
import sys, os, glob
import numpy as np, cv2
from PIL import Image


def materials(a):
    m = a[..., 3] > 0
    rgb = a[..., :3].astype(np.float32)
    lum = (0.3 * rgb[..., 0] + 0.55 * rgb[..., 1] + 0.15 * rgb[..., 2]) / 255
    edge = m & (lum < 0.09)
    inner = m & ~edge
    hsv = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2HSV).astype(np.float32)
    # 외곽선 자리는 가장 가까운 몸 픽셀 값으로 채운다
    if inner.any() and edge.any():
        _, lab = cv2.distanceTransformWithLabels((~inner).astype(np.uint8), cv2.DIST_L2, 3, labelType=cv2.DIST_LABEL_PIXEL)
        ys, xs = np.nonzero(inner)
        lut = np.zeros((lab.max() + 1, 2), int)
        lut[lab[inner]] = np.stack([ys, xs], 1)
        src = lut[lab]
        lum = np.where(edge, lum[src[..., 0], src[..., 1]], lum)
        hsv = np.where(edge[..., None], hsv[src[..., 0], src[..., 1]], hsv)
    h, s, v = hsv[..., 0], hsv[..., 1] / 255, hsv[..., 2] / 255
    goggle = m & (h >= 78) & (h <= 102) & (s > 0.35)
    suit = m & (h >= 118) & (h <= 150) & (s > 0.28) & ~goggle
    skin = m & (h >= 4) & (h <= 22) & (s > 0.2) & (s < 0.75) & (v > 0.45) & ~goggle
    hair = m & (h >= 4) & (h <= 26) & (s > 0.3) & (v <= 0.45) & ~skin
    dark = m & ~(goggle | suit | skin | hair)          # 장갑·신발·속옷·벨트
    return m, lum, {'suit': suit, 'skin': skin, 'hair': hair, 'goggle': goggle, 'dark': dark}


def dome(mask, cap):
    d = cv2.distanceTransform(np.pad(mask.astype(np.uint8), 1), cv2.DIST_L2, 3)[1:-1, 1:-1]
    return np.sqrt(np.minimum(d, cap) / cap)


# 재질별: (기본 높이, 재질 부피 세기, 주름 세기)
MAT = {'suit': (0.0, 1.0, 1.6), 'dark': (0.0, 0.9, 0.9), 'skin': (0.15, 0.9, 0.35), 'hair': (0.3, 1.0, 0.8), 'goggle': (0.4, 0.5, 0.0)}


def normal(a, k_body=1.3, strength=1.6):
    m, lum, R = materials(a)
    hp = lum - cv2.GaussianBlur(lum, (0, 0), 1.6)
    hp = cv2.GaussianBlur(hp, (0, 0), 0.6)               # 1px 잡티는 풀고 주름 줄기만
    hgt = k_body * dome(m, 4.0)
    for k, mask in R.items():
        base, kv, kd = MAT[k]
        if not mask.any():
            continue
        hgt += mask * (base + kv * dome(mask, 2.5) + kd * hp * 4)
    hgt = cv2.GaussianBlur(hgt.astype(np.float32), (0, 0), 0.5)
    hgt[~m] = 0
    gx = np.zeros_like(hgt); gy = np.zeros_like(hgt)
    gx[:, 1:-1] = (hgt[:, 2:] - hgt[:, :-2]) / 2
    gy[1:-1] = (hgt[2:] - hgt[:-2]) / 2
    nx, ny, nz = -gx * strength, gy * strength, np.ones_like(hgt)
    l = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    n = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    o = np.zeros_like(a)
    o[..., :3] = np.clip(n * 255, 0, 255).astype(np.uint8)
    o[..., 3] = a[..., 3]
    o[~m, :3] = (127, 127, 254)
    return o, R


if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    os.makedirs(dst, exist_ok=True)
    n = 0
    for f in sorted(glob.glob(os.path.join(src, 'zero_*.png'))):
        if f.endswith('_n.png'):
            continue
        a = np.array(Image.open(f).convert('RGBA'))
        o, _ = normal(a)
        Image.fromarray(o).save(os.path.join(dst, os.path.basename(f)[:-4] + '_n.png'))
        n += 1
    print('normal maps', n)
