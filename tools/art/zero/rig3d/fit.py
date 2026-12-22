# 좌표 탐색으로 몸 치수와 방향별 발 자리를 원본 윤곽에 맞춘다: python3 fit.py <who> <프로세스> <시간(초)>
import sys,json,os,time,io,contextlib,warnings
from multiprocessing import Pool
w,n,T=sys.argv[1],int(sys.argv[2]),float(sys.argv[3]); G=w=='girl'; t0=time.time(); D=['s','se','e','ne','n','nw','w','sw']
B=dict(sx=8.2 if G else 9.6,sz=56,sy=.3,cap=2.4,top=3.9,ru=.8 if G else .86,rf=.8 if G else .86,tx=1,ty=1,nx=1,nz=0,wx=1,wy=1,rt=.95 if G else 1.,rn=.95 if G else 1.,an=1,kx=6,ax=7.4,ex=.86,ez=0,by=0,hl=0)
ST=dict(sx=.7,sz=1.2,sy=1,cap=.7,top=.5,ru=.08,rf=.08,tx=.08,ty=.1,nx=.15,nz=1,wx=.08,wy=.1,rt=.08,rn=.08,an=.1,kx=.8,ax=.8,ex=.08,ez=1.2,by=.7,hl=.7)
LIM=dict(cap=(1,3.8),top=(2.6,4.8),ru=(.62,1),rf=(.62,1),an=(.6,1.1),sz=(54,60),sy=(-1.5,5),nz=(-2,3))

def init():
    warnings.filterwarnings('ignore'); global SRC; import bpy; SRC=compile(open('rig2.py').read(),'rig2','exec')
def ev(a):
    S,ds=a; os.environ.update(FIT='1',SHAPE=json.dumps(S),FITD=ds or ','.join(D)); sys.argv=['rig2.py',w,os.path.abspath('fitout'),'s','x']; o=io.StringIO()
    with contextlib.redirect_stdout(o): exec(SRC,{'__name__':'x'})
    l=[x for x in o.getvalue().split('\n') if x.startswith('FITLOSS')]
    return json.loads(l[0][8:])['t']+(sum(((S[k]-B[k])/ST[k])**2 for k in B) if not ds else .15*sum(x*x for x in S['bind'][ds][:6])+.004*sum(x*x for x in S['bind'][ds][6:]))
if __name__=='__main__':
    P=Pool(n,init); S=dict(B)
    if os.path.exists(f'shape_{w}.json'): S.update(json.load(open(f'shape_{w}.json')))
    S.setdefault('bind',{d:[0.]*8 for d in D}); save=lambda:json.dump(S,open(f'shape_{w}.json','w'))
    def shape(f,end):
        best=P.map(ev,[(S,'')])[0]; print('shape',round(best),flush=True)
        while f>.2 and time.time()-t0<end:
            C=[(k,min(LIM.get(k,(0,1e9))[1],max(LIM.get(k,(-1e9,0))[0],S[k]+s*f*ST[k]))) for k in B for s in (1,-1)]
            R=P.map(ev,[({**S,k:v},'') for k,v in C],chunksize=1); gd=sorted((r,c) for r,c in zip(R,C) if r<best-.5)
            if not gd: f/=2; continue
            U=[]; q={}
            for r,(k,v) in gd:
                if k not in q: q[k]=v; U.append(dict(q))
            U=U[:12]; R2=P.map(ev,[({**S,**q},'') for q in U],chunksize=1); i=min(range(len(U)),key=lambda i:R2[i]); S.update(U[i]); best=R2[i]; print(round(time.time()-t0),round(best),f,flush=True); save()
        return f
    def bind(end):
        cur={d:(1.,P.apply_async(ev,((S,d),))) for d in D}; cur={d:[f,r.get()] for d,(f,r) in cur.items()}; st=[2,2,1.5,2,2,1.5,12,12]
        while time.time()-t0<end and any(c[0]>.2 for c in cur.values()):
            J=[(d,i,s) for d in D if cur[d][0]>.2 for i in range(8) for s in (1,-1)]; Q=[]
            for d,i,s in J: b=list(S['bind'][d]); b[i]+=s*cur[d][0]*st[i]; Q.append(b)
            R=P.map(ev,[({**S,'bind':{**S['bind'],d:b}},d) for (d,i,s),b in zip(J,Q)],chunksize=2)
            for d in {j[0] for j in J}:
                r,b=min((r,b) for (e,_,_),b,r in zip(J,Q,R) if e==d)
                if r<cur[d][1]-.3: cur[d][1]=r; S['bind'][d]=b
                else: cur[d][0]/=2
            print(round(time.time()-t0),'bind',round(sum(c[1] for c in cur.values())),flush=True); save()
    shape(1,T); print('done',S)
