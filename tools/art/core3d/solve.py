"""찍은 점 → 입체 점과 방향별 카메라 (평행 투영, 좌우 대칭). usage: solve.py [자세히]  결과 shape.json"""
import json,sys,os,numpy as np; from scipy.optimize import least_squares; import lm
R16=16.
def cam(yaw,pit,k):
    a,p=np.deg2rad(yaw),np.deg2rad(pit); c,s=np.cos(p),np.sin(p); return k*np.array([[-1,0,0],[0,s,-c],[0,c,s]])@np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1]])
def solve(g,fixA=False):
    ob=lm.G[g]; names=sorted({n for _,_,p in ob.values() for n in p}); base=sorted({n[:-1] for n in names}); vs=list(ob); nb,nv=len(base),len(vs); bi={b:i for i,b in enumerate(base)}
    E=[(vi,bi[n[:-1]],-1. if n[-1]=='l' else 1.,*uv) for vi,v in enumerate(vs) for n,uv in ob[v][2].items()]; vi=np.array([e[0] for e in E]); pi=np.array([e[1] for e in E]); sg=np.array([e[2] for e in E]); uv=np.array([e[3:] for e in E])
    y0=np.array([ob[v][1] for v in vs],float); m=np.array([uv[vi==i].mean(0) for i in range(nv)])
    def un(q): return q[:nv*5].reshape(nv,5),q[nv*5:].reshape(nb,3)
    def proj(C,P):
        M=np.stack([cam(*c[:3]) for c in C]); X=P[pi]*np.stack([sg,0*sg+1,0*sg+1],1); return np.einsum('nij,nj->ni',M[vi][:,:2],X)+C[vi,3:]
    def res(q):
        C,P=un(q); r=(proj(C,P)-uv); r=np.sign(r)*np.sqrt(2*9*(np.sqrt(1+r*r/9)-1))   # 튀는 점은 덜 믿는다
        pr=np.concatenate([(C[:,0]-y0)/6,(C[:,1]-R16)/1.5,(C[:,2]-100)/2.5]); return np.concatenate([r.ravel(),pr,.02*P.ravel(),[P[:,1].mean()*5,P[:,2].mean()*5]])
    q=np.concatenate([np.concatenate([y0[:,None],np.full((nv,1),R16),np.full((nv,1),100.),m],1).ravel(),np.tile([.3,0,0],nb)+np.random.default_rng(0).normal(0,.1,nb*3)])
    s=least_squares(res,q,max_nfev=400); C,P=un(s.x); e=np.linalg.norm(proj(C,P)-uv,axis=1)
    if P[:,0].sum()<0: P[:,0]*=-1
    print(g,'점',len(E),'평균 어긋남',e.mean().round(1),'px, 90%',np.percentile(e,90).round(1),'카메라',{v:C[i].round(1).tolist() for i,v in enumerate(vs)})
    if len(sys.argv)>1:
        for i in np.argsort(-e)[:14]: print('   ',vs[vi[i]],base[pi[i]],'l' if sg[i]<0 else 'r',e[i].round(1))
        for b in base: print('   ',b,P[bi[b]].round(2))
    return dict(cam={v:C[i].tolist() for i,v in enumerate(vs)},pts={b:P[bi[b]].tolist() for b in base})
if __name__=='__main__': json.dump({g:solve(g) for g in lm.G},open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'shape.json'),'w'),indent=1)
