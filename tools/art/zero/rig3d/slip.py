# 디딘 발이 바닥에서 얼마나 미끄러지는지 (게임 px): 화면에서 앞꿈치가 간 거리 - 바닥이 흘러간 거리
NF={'run':32,'jog':24,'walk':24}
import json,glob,sys,math
D8=['s','se','e','ne','n','nw','w','sw']
for f in sorted(glob.glob(sys.argv[1]+'*/feet_*.json')):
    j=json.load(open(f))
    for n,L in j['f'].items():
        w,m,d=n.split('_'); a=math.radians(D8.index(d)*45); mv=(math.sin(a),math.cos(a)); st=j['D'][m]/NF[m]; r=[]
        for k in 'RL':
            P=[(i if not(k=='L' and i<6 and m=='walk') else i+24,x,y) for i,q,x,y in L if q==k]; P.sort(); i0,x0,y0=P[0]
            E=[((x-x0+mv[0]*st*(i-i0))/2,(y-y0+mv[1]*st*(i-i0))/2) for i,x,y in P]; r.append(max(math.hypot(*e) for e in E))
        print(n.ljust(14),'딛는 장',len(P),'최대 미끄럼 R %.2f L %.2f px'%tuple(r))
