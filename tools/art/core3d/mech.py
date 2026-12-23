"""아르코난 코어 3D 모델: 부품(볼록 껍질·원통·고리)과 뼈대. 앞 +y, 위 +z, 오른팔(총) +x. 1 = 원본 그림 100px"""
import numpy as np
from scipy.spatial import ConvexHull
V=lambda *a:np.array(a,float)
# 재질: 밑색, 녹 정도, 스스로 빛남
MAT=dict(
 steel=((84,87,90),.35,0), dark=((44,45,49),.2,0), joint=((82,77,73),.15,0), hole=((22,23,27),0,0),
 rusty=((98,58,47),.5,0), hot=((196,58,40),.3,.35), blade=((226,50,34),0,1), edge=((255,146,82),0,1),
 coil=((64,200,244),0,1), rim=((84,92,98),.15,0), band=((62,84,98),.1,0), core=((196,250,255),0,1), visor=((255,52,40),0,1), scope=((70,220,255),0,1), rail=((82,86,92),.15,0), cable=((132,50,40),0,0), dcable=((52,52,56),0,0), dot=((255,70,50),0,1))
MN=list(MAT)
class Rig:
    def __init__(s): s.parts=[]; s.tags=[]; s.tag=None
    def add(s,j,v,f,m,g=None): s.parts.append((j,np.asarray(v,float),np.asarray(f,int),MN.index(m),g)); s.tags.append(s.tag)
def tag(t=None): R.tag=t   # 이제부터 만드는 부품의 마스크 이름 (원본에서 따로 따고 따로 줄인다)
R=Rig(); RINGS=[]
def hull(p):
    p=np.asarray(p,float); h=ConvexHull(p); f=h.simplices.copy(); c=p.mean(0)
    n=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); fl=np.einsum('ij,ij->i',n,p[f[:,0]]-c)<0; f[fl]=f[fl][:,::-1]
    return p,f
def box(j,c,s,m='steel',b=.08,top=(1,1),shift=(0,0),rot=None,g=None):
    """모서리를 깎은 상자. top: 윗면 배율, shift: 윗면 밀기"""
    c=V(*c); h=V(*s)/2; b=min(b,h.min()*.9); P=[]
    for sx in (-1,1):
        for sy in (-1,1):
            for sz in (-1,1):
                for k in range(3):
                    q=h.copy(); q[(k+1)%3]-=b; q[(k+2)%3]-=b; q=q*V(sx,sy,sz)
                    t=(q[2]/h[2]+1)/2; q[0]=q[0]*(1+(top[0]-1)*t)+shift[0]*t; q[1]=q[1]*(1+(top[1]-1)*t)+shift[1]*t
                    P.append(q)
    P=np.array(P)
    if rot is not None: P=P@rot.T
    R.add(j,*hull(P+c),m,g)
def pts(j,P,m='steel',g=None,mir=False):
    P=np.asarray(P,float); R.add(j,*hull(P),m,g)
def basis(d):
    d=V(*d)/np.linalg.norm(d); a=V(0,0,1) if abs(d[2])<.9 else V(0,1,0); x=np.cross(a,d); x/=np.linalg.norm(x); return np.stack([x,np.cross(d,x),d],1)
def cyl(j,a,b,r,m='joint',r2=None,n=14,g=None,cap=None):
    a,b=V(*a),V(*b); r2=r if r2 is None else r2; B=basis(b-a); t=np.arange(n)*2*np.pi/n; c=np.stack([np.cos(t),np.sin(t),0*t],1)
    P=np.concatenate([a+(c*r)@B.T,b+(c*r2)@B.T]); R.add(j,*hull(P),m,g)
    if cap:   # 양 끝의 작은 둥근 뚜껑 (관절 볼트)
        d=(b-a)/np.linalg.norm(b-a)*.03
        for q,s in ((a,-1),(b,1)): cyl(j,q-d*.2*s,q+d*s,r*.55,cap,n=10)
