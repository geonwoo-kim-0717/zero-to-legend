"""고해상도 8방향 시트(1920x1080, 3x3칸, 분홍 배경) -> 투영용 4배 텍스처. 80px 원본 실루엣에 크기·자리를 맞춘다. usage: tex_hi.py <who> <sheet> <flip/cell map은 아래>"""
import sys
from heads import *
import cv2
w,sh=sys.argv[1:3]; K=4
# 방향: (행, 열, 좌우 반전). 여자 시트는 오른쪽 아래 칸이 손상돼 왼쪽 아래를 뒤집고, 남자 시트는 칸마다 가운데를 본다. 남자 se는 큰 단독 그림
CELL={'girl':dict(nw=(0,0,0),n=(0,1,0),ne=(0,2,0),e=(1,0,0),w=(1,2,0),sw=(2,0,0),s=(2,1,0),se=(2,0,1)),
      'zero':dict(ne=(0,0,0),n=(0,1,0),nw=(0,2,0),e=(1,0,0),w=(1,2,0),se=None,s=(2,1,0),sw=(2,2,0))}[w]
S=np.array(Image.open(sh).convert('RGB')).astype(int)
def cell(S,row,col):
    if row is not None:
        h,ww=S.shape[0]/3,S.shape[1]/3; g=4 if w=='zero' else 0; x0=0; 
        if w=='girl': ww=S.shape[1]/5.2; x0=S.shape[1]/2-1.5*ww   # 여자 시트는 칸이 가운데로 모여 있다
        S=S[round(row*h)+g:round((row+1)*h)-g,round(x0+col*ww)+g:round(x0+(col+1)*ww)-g]
    r,g_,b=S[...,0],S[...,1],S[...,2]; key=(np.minimum(r,b)-g_>70)&(r>110)&(b>110); m=nd.binary_opening(~key,np.ones((3,3)))
    lab,n=nd.label(m,np.ones((3,3))); sz=nd.sum(m,lab,range(1,n+1)); i=int(np.argmax(sz))+1; sl=nd.find_objects(lab)[i-1]; return (lab==i)[sl],S[sl].astype(np.uint8)
