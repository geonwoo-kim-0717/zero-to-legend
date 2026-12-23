"""따로 만든 검수: 원본에 손으로 그려 둔 부품 테두리(모델 만들 때 쓴 점과 별개)와 모델 그림의 부품을 재서 비교한다.
위치·가로·세로·밝기·색이 기준을 벗어나면 실패로 적는다. usage: check.py [그림.png]"""
import sys,numpy as np,cv2; from PIL import Image; import audit,refs as f,mech as m,tex,raster as r
P=lambda s:np.array([float(v) for v in s.replace(' ',',').split(',')]).reshape(-1,2)
HA=P('530,235 560,216 600,216 628,240 634,290 620,330 590,340 555,340 530,322 520,285'); HB=P('503,235 540,208 592,212 612,250 610,295 570,328 515,332 498,290'); HC=P('393,235 430,203 482,198 502,240 482,292 430,312 398,287')
O=[
('torso','A','torso',P('428,205 497,188 513,140 560,122 612,125 642,150 652,188 724,192 737,250 727,380 690,415 650,435 615,475 540,475 505,440 455,405 423,375 418,250'),HA,None),
('torso','B','torso',P('470,185 528,165 560,145 640,145 690,165 742,195 762,230 752,330 700,395 620,440 580,462 510,455 480,410 430,350 418,310 440,250'),HB,None),
('torso','C','torso',P('440,195 520,148 600,152 622,180 580,232 563,330 600,400 540,430 440,440 400,420 348,370 368,300 440,310 500,270 490,205'),HC,None),
('torso','E','torso',P('388,235 480,200 528,155 570,150 602,190 700,205 712,250 712,330 650,395 600,440 520,440 470,400 410,350 385,290'),None,None),
('head','A','head',HA,None,None),('head','B','head',HB,None,None),('head','C','head',HC,None,None),
('sh','A','shL',P('763,195 860,180 885,200 890,260 908,318 890,320 870,300 835,337 763,330 758,260'),None,None),
('sh','B','shL',P('753,235 790,215 905,205 932,240 935,320 890,345 850,350 800,350 750,340 746,270'),None,None),
('sh','C','shL',P('568,250 640,225 740,223 777,250 777,320 740,337 700,362 650,352 600,352 566,345'),None,None),
('sh','E','shR',P('713,245 760,225 880,205 897,240 902,320 850,337 770,347 710,335'),None,None),
('dr','A','drL',P('755,160 785,152 788,128 832,128 837,150 876,160 850,180 838,210 808,208 800,175'),None,None),
('dr','B','drL',P('788,200 850,143 897,153 897,195 850,207 800,227 786,212'),None,None),
('dr','C','drL',P('583,200 640,173 732,153 734,190 690,207 600,224'),None,None),
('dr','E','drR',P('760,180 775,150 790,150 840,157 870,182 820,200 765,217'),None,None),
('up','A','upL',P('803,345 870,318 890,360 907,380 897,412 835,427 823,390'),None,None),
('up','B','upL',P('798,360 880,345 910,400 902,435 830,442 818,400'),None,None),
('up','C','upL',P('603,360 700,350 712,420 692,460 625,452 618,410'),None,None),
('hood','A','hood',P('526,150 622,150 657,190 653,242 626,210 523,210 498,242 497,190'),None,None),
('hood','B','hood',P('580,145 675,153 702,190 640,250 612,210 520,202 500,232 520,198'),None,None),
('hood','C','hood',P('448,188 561,144 616,156 628,172 512,242 497,200'),None,None),
('jaw','A','jaw',P('526,342 627,342 642,400 627,475 533,475 518,400'),None,None),
('jaw','B','jaw',P('478,335 587,335 592,360 562,452 503,445 476,390'),None,None),
('jaw','C','jaw',P('348,370 375,303 432,320 407,402 395,417'),None,None),
('flank','A','flankL',P('628,335 640,310 727,303 727,377 650,427 627,440 642,400'),None,None),
('flank','B','flankL',P('575,437 595,360 612,338 702,308 702,382 640,427'),None,None),
('flank','C','flankL',P('420,330 500,298 557,330 562,392 470,412 418,392'),None,None),
('collar','A','collarR',P('428,193 494,190 500,300 432,302'),None,None),
('collar','B','collarL',P('645,250 700,195 742,197 755,225 705,300 645,302'),None,None),
('collar','C','collarL',P('503,240 580,193 603,213 560,240 545,302 503,302'),None,None),
('backp','E','backp',P('460,240 480,195 560,195 562,250 542,327 485,322 458,310'),None,None),
('spine','E','spine',P('483,325 552,332 565,440 560,485 530,485 480,400'),None,None),
('pack','E','packR',P('563,240 627,245 627,357 563,352'),None,None),
('jet','E','jetR',P('588,385 615,368 642,385 640,425 612,437 588,420'),None,None),('jet','D','jetR',P('345,375 385,335 430,350 440,390 385,412 350,400'),None,None),
('gunbody','A','gunbody',P('225,455 300,385 345,430 332,490 290,527 240,552 212,520'),None,None),
('gunbody','D','gunbody',P('568,480 600,452 730,455 790,455 797,560 755,580 590,582 568,540'),None,None),
('gunbody','E','gunbody',P('880,392 960,365 990,378 1000,432 942,480 885,495 875,440'),None,None),
('barrel','D','barrelU',P('785,470 930,475 985,463 1014,477 1014,515 930,515 785,500'),None,None),
('barrel','D','barrelD',P('785,530 930,540 1014,530 1014,570 930,567 785,557'),None,None),
('barrel','C','barrelU',P('235,403 235,432 110,455 48,472 46,440 85,427'),None,None),
('scope','D','scope',P('628,430 670,424 732,421 738,455 660,460 628,450'),None,None),('scope','A','scope',P('228,415 262,400 285,410 285,440 250,455 228,445'),None,None),
('cutter','A','cutter',P('833,430 900,403 922,430 917,500 935,518 870,533'),None,None),('cutter','B','cutter',P('808,440 880,435 887,540 870,548 808,545'),None,None),('cutter','C','cutter',P('588,460 655,457 640,540 620,572 552,548'),None,None),
('piston','A','piston',P('918,392 977,420 987,532 960,540 938,500 912,440'),None,None),('piston','B','piston',P('885,433 947,460 942,580 905,592 885,560 892,500'),None,None),('piston','C','piston',P('690,460 727,470 732,530 672,602 622,600 650,530'),None,None),
('hinge','A','hinge',P('885,540 895,522 915,520 928,540 918,560 895,560'),None,None),
('elbow','A','elbow',P('825,395 895,362 908,380 900,410 840,428 826,415'),None,None),
('pelvis','A','pelvis',P('537,497 616,497 612,614 540,614'),None,None),
('pelvis','B','pelvis',P('500,495 595,485 600,605 508,602'),None,-15),
('fe','A','fe1',P('625,503 700,503 752,528 752,580 742,600 700,642 650,632 630,570'),None,None),
('fe','B','fe0',P('345,488 390,500 460,488 502,500 497,560 440,617 370,597 343,550'),None,-15),
('fe','C','fe2',P('713,560 850,500 915,488 922,550 800,632 718,607'),None,-45),
('shn','A','sh1',P('753,493 815,483 842,520 852,590 882,720 800,727 757,660 745,560'),None,None),
('shn','B','sh1',P('688,498 755,490 772,500 787,600 799,737 720,742 690,640 673,590'),None,-15),
('shn','B','sh0',P('290,453 347,480 347,560 342,640 300,702 260,702 203,682 238,560 248,490'),None,-15),
('shn','C','sh2',P('915,463 960,453 1002,500 1012,590 1054,690 990,712 940,702 908,600'),None,-45),
('an','A','an1',P('800,732 870,722 885,750 912,780 902,827 840,827 800,807 743,807 743,765'),None,None),
('an','B','an0',P('215,700 310,690 350,725 337,772 300,777 265,757 235,784 168,772 183,715'),None,-15),
('an','C','an2',P('903,740 950,705 1050,710 1097,780 1087,800 1000,792 950,800 903,767'),None,-45),
('ring','A','ringL',P('688,44 741,65 765,118 741,170 688,192 635,170 611,118 635,65'),None,None),
('ring','C','ringL',P('745,65 790,75 803,110 790,160 745,190 700,185 688,150 695,100'),None,None),
('jet','C','jetL',P('745,340 775,342 798,380 795,392 768,408 755,405 716,362'),None,None),
('ring','D','ringR',P('365,95 400,98 440,150 445,200 415,222 370,205 333,155 337,115'),None,None),
('blade','A','clB',P('990,533 1012,570 973,667 967,650 985,600 957,565'),None,None),
('blade','A','clA',P('870,533 890,560 937,657 905,642 860,570'),None,None),
]
JT=np.array([p[0] for p in m.R.parts]); JP=tex.JP
def pick(g,tag):
    """원본 테두리 이름 → 모델 부품들"""
    s=tag[-1]
    if g=='head': return np.isin(JP,['head','visorx','ear'])
    if g=='sh': return np.isin(JP,['pad'+s,'padtop'+s,'padside'+s,'flap'+s])
    if g=='dr': return JP=='dr'+s
    if g=='up': return (JT==tag)&(JP=='uparm')
    if g=='elbow': return (JT=='upL')&(JP=='elbow')
    if g=='fe': return JT==tag
    if g=='shn': return (JT==tag)&np.isin(JP,['knee','shin'])
    if g=='an': return (JT==tag)|((JT=='sh'+s)&np.isin(JP,['ankle','disc','axis']))
    if g=='ring': return JP==tag
    if g=='blade': return JP==tag
    if g=='piston': return np.isin(JP,['pistonA','pistonB'])
    if g=='hinge': return JP=='hingeA'
    if g=='barrel': return np.isin(JP,['barrelU','muzU'] if tag[-1]=='U' else ['barrelD','muzD'])
    if g=='gunbody': return np.isin(JP,['gunbody','gunplate','gunlow','guntank'])
    if g in('flank','collar','pack','jet'): return JP==g+s
    return np.isin(JP,['jaw','jaw2']) if g=='jaw' else np.char.startswith(JP,'spine') if g=='spine' else JP==g
