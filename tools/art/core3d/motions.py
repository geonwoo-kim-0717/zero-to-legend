"""동작. UP: 상체 자세 목록(골반 높이는 다리 장의 bob로 맞춤), 다리는 조각(허벅지·정강이·발·골반)으로 뽑아 게임에서 IK로 잇는다"""
import numpy as np
from mech import *
def mix(a,b,t):
    o={}
    for k in {**REST,**a,**b}:
        p,q=np.array(a.get(k,REST[k]),float),np.array(b.get(k,REST[k]),float); v=p+(q-p)*t; o[k]=v.tolist() if v.ndim else float(v)
    return o
# 자세는 참고 그림 6장에서: 1 휘두른 끝, 3 조준, 4 EMP(팔 벌림), 5 중력장(두 팔 들기), 6 휘두르기 준비. 집게 각도 0 = 원본 그림만큼 벌어짐
CAST=dict(pitch=-3,uR=(.5,.1,-1),fR=(.9,.45,.4),uL=(-.55,.1,-1),fL=(-.8,.25,.6),claw=14,head=(0,-4))
LIFT=dict(pitch=-7,uR=(.55,.15,-1),fR=(.55,.3,.85),uL=(-.6,.1,-1),fL=(-.35,.25,1),claw=10,head=(0,-8))
SCAN=dict(pitch=24,uR=(.55,-.6,-.8),fR=(.55,.85,-.2),uL=(-.6,-.6,-.8),fL=(-.6,.55,-.7),claw=0,head=(0,-16))
AIM=dict(yaw=14,pitch=2,uR=(.35,.1,-1),fR=(.25,1,.03),uL=(-.6,-.15,-1),fL=(-.4,.15,-1),head=(-14,0))
SHOT=dict(AIM,recoil=.5,pitch=-5)
CU=(0,.6,.8)
CW=dict(yaw=48,pitch=2,uL=(-1,-.2,-.35),fL=(-1,.2,-.25),upL=CU,claw=14,uR=(.4,-.1,-1),fR=(.3,.9,-.3),head=(-46,0))
def cut(y,ext,c): return dict(yaw=y,pitch=9,uL=(-.75+.35*ext,.35+.45*ext,-.6),fL=(-.55+.9*ext,1,-.16),upL=CU,claw=c,uR=(.5,-.3,-1),fR=(.45,.85,-.35),head=(-y*.7,4))
STUN=dict(pitch=22,roll=5,uR=(.25,.3,-1),fR=(.35,.9,-.12),uL=(-.3,.3,-1),fL=(-.25,.35,-1),claw=8,head=(8,18))
UP=dict(
 idle=[mix({},dict(pitch=6,uR=(.37,.06,-1),fR=(.36,.9,-.2),uL=(-.62,.0,-1),fL=(-.38,.29,-1),claw=5),t) for t in (0,.5,1,.5)],
 cast=[mix({},CAST,t) for t in (.35,.75,1.05,1.)],
 lift=[mix({},LIFT,t) for t in (.35,.75,1.05,1.)],
 scan=[mix({},SCAN,t) for t in (.35,.75,1.05,1.)],
 cut=[mix({},CW,.5),CW,mix(CW,dict(CW,yaw=58),1),cut(26,.3,12),cut(-4,.8,8),cut(-30,1.15,2),cut(-42,1.35,0),mix({},cut(-34,1,0),.5)],
 aim=[mix({},AIM,.5),AIM,SHOT,mix(AIM,SHOT,.35)],
 stun=[STUN])
# ─── 락온 니들 조준: 방향 30개 × 총을 숙인 각도 4개. 카메라가 비스듬해서(21도) 화면 위아래 근처는 각이 크게 튀므로 촘촘히 나눈다
AP=(-6,8,22,38)
AD=sorted({(k+x)%360 for q,sg in (((0,20,40,55,68,79,90),1),((0,18,34,48,59,68,75,81,86,90),-1)) for x in q for k in (sg*x-x,180-sg*x-x)})   # 도, 0 = 화면 오른쪽, 90 = 아래(카메라 쪽)
def aimpose(p):
    """p도만큼 아래를 겨눈다. 몸통도 조금 숙인다. 총열은 언제나 상체 정면과 나란하다"""
    yaw=14; pt=2+min(max(p,-8),40)*.25; RT=rz(D(yaw))@rx(-D(pt)); f=RT.T@V(0,np.cos(D(p)),-np.sin(D(p))); q=max(p,0)
    return dict(yaw=yaw,pitch=pt,uR=(.42,-.05-.006*q,-1),fR=tuple(f),upR=(.3,.9*np.sin(D(q))+.1,.9),uL=(-.6,-.15,-1),fL=(-.4,.15,-1),head=(-14,0))
UP['aim']=UP['aim'][:1]   # 총을 드는 중간 장만 16방향으로 쓴다
# ─── 다리: 게임이 매 순간 발 자리를 계산해(IK) 조각을 잇는다. 조각은 방향 NA개 × 기울기별 ───
NA=40; TH=list(range(-18,55,8)); SN=list(range(-6,75,8)); NP=24
def ew(i,n): a=2*np.pi*i/n; return V(-np.cos(a),np.sin(a),0)   # 화면 각(아래가 +) → 모델 좌표
def thigh(i,j): e=ew(i,NA); k=L1*(e*np.cos(D(TH[j]))+V(0,0,np.sin(D(TH[j])))); return {'fe0':(frame(k,(0,0,1)),-k/2)}
def shin(i,j): e=ew(i,NA); u=-e*np.sin(D(SN[j]))+V(0,0,np.cos(D(SN[j]))); y=e-u*np.dot(e,u); y/=np.linalg.norm(y); return {'sh0':(np.stack([np.cross(y,u),y,u],1),u*L2/2)}
def foot(i): e=ew(i,NA); return {'an0':(np.stack([np.cross(e,V(0,0,1)),e,V(0,0,1)],1),V(0,0,0))}
def pelvis(i): return {'pelvis':(rz(np.pi/2-2*np.pi*i/NP),V(0,0,0))}
