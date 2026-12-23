"""중력장 바닥 이펙트 시트. usage: fx.py <assets>  → fx_core_grav (176x112, 8장 고리 + 10장 붕괴, 6열)"""
import sys,numpy as np; from PIL import Image
W,H,RX=176,112,80; N0,N1=8,10; RY=RX*.62
y,x=np.mgrid[:H,:W]; X=(x+.5-W/2)/RX; Y=(y+.5-H/2)/RY; r=np.hypot(X,Y); a=np.arctan2(Y,X)
PAL=np.array([(12,8,34),(26,16,74),(46,30,132),(78,52,204),(124,96,255),(186,170,255),(240,236,255)])
rng=np.random.default_rng(3); PH=rng.random((64,3)); B4=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16-.47; D=np.tile(B4,(H//4+1,W//4+1))[:H,:W]
def put(v,al):   # v 0~6 밝기, al 0~1 불투명 (디더)
    i=np.clip(np.floor(v+D*.9+.5),0,6).astype(int); o=np.zeros((H,W,4),np.uint8); o[...,:3]=PAL[i]; o[...,3]=np.where(al+D*.35>.5,np.clip(150+i*18,0,255),0); return o
def spark(o,k,t,n,rs):
    for j in range(n):
        p=(t+PH[j,0])%1; R=(1-p)**rs*1.05; q=PH[j,1]*6.283+p*2.2
        for s in range(3):
            RR=min(1.08,R+s*.03); xx=int(W/2+np.cos(q-s*.05)*RR*RX); yy=int(H/2+np.sin(q-s*.05)*RR*RY)
            if 0<=xx<W and 0<=yy<H: o[yy,xx]=(*PAL[6-s*2 if p>.15 else 4],255)
F=[]
for f in range(N0):   # 안쪽으로 감기는 소용돌이
    t=f/N0; sp=np.sin(3*a+9*np.log(r+.12)+2*np.pi*t); band=np.clip(sp-.35,0,1)*1.6; ring=np.exp(-((r-.97)/.035)**2)
    pit=np.exp(-(r/.42)**2); inr=sum(np.exp(-((r-(1-((t+j/3)%1))**.8*.95)/.03)**2)*.8 for j in range(3))
    v=1.2+band*3.2*(r<1)*(.3+r)+inr*2.4-pit*2.6+ring*4.4; al=np.where(r<1.01,.42+band*.5+inr*.5+pit*.6+ring,0)
    o=put(v,al); spark(o,f,t,26,.7); F.append(o)
for f in range(N1):   # 붕괴: 바닥이 꺼지고(어두운 구덩이) 가운데로 압살, 금 간 자국
    t=(f+.5)/N1; k=1-(1-min(1,t/.35))**3; w=max(0,(t-.35)/.65); th=.5+.5*np.sin(a*7+np.sin(a*3)*2); crack=(np.abs(np.sin(a*4.5+np.sin(r*9)*.5))<.07+.05*(1-r))&(r<.98)&(r>.12)
    shock=np.exp(-((r-(1-k)*.95)/.07)**2)*(1-w); dep=r<.92-.06*th; wall=dep&(Y<-.12)&(r>.74)
    v=.2+shock*6.5+crack*(4.6*(1-w)+.8)+wall*(2.2*(1-w)+.4)+np.exp(-(r/(.3*(1-t)+.02))**2)*7*(1-w)**2; al=np.where(dep,.9*(1-w**1.6),0)+shock*.8+crack*(1-w)*.7; al=np.where(r>1.03,0,al)
    o=put(v,al); F.append(o)
C=6; R=-(-len(F)//C); S=np.zeros((R*H,C*W,4),np.uint8)
for i,o in enumerate(F): S[i//C*H:(i//C+1)*H,i%C*W:(i%C+1)*W]=o
Image.fromarray(S).save(f'{sys.argv[1]}/fx_core_grav.png',optimize=True); print(S.shape,len(F))