def torus(j,c,ax,R0,r,m,n=28,k=8,a0=0,a1=2*np.pi,g=None):
    B=basis(ax); full=a1-a0>6.28; T=np.linspace(a0,a1,n,endpoint=not full); P=[];F=[]
    for t in T:
        o=V(np.cos(t),np.sin(t),0)
        for i in range(k):
            u=i*2*np.pi/k; P.append(V(*c)+B@(o*(R0+r*np.cos(u))+V(0,0,1)*r*np.sin(u)))
    for i in range(n if full else n-1):
        for q in range(k):
            A,D=i*k+q,((i+1)%n)*k+q; E,C=i*k+(q+1)%k,((i+1)%n)*k+(q+1)%k; F+=[[A,D,C],[A,C,E]]
    R.add(j,P,F,m,g)
def pipe(j,c,ax,r0,r1,l0,l1,m,n=22,g=None):
    """속이 빈 통: 안 반지름 r0, 바깥 r1, 축 방향 l0~l1"""
    B=basis(ax); P=[];F=[]
    for i in range(n):
        t=i*2*np.pi/n; o=B@V(np.cos(t),np.sin(t),0); P+=[V(*c)+o*r+B[:,2]*l for r,l in ((r1,l1),(r1,l0),(r0,l0),(r0,l1))]
    for i in range(n):
        for q in range(4): A,D,C,E=i*4+q,((i+1)%n)*4+q,((i+1)%n)*4+(q+1)%4,i*4+(q+1)%4; F+=[[A,C,D],[A,E,C],[A,D,C],[A,C,E]]
    R.add(j,P,F,m,g)
def tube(j,P,r,m,k=6):
    P=np.asarray(P,float); n=len(P); Q=[];F=[]
    for i in range(n):
        B=basis(P[min(i+1,n-1)]-P[max(i-1,0)])
        for q in range(k): u=q*2*np.pi/k; Q.append(P[i]+B@V(np.cos(u)*r,np.sin(u)*r,0))
    for i in range(n-1):
        for q in range(k): A,D,C,E=i*k+q,(i+1)*k+q,(i+1)*k+(q+1)%k,i*k+(q+1)%k; F+=[[A,D,C],[A,C,E]]
    R.add(j,Q,F,m)
def arc(a,b,sag,n=8): a,b,sag=V(*a),V(*b),V(*sag); t=np.linspace(0,1,n)[:,None]; return a+(b-a)*t+sag*4*t*(1-t)
def rivet(j,P):
    return   # 나사·환기구는 투사한 원본 그림에 이미 있다 (겹치면 지저분해짐)
    for p,d in P: p=V(*p); d=V(*d); cyl(j,p-d*.02,p+d*.025,.042,'dark',n=6)

