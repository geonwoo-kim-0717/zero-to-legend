"""렌더(4배) -> PixelOE 축소 -> 원본 머리 합성 -> 외곽선. usage: comp2.py <renderdir> <outdir>"""
import sys,glob
from heads import *
import cv2
from pixeloe.legacy.pixelize import pixelize
R,O=sys.argv[1:3]; os.makedirs(O,exist_ok=True)
box=lambda a:a.reshape(H,4,W,4,-1).mean((1,3)); HD={}; meta={}
for f in glob.glob(f'{R}/meta_*.json'): meta.update(json.load(open(f)))
def oe(a):
    al=a[...,3]>127; ix=nd.distance_transform_edt(~al,return_indices=True)[1]; bgr=np.ascontiguousarray(a[...,:3][ix[0],ix[1]][...,::-1])
    r=pixelize(bgr,mode='contrast',target_size=(H*W)**.5,patch_size=4,thickness=0,no_upscale=True)
    if r.shape[:2]!=(H,W): r=cv2.resize(r,(W,H),interpolation=cv2.INTER_NEAREST)
    m=box(al[...,None].astype(float))[...,0]>.45
    l,n=nd.label(m,np.ones((3,3)))
    if n>1: s=nd.sum(m,l,range(1,n+1)); m=np.isin(l,[k+1 for k in range(n) if s[k]>=4])
    o=np.zeros((H,W,4),np.uint8); o[...,:3]=r[...,::-1]; o[...,3]=255; o[~m]=0; return o,m
for n,mt in sorted(meta.items()):
    w,lay,mo,d,i=n.split('_'); a=np.array(Image.open(f'{R}/{n}_c.png').convert('RGBA')); o,al=oe(a)
    np_=f'{R}/{n}_n.png'; no=np.zeros((H,W,4),np.uint8)
    if os.path.exists(np_): no[...,:3]=box(np.array(Image.open(np_).convert('RGBA')).astype(float))[...,:3]; no[...,3]=255; no[~al]=0
    if lay=='up':
        fr=np.array(Image.open(f'{R}/{n}_f.png').convert('RGBA')).astype(float); fr=box(fr[...,:1]*(fr[...,3:]/255))[...,0]>110
        if (w,d) not in HD: HD[w,d]=head(w,d)
        him,hnm,ox,oy=HD[w,d]
        if w=='girl' and mo in ('run','jog','walk'):
            hk='walk' if mo=='walk' else 'run'   # 중간 달리기도 달리기 원본의 머리(흔들리는 꼬리)를 쓴다
            if hk not in HD: HD[hk]=runheads(w,hk)
            him,hnm,ox,oy,_=HD[hk][d][int(i)]
        dx,dy=(0,0) if mo=='idle' else mt[:2]; x0=FX-ox+round(dx); y0=FY-oy+round(dy); h,ww=him.shape[:2]
        lay_=np.zeros_like(o); ln=np.zeros_like(o); lay_[y0:y0+h,x0:x0+ww]=him; ln[y0:y0+h,x0:x0+ww]=hnm
        hm=(lay_[...,3]>0)&~(fr&al); o[hm]=lay_[hm]; no[hm]=ln[hm]
    k=o[...,3]>0; ring=np.zeros_like(k); ring[1:]|=k[:-1]; ring[:-1]|=k[1:]; ring[:,1:]|=k[:,:-1]; ring[:,:-1]|=k[:,1:]; ring&=~k
    if lay=='up':   # 상의 밑단은 하체와 이어지므로 외곽선을 두르지 않는다
        ys,xs=np.mgrid[:H,:W]; up=np.zeros_like(k); up[1:]=k[:-1]; ring&=~(up&(abs(xs-FX-mt[0]*.3)<9)&(ys>FY-48)&(ys<FY-30))
    o[ring]=(7,6,15,255); no[ring]=(128,128,255,255)
    Image.fromarray(o).save(f'{O}/{n}.png')
    if os.path.exists(np_): Image.fromarray(no).save(f'{O}/{n}_n.png')
