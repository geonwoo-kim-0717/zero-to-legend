# 얼굴 디스플레이 안의 원래 LED(밝은 점)를 디스플레이 검정으로 칠한다. 눈 자리 주변 창 안에서,
# 어두운 픽셀로 둘러싸인(닫힘 연산으로 메워지는) 밝은 픽셀만 지운다. --dry면 저장하지 않고 비교 그림만
import json,sys,numpy as np
from PIL import Image
from scipy import ndimage
A=json.load(open('src/data/midboss3_anim.json'))
dry='--dry' in sys.argv
before=[];after=[];n_all=0
for m in ['walk','summon','dash','overhead','flash']:
    for i,(fx,fy) in enumerate(A[m]['face']):
        f=f'src/assets/midboss3_{m}_{i:02d}.png'
        im=np.array(Image.open(f).convert('RGBA'))
        x0,x1,y0,y1=max(0,fx-4),min(im.shape[1],fx+4),max(0,fy-5),min(im.shape[0],fy+6)
        w=im[y0:y1,x0:x1].astype(int)
        lum=w[:,:,:3].mean(2); op=w[:,:,3]>0
        dark=op&(lum<70)
        closed=ndimage.binary_closing(dark,structure=np.ones((3,3)),border_value=0)
        filled=ndimage.binary_fill_holes(dark)
        led=op&(lum>=70)&(closed|filled)
        # 둘레(위아래 또는 좌우)가 어두운 것만
        n=int(led.sum()); n_all+=n
        out=im.copy()
        if n:
            dc=w[dark][:,:3]; col=np.median(dc,0).astype(np.uint8) if len(dc) else np.array([12,12,16],np.uint8)
            ys,xs=np.where(led)
            for y,x in zip(ys,xs): out[y0+y,x0+x,:3]=col
        crop=lambda a: Image.fromarray(a[max(0,fy-10):fy+10,max(0,fx-12):fx+8]).convert('RGBA')
        before.append(crop(im));after.append(crop(out))
        print(m,i,'erased',n)
        if not dry and n: Image.fromarray(out).save(f)
S=6;W=20*S;H=20*S
o=Image.new('RGB',(len(before)//2*W+W, 4*H),(90,90,120))
half=(len(before)+1)//2
for k,(b,a) in enumerate(zip(before,after)):
    col=k%half; row=(k//half)*2
    for r,img in ((row,b),(row+1,a)):
        bg=Image.new('RGBA',img.size,(90,90,120,255));bg.alpha_composite(img)
        o.paste(bg.resize((img.size[0]*S,img.size[1]*S),Image.NEAREST),(col*W,r*H))
o.save('/tmp/claude-0/s/542400215621/scratchpad/face_erase.png');print('total',n_all)
