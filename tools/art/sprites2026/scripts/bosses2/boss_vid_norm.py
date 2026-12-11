"""Like boss_vid.py, for clips whose framing drifts (Google Flow/Veo zooms between start and end image, and every clip has its own framing).
Each frame's scale and horizontal anchor come from matching the boss head (cut from the walk clip) at several sizes,
so every motion keeps the walk's game-pixel scale. Feet sit on the canvas bottom row in every frame (jumps are moved in code).
usage: boss_vid_norm.py <clip.mp4> <out_prefix> <scale_file> <head.png> --idx=a,b,c [--cw=W --ch=H --ax=0.5 --colors=32]
  scale_file: written by boss_vid.py for the walk ("game px per source px, canvas w, canvas h")
  head.png:   grey head crop from the walk clip at scale 1 (make with --mkhead=<walk_raw_frame.png>,<frac> [--box=x0,y0,x1,y1])
  canvas:     sized automatically from every frame's content (+2 px), and the run stops if any frame touches an edge;
              --fixed --cw=W --ch=H --ax=0.5 forces a size instead (the edge check still runs)"""
import sys, os, glob, subprocess, numpy as np, cv2
from PIL import Image
args=[a for a in sys.argv[1:] if not a.startswith("--")]; flags={a.split("=")[0]:(a.split("=")+[""])[1] for a in sys.argv[1:] if a.startswith("--")}
def isbg(a):
    r,g,b=a[...,0],a[...,1],a[...,2]; return (r>140)&(b>110)&(g<120)&(r-g>70)&(b-g>50)
def load(p):
    a=np.asarray(Image.open(p).convert("RGBA")).astype(int); fg=~isbg(a)
    fg[int(fg.shape[0]*.88):,int(fg.shape[1]*.86):]=False          # Veo watermark corner
    n,lab,st,_=cv2.connectedComponentsWithStats(fg.astype(np.uint8),8)
    big=[i for i in range(1,n) if st[i,4]>=0.02*st[1:,4].max()]; m=np.isin(lab,big)
    g=a[...,:3].astype(np.float32).copy(); g[~m]=0        # colour: a helmet tells itself apart by colour, not by grey shape
    a[...,3]=np.where(m,255,0); return a.astype(np.uint8),m,g
if "--mkhead" in flags:
    src,frac=flags["--mkhead"].split(","); _,m,g=load(src); ys,xs=np.where(m); t=ys.min(); H=ys.max()-t
    top=xs[ys<t+5].mean(); x0=int(top-H*.09); x1=int(top+H*.09)
    if "--box" in flags: x0,t,x1,y1=map(int,flags["--box"].split(",")); frac=(y1-t)/H   # hand-picked head box (source px)
    Image.fromarray(g[t:t+int(H*float(frac)),x0:x1].astype(np.uint8)).save(args[0]); print("head",x1-x0,int(H*float(frac))); sys.exit()
clip,pref,scf,headp=args[:4]
raw=pref+"_raw"; os.makedirs(raw,exist_ok=True)
if not glob.glob(raw+"/*.png"): subprocess.run(["ffmpeg","-loglevel","error","-i",clip,raw+"/%04d.png"],check=True)
fs=sorted(glob.glob(raw+"/*.png")); idx=[int(v) for v in flags["--idx"].split(",")]
k,W,Hc=open(scf).read().split(); k=float(k); W=int(flags.get("--cw",W)); Hc=int(flags.get("--ch",Hc)); ax=float(flags.get("--ax",0.5))
T=np.asarray(Image.open(headp).convert("RGB")).astype(np.float32)
def match(g):
    best=(-1,1,0,0)
    for s in np.arange(0.6,1.5,0.02):
        t=cv2.resize(T,None,fx=s,fy=s)
        if t.shape[0]>=g.shape[0] or t.shape[1]>=g.shape[1]: continue
        r=cv2.matchTemplate(g,t,cv2.TM_CCOEFF_NORMED); _,v,_,loc=cv2.minMaxLoc(r)
        if v>best[0]: best=(v,s,loc[0]+t.shape[1]/2,loc[1])
    return best
