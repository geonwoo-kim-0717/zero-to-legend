"""usage: pack.py <render dir> <repo/src> : 모든 장을 한 장(core_rig.png)으로 묶고 자리표(core_rig.json)를 쓴다"""
import sys,glob,json,os,cv2,numpy as np; from PIL import Image
import raster as r, motions as mo
D,S=sys.argv[1:3]; M={}
for f in glob.glob(f'{D}/meta_*.json'): M.update(json.load(open(f)))
want=None if os.environ.get('PARTIAL') else sum(len(v)*16 for v in mo.UP.values())+len(mo.AD)*len(mo.AP)+16+mo.NA*(len(mo.TH)+len(mo.SN)+1)+mo.NP; assert want is None or len(M)==want,(len(M),want)
it=[]; touch=[]; F={}; PT=['coilR','coilL','muzzle','visor','claw','drR','drL','breech']   # breech: 총열 뒤끝 (조준 그림에만)
def palette(A,K=255):
    """색을 255개로 묶어 파일을 줄인다. 디더링은 하지 않는다 (0번 = 투명)"""
    m=A[...,3]>0; u,inv,c=np.unique(A[m][:,:3],axis=0,return_inverse=True,return_counts=True)
    lab=lambda x: cv2.cvtColor((x.reshape(-1,1,3)/255).astype(np.float32),cv2.COLOR_RGB2LAB).reshape(-1,3)
    L=lab(u); rs=np.random.RandomState(0); pr=c**.5; cv2.setRNGSeed(1); _,_,C=cv2.kmeans(L[rs.choice(len(L),80000,p=pr/pr.sum())],K,None,(3,60,.03),1,cv2.KMEANS_PP_CENTERS)
    i=np.concatenate([((L[j:j+4000,None]-C[None])**2).sum(-1).argmin(1) for j in range(0,len(L),4000)])
    pal=np.zeros((K+1,3)); w=np.bincount(i,c,K); pal[1:]=np.stack([np.bincount(i,c*u[:,q],K)/np.maximum(w,1) for q in range(3)],1).round()
    B=np.zeros(A.shape[:2],np.uint8); B[m]=i[inv.ravel()]+1
    im=Image.fromarray(B,'P'); im.putpalette(pal.astype(np.uint8).ravel().tolist()); im.info['transparency']=0; return im
def tone(A,gain=.34,red=6):
    """게임 화면 보정: 타워 구역 색조·주사선 때문에 화면에서는 0.8배로 어두워지고 붉어진다. 쇠 부분만 밝게, 붉은 기를 덜어 화면 밝기가 원본 그림과 같게 한다"""
    c=A[...,:3].astype(np.float32); mx=c.max(-1); g=1-np.clip((mx-c.min(-1))/np.maximum(mx,1)*1.6-.25,0,1); c*=1+gain*g[...,None]; c[...,0]-=red*g*np.clip(mx/40,0,1); A[...,:3]=np.clip(c,0,255); return A
def crop(n,sfx=''):
    a=np.array(Image.open(f'{D}/{n}{sfx}.png')); ys,xs=np.nonzero(a[...,3])
    if not len(ys): return
    y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
    if y0==0 or x0==0 or y1==a.shape[0] or x1==a.shape[1]: touch.append(n+sfx)
    it.append((y1-y0,x1-x0,n+sfx,a[y0:y1,x0:x1])); return [int(a.shape[1]//2-x0),int(r.CY+a.shape[0]-r.H-y0)]   # 원점은 가로 한가운데
for n,m in sorted(M.items()):
    lay,k,d,i=n.split('_')
    if lay=='up': F[n]=dict(o=crop(n),d=crop(n,'_d'),c=crop(n,'_c'),p=[[round(m[q][0]),round(m[q][1]),int(m[q][2]>0)] for q in PT if q in m])
    elif lay=='lg': F[n]=dict(o=crop(n))
    else: o=crop(n); F[n]=dict(o=[round(o[0]+m['c'][0]),round(o[1]+m['c'][1])])
assert not touch,('가장자리에 닿음',touch[:9])
# 같은 그림은 한 번만
seen={}; al={}; un=[]
for t in it:
    k=(t[0],t[1],t[3].tobytes())
    if k in seen: al[t[2]]=seen[k]
    else: seen[k]=t[2]; un.append(t)
un.sort(key=lambda t:(-t[0],-t[1],t[2])); TW=4096; x=y=1; rh=0; at={}
for h,w,n,_ in un:
    if x+w+2>TW: x=1; y+=rh+2; rh=0
    at[n]=[x,y,w,h]; x+=w+2; rh=max(rh,h)
TH=y+rh+1; A=np.zeros((TH,TW,4),np.uint8); assert TH<=4096,TH
for h,w,n,a in un: X,Y,_,_=at[n]; A[Y:Y+h,X:X+w]=a if n.endswith('_c') else tone(a.copy())
for n,q in al.items(): at[n]=at[q]
os.makedirs(f'{S}/assets/rig',exist_ok=True); im=palette(A); im.save(f'{S}/assets/rig/core_rig.png',optimize=True,transparency=0)
import mech as k
LEG=dict(l1=k.L1,l2=k.L2,pel=float(k.PEL[2]),hip=[.94,1.08,-.1],foot=[2.49,3.3],ankle=.67,na=mo.NA,th=[mo.TH[0],mo.TH[1]-mo.TH[0],len(mo.TH)],sn=[mo.SN[0],mo.SN[1]-mo.SN[0],len(mo.SN)],np=mo.NP)   # 게임이 다리를 이을 때 쓰는 치수 (1 = px칸)
json.dump(dict(_note='Made by tools/art/core3d (3D rigged mech, projected to pixels). Do not edit by hand.',tex='core_rig',pt=PT,px=r.PX,sin=round(float(np.sin(r.PITCH)),4),cos=round(float(np.cos(r.PITCH)),4),leg=LEG,aim=dict(d=mo.AD,p=len(mo.AP)),n={'up_'+k:len(v) for k,v in mo.UP.items()},f=F,at=at),open(f'{S}/data/core_rig.json','w'),separators=(',',':'),default=int)
print(len(un),'장',(TW,TH),os.path.getsize(f'{S}/assets/rig/core_rig.png')//1024,'KB',os.path.getsize(f'{S}/data/core_rig.json')//1024,'KB')
