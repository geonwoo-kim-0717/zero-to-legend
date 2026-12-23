"""원본과 같은 각도·크기로 모델을 그려 나란히 놓는다. usage: audit.py <out.png> [A B C ...]"""
import sys,numpy as np; from PIL import Image; import raster as r, mech as m, refs as f
from solve import cam; S=m.panels.S['torso']['cam']
LOW=dict(A=0,B=-11,C=-72,D=-11,E=169)
def draw(v,full=False):
    c=S.get(v) or [150,12,99,618,234]; y,p,k,u,w=c; r.SS=1; r.PX=k; r.W,r.H=1152,864; a=np.deg2rad(p); s,co=np.sin(a),np.cos(a); r.CAM=np.array([[-1,0,0],[0,s,-co],[0,co,s]])
    Ry=m.rz(np.deg2rad(y)); o=r.CAM@(Ry@(m.V(0,1.03,2.01)+m.WAIST)); r.CX,r.CY=u-o[0]*k,w-o[1]*k
    J={**m.upper({**f.VW[v]['p'],'pitch':0})}; L=m.legs(m.STAND); d=m.rz(np.deg2rad(LOW[v]-y)); J.update({j:(d@M,d@q) for j,(M,q) in L.items()}); g=r.scene(J,np.deg2rad(y)); c,ok=r.shade(g); im=np.full((864,1152,3),(74,78,88),np.uint8); im[ok]=c[ok]; return (im,g) if full else im
if __name__=='__main__':
    V=sys.argv[2:] or list('ABCDE'); W=Image.new('RGB',(1152*2,864*len(V)))
    for i,v in enumerate(V): W.paste(Image.open(f.src(v)).convert('RGB'),(0,864*i)); W.paste(Image.fromarray(draw(v)),(1152,864*i))
    W.save(sys.argv[1])