def run(png=None):
    bad=[];n=0; tiles=[]
    for v in 'ABCDE':
        ref=np.array(Image.open(f.src(v)).convert('RGB')); mg=(ref[...,0]>150)&(ref[...,2]>150)&(ref[...,1]<110); im,g=audit.draw(v,True)
        a,b=~mg,g['ok']; iou=(a&b).sum()/(a|b).sum(); print(f'[{v}] 전체 윤곽 겹침 {iou:.2f}')
        ov=np.full(ref.shape,255,np.uint8); ov[a&b]=(200,200,200); ov[a&~b]=(255,90,90); ov[b&~a]=(90,130,255); tiles.append(ov)
        for (k,vn,tag,poly,sub,yaw) in O:
            if vn!=v or k=='torso': continue
            q=np.zeros(mg.shape,np.uint8); cv2.fillPoly(q,[poly.astype(np.int32)],1); q=(q>0)&~mg; w=b&np.isin(g['part'],np.nonzero(pick(k,tag))[0])
            if k in('hood','pack','backp','jaw','pelvis','cutter','gunbody'): w&=g['hit']
            if w.sum()<60: print('   안 보임',k,tag); bad.append((v,tag,'안 보임')); n+=1; continue
            bx=lambda M:(lambda y,x:(np.percentile(x,1),np.percentile(x,99),np.percentile(y,1),np.percentile(y,99)))(*np.nonzero(M)); A,B=bx(q),bx(w); W=(B[1]-B[0])/(A[1]-A[0]); H=(B[3]-B[2])/(A[3]-A[2]); dx=(B[0]+B[1]-A[0]-A[1])/2; dy=(B[2]+B[3]-A[2]-A[3])/2
            ca,cb=ref[q].astype(float).mean(0),im[w].astype(float).mean(0); L=cb.mean()-ca.mean(); T=np.abs((cb-cb.mean())-(ca-ca.mean())).max(); hi=np.percentile(im[w].mean(-1),95)-np.percentile(ref[q].mean(-1),95)
            arm=k in('gunbody','barrel','scope','cutter','piston','hinge','elbow','blade','up'); leg=k in('fe','shn','an'); tol=.18 if arm or leg else .13; pos=40 if arm else 9e9 if leg else 14; e=[]
            if abs(W-1)>tol: e.append(f'가로 {W:.2f}배')
            if abs(H-1)>tol: e.append(f'세로 {H:.2f}배')
            if abs(dx)>pos or abs(dy)>pos: e.append(f'자리 ({dx:+.0f},{dy:+.0f})px')
            if abs(L)>14: e.append(f'밝기 {L:+.0f}')
            if abs(hi)>30: e.append(f'밝은 곳 {hi:+.0f}')
            if T>16: e.append(f'색 {T:.0f}')
            n+=1
            if e: bad.append((v,tag,e)); print('   다름',tag,', '.join(e))
    print(f'검사 {n}곳, 합격 {n-len(bad)}, 다름 {len(bad)}')
    if png: Image.fromarray(np.vstack([np.hstack(tiles[:3]),np.hstack(tiles[3:]+[np.full_like(tiles[0],255)])])).resize((1728,864),2).save(png)
if __name__=='__main__': run(sys.argv[1] if len(sys.argv)>1 else None)
