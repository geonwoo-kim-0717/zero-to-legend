# 원본과 3D판 비교: python3 prof2.py <합성 폴더> <출력 png>  (폭·어깨 높이는 게임 px)
import sys,numpy as np
from heads import *
fin,out=(sys.argv+["",""])[1:3]; D=['s','se','e','ne','n','nw','w','sw']
def orig(w,d,mo='idle',i=0):
    src=FLIP.get((w,d),d); im=Image.open(f'{A}{w}/{w}_{mo}_{src}_{i:02d}.png').convert('RGBA'); o=AN[w][f'{mo}_{src}']['origin']; ox=round(o[0]*im.width)
    if src!=d: im=im.transpose(0); ox=im.width-ox
    c=Image.new('RGBA',(112,120)); c.alpha_composite(im,(max(0,56-ox),max(0,104-round(o[1]*im.height)))); return c
def rig(w,d,mo='idle',i=0):
    c=Image.new('RGBA',(112,120))
    for l in ('lo','up'): c.alpha_composite(Image.open(f'{fin}/{w}_{l}_{mo}_{d}_{i:02d}.png').convert('RGBA'))
    return c
def prof(im):   # 줄마다 왼쪽·오른쪽 끝
    a=np.array(im)[...,3]>99; return {104-y:(np.where(a[y])[0].min()-56,np.where(a[y])[0].max()-55) for y in range(120) if a[y].any()}
if __name__=='__main__':
    S=5; W=Image.new('RGBA',(8*72*3,4*100*3),(96,96,116,255))
    for j,w in enumerate(('zero','girl')):
        for i,d in enumerate(D):
            o,r=orig(w,d),rig(w,d)
            for k,im in enumerate((o,r)): W.alpha_composite(im.crop((20,12,92,112)).resize((216,300),0),(i*216,(j*2+k)*300))
            po,pr=prof(o),prof(r); f=lambda p,a,b:np.mean([p[h][1]-p[h][0] for h in range(a,b) if h in p])
            ed=lambda p,s:next((h for h in range(66,30,-1) if h in p and (p[h][0]<=-9 if s<0 else p[h][1]>=9)),0)
            print(w,d.ljust(2),'폭 원본/3D | 어깨(50-56) %.1f/%.1f 팔(40-50) %.1f/%.1f 골반(30-38) %.1f/%.1f 종아리(8-20) %.1f/%.1f | 어깨끝 높이 L %d/%d R %d/%d'%(*[f(p,a,b) for a,b in ((50,57),(40,50),(30,39),(8,21)) for p in (po,pr)],ed(po,-1),ed(pr,-1),ed(po,1),ed(pr,1)))
    W.save(out)
