"""찍은 점으로 만든 판 부품. 면마다 원본의 같은 면을 그대로 잘라 입힌다 (다른 면의 그림이 넘어오지 않는다)"""
import json,os,numpy as np; import lm; from solve import cam
S=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'shape.json')))
UV={}   # 부품 번호 → (면마다 원본 이름, 2x3 행렬, 밀기)
V=lambda *a:np.array(a,float)
def pt(g,n): p=np.array(S[g]['pts'][n[:-1]]); return p*V(-1 if n[-1]=='l' else 1,1,1)
FL={'l':'r','r':'l'}
def aff(X,u):
    """입체 삼각형 3점 → 그림 3점으로 가는 식"""
    e1,e2=X[1]-X[0],X[2]-X[0]; n=np.cross(e1,e2); B=np.stack([e1,e2,n],1); 
    if abs(np.linalg.det(B))<1e-12: return np.zeros((2,3)),u[0]
    A=np.stack([u[1]-u[0],u[2]-u[0],np.zeros(2)],1)@np.linalg.inv(B); return A,u[0]-A@X[0]
def area(u): x,y=u[:,0],u[:,1]; return .5*abs(np.dot(x,np.roll(y,-1))-np.dot(y,np.roll(x,-1)))
def source(g,names,ban=(),want=None):
    """이 면이 가장 크게 보이는 원본. 좌우 대칭이라 반대쪽 같은 면도 쓴다"""
    b=None
    for v,(im,_,p) in lm.G[g].items():
        if v in ban or (want and v not in want): continue
        for f in (0,1):
            q=[n[:-1]+(FL[n[-1]] if f else n[-1]) for n in names]
            if all(n in p for n in q): u=np.array([p[n] for n in q],float); a=area(u)*(1 if f==0 else .9); b=(a,im,u) if b is None or a>b[0] else b
    return b
def panel(R,MN,j,tagn,faces,mat='steel'):
    """faces: [(점 좌표 Nx3, 그림 점 Nx2 또는 None, 원본 이름, 재질)]"""
    P=[];F=[];U=[];n=0; Q={}
    for X,u,im,mt in faces:
        X=np.asarray(X,float); c=X.mean(0); N=len(X)
        if N>4: X=np.vstack([X,c]); u=None if u is None else np.vstack([u,u.mean(0)]); T=[(N,i,(i+1)%N) for i in range(N)]
        else: T=[(0,i,i+1) for i in range(1,N-1)]
        d=Q.setdefault(mt,([],[],[],[0]))
        if u is not None: u=u.mean(0)+(u-u.mean(0))*.97   # 바깥 검은 선이 두 겹이 되지 않게 살짝 안쪽만
        for t in T:
            a=(im,*aff(X[list(t)],u[list(t)])) if u is not None else None
            for o in (t,t[::-1]): d[1].append([q+d[3][0] for q in o]); d[2].append(a)
        d[0].append(X); d[3][0]+=len(X)
    for mt,(p,f,u,_) in Q.items():
        R.tag=tagn; k=len(R.parts); R.add(j,np.vstack(p),f,mt)
        if any(a is not None for a in u): UV[k]=u
    R.tag=None
def uvmesh(R,MN,j,tagn,verts,faces,proj,im,mat='steel'):
    """둥근 부품: 점마다 그림 자리를 proj로 정해 그대로 입힌다"""
    verts=np.asarray(verts,float); u=np.array([proj(p) for p in verts],float); R.tag=tagn; k=len(R.parts); R.add(j,verts,faces,mat); UV[k]=[(im,*aff(verts[list(f)],u[list(f)])) for f in np.asarray(faces)]; R.tag=None
def lathe(P0,d,prof,n=14):
    """축 d를 따라 [(자리, 반지름)] 모양의 둥근 막대"""
    d=V(*d)/np.linalg.norm(d); a=V(0,0,1) if abs(d[2])<.9 else V(0,1,0); x=np.cross(a,d); x/=np.linalg.norm(x); y=np.cross(d,x); P=[];F=[]
    for q,r in prof:
        for i in range(n): t=i*2*np.pi/n; P.append(V(*P0)+d*q+(x*np.cos(t)+y*np.sin(t))*r)
    for k in range(len(prof)-1):
        for i in range(n): A,B,C,D=k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i; F+=[[A,B,C],[A,C,D]]
    for k,o in ((0,-1),(len(prof)-1,1)):
        c=len(P); P.append(V(*P0)+d*prof[k][0]); F+=[[c,k*n+i,k*n+(i+1)%n][::o] for i in range(n)]
    return P,F
