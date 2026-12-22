import json,os,numpy as np
from PIL import Image
from scipy import ndimage as nd
A='/home/user/zero-to-legend/src/assets/'; W,H,FX,FY=112,120,56,104
FLIP={('zero','sw'):'se',('girl','se'):'sw',('girl','ne'):'nw'}
CUT={'zero':dict(s=19,se=21,e=20,ne=19,n=18,nw=19,w=20),'girl':dict(s=21,sw=21,w=20,nw=18,n=19,e=20)}
AN={w:json.load(open(f'/home/user/zero-to-legend/src/data/{w}_anim.json'))['anims'] for w in CUT}
def head(w,d):
    src=FLIP.get((w,d),d); im=np.array(Image.open(f'{A}{w}/{w}_idle_{src}_00.png').convert('RGBA')); q=f'{A}{w}/{w}_idle_{src}_00_n.png'; nm=np.array(Image.open(q).convert('RGBA')) if os.path.exists(q) else np.dstack([np.full(im.shape[:2],v,np.uint8) for v in (128,128,255,255)])
    c=CUT[w][src]; r,g,b=[im[...,i].astype(int) for i in range(3)]; y=np.arange(im.shape[0])[:,None]*np.ones((1,im.shape[1]),int); op=im[...,3]>128; lum=(r+g+b)/3; dark=lum<34
    skin=(r>105)&(r>b+22)&(r>=g); hair=(lum>88)&(abs(r-g)<26)&(abs(g-b)<34) if w=='girl' else np.zeros_like(op)
    if w=='zero': cloth=((b>r+12)&(y>=18))
    else: cloth=(g>r+7)&(g>b)&(y>=16)
    m=op&(((y<c)&~cloth&~(dark&(y>=17)))|((y>=c)&(y<c+3)&skin)|((y>=c)&(y<28)&hair))
    from scipy import ndimage as nd
    l,n=nd.label(m,np.ones((3,3))); sz=nd.sum(m,l,range(1,n+1)); m=l==(1+int(np.argmax(sz)))
    m=nd.binary_fill_holes(m)&op
    m&=~(dark&~nd.binary_erosion(m,np.ones((3,3))))   # 원본 외곽선은 떼고 합친 뒤 다시 두른다
    o=AN[w][f'idle_{src}']['origin']; ox,oy=round(o[0]*im.shape[1]),round(o[1]*im.shape[0]); im=im*m[...,None]; nm=nm*m[...,None]
    if src!=d: im=im[:,::-1]; nm=nm[:,::-1].copy(); nm[...,0]=np.where(nm[...,3]>0,255-nm[...,0],0); ox=im.shape[1]-ox
    return im,nm,ox,oy

def runheads(w,st):
    """달리기·걷기 원본 프레임에서 머리를 떼어 낸다. 서 있는 머리를 겹쳐 가장 잘 맞는 자리를 기준점으로 삼는다"""
    R={}
    for d in ('s','sw','w','nw','n','e'):
        h,_,hx,hy=head(w,d); ys,xs=np.nonzero(h[...,3]>0); idle=np.array(Image.open(f'{A}{w}/{w}_idle_{d}_00.png').convert('RGBA'))
        # 꼬리를 뺀 얼굴·정수리만으로 맞춘다
        cx=np.median(xs[(ys<CUT[w][d])&(ys>6)]); sel=(ys<CUT[w][d])&(ys>3)&(abs(xs-cx)<7); py,px=ys[sel],xs[sel]; L=[]
        for i in range(12):
            q=f'{A}{w}/{w}_{st}_{d}_{i:02d}'; im=np.array(Image.open(q+'.png').convert('RGBA')); P=np.pad(im,((12,12),(16,16),(0,0))).astype(int); best=None
            for dy in range(0,24):
                for dx in range(0,P.shape[1]-px.max()):
                    c=P[py+dy,px+dx]; e=(abs(c[:,:3]-h[py,px,:3].astype(int)).sum(1)+(c[:,3]<128)*400).mean()
                    if best is None or e<best[0]: best=(e,dy,dx)
            e,dy,dx=best; Q=P[dy:,dx-8:] if dx>=8 else np.pad(P[dy:],((0,0),(8-dx,0),(0,0))); Q=Q[:32,:idle.shape[1]+16]
            r,g,b,a=[Q[...,j] for j in range(4)]; op=(a>128)&~((r-g>50)&(b-g>40)); lum=(r+g+b)/3; y=np.arange(Q.shape[0])[:,None]*np.ones((1,Q.shape[1]),int); c=CUT[w][d]
            skin=(r>105)&(r>b+22)&(r>=g); hair=(lum>88)&(abs(r-g)<26)&(abs(g-b)<34); cloth=(g>r+7)&(g>b)&(y>=16); dark=lum<34
            m=op&(((y<c)&~cloth&~(dark&(y>=17)))|((y>=c)&(y<c+3)&skin)|((y>=c)&(y<30)&hair)); l,n=nd.label(m,np.ones((3,3))); sz=nd.sum(m,l,range(1,n+1)); m=l==(1+int(np.argmax(sz))); m=nd.binary_fill_holes(m)&op
            m&=~(dark&~nd.binary_erosion(m,np.ones((3,3)))); o=(Q*m[...,None]).astype(np.uint8); nm=np.dstack([np.full(m.shape,v,np.uint8) for v in (128,128,255,255)])*m[...,None]
            L.append((o,nm,hx+8,hy,round(e,1)))
        R[d]=L
    R['se']=[(o[:,::-1],n_[:,::-1],o.shape[1]-x,y,e) for o,n_,x,y,e in R['sw']]; R['ne']=[(o[:,::-1],n_[:,::-1],o.shape[1]-x,y,e) for o,n_,x,y,e in R['nw']]
    return R
