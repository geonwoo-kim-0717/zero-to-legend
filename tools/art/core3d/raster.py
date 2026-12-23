"""뼈대 자세 → 화면. 정점 변환, z버퍼, 방향·재질·빛남 층, 만화식 명암, 외곽선."""
import numpy as np, numba as nb, cv2
from mech import R,MAT,MN,V,rz
TOP=int(__import__('os').environ.get('TOP',0))   # 위로 더 넓힐 칸 (그림이 위쪽 끝에 닿는 장만)
SS=4; PX=20; W,H=304,240+TOP; CX,CY=152,176+TOP; PITCH=np.deg2rad(21)
COL=np.array([MAT[m][0] for m in MN],float); RUST=np.array([MAT[m][1] for m in MN]); EMI=np.array([MAT[m][2] for m in MN],float)
_c,_s=np.cos(PITCH),np.sin(PITCH)
# 화면 x=오른쪽, y=아래, 깊이=카메라 쪽 +. 카메라는 앞(+y)에서 내려다봄 → x 뒤집힘
CAM=np.array([[-1,0,0],[0,_s,-_c],[0,_c,_s]])
@nb.njit(cache=True)
def rast(P,L,F,pid,W,H):
    zb=np.full((H,W),-1e9); ib=np.full((H,W),-1,np.int32); lb=np.zeros((H,W,3),np.float32)
    for t in range(len(F)):
        a,b,c=P[F[t,0]],P[F[t,1]],P[F[t,2]]
        ar=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if ar>=-1e-9: continue
        x0=max(0,int(min(a[0],b[0],c[0]))); x1=min(W-1,int(max(a[0],b[0],c[0]))+1); y0=max(0,int(min(a[1],b[1],c[1]))); y1=min(H-1,int(max(a[1],b[1],c[1]))+1)
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                X=x+.5;Y=y+.5
                w0=((b[0]-X)*(c[1]-Y)-(b[1]-Y)*(c[0]-X))/ar; w1=((c[0]-X)*(a[1]-Y)-(c[1]-Y)*(a[0]-X))/ar; w2=1-w0-w1
                if w0<-1e-6 or w1<-1e-6 or w2<-1e-6: continue
                z=w0*a[2]+w1*b[2]+w2*c[2]
                if z>zb[y,x]:
                    zb[y,x]=z; ib[y,x]=t
                    for k in range(3): lb[y,x,k]=w0*L[F[t,0],k]+w1*L[F[t,1],k]+w2*L[F[t,2],k]
    return zb,ib,lb
_f=lambda v:v*v*(3-2*v)
def noise(p,s,seed):
    p=p*s+seed*17.3; i=np.floor(p).astype(np.int64); f=_f(p-i); o=0
    for dx in (0,1):
        for dy in (0,1):
            for dz in (0,1):
                h=(i[...,0]+dx)*374761393+(i[...,1]+dy)*668265263+(i[...,2]+dz)*2147483647; h=(h^(h>>13))*1274126177; h=((h^(h>>16))&0xffff)/65535.
                o=o+h*np.where(dx,f[...,0],1-f[...,0])*np.where(dy,f[...,1],1-f[...,1])*np.where(dz,f[...,2],1-f[...,2])
    return o
def scene(J,yaw,drop=()):
    """yaw도 돌린 자세 J를 그린다 → 층 묶음 (l: 관절 좌표, ln: 관절 좌표 방향)"""
    Rw=rz(yaw); P=[];L=[];F=[];pid=[];tid=[];mat=[];LN=[];n=0; S=PX*SS
    for k,(j,v,f,m,g) in enumerate(R.parts):
        if j not in J or j in drop: continue
        M,o=J[j]; w=(v@M.T+o)@Rw.T; c=w@CAM.T; P.append(np.stack([c[:,0]*S+CX*SS,c[:,1]*S+CY*SS,c[:,2]],1)); L.append(v); F.append(f+n); n+=len(v)
        fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-12; LN.append(fn)
        pid+=[k]*len(f); tid+=range(len(f)); mat+=[m]*len(f)
    P=np.concatenate(P);L=np.concatenate(L).astype(np.float64);F=np.concatenate(F).astype(np.int64); LN=np.concatenate(LN); pid=np.array(pid); tid=np.array(tid); mat=np.array(mat)
    z,i,l=rast(P,L,F,pid,W*SS,H*SS)
    q=P[F].copy(); q[...,:2]/=S; nn=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-12; fl=nn[:,2]<0; nn[fl]*=-1
    ok=i>=0; ii=np.where(ok,i,0); return dict(ok=ok,z=np.where(ok,z,-1e3),part=np.where(ok,pid[ii],-1),tri=np.where(ok,tid[ii],0),mat=np.where(ok,mat[ii],0),n=nn[ii]*ok[...,None],l=l,ln=LN[ii]*ok[...,None])