os.makedirs('tex',exist_ok=True); prev=[]
for d,c in CELL.items():
    fl=0
    if c is None: m,im=cell(np.array(Image.open(f'src/single_{w}_{d}.jpg').convert('RGB')).astype(int),None,None)
    else: m,im=cell(S,c[0],c[1]); fl=c[2]
    if fl: im=im[:,::-1]; m=m[:,::-1]
    # 80px 원본 실루엣
    src=FLIP.get((w,d),d); q=np.array(Image.open(f'{A}{w}/{w}_idle_{src}_00.png').convert('RGBA')); o=AN[w][f'idle_{src}']['origin']; ox,oy=round(o[0]*q.shape[1]),round(o[1]*q.shape[0])
    if src!=d: q=q[:,::-1]; ox=q.shape[1]-ox
    T=np.zeros((H,W),np.float32); T[FY-oy:FY-oy+q.shape[0],FX-ox:FX-ox+q.shape[1]]=q[...,3]>128
    best=None; ys,xs=np.nonzero(T); h0=ys.max()-ys.min()+1; mf=m.astype(np.float32)
    for sc in np.linspace(.95,1.05,11):
        s=h0*sc/m.shape[0]; M=cv2.resize(mf,(round(m.shape[1]*s),round(m.shape[0]*s)),interpolation=cv2.INTER_AREA)
        P=np.pad(T,20); R=cv2.matchTemplate(P,M,cv2.TM_CCORR); inter=R.max(); y,x=np.unravel_index(R.argmax(),R.shape); iou=inter/(T.sum()+M.sum()-inter)
        if best is None or iou>best[0]: best=(iou,s,x-20,y-20)
    iou,s,x,y=best
    A2=np.float32([[s*K,0,x*K],[0,s*K,y*K]])
    # 외곽선(약 4px)과 분홍 번짐을 떼고 안쪽 색으로 메운 뒤 옮긴다
    core=nd.binary_erosion(m,np.ones((3,3)),iterations=max(2,round(m.shape[0]/80))); q3=im.astype(int); core&=~nd.binary_dilation(np.minimum(q3[...,0],q3[...,2])-q3[...,1]>20,iterations=1); ix=nd.distance_transform_edt(~core,return_indices=True)[1]; fill=im[ix[0],ix[1]]
    t=cv2.warpAffine(fill,A2,(W*K,H*K),flags=cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE); tm=cv2.warpAffine(core.astype(np.uint8),A2,(W*K,H*K),flags=cv2.INTER_NEAREST)>0
    # 머리 지우기
    h,_,hx,hy=head(w,d); hm=np.zeros((H,W),bool); hm[FY-hy:FY-hy+h.shape[0],FX-hx:FX-hx+h.shape[1]]=h[...,3]>0; hm=hm.repeat(K,0).repeat(K,1); hm=nd.binary_dilation(hm,iterations=5)
    f=t.astype(int); hair=(f.mean(-1)>105)&(f.max(-1)-f.min(-1)<40)&tm; Y=np.arange(H*K)[:,None]; hair&=Y<(FY-44)*K
    if w=='zero': hair=(f[...,0]>f[...,2]+14)&tm&(Y<(FY-61)*K); l2,_=nd.label(nd.binary_dilation(hair,iterations=2)|hm); keep=np.unique(l2[hm]); hm|=np.isin(l2,keep[keep>0])&(Y<(FY-44)*K)
    bad=~tm|hm; ix=nd.distance_transform_edt(bad,return_indices=True)[1]; t=t[ix[0],ix[1]]
    hsv=cv2.cvtColor(t,cv2.COLOR_RGB2HSV).astype(float); hsv[...,1]=np.clip(hsv[...,1]*1.2,0,255); hsv[...,2]=np.clip((hsv[...,2]-30)*1.15+40,0,255); t=cv2.cvtColor(hsv.astype(np.uint8),cv2.COLOR_HSV2RGB)
    # 상의·하의 밝기와 색을 지금 게임 도트에 맞춘다 (어두운 천 부분만 재서, 빛나는 선·살색은 그대로 비율만 따라간다)
    Q=np.zeros((H,W,4)); Q[FY-oy:FY-oy+q.shape[0],FX-ox:FX-ox+q.shape[1]]=q; hb=np.zeros((H,W),bool); hb[FY-hy:FY-hy+h.shape[0],FX-hx:FX-hx+h.shape[1]]=h[...,3]>0; qi=nd.binary_erosion(Q[...,3]>128)&~nd.binary_dilation(hb,iterations=2); tf=t.astype(float); g=np.zeros((H*K,W*K,1)); g[:(FY-44 if w=='girl' else FY-40)*K]=1; g=nd.gaussian_filter(g,(6,0,0)); out=0
    for up in (1,0):
        bq=qi&((np.arange(H)[:,None]<FY-44)==bool(up))&(np.arange(H)[:,None]<FY-12); bt=(tm&~hm)&((Y<(FY-44)*K)==bool(up))&(Y<(FY-12)*K); a=Q[bq][:,:3]; b=tf[bt]; a=a[a.max(1)<85]; b=b[b.max(1)<85]; r=a.mean(0)/b.mean(0); r=1+(r-1)*.85; print('  ','상의' if up else '하의',np.round(a.mean(0)),np.round(b.mean(0)))
        lum=tf.max(-1,keepdims=True); mix=np.clip((150-lum)/70,0,1); out=out+np.clip(tf*(1+(r-1)*mix),0,255)*(g if up else 1-g)
    t=out.astype(np.uint8)
    Image.fromarray(t).save(f'tex/{w}_{d}.png'); print(d,'iou',round(float(iou),3),'scale',round(s*K,3)); v=t.copy(); v[~tm]=v[~tm]//3+60; prev.append(v[60:440,90:360])
Image.fromarray(np.hstack(prev)).save('tex_hi.png')
