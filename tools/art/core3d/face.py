"""얼굴만 크게: 원본 위, 모델 아래. usage: face.py <out.png>"""
import sys; from PIL import Image; import audit,refs as f
B=dict(A=(470,180,680,370),B=(460,180,670,370),C=(370,170,580,360),D=(590,170,800,360)); W=Image.new('RGB',(4*630,2*570))
for i,(v,b) in enumerate(B.items()): W.paste(Image.open(f.src(v)).convert('RGB').crop(b).resize((630,570),3),(i*630,0)); W.paste(Image.fromarray(audit.draw(v)).crop(b).resize((630,570),3),(i*630,570))
W.save(sys.argv[1])
