"""
안드로이드 얼굴 LED 표정 조각 만들기.
표정 원본(sources/android_face/android_face_<표정>.png, 1254px 머리 클로즈업)의 디스플레이 부분을 실제 모양대로 떼어,
게임 프레임마다 그 프레임의 디스플레이 모양(눈 자리에서 이어진 어두운 덩어리)에 맞춰 줄여 넣은 조각을 만든다.
네모로 칠하지 않고 원본 LED의 모양·색·번짐을 그대로 줄인다. 디스플레이 밖으로는 한 픽셀도 나가지 않는다.
출력: src/assets/midboss3_face_<표정>.png (프레임마다 한 칸, 칸 크기 같음), midboss3_anim.json facePatch
사용: python3 tools/art/sprites2026/scripts/bosses2/face_patch.py
"""
import json
import numpy as np
from PIL import Image
from scipy import ndimage

SRC = 'tools/art/sprites2026/sources/android_face/'
NAMES = ['normal', 'attack', 'hit', 'angry', 'warning', 'flash']
FILE = {'normal': 'base'}
MOTIONS = ['walk', 'summon', 'dash', 'overhead', 'flash']
ANIM = 'src/data/midboss3_anim.json'
# 조각 해상도: 몸 그림 1px을 RES×RES로 (사용자 결정 12/11: 디스플레이는 4배)
RES = 4

src = {n: np.array(Image.open(f"{SRC}android_face_{FILE.get(n, n)}.png").convert('RGB')).astype(float) for n in NAMES}
# 원본 디스플레이: 기본 그림의 가장 큰 어두운 덩어리(오른쪽, 목 관절 제외), 구멍 메움
lab, n = ndimage.label(src['normal'].mean(2) < 45)
best = max((i for i in range(1, n + 1) if np.where(lab == i)[1].mean() > 700), key=lambda i: (lab == i).sum())
disp = ndimage.binary_fill_holes(lab == best)
ys, xs = np.where(disp)
Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
M = disp[Y0:Y1, X0:X1]

A = json.load(open(ANIM))


def frame_disp(im, fx, fy):
    """프레임의 디스플레이: 눈 자리 가까이에서 이어진 어두운 픽셀 덩어리 (눈 자리 주변 창 안), 구멍 메움"""
    lum = im[:, :, :3].mean(2)
    dk = (im[:, :, 3] > 0) & (lum < 70)
    lb, _ = ndimage.label(dk)
    cand = [(abs(dx) + abs(dy), lb[fy + dy, fx + dx]) for dy in range(-2, 3) for dx in range(-2, 2)
            if 0 <= fy + dy < im.shape[0] and 0 <= fx + dx < im.shape[1] and lb[fy + dy, fx + dx]]
    reg = lb == min(cand)[1]
    win = np.zeros_like(reg)
    win[max(0, fy - 6):fy + 6, max(0, fx - 5):fx + 3] = True
    return ndimage.binary_fill_holes(reg & win)


cells = []  # (motion, idx, bx0, by0, mask)
for mot in MOTIONS:
    for i, (fx, fy) in enumerate(A[mot]['face']):
        im = np.array(Image.open(f'src/assets/midboss3_{mot}_{i:02d}.png').convert('RGBA')).astype(float)
        fd = frame_disp(im, fx, fy)
        ys, xs = np.where(fd)
        cells.append((mot, i, xs.min(), ys.min(), fd[ys.min():ys.max() + 1, xs.min():xs.max() + 1]))
CW = max(c[4].shape[1] for c in cells) * RES
CH = max(c[4].shape[0] for c in cells) * RES
COLS = 10
rows = (len(cells) + COLS - 1) // COLS
for name in NAMES:
    crop = src[name][Y0:Y1, X0:X1].copy()
    crop[~M] = 0 if name != 'flash' else 0
    sheet = np.zeros((rows * CH, COLS * CW, 4), np.uint8)
    for k, (mot, i, bx, by, fm) in enumerate(cells):
        fm = np.kron(fm, np.ones((RES, RES), bool))
        h, w = fm.shape
        # 원본 디스플레이를 이 프레임 디스플레이 크기로 줄임 (면적 평균: 모양·번짐 유지)
        g = np.array(Image.fromarray(crop.clip(0, 255).astype(np.uint8)).resize((w, h), Image.BOX)).astype(float)
        if name == 'flash':
            g[:] = 255  # 섬광: 디스플레이 전체가 하얗게 켜짐 (원본과 같음)
        cell = np.zeros((h, w, 4), np.uint8)
        cell[..., :3] = np.maximum(g, [10, 10, 14]).astype(np.uint8)
        cell[..., 3] = np.where(fm, 255, 0)
        r, c = divmod(k, COLS)
        sheet[r * CH:r * CH + h, c * CW:c * CW + w] = cell
    Image.fromarray(sheet).save(f'src/assets/midboss3_face_{name}.png')
order, at = {}, {}
for k, (mot, i, bx, by, fm) in enumerate(cells):
    order.setdefault(mot, k)
    at.setdefault(mot, []).append([int(bx), int(by)])
A['facePatch'] = {
    'note': '얼굴 LED 표정 조각(midboss3_face_<표정> 시트, 칸 w×h는 몸 그림 px의 res배, 10칸씩). 프레임 칸 번호 = first[동작] + 프레임. at: 그 프레임에서 조각 왼쪽 위 (몸 그림 px). face_patch.py가 만듦',
    'res': RES, 'w': int(CW), 'h': int(CH), 'cols': COLS, 'frames': len(cells), 'first': order, 'at': at,
}
s = json.dumps(A, ensure_ascii=False, indent=2)
import re
s = re.sub(r'\[\s+(\d+),\s+(\d+)\s+\]', r'[\1, \2]', s)
open(ANIM, 'w').write(s + '\n')
print('cell', CW, CH, 'frames', len(cells))
