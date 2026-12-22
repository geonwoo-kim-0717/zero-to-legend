# 신발 비교: 원본(위)과 3D(아래)의 발 부분을 6배로. 인자: 3D 그림 폴더
import json,sys
from PIL import Image
src=sys.argv[1]; R='/home/user/zero-to-legend/src/'; FLIP={('zero','sw'):'se',('girl','se'):'sw',('girl','ne'):'nw',('girl','w'):'e'}
def orig(w,m,d,i):
    A=json.load(open(f'{R}data/{w}_anim.json')); A=A.get('anims',A); s=d if f'{m}_{d}' in A else FLIP[(w,d)]; a=A[f'{m}_{s}']; q=Image.open(f'{R}assets/{w}/{w}_{m}_{s}_{i:02d}.png').convert('RGBA'); ox=round(a['origin'][0]*q.width); oy=round(a['origin'][1]*q.height)
    if s!=d: q=q.transpose(0); ox=q.width-ox
    c=Image.new('RGBA',(112,120)); c.paste(q,(56-ox,104-oy)); return c
if __name__=='__main__':
    D=['s','se','e','ne','n','nw','w','sw']; W=Image.new('RGBA',(8*232,4*140+0),(150,150,165,255))
    for r,w in enumerate(('zero','girl')):
        for x,d in enumerate(D):
            for k,im in enumerate((orig(w,'idle',d,0),Image.open(f'{src}/{w}_lo_idle_{d}_00.png').convert('RGBA'))): W.alpha_composite(im.crop((37,84,75,107)).resize((228,138),0),(x*232,(r*2+k)*140))
    W.save('shoe.png')
