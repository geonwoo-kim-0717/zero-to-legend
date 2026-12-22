# rig.py(시제품)의 뼈대·몸 만들기를 재사용해 rig2.py를 만든다
s=open('rig_base.py').read(); a,rest=s.split('# ---------- 카메라·빛·렌더 ----------')
def r(x,y,n=1):
    global a
    assert x in a,x; a=a.replace(x,y) if n==0 else a.replace(x,y,n)
r("DS = sys.argv[3].split(','); MO = sys.argv[4].split(',') if len(sys.argv) > 4 else ['idle', 'shoot', 'slash']","DS = sys.argv[3].split(','); MO = sys.argv[4].split(',')")
r("TILT = math.radians(12)","TILT = math.radians(25); BASE = 3.5; ZS = 1.025")
# 손을 원본처럼 길게
r("J['ha'+k] = V((s*(sx+4.4), -1.2, 32))","J['ha'+k] = V((s*(sx+4.4), -1.2, 30-S['hl']))")
# loft 촘촘하게 + 텍스처 투영 대상 표시
r("    vs, cs, ws, fs = [], [], [], []; n = len(rings)","""    rr = []
    for i in range(len(rings)-1):
        p, q = rings[i], rings[i+1]; m = max(1, math.ceil((q[0]-p[0]).length/1.2))
        for j in range(m):
            t = j/m; w = {b: p[4].get(b, 0)*(1-t)+q[4].get(b, 0)*t for b in {*p[4], *q[4]}}
            rr.append((p[0].lerp(q[0], t), p[1]*(1-t)+q[1]*t, p[2]*(1-t)+q[2]*t, p[3], {b: x for b, x in w.items() if x > 0}) + ((p[5],) if len(p) > 5 else ()))
    rings = rr + [rings[-1]]; seg = 40
    vs, cs, ws, fs = [], [], [], []; n = len(rings)""")
r("o = mesh(name, vs, fs, cs, ws, arm_part)","o = mesh(name, vs, fs, cs, ws, arm_part); o['tex'] = True")
r("mesh('collar', vs, fs, cs, ws)","mesh('collar', vs, fs, cs, ws)['tex'] = True")
import re
a=re.sub(r"\n    mesh\('patch'.*","",a); a=re.sub(r"\nmesh\('logo'.*","",a)
a=a.replace("setb('ft'+k, a2, rot(p.get('fy'+k, 0)))","setb('ft'+k, a2, rot(p.get('fy'+k, 0), p.get('fp'+k, 0)))")
r("        fd = (wr-el).normalized(); hd","        if 'x'+k in p:   # 원본 자세 맞춤: 팔 길이를 원본 그림에 맞춰 늘이거나 줄인다\n            el, wr = V(p['x'+k]), t\n            for bn, h0, h1, rr in (('ua'+k, sh, el, J['el'+k]-J['sh'+k]), ('fa'+k, el, wr, J['wr'+k]-J['el'+k])):\n                q = (Rc @ rr).normalized().rotation_difference((h1-h0).normalized()).to_matrix(); arm.pose.bones[bn].matrix = M.Translation(h0) @ (q @ Rc @ REST[bn].to_3x3()).to_4x4() @ M.Diagonal((1, (h1-h0).length/rr.length, 1, 1)); bpy.context.view_layer.update()\n        fd = (wr-el).normalized(); hd")
a=a.split("# ---------- 포즈 ----------")
b=a[1].split("def aimp")[0].rsplit('\n',2)[0]
open('rig2.py','w').write(a[0].split('# 무기 (원점')[0]+"exec(open('weapons.py').read())\n# ---------- 포즈 ----------"+b+"\nexec(open('motions.py').read())\nexec(open('fit_eval.py' if os.environ.get('FIT') else 'render.py').read())\n")
