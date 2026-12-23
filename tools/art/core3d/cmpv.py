"""원본과 모델의 같은 자리를 크게 위아래로. usage: cmpv.py <out.png> v:x0,y0,x1,y1 ..."""
import sys; from PIL import Image; import audit,refs as f
C=[(a.split(':')[0],tuple(int(t) for t in a.split(':')[1].split(','))) for a in sys.argv[2:]]; n=2400//len(C); D={}; P=[]
for v,b in C:
    D[v]=D[v] if v in D else Image.fromarray(audit.draw(v)); R=Image.open(f.src(v)).convert('RGB'); h=int(n*(b[3]-b[1])/(b[2]-b[0])); P.append([i.crop(b).resize((n,h),3) for i in (R,D[v])])
H=max(p[0].height for p in P); W=Image.new('RGB',(2400,2*H))
for i,p in enumerate(P): [W.paste(q,(i*n,k*H)) for k,q in enumerate(p)]
W.save(sys.argv[1])
