"""바실리 사격 그림(5~8장, 보통·빛 칠한 것·2페이즈)에서 기관총을 떼어 낸다.
<이름>_g.png = 총(팔꿈치 축으로 돌림), <이름>_b.png = 총 뒤 몸을 채운 그림. 저장소 루트에서 실행"""
from PIL import Image, ImageDraw
import numpy as np
POLY = [(27,38),(33,36),(47,35),(50,34),(52,34),(54,36),(81,36),(81,44),(55,44),(54,47),(52,50),(50,53),(31,53),(30,49),(27,47)]
for p in ('boss_gatling_', 'boss_gatling_lit_', 'boss_p2_gatling_', 'boss_p2_gatling_lit_'):
    for i in (5, 6, 7, 8):
        im = Image.open(f'src/assets/{p}{i:02d}.png').convert('RGBA')
        m = Image.new('L', im.size, 0); ImageDraw.Draw(m).polygon(POLY, fill=255)
        M = np.array(m) > 0; a = np.array(im); g = a.copy(); g[~M] = 0; b = a.copy()
        for x in range(a.shape[1]):
            ys = np.where(M[:, x])[0]
            if not len(ys): continue
            y0, y1 = ys[0], ys[-1]
            uo = a[max(0, y0 - 3), x, 3] > 0 and x < 66; do = a[min(92, y1 + 2), x, 3] > 0
            for y in ys:
                t = (y - y0 + 1) / (y1 - y0 + 2); k = (y * 7 + x * 3) % 4 / 4 * 0.3 - 0.1
                U = max(0, y0 - 3 - (y - y0) % 4); L = min(92, y1 + 2 + (y1 - y) % 4); src = None
                if uo and do: src = U if t < 0.45 + k else L
                elif do and t > 0.35: src = L
                elif uo and t < 0.8: src = U
                b[y, x] = a[src, x] if src is not None else 0
        # 뒤쪽 팔: 어깨에서 팔뚝까지 비스듬히 잇고 위쪽에 검은 테두리
        for x in range(63, 76):
            top = int(29 + (x - 62) * 0.75)
            for y in range(top, 46):
                if b[y, x, 3] == 0 or M[y, x]: b[y, x] = b[47 + (y - top) % 4, x]
            if b[top, x, 3] and x > 64: b[top, x] = (10, 10, 16, 255)
        Image.fromarray(b).save(f'src/assets/{p}{i:02d}_b.png'); Image.fromarray(g).save(f'src/assets/{p}{i:02d}_g.png')
