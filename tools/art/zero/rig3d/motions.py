D8 = ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw']; YAW = {d: i*45 for i, d in enumerate(D8)}
h2z = lambda h, y: (h - BASE - y*math.sin(TILT))/math.cos(TILT)/ZS
# 원본 그림에서 잰 관절 (발 원점 기준 가로, 발바닥 위 높이): (팔꿈치, 손목, 손끝)
BIND = {'zero': dict(
  s=dict(R=((-13, 47), (-12, 39.5), (-13, 31)), L=((15, 47), (14, 40), (15, 31))),
  se=dict(R=((-11.5, 48), (-9, 41), (-7.5, 32)), L=((11, 48), (10.5, 41), (12.5, 34))),
  e=dict(R=((-6, 47), (-4.5, 39), (-3.5, 31))),
  ne=dict(R=((12, 42), (12.5, 34), (14, 25)), L=((-14, 45), (-11.5, 38), (-11, 30))),
  n=dict(R=((14, 43), (14.5, 34.5), (15, 26)), L=((-14, 43), (-14, 34.5), (-14, 26))),
  nw=dict(R=((14, 45), (11.5, 37), (12, 29)), L=((-10.5, 42), (-10, 33), (-12.5, 25))),
  w=dict(L=((7, 47), (5.5, 40), (4, 32)))),
 'girl': dict(
  s=dict(R=((-12, 47), (-13, 39), (-14, 30)), L=((13.5, 47), (13.5, 38.5), (15.5, 30))),
  sw=dict(L=((13, 46), (12.5, 37.5), (14, 28)), R=((-12, 47), (-11.5, 40), (-14, 32))),
  w=dict(L=((4.5, 46), (2.5, 37), (1, 29))),
  nw=dict(R=((14, 45), (11.5, 38), (13, 30)), L=((-10, 43), (-10.5, 34.5), (-13.5, 27))),
  n=dict(R=((14, 45), (14, 36.5), (15.5, 28)), L=((-13, 45), (-13, 36), (-14.5, 28))),
  e=dict(R=((-2.5, 46), (-1.5, 37), (0, 29))))}[who]
def mirror(b): o = {'R': 'L', 'L': 'R'}; return {o[k]: tuple((-x, h) for x, h in v) for k, v in b.items()}
if G: BIND['se'] = mirror(BIND['sw']); BIND['ne'] = mirror(BIND['nw'])
else: BIND['sw'] = mirror(BIND['se'])
def bindp(d):
    p = dict(cp=0); Rz = rot(YAW[d])
    for k, (el, wr, ha) in BIND[d].items():
        q = []
        for (x, h), j in ((el, 'el'), (wr, 'wr'), (ha, 'ha')):
            y = (Rz @ J[j+k]).y; q.append(Rz.transposed() @ V((x, y, h2z(h, y))))
        p[k] = q[1]; p['h'+k] = q[2]-q[1]; p['x'+k] = q[0]*1; p['x'+k] = Rz.transposed() @ V((el[0]*S['ex'], (Rz @ q[0]).y, q[0].z + S['ez']))
    if d in 'ew': p['fR'] = (0, .5, 0); p['fL'] = (0, -1.5 if d == 'e' else .5, 0)
    b = S.get('bind', {}).get(d)   # 방향마다 원본과 맞춘 두 발·어깨 자리 (화면이 아니라 캐릭터 좌표)
    if b: p['fR'] = (b[0], b[1], b[2]); p['fL'] = (b[3], b[4], b[5]); p['fyR'], p['fyL'] = b[6], b[7]
    return p
def cyc(keys, t):   # 주기 보간 (Catmull-Rom)
    n = len(keys); t %= 1
    for i in range(n):
        t0 = keys[i][0]; t1 = keys[(i+1) % n][0] + (1 if i == n-1 else 0)
        if t0 <= t < t1:
            u = (t-t0)/(t1-t0); a, b, c, d = (keys[(i+j) % n][1:] for j in (-1, 0, 1, 2))
            return [.5*(2*q + (r_-p)*u + (2*p-5*q+4*r_-s)*u*u + (3*q-p-3*r_+s)*u**3) for p, q, r_, s in zip(a, b, c, d)]
