"""정면(A)·측면(C, D) 그림에서 잰 고리와 통의 바깥 선으로 코일의 자리·방향을 구한다. 굵기와 반지름은 정면에서 잰 값"""
import json,numpy as np; from scipy.optimize import least_squares; from solve import cam
S=json.load(open('shape.json'))['torso']['cam']; h=2**.5; R,r=.48,.19
Q=[('A',-1,(1,0),755),('A',-1,(-1,0),-622),('A',-1,(0,1),177),('A',-1,(0,-1),-52),
('C',-1,(1,0),798),('C',-1,(-1,0),-683),('C',-1,(0,1),199),('C',-1,(0,-1),-64),('C',-1,(1/h,1/h),945/h),('C',-1,(-1/h,-1/h),-791/h),('C',-1,(1/h,-1/h),715/h),('C',-1,(-1/h,1/h),-521/h),
('D',1,(1,0),449),('D',1,(-1,0),-328),('D',1,(0,1),225),('D',1,(0,-1),-93),('D',1,(1/h,1/h),651/h),('D',1,(-1/h,-1/h),-446/h),('D',1,(1/h,-1/h),301/h),('D',1,(-1/h,1/h),-168/h)]
def sup(v,s,d,c,n,R,r):
    y,p,k,u,w=S[v]; M=cam(y,p,k); m=np.array([s,1,1.]); n=n/np.linalg.norm(n)*m; q=M@(c*m); d=np.array(d); a=(M.T[:,:2]@d); return (q[:2]+[u,w])@d+R*np.linalg.norm(a-n*(a@n))+r*k
for vs in ('A','AC','AD','ACD'):
    q0=[o for o in Q if o[0] in vs]; best=None
    for x0 in ([1.13,-2,1.2,.2,.4],[1.13,-1.6,1.2,.6,.6],[1.13,-2,1.2,-.3,.2],[1.13,-2.4,1.2,.8,.1]):
        f=lambda q:[sup(v,s,d,q[:3],np.array([q[3],1,q[4]]),R,r)-x for v,s,d,x in q0]; b=least_squares(f,x0); best=b if best is None or b.cost<best.cost else best
    q=best.x; n=np.array([q[3],1,q[4]]); n/=np.linalg.norm(n); e=np.array(f(q)); e=np.array([sup(v,s,d,q[:3],n,R,r)-x for v,s,d,x in q0]); print(vs,'중심',q[:3].round(2),'축',n.round(2),'어긋남',{v:np.abs(e[[o[0]==v for o in q0]]).mean().round(1) for v in vs})