def drone(R,MN,J):
    """미니 헌터 드론. 몸통 옆면·날개·꼬리날개는 원본 C, 위·앞면은 A에서"""
    A=[(.86,.07),(-.36,.13),(-.36,-.13),(.22,-.15),(.5,-.23),(.85,-.23)]; UA=V((599,197),(698,168),(694,190),(653,203),(632,221),(601,225)); w=lambda y:.14+(.86-y)*.012
    F=[([V(s*w(y),y,z) for y,z in A],UA,'C','steel') for s in (-1,1)]
    F+=[([V(-w(.86),.86,.07),V(w(.86),.86,.07),V(w(-.36),-.36,.13),V(-w(-.36),-.36,.13)],V((839,183),(809,183),(798,142),(827,142)),'A','steel'),([V(-w(.86),.86,.07),V(w(.86),.86,.07),V(w(.85),.85,-.23),V(-w(.85),.85,-.23)],V((839,183),(809,183),(810,209),(838,209)),'A','steel')]
    F+=[([V(-w(A[i][0]),*A[i]),V(w(A[i][0]),*A[i]),V(w(A[i+1][0]),*A[i+1]),V(-w(A[i+1][0]),*A[i+1])],None,None,'dark') for i in (1,2,3,4)]
    # 꼬리 분사통
    T=[(-.34,.06),(-.66,.07),(-.66,-.09),(-.34,-.1)]; UT=V((702,180),(729,175),(729,186),(702,192)); F+=[([V(s*.1,*q) for q in T],UT,'C','steel') for s in (-1,1)]+[([V(-.1,*T[i]),V(.1,*T[i]),V(.1,*T[(i+1)%4]),V(-.1,*T[(i+1)%4])],None,None,'hole' if i==1 else 'dark') for i in (0,1,2)]
    def fin(q,u,im,t):
        """두께 있는 얇은 판"""
        n=np.cross(q[1]-q[0],q[3]-q[0]); n=n/np.linalg.norm(n)*t; a,b=[x+n for x in q],[x-n for x in q]; return [(a,u,im,'steel'),(b,u,im,'steel')]+[([a[i],a[(i+1)%4],b[(i+1)%4],b[i]],None,None,'steel') for i in range(4)]
    for s in (-1,1):
        F+=fin([V(s*.14,.27,-.03),V(s*.58,.03,-.05),V(s*.56,-.2,-.05),V(s*.14,-.22,-.03)],V((656,197),(690,202),(705,198),(686,187)),'C',.022)
        F+=fin([V(s*.15,-.2,.08),V(s*.21,-.5,.28),V(s*.23,-.7,.29),V(s*.16,-.62,.06)],V((694,179),(716,160),(730,159),(724,174)),'C',.03)
    panel(R,MN,J,J,F)
