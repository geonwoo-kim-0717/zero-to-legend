import colorsys, sys
from PIL import Image
# 보라 옷(색상 255~290도, 채도 0.35 이상, 밝기 0.22 이상)을 검정 가죽으로. 외곽선(아주 어두운 색)은 그대로
VARIANTS = {
  'A': dict(tint=(1.00, 1.00, 1.06), lo=0.06, span=0.42, spec=0.10),   # 차가운 검정
  'B': dict(tint=(1.06, 1.00, 0.94), lo=0.06, span=0.40, spec=0.08),   # 따뜻한 검정(갈색기)
  'C': dict(tint=(0.94, 1.00, 1.14), lo=0.07, span=0.46, spec=0.14),   # 푸른 광택 검정
}
def recolor(im, V):
  im = im.convert('RGBA'); px = im.load(); w, h = im.size
  for y in range(h):
    for x in range(w):
      r, g, b, a = px[x, y]
      if a == 0: continue
      hh, s, v = colorsys.rgb_to_hsv(r/255, g/255, b/255)
      if not (0.6 <= hh <= 0.82 and s >= 0.3 and v >= 0.12): continue
      t = max(0.0, min(1.0, (v - 0.14) / 0.56))
      val = V['lo'] + V['span'] * t * t + (V['spec'] if t > 0.8 else 0)
      px[x, y] = tuple(int(max(0, min(255, val * 255 * k))) for k in V['tint']) + (a,)
  return im
if __name__ == '__main__':
  src, dst, var = sys.argv[1:4]
  recolor(Image.open(src), VARIANTS[var]).save(dst)
