"""원본 그림 5방향의 카메라와 자세. 모델을 원본 위에 겹쳐 맞춘다"""
import numpy as np, mech as m, raster as r
import os; src=lambda v: os.path.join(os.path.dirname(os.path.abspath(__file__)),'ref',v+'.webp')   # 원본 그림 A 정면 · B 비스듬 · C 왼옆 · D 오른옆 · E 뒤
# 이름: 파일, 좌우 각, 위아래 각, 배율(px/단위), 원점 화면 자리(발 사이 바닥), 자세
P0=dict(uR=(.35,.1,-1),fR=(.38,.84,-.34),uL=(-.6,.05,-1),fL=(-.36,.2,-1),upR=(.3,.9,.3),upL=(-.27,.95,.3),claw=0)
VW=dict(
 A=dict(yaw=0,pit=16,k=100,o=(576,730),p=P0),
 B=dict(yaw=-24,pit=16,k=100,o=(576,730),p=P0),
 C=dict(yaw=-62,pit=16,k=100,o=(576,730),p={**P0,'fR':(.1,1,-.2),'fL':(-.1,.75,-.95)}),
 D=dict(yaw=62,pit=16,k=100,o=(576,730),p={**P0,'fR':(.1,1,0)}),
 E=dict(yaw=150,pit=16,k=100,o=(576,730),p={**P0,'fR':(.5,1,.2)}))
def cam(v):
    c,s=np.cos(np.deg2rad(v['pit'])),np.sin(np.deg2rad(v['pit'])); return np.array([[-1,0,0],[0,s,-c],[0,c,s]])
def view(v,J=None,W=1152,H=864):
    """원본과 같은 크기로 그린 층: ok, z, part, n(화면), l"""
    J=J or {**m.upper(v['p']),**m.legs(m.STAND)}; M0=cam(v)@m.rz(np.deg2rad(v['yaw'])); P=[];F=[];pid=[];L=[];n=0
    for k,(j,q,f,mt,g) in enumerate(m.R.parts):
        M,o=J[j]; c=(q@M.T+o)@M0.T; P.append(np.stack([c[:,0]*v['k']+v['o'][0],c[:,1]*v['k']+v['o'][1],c[:,2]],1)); F.append(f+n); L.append(q); n+=len(q); pid+=[k]*len(f)
    P=np.concatenate(P);F=np.concatenate(F).astype(np.int64);L=np.concatenate(L).astype(float); pid=np.array(pid); z,i,l=r.rast(P,L,F,pid,W,H); ok=i>=0; return dict(ok=ok,z=np.where(ok,z,-1e3),part=np.where(ok,pid[np.where(ok,i,0)],-1),l=l)
JJ=[p[0] for p in m.R.parts]; JN=sorted(set(JJ)); JI=np.array([JN.index(j) for j in JJ])
def edges(g):
    q=g['part']; e=np.zeros(q.shape,bool); e[1:]|=q[1:]!=q[:-1]; e[:,1:]|=q[:,1:]!=q[:,:-1]; jj=np.where(q>=0,JI[q],-1); e2=np.zeros_like(e); e2[1:]|=jj[1:]!=jj[:-1]; e2[:,1:]|=jj[:,1:]!=jj[:,:-1]; return e,e2