# ─── 몸통 (관절 torso: 허리 (0,0,3.1)이 원점) ───
def build():
    T='torso'; tag('waist')
    cyl(T,(0,-.02,-.2),(0,0,.75),.36,'dark')
    for z in (.05,.3,.55): box(T,(0,.12,z),(.8,.75,.15),'dark',.05)
    for s in (-1,1): cyl(T,(s*.5,.35,-.05),(s*.62,.5,.85),.085,'joint'); cyl(T,(s*.55,.42,.35),(s*.57,.44,.45),.11,'dark')
    tag('hullT')
    pts(T,[(s*x,y,z) for s in (-1,1) for x,y,z in [(.55,-.85,.65),(.55,.8,.6),(1.2,-1.0,1.2),(1.2,.55,1.2),(1.42,-1.05,2.2),(1.38,.45,2.0),(1.2,-1.0,2.6),(1.1,-.3,2.6)]],'dark')
    # 앞 장갑·덮개·얼굴·어깨 장갑·다리 판은 panels.py가 원본의 점으로 만든다
    tag('axle')
    for s in (-1,1): cyl(T,(s*1.35,-.1,2.05),(s*1.95,-.1,2.05),.44,'dark',n=20); cyl(T,(s*1.5,-.1,2.05),(s*1.66,-.1,2.05),.64,'joint',n=20); cyl(T,(s*1.7,-.1,2.05),(s*1.84,-.1,2.05),.5,'joint',n=20)
    tag('stand'); box(T,(0,-.85,2.98),(.75,.45,.35),'dark',.08)
    for s in (-1,1):
        sd='R' if s>0 else 'L'; tag('jet'+sd); a=V(s*.9,-1.3,1.16); d=V(s*.08,-.62,-.36); cyl(T,a,a+d*.4,.27,'dark',.27,n=16); cyl(T,a+d*.36,a+d*.78,.225,'joint',.235,n=16); cyl(T,a+d*.78,a+d,.25,'joint',.255,n=16); cyl(T,a+d*.99,a+d*1.02,.18,'hole',n=16)
        # 코일: 고리는 앞에만 있고 뒤는 짧은 통과 뚜껑통 (정면 A와 측면 C·D만 본다. 치수는 coilfit.py)
        c=V(s*1.15,-1.66,3.27); ax=V(s*.17,.88,.42); ax/=np.linalg.norm(ax); tag('ring'+sd); k0=len(R.parts); torus(T,c,ax,.48,.19,'coil',40,16,g='coil%d'%s); RINGS.append((k0,c,ax,s))
        tag('stand'); box(T,(s*1.1,-1.55,2.35),(.6,.9,.42),'dark',.1)
    tag('neck'); H='head'
    pts(H,[(s*x,y,z) for s in (-1,1) for x,y,z in [(.34,-.14,-.3),(.36,-.18,.2),(.33,-.6,.42),(.36,-.6,-.4),(.1,.2,-.35),(.1,.2,.0)]],'dark')
    tag('ear'); [(box(H,(s*.53,-.3,.02),(.12,.32,.44),'dark',.05), box(H,(s*.585,-.3,.02),(.05,.2,.28),'joint',.02)) for s in (-1,1)]
    tag('neck'); box(T,(0,.35,1.9),(1.25,.7,1.1),'hole',.1)   # 목 테 안쪽 어둠
    # 어깨 장갑 + 드론 받침
    for s,n in ((1,'R'),(-1,'L')):
        tag(); S='sh'+n
        tag('perch'); cx=s*.15; pts(S,[(cx+a*wx,y,z) for a in (-1,1) for wx,y,z in ((.12,-.36,.24),(.12,.34,.24),(.09,-.2,.64),(.09,.14,.64))],'dark')
        for a in (-1,1): pts(S,[(cx+a*x,y,z) for x,y0,y1,z in ((.2,.34,.5,.26),(.12,.04,.14,.6)) for y in (y0,y1) for x in (x,x-.06)],'joint'); pts(S,[(cx+a*x,y,z) for x,y0,y1,z in ((.2,-.5,-.36,.26),(.12,-.2,-.1,.6)) for y in (y0,y1) for x in (x,x-.06)],'joint')
build()
import panels,parts
for k0,c,ax,s in RINGS: panels.coil(R,MN,k0,c,ax,s)
parts.cutter(R,MN,cyl,box,tube,arc,tag); parts.gun(R,MN,cyl,box,tube,arc,tag); parts.arms(R,MN,cyl,box,tag); parts.body(R,MN,cyl,box,tag,V(0,.78,2.01))
panels.build(R,MN,V(0,.78,2.01),cyl,box,tube,arc,tag)

# ─── 뼈대 ───
def rx(a): c,s=np.cos(a),np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def ry(a): c,s=np.cos(a),np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
D=np.deg2rad
WAIST=V(0,0,2.78); PEL=V(0,0,2.08)
L1,L2=1.91,1.94
FEET=[(2.49,3.3),(-2.49,3.3),(-2.49,-3.3),(2.49,-3.3)]
def frame(d,up):
    """+y를 d로, +z를 up 쪽으로"""
    y=V(*d); y/=np.linalg.norm(y); z=V(*up)-y*np.dot(up,y); z/=np.linalg.norm(z); return np.stack([np.cross(y,z),y,z],1)
