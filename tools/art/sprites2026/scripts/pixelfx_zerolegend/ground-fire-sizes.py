"""큰 장판용 ground-fire 변형을 만든다 (장판 반지름 rx만 키우고 불길 높이·굵기는 그대로).
pixelfx 저장소 루트에서 실행: python3 <이 파일> f32:32:9 f44:44:9 f60:60:9 f80:80:9 f104:104:9 p56:56:12
그다음 각각: node tools/render.mjs zerolegend/gf-<이름> --sheet --bg none --fps 15 --opts '{"rx":<rx>,"height":<h>}'
플라즈마는 palette ["#3a0f45","#5e1470","#8a1fa0","#b52cc8","#e040f0","#ff6bff","#ff9cff","#ffd0ff","#ffffff"],
char ["#140a18","#22102a","#33163d"] 를 함께 넘긴다 (기존 fx_groundfire_plasma와 거의 같은 색).
뽑은 시트는 30장 합친 테두리로 잘라 6열로 다시 묶는다 (src/assets/fx_groundfire_<불|plasma>_r<rx>.png).
"""
import sys, math
src = open('src/fx/zerolegend/ground-fire.js').read()
# 큰 장판용: 캔버스를 반지름에 맞추고, 위로 번지는 빛(glow)은 반지름 60까지만 (엔진 조명 빛이 따로 있음)
src = src.replace('p.glow(0, -HC * 0.5, RX * 1.6, GLOW, 0.12 * fl);', 'p.glow(0, -HC * 0.5, Math.min(RX * 1.6, 60), GLOW, 0.12 * fl);')
for spec in sys.argv[1:]:
    name, rx, hc = spec.split(':'); rx = int(rx); hc = int(hc)
    W = int(math.ceil(max(144, 2.7 * rx + 40) / 2) * 2)
    bottom = int(0.75 * rx + 12)
    H = int(max(80, bottom + 0.55 * rx * 1.3 + hc * 1.4 + 34))
    s = src.replace('size: [144, 80],', f'size: [{W}, {H}],').replace('origin: [72, 52],', f'origin: [{W//2}, {H - bottom}],')
    s = s.replace('name: "Ground fire"', f'name: "Ground fire {name}"')
    open(f'src/fx/zerolegend/gf-{name}.js', 'w').write(s)
    print(name, W, H, W//2, H-bottom)
