"""중력장 이펙트 시트. usage: fx.py <assets> [확인용 그림]
시전: 바닥에 빗금 고리 + 조여 드는 흰 테두리 + 커지는 그림자 → 원기둥이 위에서 떨어져 찍고 땅속으로 사라짐 → 이미 파인 구덩이, 떠오르는 돌
fx_core_grav   (160x112, 38장): 바닥. 시전 0~15, 찍힘 16~17, 구덩이 18~37
fx_core_wall   (160x208, 14장): 원기둥(더하기 합성). 앞면 0~6, 뒷면 7~13. 떨어짐 2장, 바닥에 닿음 1장, 땅속으로 4장
fx_core_debris (160x160, 16장): 떠올랐다 떨어지는 돌과 앞쪽 테두리 먼지"""
import sys,numpy as np; from PIL import Image
A=sys.argv[1]; W,H=160,112; RX,RY=72,72*.62; CX,CY=80,56; NS,NI,NC=16,2,20; WH=208; BY=WH-H+CY; NW=7; DH=160; DY=DH-H+CY; ND=16
rng=np.random.default_rng(11); B4=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16-.47
G=np.array(Image.open(f'{A}/ground_tower.png').convert('RGB')).astype(float)
y,x=np.mgrid[:H,:W]; X=(x+.5-CX)/RX; Y=(y+.5-CY)/RY; R=np.hypot(X,Y); TH=np.arctan2(Y,X); INS=R<1
def sm(t): t=np.clip(t,0,1); return t*t*(3-2*t)
VIO=np.array([(14,8,36),(34,20,92),(70,46,176),(118,86,248),(178,158,255),(240,234,255)],float)
def ramp(v): v=np.clip(v,0,5); i=np.minimum(v.astype(int),4); f=(v-i)[...,None]; return VIO[i]*(1-f)+VIO[i+1]*f
def dith(h,w): return np.tile(B4,(h//4+1,w//4+1))[:h,:w]
def quant(c,n=20): d=dith(*c.shape[:2])[...,None]; return np.clip(np.round((c+d*n*.5)/n)*n,0,255)
def out(c,a,n=10): o=np.zeros((*a.shape,4),np.uint8); o[...,:3]=quant(c,n); o[...,3]=np.clip(a*255,0,255); return o
FL=G[(y+232)%G.shape[0],(x+196)%G.shape[1]]
# 바닥 금: 조각 경계
P=[(0,0)]+[(q*np.cos(a+o),q*np.sin(a+o)) for q,n,o in ((.34,6,.2),(.68,10,.5),(1.0,13,.1)) for a in np.arange(n)*2*np.pi/n]; P=np.array(P)+rng.normal(0,.055,(len(P),2))
wob=.035*np.sin(X*19+Y*7)+.03*np.sin(Y*23-X*9); DS=np.sort(np.hypot(X[...,None]+wob[...,None]-P[:,0],Y[...,None]+wob[...,None]*.8-P[:,1]),-1); GAP=DS[...,1]-DS[...,0]
def warn(k):
    """시전 0~1"""
    c=FL.copy(); a=np.zeros((H,W)); on=sm(k/.12)
    sh=.12+.86*k**1.5; s=(1-sm((R-sh+.16)/.2))*INS; m=s+dith(H,W)*.55>.5   # 떨어지는 원기둥의 그림자
    c=np.where(m[...,None],FL*(.42-.2*k)+np.array([10,5,30])*(.4+.6*k),c); a=np.where(m,.55+.35*k,a)
    ck=(GAP<.05)&INS&(R<k*1.25)&(R>.03); e=1-GAP/.05; c[ck]=ramp((.6+2.2*k)*e+.5)[ck]; a[ck]=1   # 눌려서 번지는 금
    b=(R>.72)&(R<.93); n=44; ph=np.mod(TH/(2*np.pi)*n+(R-.72)*7+k*5,1); tooth=ph<.62; g=.5+.5*np.sin(TH*2+k*9)   # 빗금 고리
    v=1.9+1.0*k+.5*g; c=np.where((b&tooth)[...,None],ramp(v),c); a=np.where(b&tooth,(.62+.3*k)*on,a); a=np.where(b&~tooth,np.maximum(a,.34*on),a); c=np.where((b&~tooth)[...,None],ramp(np.full((H,W),1.3+.5*k)),c)
    for q in (.72,.93): m=np.abs(R-q)<.012; c[m]=ramp(np.array(3.1+.6*k)); a[m]=on
    q=1.0+.085*(1-sm((k-.12)/.6)); w=.007+.014*sm((k-.3)/.6); m=(np.abs(R-q)<w)&(k>.12); c[m]=ramp(np.array(4.2+.8*k)); a[m]=1   # 조여 드는 흰 테두리
    if k>.86: m=INS&(R>.93); c[m]=c[m]*.5+ramp(np.array(4.))*.5; a[m]=np.maximum(a[m],.55)
    return out(c,a,12)
def flame(q,amp,n,s):
    """불꽃처럼 삐죽한 고리의 바깥 경계"""
    z=0
    for m,k in ((n,1.),(n*2+5,.45)):
        a=(TH+np.pi)/(2*np.pi)*m+.6*(R-q)/amp*np.sign(np.cos(TH)); i=np.floor(a); f=a-i; h=np.mod(np.sin(i*91.7+s*13.1+m)*43758.5,1); z=np.maximum(z,k*(.12+1.1*h**3)*(1-np.abs(2*f-1))**1.5)
    return q+amp*z
def impact(i):
    """찍히는 두 장: 안은 검게 죽고 불꽃 고리만 남는다"""
    c=np.zeros((H,W,3))+np.array([9,4,22]); a=np.where(R<.985,1.,0); up=1+.5*np.clip(-Y,0,1)
    for q0,q1,am,n,s in ((.965-.02*i,.995,.17,38,1+i),(.50+.12*i,.525+.12*i,.17,22,5+i)):
        m=(R>q0)&(R<flame(q1,am*up,n,s)); c[m]=ramp(np.where(R>q0+.02,5.,3.4))[m]; a[m]=1
    m=INS&(R<.47+.12*i)&(np.abs(np.sin(TH*9+np.sin(TH*4)*1.3))<.10)&(R>.16+.1*i); c[m]=VIO[4]; return out(c,a,10)
# 구덩이: 가파른 벽 + 부서진 바닥을 화면에 투영. 화면 줄마다 카메라에서 가장 가까운 표면 점을 찾는다
FI=8; yy=(np.arange(H*FI)+.5)/FI; DP=31.; FR=.70
_n=[rng.random(512) for _ in range(6)]
def an(t,f,o=0):
    """각도를 따라 도는 잡음"""
    k=(t+np.pi)/(2*np.pi)*f; i=np.floor(k).astype(int); q=k-i; q=q*q*(3-2*q); return _n[o][i%f]*(1-q)+_n[o][(i+1)%f]*q
SL=rng.uniform(-.8,.8,(46,2)); SV=rng.random(46); ST=rng.normal(0,1,(46,2))   # 바닥에 깨져 눌린 판
def crater(t,blur):
    """t: 파인 뒤 0~1. 처음 몇 장은 위아래로 번진다(blur)"""
    c=np.zeros((H,W,3)); a=np.zeros((H,W)); hot=1-sm(t/.5)
    for i in range(W):
        u=(i+.5-CX)/RX
        if abs(u)>=1: continue
        w=(yy-CY)/RY; th=np.arctan2(w,u); r=np.hypot(u,w)/(1-.035*an(th,37,0)*an(th,11,1)*2)
        pr=np.clip((1-r)/(1-FR),0,1); st=pr+.10*(an(th,29,2)-.5)*np.sin(pr*np.pi)+.07*np.sin(pr*9+an(th,17,3)*9)*np.sin(pr*np.pi); d=np.where(r<1,DP*np.clip(st,0,1)**.62*(.93+.14*an(th,13,4)),0); s=yy+d
        ins=np.nonzero(r<1)[0]
        if not len(ins): continue
        y0,y1=yy[ins[0]],yy[ins[-1]]   # 앞쪽 테두리보다 아래는 땅에 가려 안 보인다
        for j in range(int(np.ceil(y0-.5)),int(y1+.5)):
            f=np.nonzero((s[:-1]-(j+.5))*(s[1:]-(j+.5))<=0)[0]; f=f[r[f]<1]
            if not len(f): continue
            e=f[-1]; rr,tt,dd=r[e],th[e],np.clip(d[e]/DP,0,1); sx,sy=rr*np.cos(tt),rr*np.sin(tt)
            shade=tt>-.95+.35*(an(np.array(tt),41,5)-.5)*2+.30*dd   # 오른쪽 벽은 통째로 그늘
            if rr>FR+.02:
                fine=an(np.array(tt),173,1); mid=an(np.array(tt),61,3); crk=(fine>.80)&(dd<.25+.85*mid); lg=.62+.38*np.cos(tt-3.6)
                k=(lg*(1.06-.62*dd)+.30*(mid-.5))*(.45 if shade and tt<1.7 else 1)*(.42 if crk else 1)*(1.18 if fine<.16 else 1)
                col=np.array([116,108,140.])*np.clip(k,.05,1.3)
                if j-y0<1.4+1.2*fine: col=col*.45+np.array([150,146,182.])*(.28 if shade and tt<1.7 else .62)
            else:
                q=np.hypot(SL[:,0]-sx,SL[:,1]-sy); o=np.argsort(q)[:2]; g=q[o[1]]-q[o[0]]; tl=.5+.32*np.clip(ST[o[0]]@np.array([sx-SL[o[0],0],sy-SL[o[0],1]])*6,-1,1)
                k=(.20+.40*SV[o[0]]*tl)*(.55 if sx>.12+.12*np.sin(sy*9) else 1); col=np.array([98,94,128.])*k
                if g<.045: col=col*.25+np.array([112,78,250.])*(.15+.85*hot)*.75   # 깨진 틈에 남은 빛
                col*=.75+.35*np.clip((sy+.2),0,1)
            col=col+np.array([66,40,170.])*(dd**1.5)*(.10+.50*hot); c[j,i]=col*(.55 if y1-j<3.5 else 1); a[j,i]=1
        j=int(y1+.5)
        if j<H: c[j,i]=np.array([96,94,122.])+np.array([60,40,120.])*hot*.6; a[j,i]=1
    if blur:
        z=np.zeros_like(c); n=0
        for o in range(-blur,blur+1): q=np.roll(c,o,0); m=np.roll(a,o,0)[...,None]; z+=q*m+c*(1-m); n+=1
        c=np.where(a[...,None]>0,z/n+np.array([30,20,70])*blur/5,c)
    ck=(R>=.985)&(a<1)&(R<1.0+.13*an(TH,31,2)**2)&(np.abs(np.mod(TH/(2*np.pi)*27+.3*np.sin(R*60),1)-.5)<.06); c[ck]=(10,8,20); a[ck]=1   # 바깥으로 번진 금
    e=sm((t-.74)/.26); a=np.where(dith(H,W)+.47<e*1.02,0,a) if e>0 else a; return out(c,a,8)
def wall(i,front):
    """원기둥: 0~1 떨어짐, 2 바닥에 닿음, 3~6 땅속으로. 속은 비고 테두리와 옅은 세로 줄만 있다"""
    lo,hi,tail=[(58,112,1),(24,104,1),(0,92,0),(0,54,0),(0,25,0),(0,8,0),(0,0,0)][i]
    yy,xx=np.mgrid[:WH,:W]; u=(xx+.5-CX)/RX; ok=np.abs(u)<1; cc=np.sqrt(np.clip(1-u*u,0,1)); base=BY+(1 if front else -1)*RY*cc; z=base-(yy+.5); v=np.zeros((WH,W)); a=np.zeros((WH,W))
    th=np.arcsin(np.clip(u,-1,1))*(1 if front else -1); seg=np.floor((th+np.pi/2)/np.pi*30); hs=np.mod(np.sin(seg*12.9898+(3 if front else 9)+i*2.1)*43758.5453,1); st=np.mod((th+np.pi/2)/np.pi*30,1)<.34
    inn=ok&(z>=lo)&(z<=hi); p=np.clip((z-lo)/max(1,hi-lo),0,1); fade=(1-p)**.9 if tail else 1.
    side=np.clip((np.abs(u)-.82)/.18,0,1)**1.4; ln=st&(p<.35+.65*hs)
    a=np.where(inn,(.07+side*.5+ln*(.34+.3*hs))*fade,0); v=np.where(inn,2.0+side*1.3+ln*1.1,0)
    if i>2:   # 땅속으로 빨려 들어가는 세로 잔상
        m=ok&(z>hi)&(z<hi+34*(.3+hs)*(1-(i-3)*.18))&st&(hs>.45); a[m]=(.42*(1-(z-hi)/50))[m]; v[m]=2.7
    ring=lambda q,w,al,vv: (np.where(ok&(np.abs(z-q)<=w),True,False),al,vv)
    for m,al,vv in [ring(lo,2.2 if i<3 else 1.4,1,4.7 if i<3 else 3.8)]+([ring(hi,1.3,.95,3.9)] if not tail else []): a[m]=al*(1 if i<6 else .6); v[m]=vv
    if i<2: m=ok&(z>lo)&(z<lo+10); a[m]=np.maximum(a[m],.5*(1-(z[m]-lo)/10)); v[m]=np.maximum(v[m],3.2)
    if i==2: m=ok&(z>0)&(z<16); a[m]=np.maximum(a[m],.75*(1-z[m]/16)); v[m]=np.maximum(v[m],3.8)
    a=np.where(a>0,np.round(a*8)/8,0); return out(ramp(v),a,12)
RK=[]
for n in range(54):
    t=rng.uniform(0,2*np.pi); q=rng.uniform(.55,1.04)**.6; RK.append(dict(x=CX+np.cos(t)*RX*q,y=DY+np.sin(t)*RY*q,h=rng.uniform(16,62)*(1.1-.3*q),d=rng.uniform(0,.10),s=rng.choice([1,1.4,2,2.6,3.4],p=[.3,.28,.22,.13,.07]),r=rng.uniform(0,3),w=rng.uniform(-3,3),dx=np.cos(t)*rng.uniform(0,7),life=rng.uniform(.7,.98)))
PF=[dict(t=rng.uniform(.12,.88)*np.pi,s=rng.uniform(4,10),d=rng.uniform(0,.16),o=rng.uniform(.97,1.06)) for _ in range(20)]
def debris(t):
    c=np.zeros((DH,W,3)); a=np.zeros((DH,W)); yy,xx=np.mgrid[:DH,:W]; xx=xx+.5; yy=yy+.5
    for p in PF:   # 앞쪽 테두리에 뭉치는 먼지
        k=(t-p['d'])/.62
        if not 0<k<1: continue
        o=p['o']+.09*sm(np.array(k*1.4)); X0,Y0=CX+np.cos(p['t'])*RX*o,DY+np.sin(p['t'])*RY*o-3-5*k; s=p['s']*(.55+.6*sm(np.array(k*2)))*(1-.45*k); d=np.hypot(xx-X0,(yy-Y0)*1.2)/s; m=(d<1)&(dith(DH,W)+.47>=(k-.5)*2)
        l=(xx-X0)*-.5+(yy-Y0)*-.8; c[m]=np.where((l>s*.25)[...,None],np.array([104,98,134.]),np.array([74,68,100.]))[m]; a[m]=np.maximum(a[m],np.where(d>.72,.45,.72)[m])
    for p in RK:   # 돌: 훅 떠서 머물다 떨어진다
        k=(t-p['d'])/p['life']
        if not 0<k<1: continue
        h=p['h']*(1-(1-min(1,k/.45))**3) if k<.62 else p['h']*(1-((k-.62)/.38)**2); X0=p['x']+p['dx']*k; Y0=p['y']-h
        g=p['r']+p['w']*k; dx,dy=xx-X0,yy-Y0; q=dx*np.cos(g)+dy*np.sin(g); w=-dx*np.sin(g)+dy*np.cos(g); s=p['s']; m=(np.abs(q)<s)&(np.abs(w)<s*.8)&(np.abs(q)+np.abs(w)<s*1.35); l=dx*-.5+dy*-.8
        c[m]=np.where((l>s*.2)[...,None],np.array([150,146,184.]),np.where((l>-s*.35)[...,None],np.array([84,80,112.]),np.array([40,34,62.])))[m]; a[m]=1
        if s>2: m2=m&(l<-s*.7); c[m2]=(96,70,210)   # 아래에서 받는 보랏빛
    return out(c,a,8)
def sheet(F,C,name):
    h,w=F[0].shape[:2]; S=np.zeros((-(-len(F)//C)*h,C*w,4),np.uint8)
    for i,o in enumerate(F): S[i//C*h:(i//C+1)*h,i%C*w:(i%C+1)*w]=o
    Image.fromarray(S).save(f'{A}/{name}.png',optimize=True); print(name,S.shape,len(F))
if __name__=='__main__':
    PI=[warn((f+.5)/NS) for f in range(NS)]+[impact(i) for i in range(NI)]+[crater((f+.5)/NC,(5,3,1)[f] if f<3 else 0) for f in range(NC)]
    WA=[[wall(i,fr) for i in range(NW)] for fr in (True,False)]; DB=[debris((f+.5)/ND) for f in range(ND)]
    sheet(PI,7,'fx_core_grav'); sheet(WA[0]+WA[1],7,'fx_core_wall'); sheet(DB,8,'fx_core_debris')
    if len(sys.argv)>2:   # 겹친 모습 확인: (바닥, 원기둥, 돌)
        bg=np.tile(G,(2,2,1)); T=[(0,None,None),(5,None,None),(10,None,None),(15,None,None),(15,0,None),(15,1,None),(16,2,0),(17,3,1),(18,4,2),(18,5,2),(19,6,3),(21,None,5),(24,None,8),(28,None,11),(32,None,14),(35,None,None)]; res=[]
        for f,w,d in T:
            c=bg[120:120+WH+10,100:100+W+16].copy()
            def put(o,oy,add): a=o[...,3:]/255.; r=c[oy:oy+o.shape[0],8:8+W]; r[:]=np.minimum(255,r+o[...,:3]*a) if add else r*(1-a)+o[...,:3]*a
            put(PI[f],WH-H,False)
            if w is not None: put(WA[1][w],0,True)
            if d is not None: put(DB[d],WH-DH,False)
            if w is not None: put(WA[0][w],0,True)
            res.append(c)
        Z=np.concatenate([np.concatenate(res[i:i+4],1) for i in range(0,16,4)]).astype(np.uint8); im=Image.fromarray(Z); im.resize((im.width*2,im.height*2),0).save(sys.argv[2])