REST=dict(yaw=0,pitch=4,roll=0,drop=0,head=(0,0),uR=(.35,.1,-1),fR=(.36,.9,-.16),uL=(-.6,.05,-1),fL=(-.36,.25,-1),upL=(-.27,.95,.3),upR=(.3,.9,.3),claw=0,recoil=0,twist=0)
def upper(p):
    p={**REST,**p}; J={}
    RT=rz(D(p['yaw']))@rx(-D(p['pitch']))@ry(D(p['roll'])); o=WAIST+V(0,0,-p['drop'])+RT@V(0,.25,0); J['torso']=(RT,o)
    J['head']=(RT@rz(D(p['head'][0]))@rx(-D(p['head'][1])),o+RT@V(0,1.28,2.13))
    for s,n in ((1,'R'),(-1,'L')):
        J['sh'+n]=(RT,o+RT@V(s*2.3,-.1,2.15)); J['dr'+n]=(RT@rx(-D(7)),o+RT@V(s*2.42,-.12,2.95))
        so=o+RT@V(s*2.3,-.1,1.75); u=RT@(V(*p['u'+n])/np.linalg.norm(p['u'+n])); RU=frame(RT@V(0,1,.0)+u*0,-u) if abs(np.dot(RT@V(0,1,0),u))<.95 else frame(RT@V(0,0,1),-u)
        RU=np.stack([np.cross(RU[:,1],-u),RU[:,1],-u],1); J['up'+n]=(RU,so)
        eo=so+u*1.35; f=RT@V(*p['f'+n]); RF=frame(f,RT@V(*p['up'+n])); 
        if n=='R': eo=eo-RF[:,1]*p['recoil']
        J['fo'+n]=(RF,eo)
    RF,eo=J['foL']
    # 집게는 넓은 면이 위를 보게(좌우로 벌어짐). twist로 세운다
    RC=RF@ry(D(p['twist']))
    for n,s in (('A',1),('B',-1)): J['cl'+n]=(RC@rz(-s*D(p['claw'])),eo+RC@(parts.HA_ if s>0 else parts.HB_))
    return J
def legs(feet,drop=0,sway=(0,0),pel=0,air=None):
    """feet: 발목 자리 4개 (x,y,들기). 고관절 → 무릎(위로 꺾임) → 발목 IK"""
    J={'pelvis':(rz(D(pel)),PEL+V(sway[0],sway[1],-drop))}; Rp,po=J['pelvis']
    for i,(x,y,l) in enumerate(feet):
        sx,sy=np.sign(FEET[i][0]),np.sign(FEET[i][1]); h=po+Rp@V(sx*.94,sy*1.08,-.1); a=V(x,y,.67+l); d=a-h; hor=np.hypot(d[0],d[1]); e=V(d[0]/hor,d[1]/hor,0)
        w,z=hor,d[2]; L=min(np.hypot(w,z),L1+L2-.02); b=np.arctan2(z,w); c=np.arccos(np.clip((L1*L1+L*L-L2*L2)/(2*L1*L),-1,1)); k=h+L1*(e*np.cos(b+c)+V(0,0,np.sin(b+c)))
        J['fe%d'%i]=(frame(k-h,(0,0,1)),h); u=k-a; u/=np.linalg.norm(u); yy=e-u*np.dot(e,u); yy/=np.linalg.norm(yy); J['sh%d'%i]=(np.stack([np.cross(yy,u),yy,u],1),k)
        J['an%d'%i]=(np.stack([np.cross(e,V(0,0,1)),e,V(0,0,1)],1),a)
    return J
STAND=[(x,y,0) for x,y in FEET]
