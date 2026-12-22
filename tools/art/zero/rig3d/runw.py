import sys,json,glob,numpy as np
from prof2 import orig,prof,D
from PIL import Image
fin=sys.argv[1]; pre=sys.argv[2]; mt={}
for f in glob.glob(f'{pre}_*/meta_*.json'): mt.update(json.load(open(f)))
for w in ('zero','girl'):
    for d in (sys.argv[3].split(',') if len(sys.argv)>3 else D):
        R=[];O=[]
        for i in range(12):
            c=Image.open(f'{fin}/{w}_lo_run_{d}_{i:02d}.png').convert('RGBA'); q=mt[f'{w}_lo_run_{d}_{i:02d}']; u=Image.new('RGBA',(112,120)); u.paste(Image.open(f'{fin}/{w}_up_run_{d}_{i:02d}.png'),(round(q[0]),round(q[1]))); c.alpha_composite(u)
            for im,L in ((c,R),(orig(w,d,'run',i),O)): p=prof(im); L.append([np.mean([p[h][1]-p[h][0] for h in range(a,b) if h in p]) for a,b in ((44,57),(30,39),(22,29))])
        R,O=np.mean(R,0),np.mean(O,0); print(w,d.ljust(2),'원본/3D 상체 %.1f/%.1f 골반 %.1f/%.1f 허벅지 %.1f/%.1f'%(O[0],R[0],O[1],R[1],O[2],R[2]))
