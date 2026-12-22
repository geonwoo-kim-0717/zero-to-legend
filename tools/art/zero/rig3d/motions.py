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
RUN = [(0, -9.5, 6.4, -12), (.12, -2.5, 5, 0), (.25, 5.5, 5.6, 14), (.36, 12, 9.5, 48), (.5, 15.5, 19.5, 82), (.62, 8.5, 21, 74), (.76, -4, 15, 28), (.88, -11, 10.5, 0)]
WALK = [(0, -8, 5.6, -14), (.14, -3.5, 5, 0), (.32, 3, 5, 0), (.48, 8, 6.4, 24), (.6, 8.8, 9.6, 46), (.74, 1, 9, 22), (.88, -6.5, 7.2, -8)]
def legs(K, t, hz, hsw, wid=.52, kh=.05, lw=.92 if G else .96):
    p = dict(kh=kh, lw=lw)
    for k, o in (('R', 0), ('L', .5)):
        y, zz, a = cyc(K, t+o); s = -1 if k == 'R' else 1; an = J['an'+k]; p['f'+k] = (-s*abs(an.x)*(1-wid), y-an.y, zz-an.z); p['fp'+k] = a; p['fy'+k] = -s*6
    c2 = math.cos(4*math.pi*(t-.1)); p['hip'] = (0, 0, hz[0] - hz[1]*c2); p['hy'] = -hsw*math.cos(2*math.pi*t); return p
def arms(t, run):
    c = math.cos(2*math.pi*(t+.02)); q = {}   # c=1: 오른발 앞 -> 오른팔 뒤, 왼팔 앞
    for k, s, w in (('R', -1, -c), ('L', 1, c)):
        f = (w+1)/2
        a, b = (V((s*11.4, 7.5, 42)), V((s*5.5, -13, 49.5))) if run else (V((s*13.6, 5.5, 37.5)), V((s*11.5, -8, 40)))
        q[k] = a.lerp(b, f) + V((0, 0, -math.sin(math.pi*f)*(2 if run else 1))); q['e'+k] = (s*(.3 if run else .55), 1, -.35)
    q['cy'] = (-13 if run else -6)*c; q['cp'] = 11 if run else 3; return q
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
 'run': [arms(i/12, True) for i in range(12)], 'walk': [arms(i/12, False) for i in range(12)],
}
LO = {'run': [legs(RUN, i/12, (-1.2, 1.5), 9) for i in range(12)], 'walk': [legs(WALK, i/12, (-1, .8), 5, .75, .12, .97) for i in range(12)],
      'stand': [dict(hip=(0, .3, -2), fR=(-1.2, 4, 0), fL=(1.2, -4, 0), fyR=-22)]}
