"""동작. UP: 상체 자세 목록(골반 높이는 다리 장의 bob로 맞춤), LO: 다리 장 → (발 4개, 내려앉음, 좌우 흔들림)"""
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
STN=.68; TR=1.5; PH=(0,.5,.08,.58); N=12
def walk(i):
    F=[]
    for k,(x,y) in enumerate(FEET):
        t=(i/N+PH[k])%1
        if t<STN: F.append((x,y+TR*(.5-t/STN),0.))
        else: u=(t-STN)/(1-STN); e=u*u*(3-2*u); F.append((x,y+TR*(-.5+e),.55*np.sin(np.pi*u)**.8))
    a=2*np.pi*i/N; return F,.07+.07*np.cos(2*a),(.1*np.sin(a),0)
LO=dict(walk=[walk(i) for i in range(N)],stand=[(STAND,0,(0,0))],low=[(STAND,d,(0,0)) for d in (.22,.45,.62)])
STRIDE=TR/STN
