"""중력장 이펙트 시트. usage: fx.py <assets>
fx_core_grav  (160x112, 28장): 땅이 조각나 가라앉음 0~15 → 무너짐 16~27. 바닥 그림(ground_tower)을 조각마다 다른 깊이로 내려 그린다
fx_core_wall  (160x176, 44장): 테두리에 서는 원기둥. 앞면 0~21, 뒷면 22~43 (각각 예고 16장 + 붕괴 6장). 속은 비어 있다"""
import sys,numpy as np; from PIL import Image
A=sys.argv[1]; W,H=160,112; RX,RY=72,72*.62; CX,CY=80,56; NS,NC=16,12; WH=176; BY=WH-H+CY; HW=60; NW=6
rng=np.random.default_rng(11); B4=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16-.47
G=np.array(Image.open(f'{A}/ground_tower.png').convert('RGB')).astype(float)
y,x=np.mgrid[:H,:W]; X=(x+.5-CX)/RX; Y=(y+.5-CY)/RY; R=np.hypot(X,Y); INS=R<1
sm=lambda t:np.clip(t,0,1)**2*(3-2*np.clip(t,0,1))
# 바닥 조각: 가운데는 잘게, 바깥은 크게
P=[(0,0)]+[(q*np.cos(a+o),q*np.sin(a+o)) for q,n,o in ((.34,6,.2),(.68,10,.5),(1.0,13,.1)) for a in np.arange(n)*2*np.pi/n]; P=np.array(P)+rng.normal(0,.055,(len(P),2))
wob=.035*np.sin(X*19+Y*7)+.03*np.sin(Y*23-X*9); DS=np.hypot(X[...,None]+wob[...,None]-P[:,0],Y[...,None]+wob[...,None]*.8-P[:,1]); o=np.sort(DS,-1); ID=DS.argmin(-1); GAP=o[...,1]-o[...,0]
pr=np.hypot(*P.T); K0=.06+.24*pr+rng.random(len(P))*.09; DM=15+25*np.clip(1-pr,0,1)+rng.random(len(P))*7; TI=rng.normal(0,4.2,(len(P),2))   # 시작 때, 깊이, 기울기
VIO=np.array([(14,8,36),(34,20,92),(70,46,176),(118,86,248),(178,158,255),(240,234,255)],float)
def ramp(v): v=np.clip(v,0,5); i=np.minimum(v.astype(int),4); f=(v-i)[...,None]; return VIO[i]*(1-f)+VIO[i+1]*f
def quant(c,n=20): d=np.tile(B4,(c.shape[0]//4+1,c.shape[1]//4+1))[:c.shape[0],:c.shape[1],None]; return np.clip(np.round((c+d*n*.5)/n)*n,0,255)
FL=G[(y+232)%G.shape[0],(x+196)%G.shape[1]]
def pit(k,t):
    """k: 예고 진행 0~1, t: 붕괴 진행 0~1"""
    e=np.clip((k-K0)/(1-K0),0,1); d=DM*e**1.35; tl=TI*e[:,None]
    if t>0: d=d+120*np.clip(t*1.25-.25*pr[:]*.6,0,1)**1.6
    dep=d[ID]+(tl[ID,0]*(X-P[ID,0])+tl[ID,1]*(Y-P[ID,1]))*(d[ID]>1); dep=np.where(INS,np.maximum(0,np.round(dep)),0).astype(int)
    img=np.zeros((H,W,3)); al=np.zeros((H,W)); crk=sm((k*1.8-R*.55)/.3)*(1-.62*sm((k-.35)/.4))*(1-sm((t-.3)/.4))
    for i in range(W):
        rows=np.nonzero(INS[:,i])[0]
        if not len(rows): continue
        y0,y1=rows[0],rows[-1]; prev=y0-1; pd=0
        for j in rows:
            dd=dep[j,i]; s=j+dd
            if s>prev+1:   # 드러난 벽: 위쪽은 보랏빛, 깊을수록 어둠
                for q in range(max(y0,prev+1),min(s,y1+1)):
                    z=q-prev-1+pd; v=2.7*np.exp(-z/8)+.12+(.5 if (i*7+ID[j,i]*3)%5==0 else 0)*np.exp(-z/16)-(.45 if z%6==5 else 0); img[q,i]=ramp(np.array(v*(1-.75*sm(np.array(t/.8))))); al[q,i]=1
            if y0<=s<=y1:
                sh=np.exp(-dd/30.); c=FL[j,i]*(.42+.58*sh)*(1-.9*t)+np.array([14,6,40])*(1-sh)*(1-t); g=GAP[j,i]
                if g<.05 and crk[j,i]>0: c=c*(1-crk[j,i])+ramp(np.array(.9+2.9*crk[j,i]*(1-g/.05)))*crk[j,i]
                elif g<.10 and dd>0: c=c*(1+.45*sh)+6   # 깨진 모서리의 밝은 깎임
                img[s,i]=c; al[s,i]=1 if dd>0 or g<.05*min(1,crk[j,i]*1.6) else 0
            prev=max(prev,s) if s>prev else s; pd=dd
    # 테두리 안쪽 보랏빛
    rim=np.exp(-((R-.985)/.03)**2)*INS*np.clip(k*4,0,1)*(1-t); m=rim>.35; img=np.where((rim>.05)[...,None],img*(1-rim[...,None])+ramp(1.8+1.7*rim)*rim[...,None],img); al=np.maximum(al,m)
    if t>0:
        a=np.arctan2(Y,X); fl=np.exp(-(R/(.62*(1-t)+.03))**2)*(1-sm((t-.15)/.45)); ry=(np.abs(np.sin(a*9+np.sin(a*4)*1.3))<.16)&(R>.12)&(R<1-.75*t); fl=fl+ry*.55*(1-sm((t-.1)/.4)); c=ramp(5*np.clip(fl*1.25,0,1)); f=np.clip(fl*1.3,0,1)[...,None]*INS[...,None]; img=img*(1-f)+c*f; al=np.where(INS,1,al)
        cl=sm((t-.55)/.45); edge=1.03*(1-cl); al=np.where(R>edge,0,al); ring=(np.abs(R-edge)<.035)&(cl>0)&(cl<1); img[ring]=VIO[4]; al[ring]=1   # 바닥이 다시 닫힌다
    img=quant(img,10); o=np.zeros((H,W,4),np.uint8); o[...,:3]=img; o[...,3]=np.where(al>.5,255,0); return o
def wall(k,t,front):
    """k: 예고 0~1 (빛 띠가 바닥에서 꼭대기까지 오르면 붕괴), t: 붕괴 0~1. 면은 옅은 줄무늬뿐이고 테두리가 밝다"""
    yy,xx=np.mgrid[:WH,:W]; u=(xx+.5-CX)/RX; ok=np.abs(u)<1; c=np.sqrt(np.clip(1-u*u,0,1)); up=1-(1-min(1,k/.2))**3; up*=1+.10*np.sin(min(1,k/.34)*np.pi); h=max(1.,HW*up*(1-sm(np.array(t/.75))))
    base=BY+(1 if front else -1)*RY*c; z=base-(yy+.5); v=np.zeros((WH,W)); a=np.zeros((WH,W)); inn=ok&(z>=0)&(z<=h); th=np.arcsin(np.clip(u,-1,1))*(1 if front else -1)
    seg=np.floor((th+np.pi/2)/np.pi*26); hs=np.mod(np.sin(seg*12.9898+(3 if front else 9))*43758.5453,1); zz=z/h
    st=(np.mod((th+np.pi/2)/np.pi*26,1)<.30)&(np.mod(z*.03-k*(1.2+hs)-hs,1)<.45+.25*hs)
    side=np.clip((np.abs(u)-.80)/.2,0,1)**1.4
    a=np.where(inn,.10*(1-zz)+.05+side*.42+st*(.30+.25*hs)*(1-.6*zz),0); v=np.where(inn,1.9+side*1.2+st*.9,0)
    lim=lambda q,w: ok&(np.abs(z-q)<=w)
    b=k*h if t<=0 else h; bd=inn&(z<b)&(z>b-9); a=np.where(bd,np.maximum(a,.55*(1-(b-z)/9)),a); v=np.where(bd,np.maximum(v,2.9),v); m=lim(b,.8)&(k<1); a[m]=.9; v[m]=3.9   # 차오르는 띠
    m=lim(h,1.15); a[m]=.9; v[m]=3.25; m=lim(0,1.15); a[m]=.9; v[m]=3.1 if t<=0 else 4.2
    for j in range(7):   # 벽을 타고 오르는 조각
        q=np.mod(np.sin(j*7.7+(1 if front else 5))*999.1,1); p=np.mod(k*1.3+q*3,1); X0=CX+(q*2-1)*RX*.95; yb=BY+(1 if front else -1)*RY*np.sqrt(max(0,1-(q*2-1)**2))-p*(h+6); m=(np.abs(xx-X0)<1.2)&(np.abs(yy-yb)<1.2+j%2); a[m]=.8; v[m]=3.9
    if t>0: a*=(1-sm(np.array((t-.45)/.55))); v=v+1.2*(1-t)
    a=np.where(a>0,np.round(a*8)/8,0); o=np.zeros((WH,W,4),np.uint8); o[...,:3]=quant(ramp(v),12); o[...,3]=np.clip(a*255,0,255); return o
def sheet(F,C,name):
    h,w=F[0].shape[:2]; S=np.zeros((-(-len(F)//C)*h,C*w,4),np.uint8)
    for i,o in enumerate(F): S[i//C*h:(i//C+1)*h,i%C*w:(i%C+1)*w]=o
    Image.fromarray(S).save(f'{A}/{name}.png',optimize=True); print(name,S.shape,len(F))
if __name__=='__main__':
    PI=[pit((f+.5)/NS,0) for f in range(NS)]+[pit(1,(f+.5)/NC) for f in range(NC)]; WA=[[wall((f+.5)/NS,0,fr) for f in range(NS)]+[wall(1,(f+.5)/NW,fr) for f in range(NW)] for fr in (True,False)]
    sheet(PI,7,'fx_core_grav'); sheet(WA[0]+WA[1],8,'fx_core_wall')
    if len(sys.argv)>2:   # 겹친 모습 확인
        bg=np.tile(G,(2,2,1)); out=[]
        for f in (0,2,4,6,8,10,12,15,16,17,18,20,22,24,26,27):
            c=bg[120:120+WH+10,100:100+W+16].copy(); fw=None if f>=NS+NW*2 else min(f,NS)+max(0,f-NS)//2
            def put(o,oy,add): a=o[...,3:]/255.; r=c[oy:oy+o.shape[0],8:8+W]; r[:]=np.minimum(255,r+o[...,:3]*a) if add else r*(1-a)+o[...,:3]*a
            put(PI[f],WH-H,False)
            if fw is not None: put(WA[1][fw],0,True)
            if fw is not None: put(WA[0][fw],0,True)
            out.append(c)
        Z=np.concatenate([np.concatenate(out[i:i+4],1) for i in range(0,16,4)]).astype(np.uint8); im=Image.fromarray(Z); im.resize((im.width*2,im.height*2),0).save(sys.argv[2])