# 달리기·걷기: 디딘 발은 앞꿈치를 바닥에 붙여 두고(바닥은 몸 속도와 똑같이 뒤로 흐른다) IK로 다리를 푼다.
# st 딛는 비율, T 딛는 동안 바닥 이동(그림 px), y0 앞에 딛는 자리, hip (평균 높이, 출렁임), sw 공중 구간 발목 열쇠 자세 [(u, 앞뒤 더하기, 높이, 각도)]
GAIT = {
 'run': dict(n=32, fwd=6, st=.18, T=32, y0=-14, hip=(-3.2, 1.1), hy=11, wid=.52, kh=.05, lw=.92 if G else .96, off=62, heel=6),
 'jog': dict(n=24, fwd=4, st=.24, T=29, y0=-13, hip=(-2.9, 1.0), hy=9, wid=.52, kh=.05, lw=.92 if G else .96, off=58, heel=10),
 'walk': dict(n=24, fwd=2, st=.58, T=34, y0=-14.5, hip=None, hy=7, wid=.75, kh=.12, lw=.97, off=40, heel=20, shear=.5)}
STRIDE = {k: g['T']/g['st'] for k, g in GAIT.items()}   # 한 바퀴에 몸이 가는 거리 (그림 px)
SHEAR = (1-math.sin(TILT))/math.cos(TILT)/ZS            # 게임 바닥은 위에서 본 평면: 화면 위아래로도 1:1로 움직이게 발 높이를 옮긴다
sm = lambda x: max(0, min(1, x))**2*(3-2*max(0, min(1, x)))
def ankle(g, u, m):
    """딛는 동안(u 0~1)의 발목 -> (앞뒤, 높이, 각도, 앞꿈치 앞뒤, 뒤꿈치로만 딛는지). 뒤꿈치로 받고(heel) 발바닥을 붙였다가 앞꿈치로 민다(off). 바닥에 닿은 점은 정확히 T만큼 뒤로 간다"""
    ball = g['y0']+m-5+g['T']*u; b = g['heel']*(1-sm(u/.17)); a = g['off']*sm((u-.55)/.45)
    if b > 0: h = math.radians(b); return ball+4.98+3.6-(3.6*math.cos(h)-5*math.sin(h)), 5*math.cos(h)+3.6*math.sin(h), -b, ball, b > 3
    th = math.radians(40+a); return ball+6.5*math.cos(th), .82+6.5*math.sin(th), a, ball, False
