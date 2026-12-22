# 걸음 세 단계 GIF: 바닥 눈금이 실제 이동 속도로 흐른다 -> 디딘 발이 눈금과 함께 가면 미끄럼이 없는 것
NF={'run':32,'jog':24,'walk':24}
import json,sys,math
from PIL import Image,ImageDraw
w=sys.argv[1]; R=json.load(open(f'/home/user/zero-to-legend/src/data/{w}_rig.json')); g=lambda n:Image.open(f'fin/{w}_{n}.png').convert('RGBA')
D8=['s','se','e','ne','n','nw','w','sw']; COL=['e','se','s','n','ne']; ROW=[('walk',None,50),('jog',None,100),('run',None,140),('run','smartPistolR',140),('run','mantisBladeR',140)]
CW,CH=112,116; FPS=25; N=50; fr=[]
for t in range(N):
    W=Image.new('RGBA',(CW*len(COL),CH*len(ROW)),(50,50,66,255)); dr=ImageDraw.Draw(W)
    for y,(m,atk,v) in enumerate(ROW):
        dist=v*t/FPS; ph=(dist/R['stride'][m])%1; nf=NF[m]; f=round(ph*nf)%nf
        for x,d in enumerate(COL):
            cell=Image.new('RGBA',(CW,CH),(50,50,66,255)); c=ImageDraw.Draw(cell); a=math.radians(D8.index(d)*45); mx,my=math.sin(a)*dist*2,math.cos(a)*dist*2; G=28
            for i in range(-1,6):
                for j in range(-1,6): X=(i*G-mx)%(G*5)-G/2; Y=(j*G-my)%(G*5)-G/2; c.rectangle((X,Y,X+2,Y+1),fill=(104,104,134,255))
            o=R['f'][f'lo_{m}_{d}'][f]; cell.alpha_composite(g(f'lo_{m}_{d}_{f:02d}').crop((0,4,112,120)))
            if atk: n=len(R['f'][f'up_{atk}_s']); k=(t*.7)%14; i=int(k) if k<n else (0 if 'Pistol' in atk else n-1); u=g(f'up_{atk}_{d}_{i:02d}')
            else: u=g(f'up_{m}_{d}_{f*12//nf:02d}')
            s=Image.new('RGBA',(112,120)); s.paste(u,(round(o[2]),round(o[3]))); cell.alpha_composite(s.crop((0,4,112,120))); W.paste(cell,(x*CW,y*CH))
    fr.append(W.resize((W.width*2,W.height*2),0).convert('RGB').quantize(128,dither=0))
fr[0].save(f'{w}_gait.gif',save_all=True,append_images=fr[1:],duration=1000//FPS,loop=0)