def coil(R,MN,k0,c,ax,s,R0=.48,r=.19):
    """고리는 원본 A의 고리 그림을 관 둘레 각도로 펴서 입히고, 통은 원본 C·D의 판을 번갈아 두른다"""
    x=np.cross(V(0,0,1),ax); x/=np.linalg.norm(x); y=np.cross(ax,x); W='R' if s>0 else 'L'
    j,v,f,mt,g=R.parts[k0]; U=[]
    for t in f:   # 관 둘레 각도 0 = 정면 꼭대기, 안쪽 -90°, 바깥 +90°. 뒤쪽 반은 거울처럼 접는다
        q=[]
        for p in v[list(t)]:
            a,b=(p-c)@x,(p-c)@y; h=np.hypot(a,b); ph=np.arctan2(h-R0,(p-c)@ax)/(np.pi/2); ph=ph if abs(ph)<=1 else np.sign(ph)*2-ph; rr=(.475+.165*ph)*100; q.append((689+a/h*rr,115-b/h*rr*.95))
        U.append(('A',*aff(v[list(t)],np.array(q))))
    UV[k0]=U
    # 바깥 판 8장: (앞1, 앞2, 뒤2, 뒤1)
    C_=V((802,133),(768,180),(793,203),(828,161)); D_=V((327,170),(363,215),(341,246),(303,196)); M_=V((299,201),(338,249),(322,258),(284,212)); P_=V((320,130),(326,166),(302,194),(290,158)); K_=V((280,216),(318,263),(304,268),(271,226))
    def band(l0,r0,l1,r1,pick,tg,n=24,per=3):
        F=[]
        for i in range(n):
            im,Q=pick(i//per); e=[(i%per)/per,(i%per+1)/per]; P=lambda t,l,rr:c+ax*l+(x*np.cos(t)+y*np.sin(t))*rr; t0,t1=i*2*np.pi/n+np.pi/8,(i+1)*2*np.pi/n+np.pi/8; L=lambda A,B,e:A+(B-A)*e
            u=np.array([L(Q[0],Q[1],e[0]),L(Q[0],Q[1],e[1]),L(Q[3],Q[2],e[1]),L(Q[3],Q[2],e[0])]); F.append(([P(t0,l0,r0),P(t1,l0,r0),P(t1,l1,r1),P(t0,l1,r1)],u,im,'steel'))
        panel(R,MN,'torso',tg+W,F)
    def disc(l,ra,rb,mt,tg,n=24):
        P=lambda i,rr:c+ax*l+(x*np.cos(i*2*np.pi/n+np.pi/8)+y*np.sin(i*2*np.pi/n+np.pi/8))*rr
        panel(R,MN,'torso',tg+W,[([P(i,ra),P(i+1,ra),P(i+1,rb),P(i,rb)],None,None,mt) for i in range(n)])
    band(-.06,.8,-.48,.8,lambda i:(('D',D_),('D',P_),('C',C_),('D',P_))[i%4],'house'); disc(-.06,.745,.8,'rim','house'); disc(-.14,.3,.74,'dark','houseb'); disc(-.48,.62,.8,'dark','houseb')
    band(-.48,.7,-.7,.66,lambda i:('D',M_),'house2'); disc(-.7,.52,.66,'dark','houseb'); band(-.7,.53,-.95,.5,lambda i:('D',K_),'house3'); disc(-.95,.4,.5,'dark','houseb')
    for l0,l1 in ((-.14,-.95),): panel(R,MN,'torso','houseb'+W,[([c+ax*l+(x*np.cos(t)+y*np.sin(t))*(.3 if l==l0 else .41) for l,t in ((l0,i*np.pi/8),(l0,(i+1)*np.pi/8),(l1,(i+1)*np.pi/8),(l1,i*np.pi/8))],None,None,'dark') for i in range(16)])
def build(R,MN,T0,cyl,box,tube,arc,tag):
    """T0: 새 몸통 좌표 → 몸통 관절 좌표 밀기"""
    def mk(g,j,tagn,spec,s,tr,ban=(),want=None):
        F=[]
        for w in spec:
            mt='steel'; plain=False
            if ':' in w: w,mt=w.split(':'); plain=True
            nm=[n if (n[-1] in 'lr' and n[:-1] in S[g]['pts']) else n+s for n in w.split()]; X=np.array([tr(pt(g,n)) for n in nm]); b=None if plain else source(g,nm,ban,want); F.append((X,b[2] if b else None,b[1] if b else None,mt if plain or b else 'dark'))
        panel(R,MN,j,tagn,F)
    t=lambda p:p+T0
    # 덮개·얼굴·가슴·옆구리·목 테
    mk('torso','torso','hood',['h1r h1l h2l h2r','h2r h2l h3l h3r','h3r h3l h6l h6r:dark','h1r h1l h4l h4r:hole'],'l',t)
    for s in 'lr': mk('torso','torso','hood',['h1 h4 h5 h2','h2 h5 h6 h3'],s,t)
    mk('torso','torso','jaw',['j1r j1l j2l j2r','j2r j2l j3l j3r','j3r j3l j5l j5r:hole'],'l',t)
    H=lambda p:(p-V(*HEAD0))*V(1.08,1,1)
    mk('torso','head','head',['b3r b3l b2l b1l b1r b2r','b1r b1l c1l c1r','d1r d1l e1l e1r'],'l',H,ban='B')
    mk('torso','head','visorx',['c1r c1l d1l d1r'],'l',H,ban='B')
    for s in 'lr':
        mk('torso','head','head',['b1 b2 c2 c1','b2 b5 c2','b2 b3 b4 b5','d1 d2 e3 e2','d1 e2 e1'],s,H,ban='B'); mk('torso','head','visorx',['c1 c2 d2 d1'],s,H,ban='B')
    for s,x in (('l',-1),('r',1)):
        W='R' if s=='r' else 'L'
        mk('torso','torso','jaw',['j1 j4 j5 j3 j2'],s,t); mk('torso','torso','lapel'+W,['p1 p2 q2 q1','p2 p3 q3 q2','p2 p3 j4 f6'],s,t); mk('torso','torso','flank'+W,['f6 f1 f2 f3','f3 f2 f4 f5','f1 f2 f4 f8'],s,t)
        mk('torso','torso','collar'+W,['v1i v1o v2o v2i','v2i v2o v3o v3i'],s,t)
        a=[t(pt('torso',n+s)) for n in ('v1o','v2o','v3o','v1i','v2i','v3i')]; bk=lambda p,z:V(p[0],a[0][1]-.05,z)
        panel(R,MN,'torso','collar'+W,[([a[0],a[1],a[2],bk(a[2],a[2][2])],None,None,'dark'),([a[3],a[4],a[5],bk(a[5],a[5][2])],None,None,'dark'),([a[0],a[3],bk(a[5],a[5][2]),bk(a[2],a[2][2])],None,None,'dark')])
        # 어깨 장갑: 앞뒤가 같은 모양 (y=-1 기준)
        o=lambda p:p+T0-V(x*SH0[0],SH0[1],SH0[2]); m=lambda p:o(V(p[0],-2.-p[1],p[2])); J='sh'+W
        for q in (o,m): mk('torso',J,'pad'+W,['s2i s2o s4o s5 s6 s7 s8','s1i s1o s2o s2i'],s,q)
        q=lambda n:pt('torso',n+s); half=lambda n:o(V(q(n)[0],-1.,q(n)[2])); b=source('torso',[n+s for n in ('s1i','s1o','s3o','s3i')])
        A0,A1,B1,B0=o(q('s1i')),o(q('s1o')),m(q('s1o')),m(q('s1i')); Lp=lambda a,b_,t:a+(b_-a)*t; dn=V(0,0,-.2)
        a3,a7,b3,b7=Lp(A0,A1,.3),Lp(A0,A1,.755),Lp(B0,B1,.3),Lp(B0,B1,.755); St=[([A0,a3,b3,B0],V((764.6,222),(795,221),(790,183),(757,183)),'A','steel'),([a7,A1,B1,b7],V((849,221),(879,220),(873,184),(844,184)),'A','steel')]
        St+=[([z+dn for z in (a3,a7,b7,b3)],None,None,'hole'),([a3,b3,b3+dn,a3+dn],None,None,'dark'),([a7,b7,b7+dn,a7+dn],None,None,'dark')]
        panel(R,MN,J,'padtop'+W,St)
        panel(R,MN,J,'pad'+W,[([o(q('s1i')),o(q('s2i')),o(q('s8')),o(q('s7')),m(q('s7')),m(q('s8')),m(q('s2i')),m(q('s1i'))],None,None,'dark'),([o(q('s4o')),o(q('s5')),o(q('s6')),o(q('s7')),m(q('s7')),m(q('s6')),m(q('s5')),m(q('s4o'))],None,None,'hole')])
        nm=[n+s for n in ('s2o','s1o','s3o','s10o','s9o','s4o')]; b=source('torso',nm,want='CD'); panel(R,MN,J,'padside'+W,[([o(q('s2o')),o(q('s1o')),m(q('s1o')),m(q('s2o')),m(q('s4o')),o(q('s4o'))],b[2],b[1],'steel')])
        nm=[n+s for n in ('k1','k2','k3','k4')]; b=source('torso',nm,want='CD'); K=[o(q(n[:-1])) for n in nm]; K=[p+V(x*.05,0,0) for p in K]; I=[p-V(x*.14,0,0) for p in K]
        panel(R,MN,J,'flap'+W,[(K,b[2],b[1],'steel'),(I,None,None,'dark')]+[([K[i],K[(i+1)%4],I[(i+1)%4],I[i]],None,None,'dark') for i in range(4)])
        # 등 짐 (원본 E)
        X=lambda a,y,z:V(x*a,y,z)+T0
        p=[X(.68,-1.9,.36),X(1.24,-1.9,.36),X(1.24,-2.25,.165),X(.68,-2.25,.165),X(1.24,-2.25,-.52),X(.68,-2.25,-.52),X(1.24,-1.9,-1.0),X(.68,-1.9,-1.0),X(1.24,-1.3,.36),X(.68,-1.3,.36),X(1.24,-1.3,-1.0),X(.68,-1.3,-1.0)]
        panel(R,MN,'torso','pack'+W,[(p[:4],V((570,246),(625,247),(612,274),(564,272)),'E','steel'),([p[3],p[2],p[4],p[5]],V((564,272),(612,274),(609,325),(564,325)),'E','steel'),([p[5],p[4],p[6],p[7]],V((564,325),(609,326),(622,365),(577,361)),'E','steel'),([p[1],p[2],p[4],p[6],p[10],p[8]],None,None,'dark'),([p[0],p[3],p[5],p[7],p[11],p[9]],None,None,'dark'),([p[0],p[1],p[8],p[9]],None,None,'dark')])
        # 드론
        J='dr'+W; e=lambda p:p*V(1,1,1)
        drone(R,MN,J)
    X=lambda a,y,z:V(a,y,z)+T0; p=[X(.43,-1.7,.6),X(-.43,-1.7,.6),X(-.43,-2.35,.25),X(.43,-2.35,.25),X(-.43,-2.35,-.5),X(.43,-2.35,-.5)]; w=[X(a,-1.5,z) for a,z in ((.43,.6),(-.43,.6),(-.43,-.62),(.43,-.62))]
    panel(R,MN,'torso','backp',[(p[:4],V((555,216),(479,210),(459,254),(532.5,260)),'E','steel'),([p[3],p[2],p[4],p[5]],V((532.5,260),(459,254),(461,310),(534,314)),'E','steel'),([p[0],p[3],p[5],w[3]],V((555,216),(532.5,260),(534,314),(560,315)),'E','steel'),([p[1],p[2],p[4],w[2]],V((555,216),(532.5,260),(534,314),(560,315)),'E','steel'),([p[4],p[5],w[3],w[2]],None,None,'dark')])
    # 다리: 무릎을 원점으로, 정강이 축이 z
    k,a=pt('leg','kr')*V(0,1,1),pt('leg','ar')*V(0,1,1); z=(k-a)/np.linalg.norm(k-a); y=V(0,z[2],-z[1]); M=np.stack([V(1,0,0),y,z]); L=lambda p:M@(p-k)
    for i in range(4):
        J='sh%d'%i
        mk('leg',J,'knee',['n1r n1l n2l n2r','n2r n2l n3l n3r','n3r n3l n4l n4r:dark','n5r n5l n1l n1r:dark','n5r n5l n4l n4r:dark'],'l',L)
        mk('leg',J,'shin',['m1r m1l m2l m2r','m2r m2l m8l m8r:hole','m3r m3l m4l m4r:dark','m4r m4l m5l m5r:dark','m5r m5l m6l m6r:dark','m6r m6l m7l m7r:dark','m7r m7l m8l m8r:dark','m3r m3l m1l m1r:dark'],'l',L)
        for s in 'lr': mk('leg',J,'knee',['n1 n2 n3 n4 n5'],s,L); mk('leg',J,'shin',['m1 m3 m4 m5 m6 m7 m8 m2'],s,L)
        for q,sc in ((0,1.08),(90,.87),(180,.87),(270,.87)):
            c,d=np.cos(np.deg2rad(q)),np.sin(np.deg2rad(q)); Q=np.array([[c,-d,0],[d,c,0],[0,0,1]]); e=lambda p:Q@(p*sc+V(0,.74 if q==0 else .61,-.67+.16*sc))
            nm='toe%d'%(q//90); mk('toe','an%d'%i,nm,['t1r t1l t2l t2r','t2r t2l t3l t3r'],'l',e); [mk('toe','an%d'%i,nm,['t1 t2 t3 t4'],s,e) for s in 'lr']
    # 넓적다리: 고관절 → 아래로 꺾인 가운데 관절 → 무릎 (원본 C에서 잰 자리)
    P2=lambda uv,x:np.array(onplane('leg','C2',uv,x)); hip,kn=V(-2.37,-.01),k[1:]; e1=(kn-hip)/np.linalg.norm(kn-hip); e2=V(-e1[1],e1[0]); fe=lambda p:V((p-hip)@e1,(p-hip)@e2)
    Mc=cam(*S['leg']['cam']['C2'][:3])[:2]; t=np.arange(16)*np.pi/8
    def disc(j,c,r,hw,uv,flip=None,tg='disc'):
        c=V(*c); tag('axis'); cyl(j,c-V(hw-.02,0,0),c+V(hw-.02,0,0),r*.97,'joint',n=16); [cyl(j,c+V(b*hw-.035,0,0),c+V(b*hw+.035,0,0),r*1.0,'hole',n=16) for b in (-.55,.05,.55)]
        B=np.stack([e1,e2]) if flip is None else flip   # 판 좌표 → 다리 좌표 (y,z)
        for s in (-1,1):
            q=np.stack([np.cos(t)*r,np.sin(t)*r],1); X=np.column_stack([np.full(16,s*hw),c[1]+q[:,0],c[2]+q[:,1]]); u=V(*uv)+(q@B)@Mc[:,1:].T; panel(R,MN,j,tg,[(X,u,'C','steel')])
    mid=fe(P2((781,601),.36)); plate=[fe(P2(q,.27)) for q in ((852,517),(795,557),(820,604),(872,562))]; pu=V((852,517),(795,557),(820,604),(872,562))
    for i in range(4):
        J='fe%d'%i; disc(J,(0,0,0),.33,.34,(737,567)); disc(J,(0,*mid),.31,.38,(781,601)); disc(J,(0,np.linalg.norm(kn-hip),0),.3,.42,(892,530))
        Z=[[V(s*.27,*q) for q in plate] for s in (-1,1)]; panel(R,MN,J,'thigh',[(z_,pu,'C','steel') for z_ in Z]+[([Z[0][0],Z[1][0],Z[1][1],Z[0][1]],None,None,'steel'),([Z[0][1],Z[1][1],Z[1][2],Z[0][2]],None,None,'dark'),([Z[0][2],Z[1][2],Z[1][3],Z[0][3]],None,None,'dark'),([Z[0][3],Z[1][3],Z[1][0],Z[0][0]],None,None,'dark')])
        tag('link'); d=V(0,*mid); n=np.linalg.norm(d); f=d/n; Rm=np.stack([V(1,0,0),f,np.cross(V(1,0,0),f)],1); box(J,d*.5,(.4,n*.95,.34),'steel',.06,rot=Rm); g_=V(0,np.linalg.norm(kn-hip),0); f=(g_-d)/np.linalg.norm(g_-d); Rm=np.stack([V(1,0,0),f,np.cross(V(1,0,0),f)],1); box(J,(d+g_)/2,(.4,np.linalg.norm(g_-d)*.95,.3),'dark',.05,rot=Rm)
        tag('hose'); tube(J,arc(d+V(.1,.1,-.25),g_+V(.1,-.15,-.3),(0,.1,-.22)),.045,'dcable')
        J='sh%d'%i; ak=L(a); disc(J,ak,.2,.4,(964,720),flip=M[1:,1:]); tag('piston2')
        q=lambda uv,x=.3:L(V(x,*P2(uv,x)))
        for s in (-1,1):
            W=V(s*.75,1,1); cyl(J,q((899,577))*W,q((905,595))*W,.12,'joint',n=12); cyl(J,q((905,595))*W,q((930,652))*W,.115,'joint',n=12); cyl(J,q((930,652))*W,q((950,697))*W,.06,'rail',n=10); cyl(J,q((950,697))*W,q((958,712))*W,.1,'joint',n=10)
        tag('ankle'); c=q((1030,722),0); c=c-V(0,.06,0); cyl(J,c-V(.2,0,0),c+V(.2,0,0),.17,'joint',n=16); cyl(J,c-V(.1,0,0),c+V(.1,0,0),.18,'dark',n=16); tag('core'); box(J,(0,.16,.05),(.5,.55,.7),'dark',.06); tag('ankle'); box(J,ak*V(1,1,.97)+V(0,.05,0),(.5,.34,.4),'dark',.06)
        tag('core'); cyl('an%d'%i,(0,0,-.12),(0,0,-.62),.2,'dark',.36,n=12); cyl('an%d'%i,(0,.12,0),(0,.2,-.3),.2,'joint',n=12); tag()
    return L,M,k
HEAD0=(0,.5,.12); SH0=(2.3,-.1,2.15)
def onplane(g,v,uv,x):
    """그 방향 그림의 점이 x=값 평면에서 어디인가 → (y,z)"""
    c=S[g]['cam'][v]; M=cam(*c[:3])[:2]; b=np.array(uv,float)-np.array(c[3:])-M[:,0]*x; return np.linalg.solve(M[:,1:],b)