def legs(kind, t, d, hip=None):
    g = GAIT[kind]; c = math.cos(math.radians(YAW[d])); st = g['st']; run = kind != 'walk'; jog = kind == 'jog'
    m = (10 if c > 0 else 8)*c if run else (4.5 if c > 0 else 2)*c; m += g['fwd']*(1-c*c);   # fwd: 디디는 자리를 뒤로 옮겨 무게를 앞에 싣는다
    p = dict(kh=g['kh'], lw=g['lw'], ct={})
    for k, o in (('R', 0), ('L', .5)):
        ph = (t+o) % 1; s = -1 if k == 'R' else 1; an = J['an'+k]
        if ph < st: y, zz, a, ball, hl = ankle(g, ph/st, m); zz += ball*c*SHEAR*g.get('shear', 1); p['ct'].update({} if hl else {k: ball}); p['tb'+k] = max(0, a)
        else:
            u = (ph-st)/(1-st); p['tb'+k] = g['off']*(1-sm(u/.2)); P0, P1 = ankle(g, 1, m), ankle(g, 0, m); v = g['T']/st*(1-st)
            K = ([(0, P0[0], P0[1], P0[2]), (.15, P0[0]+2.5-max(0, m)*.4, 10.5, 74), (.34, P0[0]-2-max(0, m)*.4, 16, 84), (.5, 3+m*.3, 18.5, 74), (.68, -9+m*.4, 14.5, 20), (.87, P1[0]-5, 9.5, -14), (1, P1[0], P1[1], P1[2])] if jog else [(0, P0[0], P0[1], P0[2]), (.16, P0[0]+3-max(0, m)*.4, 11.5, 80), (.36, P0[0]-2-max(0, m)*.4, 18.5, 96), (.52, 2+m*.3, 21.5, 88), (.68, -11+m*.3, 17.5, 28), (.86, P1[0]-6, 11, -10), (1, P1[0], P1[1], P1[2])] if run else
                 [(0, P0[0], P0[1], P0[2]), (.22, P0[0]-1.5, 9.4, 40), (.5, m*.5, 7.4, 10), (.8, P1[0]-1.2, 6.8, -16), (1, P1[0], P1[1], P1[2])])
            i = next(q for q in range(len(K)-1) if u <= K[q+1][0]); q0, q1 = K[i], K[i+1]; w = (u-q0[0])/(q1[0]-q0[0]); out = []
            for q in (1, 2, 3):
                def tg(n_):   # 끝점 기울기: 딛고 떼는 순간은 바닥 속도에 맞춰 튀지 않게
                    if n_ in (0, len(K)-1): return v*.5 if q == 1 else 0
                    return (K[n_+1][q]-K[n_-1][q])/(K[n_+1][0]-K[n_-1][0])
                h = q1[0]-q0[0]; out.append((2*w**3-3*w*w+1)*q0[q]+(w**3-2*w*w+w)*h*tg(i)+(-2*w**3+3*w*w)*q1[q]+(w**3-w*w)*h*tg(i+1))
            y, zz, a = out; sh = 1-.75*math.sin(math.pi*u) if run else 1-.4*math.sin(math.pi*u); zz += (y-5)*c*SHEAR*sh*g.get('shear', 1)
        p['f'+k] = (-s*abs(an.x)*(1-g['wid']), y-an.y, zz-an.z); p['fp'+k] = a; p['fy'+k] = -s*6
    if not run and hip is None: return p
    if not run: p['hip'] = (0, 0, hip); p['hy'] = hyaw(g, t); return p
    p['hip'] = (0, 0, g['hip'][0] - 2.4*max(0, c) - g['hip'][1]*math.cos(4*math.pi*(t-st/2))); p['hy'] = -g['hy']*math.cos(2*math.pi*(t-.03)); return p
hyaw = lambda g, t: -g['hy']*math.cos(2*math.pi*(t-.03))
def flex(u):   # 걷기: 디딘 다리의 무릎 굽힘(도). 닿을 때 거의 펴고, 살짝 받아 준 뒤 다시 펴고, 뗄 때만 굽힌다
    pts = [(0, 4), (.18, 12), (.5, 5), (.75, 6), (1, 30)]; i = next(i for i in range(4) if u <= pts[i+1][0]); a, b = pts[i], pts[i+1]; return a[1]+(b[1]-a[1])*sm((u-a[0])/(b[0]-a[0]))