fr=[load(fs[i]) for i in idx]; M=[match(g) for _,_,g in fr]
sc=np.array([m[1] for m in M]); conf=[round(m[0],2) for m in M]
# zoom drifts smoothly: median of neighbours removes single bad matches
sm=np.array([np.median(sc[max(0,i-1):i+2]) for i in range(len(sc))])
if "--fixscale" in flags: sm[:]=float(flags["--fixscale"])
print("scale",np.round(sm,3).tolist(),"conf",conf)
# canvas: by default sized from the union of every frame's content (game px, around head x and the ground),
# with a 2 px margin, so no frame is ever cut at an edge (--cw/--ch/--ax only when --fixed is given)
if "--fixed" not in flags:
    L=R_=T_=0
    for (a,m,_),mt,s in zip(fr,M,sm):
        kk=k/s; ys,xs=np.where(m); ground=ys.max()+1
        L=min(L,(xs.min()-mt[2])*kk); R_=max(R_,(xs.max()+1-mt[2])*kk); T_=min(T_,(ys.min()-ground)*kk)
    W=int(np.ceil(R_-L))+4; W+=W%2; Hc=int(np.ceil(-T_))+3; ax=(-L+2)/W
outs=[]
for i,((a,m,_),mt,s) in enumerate(zip(fr,M,sm)):
    kk=k/s; cs=1/kk; ground=np.where(m.any(1))[0].max()+1; hx=mt[2]
    o=np.zeros((Hc,W,4),np.uint8); af=a.astype(float); x0=hx-ax*W*cs; y0=ground-Hc*cs
    for y in range(Hc):
        for x in range(W):
            Y0,Y1=int(round(y0+y*cs)),int(round(y0+(y+1)*cs)); X0,X1=int(round(x0+x*cs)),int(round(x0+(x+1)*cs))
            cell=af[max(Y0,0):max(Y1,0),max(X0,0):max(X1,0)].reshape(-1,4); sol=cell[cell[:,3]>128]
            if len(cell) and len(sol)>=0.4*len(cell): o[y,x,:3]=np.median(sol[:,:3],0); o[y,x,3]=255
    r,g,b=[o[...,c].astype(int) for c in range(3)]; o[(o[...,3]>0)&(r-g>40)&(b-g>30)&(b>70)]=0
    al=o[...,3]>0; nb=np.zeros_like(al); nb[1:]|=al[:-1]; nb[:-1]|=al[1:]; nb[:,1:]|=al[:,:-1]; nb[:,:-1]|=al[:,1:]; o[nb&~al]=[7,6,15,255]
    p=f"{pref}_{i:02d}.png"; Image.fromarray(o).save(p); outs.append(p)
ims=[Image.open(p).convert("RGBA") for p in outs]; sheet=Image.new("RGB",(W*len(ims),Hc))
for i,im in enumerate(ims): sheet.paste(im.convert("RGB"),(i*W,0))
pal=sheet.quantize(colors=int(flags.get("--colors",32)),method=Image.Quantize.MEDIANCUT)
for p,im in zip(outs,ims):
    q=im.convert("RGB").quantize(palette=pal,dither=Image.Dither.NONE).convert("RGB"); a=np.asarray(im).copy(); a[...,:3]=np.asarray(q)
    a[np.asarray(im)[...,3]==0]=0; Image.fromarray(a).save(p)
# guard: nothing may touch the left, right or top edge (the bottom row is the ground)
for p in outs:
    al=np.asarray(Image.open(p))[...,3]>0
    if al[:,0].any() or al[:,-1].any() or al[0].any(): sys.exit(f"CUT at canvas edge: {p} (left {al[:,0].sum()} right {al[:,-1].sum()} top {al[0].sum()})")
print("frames",idx,"canvas",W,Hc,"head x",round(ax*W))
