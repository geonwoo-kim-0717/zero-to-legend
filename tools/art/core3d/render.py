"""usage: render.py <out> <k> <n>  (n개로 나눈 k번째 몫) : 층·방향·장마다 도트 그림 + 노멀 + 드론/코일 조각 + 자리"""
import sys,os,json,numpy as np,cv2; from PIL import Image; from scipy import ndimage as nd
import raster as r, mech as m, motions as mo
from pixeloe.legacy.pixelize import pixelize
O,K,NN=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); only=sys.argv[4].split(',') if len(sys.argv)>4 else None   # 동작 이름 또는 'up_cut_02_03' 같은 장 이름
os.makedirs(O,exist_ok=True)
S,W,H=r.SS,r.W,r.H
box=lambda a:a.reshape(H,S,W,S,-1).mean((1,3))
def oe(c,al):
    ys,xs=np.nonzero(al); y0,x0=max(0,ys.min()//S*S-32),max(0,xs.min()//S*S-32); y1,x1=min(H*S,(ys.max()//S+1)*S+32),min(W*S,(xs.max()//S+1)*S+32)
    ix=nd.distance_transform_edt(~al[y0:y1,x0:x1],return_indices=True)[1]; b=c[y0:y1,x0:x1].astype(np.uint8)[ix[0],ix[1]][...,::-1]; h,w=(y1-y0)//S,(x1-x0)//S
    q=pixelize(np.ascontiguousarray(b),mode='contrast',target_size=(h*w)**.5,patch_size=S,thickness=0,no_upscale=True)
    if q.shape[:2]!=(h,w): q=cv2.resize(q,(w,h),interpolation=cv2.INTER_NEAREST)
    o=np.zeros((H,W,3),np.uint8); o[y0//S:y1//S,x0//S:x1//S]=q[...,::-1]; return o
def ring(k): g=np.zeros_like(k); g[1:]|=k[:-1]; g[:-1]|=k[1:]; g[:,1:]|=k[:,:-1]; g[:,:-1]|=k[:,1:]; return g&~k
import tex
_L=np.array([sorted(set(tex.JP)).index(p) for p in tex.JP])   # 부품 → 마스크 번호
def pic(g,roi=None):
    """마스크마다 따로 줄인 뒤 합친다: 이웃 부품의 색이 경계에서 섞이지 않는다"""
    M=g['ok'] if roi is None else roi; o=np.zeros((H,W,4),np.uint8)
    if not M.any(): return o
    ys,xs=np.nonzero(M); y0,x0=max(0,ys.min()//S*S-32),max(0,xs.min()//S*S-32); y1,x1=min(H*S,(ys.max()//S+1)*S+32),min(W*S,(xs.max()//S+1)*S+32); t=slice(y0,y1),slice(x0,x1)
    gg={k:v[t] for k,v in g.items() if k!='red'}; cc,_=r.shade(gg); c=np.zeros((H*S,W*S,3)); c[t]=cc; lab=np.where(g['ok'],_L[g['part']],-1); rd=np.zeros(lab.shape,bool); rd[t]=gg['red']; # 얼굴의 붉은 빛은 따로 줄인다
    ids=np.unique(lab[M]); ids=ids[ids>=0]
    a=box(g['ok'][...,None].astype(float))[...,0]>.45; l,n=nd.label(a,np.ones((3,3)))
    if n>1: s=nd.sum(a,l,range(1,n+1)); a=np.isin(l,[i+1 for i in range(n) if s[i]>=5])
    cov=np.stack([box((lab==i)[...,None].astype(float))[...,0] for i in ids]); zz=np.stack([box(np.where(lab==i,g['z'],0)[...,None])[...,0] for i in ids])/np.maximum(cov,1e-6)
    w=cov.argmax(0); q=np.zeros((H,W,3),np.uint8); dep=np.take_along_axis(zz,w[None],0)[0]
    for k,i in enumerate(ids):
        m1=lab==i; s=(w==k)&a
        if s.any(): q[s]=oe(c,m1)[s]
    # 마스크 경계: 뒤쪽 부품의 가장자리 한 줄을 어둡게 (빛나는 부품은 약하게)
    ln=np.zeros((H,W),bool)
    for dy,dx in ((0,1),(1,0),(0,-1),(-1,0)): w2=np.roll(w,(dy,dx),(0,1)); d2=np.roll(dep,(dy,dx),(0,1)); a2=np.roll(a,(dy,dx),(0,1)); ln|=a&a2&(w!=w2)&(d2-dep>.10)
    em=np.isin(ids[w],GLOW); q[ln]=np.where(em[ln][:,None],q[ln]*.6,q[ln]*.32).astype(np.uint8)
    o[a,:3]=q[a]; o[a,3]=255; rg=ring(a); o[rg]=(8,8,14,255); hot=ring(a&np.isin(ids[w],BLADE)); o[rg&hot]=(74,12,16,255); return o
BLADE=[i for i,n in enumerate(sorted(set(tex.JP))) if n in('clA','clB')]
GLOW=[i for i,n in enumerate(sorted(set(tex.JP))) if n in('ringL','ringR','rearL','rearR','visorx','lens','clA','clB')]+[999]
def scr(J,yaw,j,p):
    M,o=J[j]; c=r.CAM@(m.rz(yaw)@(M@np.array(p,float)+o)); return [round(c[0]*r.PX,1),round(c[1]*r.PX,1),round(c[2],2)]
DR=('drR','drL'); DP=np.array([j in DR for j,*_ in m.R.parts]); CM=np.isin(np.arange(len(m.MN)),[m.MN.index('coil'),m.MN.index('core')])
meta={}
jobs=[('up',k,d,i) for k in mo.UP for d in range(16) for i in range(len(mo.UP[k]))]+[('up','needle',d,i) for d in range(len(mo.AD)) for i in range(len(mo.AP))]+[('dr','fly',d,0) for d in range(16)]
jobs+=[('lg','th',d,i) for d in range(mo.NA) for i in range(len(mo.TH))]+[('lg','sn',d,i) for d in range(mo.NA) for i in range(len(mo.SN))]+[('lg','ft',d,0) for d in range(mo.NA)]+[('lg','pv',d,0) for d in range(mo.NP)]
for lay,k,d,i in jobs[K::NN]:
    n=f'{lay}_{k}_{d:02d}_{i:02d}'
    if only and k not in only and n not in only: continue
    if lay=='up':
        yaw=np.pi/2-(np.deg2rad(mo.AD[d]) if k=='needle' else d*np.pi/8); J=m.upper(mo.aimpose(mo.AP[i]) if k=='needle' else mo.UP[k][i]); A=r.scene(J,yaw,DR); B=r.scene(J,yaw); a,b=pic(A),pic(B,B['ok']&DP[B['part']])
        dm=box((B['ok']&DP[B['part']])[...,None].astype(float))[...,0]>.4; dm|=ring(dm)&(b[...,3]>0); dr=b*dm[...,None]
        cm=box((A['ok']&CM[A['mat']])[...,None].astype(float))[...,0]>.45; L=a[...,:3].max(-1); co=np.zeros_like(a); co[cm]=np.stack([L,L,L,255*np.ones_like(L)],-1)[cm]
        Image.fromarray(dr).save(f'{O}/{n}_d.png'); Image.fromarray(co).save(f'{O}/{n}_c.png'); g=A
        P={'coilR':scr(J,yaw,'torso',np.array([1.15,-1.66,3.27])),'coilL':scr(J,yaw,'torso',np.array([-1.15,-1.66,3.27])),'muzzle':scr(J,yaw,'foR',(0,4.55,-.13)),'breech':scr(J,yaw,'foR',(0,0,-.13)),'visor':scr(J,yaw,'head',(0,.6,.05)),'claw':scr(J,yaw,'foL',(.0,2.55,0)),'drR':scr(J,yaw,'drR',(0,0,0)),'drL':scr(J,yaw,'drL',(0,0,0))}
    elif lay=='lg':
        J=mo.thigh(d,i) if k=='th' else mo.shin(d,i) if k=='sn' else mo.foot(d) if k=='ft' else mo.pelvis(d); g=r.scene(J,0); a=pic(g); P={}
    else:
        yaw=np.pi/2-d*np.pi/8; J={'drR':(np.eye(3),np.array([0,0,4.]))}; g=r.scene(J,yaw); a=pic(g); q=r.CAM@np.array([0,0,4.]); P={'c':[q[0]*r.PX,q[1]*r.PX]}
    Image.fromarray(a).save(f'{O}/{n}.png'); meta[n]=P
json.dump(meta,open(f'{O}/meta_{K}.json','w'))
