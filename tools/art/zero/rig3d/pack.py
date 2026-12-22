"""합성한 장들을 캐릭터마다 한 장으로 묶는다. usage: pack.py <findir> <src dir>"""
import sys,glob,json,os,numpy as np
from PIL import Image
D,S=sys.argv[1:3]; W,H,FX,FY=112,120,56,104; os.makedirs(f'{S}/assets/rig',exist_ok=True)
for w in (sys.argv[3:] or ('zero','girl')):
    meta={}
    for f in glob.glob(f'f_{w}_*/meta_*.json'): meta.update(json.load(open(f)))
    stride={}   # 한 바퀴에 가는 거리 (게임 px): 재생을 이동 거리에 묶어 발이 안 미끄러진다
    src={}
    for fj in glob.glob(f'[flk]_{w}_*/feet_*.json'):
        J=json.load(open(fj))
        for n in J['f']:   # 방향마다 가장 최근에 뽑은 그림의 보폭
            _,m,d=n.split('_'); t=os.path.getmtime(fj)
            if t>src.get((m,d),(0,))[0]: src[m,d]=(t,round(J['D'][m]*.5,3))
    for (m,d),(t,v) in src.items(): assert stride.setdefault(m,v)==v,(m,d,v)   # 방향마다 보폭이 다르면 예전 그림이 섞인 것이다
    assert set(stride)=={'walk','jog','run'},stride
    it=[]; touch=[]
    for n,mt in meta.items():
        a=np.array(Image.open(f'{D}/{n}.png')); b=np.array(Image.open(f'{D}/{n}_n.png')); ys,xs=np.nonzero(a[...,3]); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
        if y0==0 or x0==0 or x1==W or y1==H: touch.append(n)
        it.append((y1-y0,x1-x0,n,a[y0:y1,x0:x1],b[y0:y1,x0:x1],FX-x0,FY-y0,mt))
    it.sort(key=lambda t:(-t[0],-t[1],t[2])); TW=2048; x=y=1; rh=0; at={}
    for h,ww,n,*_ in it:
        if x+ww+2>TW: x=1; y+=rh+2; rh=0
        at[n]=(x,y,ww,h); x+=ww+2; rh=max(rh,h)
    TH=y+rh+1; A=np.zeros((TH,TW,4),np.uint8); N=np.zeros((TH,TW,4),np.uint8); N[...]=(128,128,255,255); F={}
    for h,ww,n,a,b,ox,oy,mt in it:
        X,Y,_,_=at[n]; A[Y:Y+h,X:X+ww]=a; m=b[...,3]>0; N[Y:Y+h,X:X+ww][m]=b[m]
        _,lay,mo,d,i=n.split('_'); v=[int(ox),int(oy)]+([round(mt[2]),round(mt[3])] if lay=='lo' else []); F.setdefault(f'{lay}_{mo}_{d}',{})[int(i)]=v
    tex=f'{w}_rig'; Image.fromarray(A).save(f'{S}/assets/rig/{tex}.png',optimize=True); Image.fromarray(N[...,:3]).save(f'{S}/assets/rig/{tex}_n.png',optimize=True)
    json.dump(dict(_note='Made by tools/art/zero/rig3d (3D rigged body textured with the original 8-direction sprites, original head). Do not edit by hand.',tex=tex,scale=.5,stride=stride,f={k:[v[i] for i in sorted(v)] for k,v in sorted(F.items())},at={k.split('_',1)[1]:v for k,v in sorted(at.items())}),open(f'{S}/data/{tex}.json','w'),separators=(',',':'),default=int)
    print(w,len(it),(TW,TH),'edge',touch,[os.path.getsize(f'{S}/assets/rig/{tex}{e}.png')//1024 for e in ('','_n')],'KB')