LIGHT=V(-.45,-.8,.55); LIGHT/=np.linalg.norm(LIGHT)
def shade(g):
    """원본 판 그림 + 약한 입체 명암"""
    import tex
    ok,n,z,mat,part=g['ok'],g['n'],g['z'],g['mat'],g['part']; c=np.zeros(ok.shape+(3,)); q=np.nonzero(ok); jp=tex.JP[part[q]]; nq=n[q]
    tl=nq@LIGHT; rp=np.select([tl<-.05,tl<.3,tl<.66,tl<.92],[.42,.68,.98,1.25],1.75)   # 그림 없는 면은 원본처럼 층진 금속 명암
    col=(COL[mat[q]]*np.where(EMI[mat[q]]>=1,1.,rp)[:,None]).astype(np.float32); hit=tex.panelcolor(g['l'][q],part[q],g['tri'][q],col); H=np.zeros(ok.shape,bool); H[q]=hit; g['hit']=H
    hot=(jp=='clA')|(jp=='clB'); red=jp=='visorx'; st=(EMI[mat[q]]==0)&~red&~hot
    col[st,2]=np.minimum(col[st,2],col[st,0]+8); col[st,1]=np.minimum(col[st,1],col[st,0]+6)   # 코일 빛이 묻은 푸른 기 제거
    col[red]=np.minimum(255,col[red]*np.array([1.3,1.15,1.1])+10); col[hot]*=1.0; col[EMI[mat[q]]==1]*=.93
    c[q]=col
    f=np.where(ok,z,-9).astype(np.float32); ao=np.zeros(z.shape,np.float32)
    for r in (8,18):
        for a in range(8):
            t=a*np.pi/4; dx,dy=int(round(np.cos(t)*r)),int(round(np.sin(t)*r)); d=np.roll(f,(dy,dx),(0,1))-f; ao+=np.clip(d/.5,0,1)*(d<1.8)
    ao=1-.42*np.clip(ao/8,0,1); e=EMI[mat]>=1; e[q]|=red|hot
    # 원본은 위에서 빛이 온 그림이라 방향 명암은 살짝만 더한다
    k=.88+.40*np.clip(n@LIGHT,-.35,1); lum=c.mean(-1,keepdims=True); c=np.where(e[...,None],c*1.0,np.where(H[...,None],c*((.93+.10*np.clip(n@LIGHT,-.4,1))*(1-(1-ao)*.55))[...,None],c*ao[...,None]))
    hi=np.zeros(ok.shape,bool); up=n@LIGHT
    for dy,dx in ((-1,0),(1,0),(0,1),(0,-1)): P2=np.roll(part,(dy,dx),(0,1)); n2=np.roll(n,(dy,dx),(0,1)); hi|=ok&(P2==part)&((n*n2).sum(-1)<.9)&(up>=n2@LIGHT)&(up>.25)&~H
    hi=cv2.dilate(hi.astype(np.uint8),np.ones((2,2)))>0; c=np.where((hi&ok&~e)[...,None],c*1.12+8,c)   # 위를 보는 모서리의 밝은 깎임
    g['red']=np.zeros(ok.shape,bool); g['red'][q]=red
    return np.clip(c,0,255),ok
def outline(c,ok,w=4):
    o=cv2.dilate(ok.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*w+1,)*2))>0
    c=np.where((o&~ok)[...,None],np.array([10,10,14]),c); return c,o