def walk(d, n=24):
    """골반 높이를 정해 두지 않고, 디딘 다리가 flex만큼만 굽는 높이로 매 순간 맞춘다 (가운데에서 높고 두 발이 닿을 때 낮다)"""
    g = GAIT['walk']; N = 96; need = []
    for i in range(N):
        t = i/N; p = legs('walk', t, d); top = 99; Rh = rot(hyaw(g, t))
        for k, o in (('R', 0), ('L', .5)):
            ph = (t+o) % 1; th = J['hips'] + Rh @ (J['th'+k]-J['hips']); an = J['an'+k]+V(p['f'+k]); A, B = (J['kn'+k]-J['th'+k]).length, (J['an'+k]-J['kn'+k]).length
            if ph < g['st']: f = flex(ph/g['st'])
            elif ph > .9: f = 8   # 닿기 직전에도 무릎을 편다
            else: continue
            D = math.sqrt(A*A+B*B+2*A*B*math.cos(math.radians(f))); h = D*D-(th.x-an.x)**2-(th.y-an.y)**2; top = min(top, an.z+math.sqrt(max(1, h))-th.z)
        need.append(top)
    G_ = [math.exp(-(j/5)**2/2) for j in range(-14, 15)]; W = sum(G_); z = [sum(need[(i+j-14) % N]*G_[j] for j in range(29))/W for i in range(N)]
    return [legs('walk', i/n, d, z[i*N//n]) for i in range(n)]
def arms(t, run, jog=False):
    c = math.cos(2*math.pi*(t+.02)); q = {}   # c=1: 오른발 앞 -> 오른팔 뒤, 왼팔 앞
    for k, s, w in (('R', -1, -c), ('L', 1, c)):
        f = (w+1)/2
        a, b = (V((s*11.4, 7.5, 42)), V((s*5.5, -13, 49.5))) if jog else (V((s*11.4, 8.5, 45)), V((s*5.5, -14.5, 53))) if run else (V((s*13.2, 7, 38)), V((s*10.8, -12, 41)))
        q[k] = a.lerp(b, f) + V((0, 0, -math.sin(math.pi*f)*(2 if run else 1))); q['e'+k] = (s*(.3 if run else .55), 1, -.35)
    q['cy'] = (-13 if run else -6)*c; q['cp'] = (11 if jog else 21) if run else 5; return q
def U(w, p, **k): d = dict(p); d.update(k); d['wp'] = w; return d
# 무기별 상체 자세 (엉덩이 고정). wp: [(무기, 손, 방향, 손 기준 이동)]
F = V((0, -1, .02))
def pistol(r): return dict(cy=22-r*4, cp=3-r*4, R=(-4.5, -18.5+r*3.5, 54.5+r*2.2), hR=(0, -1, .05+r*.4), eR=(-.8, .3, -1), L=(8.5, -8, 44.5), eL=(1, .6, -.4), hL=(-.5, -1, .3), wp=[('pistol', 'R', V((0, -1, .02+r*.42)), V((0, 0, 0)))])
def shotgun(r, pump=0):
    d = V((.12, -1, .1+r*.25)); R = V((-7.5, -4+r*3.5, 46.5+r*1.2)); return dict(cy=24-r*7, cp=5-r*7, R=R, eR=(-1, .8, -.3), hR=d, L=R+d*(12-pump*4.5)+V((.6, 0, -1.2)), eL=(1, .1, -.9), hL=(-.9, -.6, .2), wp=[('shotgun', 'R', d, V((0, 0, 0)))])
def railgun(r):
    d = V((.1, -1, .0+r*.12)); R = V((-9.5, 1.5+r*4, 41+r)); return dict(cy=26-r*8, cp=7-r*9, R=R, eR=(-1, 1, 0), hR=d, L=R+d*13.5+V((.5, 0, .2)), eL=(1, .1, -.8), hL=(-.9, -.6, .2), wp=[('railgun', 'R', d, V((0, 0, -1)))])
BL = [('bladeR', 'R', None, V((0, 0, 0))), ('bladeL', 'L', None, V((0, 0, 0)))]
UP = {
 'smartPistol': [pistol(0), pistol(1), pistol(.45)],
 'shotgun': [shotgun(0), shotgun(1), shotgun(.5), shotgun(.15, 1), shotgun(0, .3)],
 'railgun': [railgun(0), railgun(1), railgun(.7), railgun(.3)],
 'mantisBlade': [dict(cy=-34, cp=1, R=(-16, 8, 62), eR=(-1, .4, -1), L=(8, -9, 47), eL=(1, .3, -.6), wp=BL), dict(cy=2, cp=7, R=(-17, -12, 56), eR=(-.5, .5, -1), L=(13, -3, 46), eL=(1, .6, -.4), wp=BL), dict(cy=34, cp=9, R=(2, -19, 50), eR=(-1, 0, -.5), L=(16, 5, 45), eL=(1, 1, -.2), wp=BL), dict(cy=54, cp=9, R=(13, -13, 44), eR=(-.6, -1, -.2), L=(15, 9, 45), eL=(1, 1, 0), wp=BL), dict(cy=30, cp=5, R=(5, -14, 42), eR=(-1, -.4, -.2), L=(14, 4, 42), eL=(1, 1, 0), wp=BL)],
 'monowire': [dict(cy=-30, cp=-5, R=(-13, 9, 67), eR=(-1, .2, -.6), L=(9, -9, 46), eL=(1, .4, -.5), wp=[('handle', 'R', V((0, .7, .7)), V((0, 0, 0)))]), dict(cy=0, cp=3, R=(-10, -6, 71), eR=(-1, .2, -.3), L=(12, -4, 45), eL=(1, .6, -.4), wp=[('handle', 'R', V((0, -.3, 1)), V((0, 0, 0)))]), dict(cy=32, cp=10, R=(-1, -20, 53), eR=(-1, .2, -.5), L=(15, 5, 45), eL=(1, 1, -.2), wp=[('handle', 'R', V((0, -1, 0)), V((0, 0, 0)))]), dict(cy=42, cp=9, R=(7, -16, 43), eR=(-1, -.3, -.3), L=(15, 6, 44), eL=(1, 1, -.2), wp=[('handle', 'R', V((.4, -1, -.4)), V((0, 0, 0)))])],
 'arcCoil': [dict(cy=10, cp=2, R=(-7, -9, 49), eR=(-1, .5, -.6), L=(5, -9, 49), eL=(1, .5, -.6), wp=[('coil', 'R', None, V((0, 0, 0)))]), dict(cy=30, cp=6, R=(-3, -20, 55.5), eR=(-1, .1, -.8), hR=(0, -.35, 1), L=(3, -12, 52), eL=(1, .3, -.7), hL=(-1, -.6, .1), wp=[('coil', 'R', None, V((0, 0, 0)))]), dict(cy=26, cp=2, R=(-3.5, -17.5, 57), eR=(-1, .1, -.8), hR=(0, -.1, 1), L=(3, -11, 52), eL=(1, .3, -.7), hL=(-1, -.6, .1), wp=[('coil', 'R', None, V((0, 0, 0)))])],
 'throw': [dict(cy=-32, cp=-4, R=(-15, 9, 60), eR=(-1, .2, -.8), L=(5, -14, 52), eL=(1, .2, -.6), wp=[('orb', 'R', None, V((0, 0, 0)))]), dict(cy=-4, cp=3, R=(-11, -5, 70), eR=(-1, .2, -.3), L=(10, -8, 47), eL=(1, .4, -.5), wp=[('orb', 'R', None, V((0, 0, 0)))]), dict(cy=30, cp=11, R=(-1, -20, 52), eR=(-1, .2, -.5), L=(14, 4, 44), eL=(1, 1, -.2), wp=[]), dict(cy=30, cp=9, R=(3, -16, 42), eR=(-1, .1, -.3), L=(14, 4, 43), eL=(1, 1, -.2), wp=[])],
 'device': [dict(cy=-6, cp=6, L=(4, -12, 47), eL=(1, .5, -.6), hL=(-.6, -1, .2), R=(-5, -11, 49), eR=(-1, .5, -.5), hR=(.6, -.8, 0), wp=[('pad', 'L', V((-.3, -1, 0)), V((0, 0, 1)))]), dict(cy=-6, cp=8, L=(4, -12, 46), eL=(1, .5, -.6), hL=(-.6, -1, .2), R=(-2, -12, 48), eR=(-1, .5, -.5), hR=(.7, -.6, -.4), wp=[('pad', 'L', V((-.3, -1, 0)), V((0, 0, 1)))]), dict(cy=8, cp=-2, L=(6, -10, 45), eL=(1, .5, -.6), hL=(-.6, -1, .2), R=(-9, -8, 66), eR=(-1, .1, -.5), hR=(0, -.2, 1), wp=[('pad', 'L', V((-.3, -1, 0)), V((0, 0, 1)))])],
 'run': [arms(i/12, True) for i in range(12)], 'jog': [arms(i/12, True, True) for i in range(12)], 'walk': [arms(i/12, False) for i in range(12)],
}
# 앞으로 달리며 공격할 때 쓰는 기울인 자세(<무기>R): 손 목표도 허리를 축으로 함께 숙이고, 겨눈 방향은 그대로 둔다
LEAN = 14
def leaned(p):
    q = dict(p); q['cp'] = p.get('cp', 0)+LEAN; o = V((0, 0, 42))
    for k in 'RL':
        if k in p: q[k] = o + rot(0, LEAN) @ (V(p[k])-o) + V((0, 0, 2.5))
    return q
for k_ in ('smartPistol', 'shotgun', 'railgun', 'mantisBlade', 'monowire', 'arcCoil', 'throw', 'device'): UP[k_+'R'] = [leaned(p) for p in UP[k_]]
LO = {'run': lambda d: [legs('run', i/32, d) for i in range(32)], 'jog': lambda d: [legs('jog', i/24, d) for i in range(24)], 'walk': lambda d: walk(d),
      'stand': [dict(hip=(0, .3, -2), fR=(-1.2, 4, 0), fL=(1.2, -4, 0), fyR=-22)]}
