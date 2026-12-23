"""부품 이름(마스크)과 면마다 정해진 원본 자리의 색. 원본에서 찍은 점으로 만든 판(panels.UV)만 그림을 입고, 나머지는 단색이다"""
import numpy as np,cv2; from PIL import Image; from scipy import ndimage as nd; import refs as f, mech as m
JP=np.array([t or j for (j,*_),t in zip(m.R.parts,m.R.tags)])
_I=None
def _imgs():
    global _I
    if _I is None:
        _I={}
        for v in f.VW:   # 자잘한 붓 자국은 면으로 정리하고, 배경 분홍이 비친 곳은 가까운 안쪽 색으로 바꾼다
            im=cv2.bilateralFilter(np.array(Image.open(f.src(v)).convert('RGB')),5,22,2).astype(np.float32); pk=(im[...,0]-im[...,1]>16)&(im[...,2]-im[...,1]>16); pk=cv2.dilate(pk.astype(np.uint8),np.ones((5,5)))>0; ix=nd.distance_transform_edt(pk,return_distances=False,return_indices=True); _I[v]=im[ix[0],ix[1]]
    return _I
def samp(im,x,y):
    """긴 점 목록 → 한 줄 4096개씩 접어서 cv2.remap"""
    n=len(x); h=-(-n//4096); X=np.zeros(h*4096,np.float32); Y=X.copy(); X[:n]=x; Y[:n]=y
    return cv2.remap(im,X.reshape(h,4096),Y.reshape(h,4096),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).reshape(h*4096,3)[:n]
def panelcolor(l,part,tri,col):
    """점으로 만든 판: 면마다 정해진 원본 자리의 색으로 바꾼다. 돌려줌: 바뀐 곳"""
    hit=np.zeros(len(l),bool); I=_imgs(); key=part.astype(np.int64)*4096+tri; u,inv=np.unique(key,return_inverse=True); X=np.zeros((len(l),2),np.float32); W=np.full(len(l),-1)
    names=list(I); order=np.argsort(inv,kind='stable'); cut=np.r_[0,np.cumsum(np.bincount(inv))]
    for i,kk in enumerate(u):
        uv=m.panels.UV.get(int(kk//4096)); a=uv[int(kk%4096)] if uv else None
        if a is None: continue
        s=order[cut[i]:cut[i+1]]; X[s]=l[s]@a[1].T+a[2]; W[s]=names.index(a[0]); hit[s]=True
    for i,n in enumerate(names):
        s=np.nonzero(W==i)[0]
        if len(s): col[s]=samp(I[n],X[s,0],X[s,1])
    return hit
