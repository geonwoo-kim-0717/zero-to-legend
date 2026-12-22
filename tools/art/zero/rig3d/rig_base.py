"""제로 남/여 몸통 3D + 뼈대. 단위 1 = 게임 그림 1px, 발 바닥 z=0, 정면 = -Y.
usage: python3 rig.py <who> <outdir> <dirs,comma> [motions,comma]"""
import bpy, sys, math, os, json
from mathutils import Vector as V, Matrix as M, Quaternion
who, out = sys.argv[1], sys.argv[2]; DS = sys.argv[3].split(','); MO = sys.argv[4].split(',') if len(sys.argv) > 4 else ['idle', 'shoot', 'slash']
os.makedirs(out, exist_ok=True)
G = who == 'girl'
W, H, FX, FY, SS = 112, 120, 56, 104, 4     # 캔버스(px), 발 위치, 원본 배율
TILT = math.radians(12)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
C = lambda h: tuple(((int(h[i:i+2], 16)/255) ** 2.2) for i in (0, 2, 4))
if G: P = dict(jacket='252a27', jacket2='191d1b', inner='15161a', pants='2b2f2a', pants2='1b1f1b', boot='3c4a3e', sole='1a201c', skin='e8b592', glove='202428', trim='4c7a40', logo='46d23a', string='75837a', belt='1c2020', metal='8a96a0', glow='7dff5a')
else: P = dict(jacket='262b30', jacket2='191c21', inner='1c1a26', pants='28262b', pants2='19181c', boot='454c52', sole='202430', skin='e6a878', glove='24222c', trim='38747e', logo='3cb0ba', string='76828a', belt='1a1820', metal='8a96a8', glow='4cf4ff')
P = {k: C(v) for k, v in P.items()}

# ---------- 뼈대 ----------
# 몸 치수 (fit.py가 원본 8방향 윤곽에 맞춰 찾은 값은 shape_<who>.json)
S = dict(sx=8.2 if G else 9.6, sz=56, sy=.3, cap=2.4, top=3.9, ru=.8 if G else .86, rf=.8 if G else .86, tx=1, ty=1, nx=1, nz=0, wx=1, wy=1, rt=.95 if G else 1.0, rn=.95 if G else 1.0, an=1, kx=6, ax=7.4, ex=.86, ez=0, by=0, hl=0)
if os.path.exists(f'shape_{who}.json'): S.update(json.load(open(f'shape_{who}.json')))
S.update(json.loads(os.environ.get('SHAPE', '{}')))
sx = S['sx']                      # 어깨 반폭
J = dict(hips=V((0, 0, 37)), spine=V((0, 0, 42)), chest=V((0, 0, 49)), neck=V((0, .5, 60)), headt=V((0, .5, 68)))
for s, k in ((-1, 'R'), (1, 'L')):          # 정면(-Y)을 볼 때 캐릭터의 오른손 = 화면 왼쪽(-X)
    J['sh'+k] = V((s*sx, S['sy']+S['by'], S['sz'])); J['el'+k] = V((s*(sx+2.6), 1.2, 46)); J['wr'+k] = V((s*(sx+4), -.6, 36.5)); J['ha'+k] = V((s*(sx+4.4), -1.2, 32))
    J['th'+k] = V((s*4.6, 0, 36)); J['kn'+k] = V((s*S['kx'], -.8, 21)); J['an'+k] = V((s*S['ax'], .8, 5)); J['to'+k] = V((s*8.4, -6, 2))
for k in 'RL': d_ = J['to'+k]-J['an'+k]; d_.z = 0; J['ba'+k] = V((J['an'+k].x, J['an'+k].y, .8)) + d_.normalized()*4.9   # 중족골(앞꿈치) 관절: 뒤꿈치가 들려도 발가락은 바닥에 남는다
BN = [('hips', 'hips', 'spine', None), ('spine', 'spine', 'chest', 'hips'), ('chest', 'chest', 'neck', 'spine'), ('neck', 'neck', 'headt', 'chest')]
for k in 'RL': BN += [('ua'+k, 'sh'+k, 'el'+k, 'chest'), ('fa'+k, 'el'+k, 'wr'+k, 'ua'+k), ('hd'+k, 'wr'+k, 'ha'+k, 'fa'+k), ('ut'+k, 'th'+k, 'kn'+k, 'hips'), ('sn'+k, 'kn'+k, 'an'+k, 'ut'+k), ('ft'+k, 'an'+k, 'to'+k, 'sn'+k), ('tb'+k, 'ba'+k, 'to'+k, 'ft'+k)]
ad = bpy.data.armatures.new('rig'); arm = bpy.data.objects.new('rig', ad); sc.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for n, a, b, p in BN:
    e = ad.edit_bones.new(n); e.head, e.tail = J[a], J[b]
    if p: e.parent = ad.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
for b in arm.pose.bones: b.rotation_mode = 'QUATERNION'
REST = {b.name: b.bone.matrix_local.copy() for b in arm.pose.bones}

# ---------- 재질: 색(꼭짓점 색 확산) / 노멀 / 앞팔 가림 ----------
def mat(kind):
    m = bpy.data.materials.new(kind); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial')
    a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'
    if kind == 'col':
        d = t.nodes.new('ShaderNodeBsdfDiffuse'); e = t.nodes.new('ShaderNodeEmission'); mix = t.nodes.new('ShaderNodeMixShader')
        rp = t.nodes.new('ShaderNodeAttribute'); rp.attribute_name = 'rp'; nz = t.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = .34; nz.inputs['Detail'].default_value = 3; nz.inputs['Roughness'].default_value = .7; t.links.new(rp.outputs['Vector'], nz.inputs['Vector'])
        rr = t.nodes.new('ShaderNodeMapRange'); [setattr(rr.inputs[i], 'default_value', v) for i, v in ((1, .36), (2, .66), (3, .45), (4, 1.95))]; t.links.new(nz.outputs[0], rr.inputs[0])
        ao = t.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 5; ao.samples = 6; pw_ = t.nodes.new('ShaderNodeMath'); pw_.operation = 'MULTIPLY'; t.links.new(ao.outputs['AO'], pw_.inputs[0]); t.links.new(rr.outputs[0], pw_.inputs[1])
        mu = t.nodes.new('ShaderNodeVectorMath'); mu.operation = 'SCALE'; t.links.new(a.outputs['Color'], mu.inputs[0]); t.links.new(pw_.outputs[0], mu.inputs['Scale']); t.links.new(mu.outputs[0], d.inputs[0]); t.links.new(a.outputs['Color'], e.inputs[0]); t.links.new(a.outputs['Alpha'], mix.inputs[0])   # 알파 1 = 스스로 빛남
        t.links.new(d.outputs[0], mix.inputs[1]); t.links.new(e.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], o.inputs[0])
    return m
MCOL = mat('col')
def emis(build):
    m = bpy.data.materials.new('e'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); t.links.new(build(t), e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return m
def nrm(t):
    g = t.nodes.new('ShaderNodeNewGeometry'); x = t.nodes.new('ShaderNodeVectorTransform'); x.vector_type = 'NORMAL'; x.convert_from = 'WORLD'; x.convert_to = 'CAMERA'
    a = t.nodes.new('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = (.5, .5, -.5); a.inputs[2].default_value = (.5, .5, .5)
    t.links.new(g.outputs['Normal'], x.inputs[0]); t.links.new(x.outputs[0], a.inputs[0]); return a.outputs[0]
MNRM = emis(nrm)
HEADZ = []
def frontm(t):
    c = t.nodes.new('ShaderNodeCameraData'); l = t.nodes.new('ShaderNodeMath'); l.operation = 'LESS_THAN'; HEADZ.append(l); t.links.new(c.outputs['View Z Depth'], l.inputs[0]); return l.outputs[0]
MFR = emis(frontm); MBLK = emis(lambda t: t.nodes.new('ShaderNodeRGB').outputs[0]); next(n for n in MBLK.node_tree.nodes if n.type == 'RGB').outputs[0].default_value = (0, 0, 0, 1)

objs = []
def mesh(name, vs, fs, cols, wts=None, arm_part=False, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.update()
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(cols): ca.data[i].color = c
    ra = me.attributes.new('rp', 'FLOAT_VECTOR', 'POINT')
    for i, c in enumerate(vs): ra.data[i].vector = c
    if smooth:
        for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(MCOL); o['arm'] = arm_part; objs.append(o)
    if wts:
        o.parent = arm; g = {}
        for i, w in enumerate(wts):
            for b, x in w.items():
                if b not in g: g[b] = o.vertex_groups.new(name=b)
                g[b].add([i], x, 'REPLACE')
        md = o.modifiers.new('a', 'ARMATURE'); md.object = arm; md.use_deform_preserve_volume = True
    return o
def col(c, glow=0): return (*P[c], glow) if isinstance(c, str) else c
def loft(name, rings, seg=56, pw=2.0, arm_part=False):
    """rings: (중심, 옆 반지름, 앞뒤 반지름, 색 or f(각도), 가중치, [접선]) — 각도 0 = 정면(-Y), +90 = +X"""
    vs, cs, ws, fs = [], [], [], []; n = len(rings)
    for i, r in enumerate(rings):
        c, rx, ry, cc, w = r[:5]
        t = r[5] if len(r) > 5 else (rings[min(n-1, i+1)][0] - rings[max(0, i-1)][0]); t = t.normalized() if t.length > 1e-6 else V((0, 0, -1))
        up = t if t.z > 0 else -t
        X = (V((1, 0, 0)) - up * up.x).normalized(); Y = up.cross(X)
        for k in range(seg):
            a = 2*math.pi*k/seg; s, co = math.sin(a), math.cos(a)
            f = (abs(s)**pw + abs(co)**pw) ** (-1/pw)
            vs.append(c + X*(rx*s*f) - Y*(ry*co*f)); deg = (math.degrees(a)+180) % 360 - 180
            cs.append(col(cc(deg) if callable(cc) else cc)); ws.append(w)
    for i in range(n-1):
        for k in range(seg):
            a, b = i*seg+k, i*seg+(k+1) % seg; fs.append((a, b, b+seg, a+seg))
    fs.append(tuple(range(seg))[::-1]); fs.append(tuple((n-1)*seg+k for k in range(seg)))
    o = mesh(name, vs, fs, cs, ws, arm_part)
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o
z = lambda h, y=0: V((0, y, h))
# 몸통
def jk(open_w, base='jacket'):
    def f(a):
        if abs(a) < open_w: return 'inner'
        if abs(a) < open_w + 7: return 'string'
        return base
    return f
if G:
    loft('waist', [(z(35), 7.4*S['wx'], 5.4*S['wy'], 'pants', {'hips': 1}), (z(39), 7.2*S['wx'], 5.2*S['wy'], 'pants', {'hips': 1}), (z(41), 6.4*S['wx'], 4.8*S['wy'], 'belt', {'hips': 1}), (z(42.5), 6.2*S['wx'], 4.6*S['wy'], 'belt', {'hips': 1})])
    loft('belly', [(z(42), 5.6, 4.1, 'skin', {'hips': 1}), (z(45), 5.3, 3.9, 'skin', {'spine': 1}), (z(49.5), 5.8, 4.2, 'skin', {'spine': .5, 'chest': .5})])
    loft('torso', [(z(47, S['by']), 7.4*S['tx'], 5.3*S['ty'], jk(26, 'jacket2'), {'spine': .4, 'chest': .6}), (z(48.6, S['by']), 8.2*S['tx'], 5.9*S['ty'], jk(26, 'jacket2'), {'chest': 1}), (z(50, S['by']), 8.4*S['tx'], 6.7*S['ty'], jk(26), {'chest': 1}), (z(54, S['by']), 8.0*S['tx'], 6.7*S['ty'], jk(26), {'chest': 1}), (z(57+S['nz'], S['by']), 6.8*S['nx'], 5.7*S['ty'], jk(24), {'chest': 1}), (z(59.4+S['nz'], S['by']), 5.2*S['nx'], 4.6*S['ty'], lambda a: 'skin' if abs(a) < 34 else 'jacket', {'chest': 1})], pw=2.3)
else:
    loft('waist', [(z(34.5), 7.8*S['wx'], 5.6*S['wy'], 'pants', {'hips': 1}), (z(39), 7.6*S['wx'], 5.4*S['wy'], 'pants', {'hips': 1}), (z(41), 7.4*S['wx'], 5.2*S['wy'], 'belt', {'hips': 1}), (z(43), 7.2*S['wx'], 5.0*S['wy'], 'inner', {'spine': 1})])
    loft('torso', [(z(39.6, S['by']), 8.2*S['tx'], 5.9*S['ty'], jk(24, 'jacket2'), {'hips': .5, 'spine': .5}), (z(41.4, S['by']), 9.0*S['tx'], 7.2*S['ty'], jk(24, 'jacket2'), {'hips': .3, 'spine': .7}), (z(43, S['by']), 9.2*S['tx'], 7.4*S['ty'], jk(24), {'spine': 1}), (z(49, S['by']), 9.4*S['tx'], 7.8*S['ty'], jk(24), {'spine': .3, 'chest': .7}), (z(54, S['by']), 9.0*S['tx'], 7.8*S['ty'], jk(24), {'chest': 1}), (z(57+S['nz'], S['by']), 7.6*S['nx'], 6.6*S['ty'], jk(24), {'chest': 1}), (z(59.6+S['nz'], S['by']), 5.8*S['nx'], 5.0*S['ty'], lambda a: 'inner' if abs(a) < 30 else 'jacket', {'chest': 1})], pw=2.4)
# 목·깃
loft('neck', [(z(57, .3+S['by']), 2.8, 2.8, 'skin', {'chest': 1}), (z(63, .3+S['by']), 2.8, 2.8, 'skin', {'neck': 1})])
def collar(a): return 'trim'
R0 = 5.2 if G else 6.2
vs, fs, cs, ws = [], [], [], []
for i, (h, r, c) in enumerate(((57.5, R0+1.2, 'jacket'), (60.6, R0+.9, 'jacket2'), (61.6, R0+.9, 'trim'), (63.2 if not G else 62.4, R0+1.0, 'trim'), (63.2 if not G else 62.4, R0-.5, 'trim'), (59, R0-.8, 'jacket2'))):
    for k in range(25):
        a = math.radians(32 + (360-64)*k/24); vs.append(V((r*math.sin(a), .3 + S['by'] - r*.88*math.cos(a), h - (1.6 if k in (0, 24) and i > 1 else 0)))); cs.append(col(c)); ws.append({'chest': 1})
for i in range(5):
    for k in range(24): a = i*25+k; fs.append((a, a+1, a+26, a+25))
mesh('collar', vs, fs, cs, ws)
# 팔
for s, k in ((-1, 'R'), (1, 'L')):
    A, E, Wr, Hn = J['sh'+k], J['el'+k], J['wr'+k], J['ha'+k]; L = lambda a, b, t: a.lerp(b, t)
    r = S['ru']; q = S['rf']; u, f, h = 'ua'+k, 'fa'+k, 'hd'+k
    # 목에서 어깨로 이어지는 덩어리: 가슴에 붙어 있어 팔을 뒤로 빼도 어깨가 꺼지지 않는다
    yb = S['sy']+S['by']; R9 = S['top']*r
    loft('trap'+k, [(V((s*sx*.3, S['by'], 58.5)), 2.6, 2.6, 'jacket', {'chest': 1}), (V((s*sx*.68, yb*.6+S['by']*.4, S['sz']+1.6)), R9*.9, R9*.9, 'jacket', {'chest': 1}), (V((s*sx*.98, yb, S['sz']+.2)), R9*.97, R9*.97, 'jacket', {'chest': .9, 'ua'+k: .1}), (V((s*sx*1.12, yb, S['sz']-2.2)), R9*.8, R9*.85, 'jacket', {'chest': .6, 'ua'+k: .4})], seg=16)
    loft('arm'+k, [(L(A, E, -.12), S['cap']*r, S['cap']*1.08*r, 'jacket', {'chest': .6, u: .4}), (L(A, E, .05), S['top']*r, S['top']*r, 'jacket', {'chest': .25, u: .75}), (L(A, E, .35), 4.0*r, 4.1*r, 'jacket', {u: 1}), (L(A, E, .8), 3.7*r, 3.8*r, 'jacket', {u: .8, f: .2}), (E, 3.7*q, 3.8*q, 'jacket', {u: .5, f: .5}), (L(E, Wr, .25), 3.8*q, 3.8*q, 'jacket', {u: .15, f: .85}), (L(E, Wr, .6), 3.7*q, 3.7*q, 'jacket', {f: 1}), (L(E, Wr, .72), 3.4*q, 3.4*q, 'jacket2', {f: 1}), (L(E, Wr, .78), 2.8*q, 2.8*q, 'trim', {f: 1}), (L(E, Wr, .82), 2.2*q, 2.2*q, 'skin', {f: 1}), (L(E, Wr, 1.02), 2.2*q, 2.2*q, 'skin', {f: .6, h: .4}), (L(Wr, Hn, .12), 2.6*q, 2.6*q, 'glove', {h: 1}), (L(Wr, Hn, .6), 2.8*q, 2.9*q, 'glove', {h: 1}), (L(Wr, Hn, 1.1), 1.9*q, 2.0*q, 'glove', {h: 1})], seg=16, arm_part=True)
    # 어깨 표식
    c = L(A, E, .42); X = s*4.35*r
    mesh('patch'+k, [c+V((X, 0, 1.9)), c+V((X, -1.9, -1.4)), c+V((X, 1.9, -1.4))], [(0, 1, 2)], [col('logo', .55)]*3, [{u: 1}]*3, True, False)
# 등 삼각 표식
b = lambda x, zz: V((x, (6.95 if G else 8.0), zz)); zc = 53 if G else 51.5
out3 = [(0, 3.4), (-3.2, -2.1), (3.2, -2.1)]
mesh('logo', [b(x, zc+y) for x, y in out3] + [b(x*.42, zc+(y-.27)*.42) for x, y in out3], [(0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], [col('logo', .55)]*6, [{'chest': 1}]*6, False, False)
# 다리
for s, k in ((-1, 'R'), (1, 'L')):
    A, K, N = J['th'+k], J['kn'+k], J['an'+k]; L = lambda a, b, t: a.lerp(b, t); r = .95 if G else 1.0; t, n, f = 'ut'+k, 'sn'+k, 'ft'+k
    strap = lambda a, s=s: 'logo' if 60 < a*s < 100 else 'pants'
    loft('leg'+k, [(L(A, K, -.12), 3.6*S['rt'], 4.4*S['rt'], 'pants', {'hips': .7, t: .3}), (L(A, K, .1), 5.1*S['rt'], 6.0*S['rt'], 'pants', {'hips': .3, t: .7}), (L(A, K, .42), 5.2*S['rt'], 6.0*S['rt'], 'pants', {t: 1}), (L(A, K, .5), 5.1*S['rt'], 5.2*S['rt'], strap, {t: 1}), (L(A, K, .62), 5.1*S['rt'], 5.2*S['rt'], strap, {t: 1}), (L(A, K, .7), 4.8*S['rt'], 4.9*S['rt'], 'pants2', {t: 1}), (L(A, K, .88), 4.5*S['rt'], 4.6*S['rt'], 'pants', {t: .8, n: .2}), (K, 4.4*S['rn'], 4.6*S['rn'], 'pants2', {t: .5, n: .5}), (L(K, N, .14), 4.8*S['rn'], 5.2*S['rn'], 'pants', {t: .2, n: .8}), (L(K, N, .4), 5.3*S['rn'], 5.7*S['rn'], 'pants', {n: 1}), (L(K, N, .5), 5.0*S['rn']*S['an'], 5.3*S['rn']*S['an'], 'pants2', {n: 1}), (L(K, N, .6), 3.6*S['rn']*S['an'], 3.7*S['rn']*S['an'], 'belt', {n: 1}), (L(K, N, .7), 2.9*S['rn']*S['an'], 3.0*S['rn']*S['an'], 'belt', {n: 1}), (L(K, N, .84), 2.7*S['rn']*S['an'], 2.8*S['rn']*S['an'], 'belt', {n: 1})], seg=20)
    d = (J['to'+k]-N); d.z = 0; d.normalize(); c0 = V((N.x, N.y, 0))
    # 부츠 (원본: 발목 위까지 올라오는 목 + 앞코로 갈수록 낮아지는 쐐기). bootsh = 목, boot = 발
    loft('bootsh'+k, [(L(K, N, .76), 2.75, 2.9, 'boot', {n: 1}), (L(K, N, .79), 3.05, 3.25, 'boot', {n: 1}), (L(K, N, .84), 2.9, 3.1, 'boot', {n: .85, f: .15}), (L(K, N, .97), 2.9, 3.3, 'boot', {n: .4, f: .6}), (N+V((0, -.3, -1.6)), 3.0, 3.6, 'boot', {f: 1}), (N+V((0, -.4, -3)), 3.0, 3.6, 'boot', {f: 1})], seg=20)
    Bf = V((0, -1, 0)); loft('boot'+k, [(c0+d*a_+V((0, 0, h_/2)), w_, h_/2, 'boot', {f: 1-tb_, 'tb'+k: tb_} if 0 < tb_ < 1 else {'tb'+k: 1} if tb_ else {f: 1}, Bf) for a_, w_, h_, tb_ in ((-3.5, 2.0, 3.6, 0), (-2.6, 2.9, 4.8, 0), (0, 3.1, 5.8, 0), (2.2, 3.3, 5.0, 0), (3.8, 3.5, 4.0, 0), (5.4, 3.4, 3.3, .7), (6.6, 3.1, 2.9, 1), (8.0, 2.5, 2.5, 1), (8.9, 1.4, 1.9, 1))], seg=16, pw=2.5)
# 무기 (원점 = 손, 앞 = -Y)
def box(name, bs):
    vs, fs, cs = [], [], []
    for (x0, y0, z0), (x1, y1, z1), c, gl in bs:
        i = len(vs); vs += [V((x, y, zz)) for x in (x0, x1) for y in (y0, y1) for zz in (z0, z1)]; cs += [col(c, gl)]*8
        fs += [tuple(i+q for q in f) for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))]
    return mesh(name, vs, fs, cs, None, True, False)
gun = box('gun', [((-1.1, -10.5, .4), (1.1, 1.6, 3.4), 'metal', 0), ((-1.2, -9, 3.0), (1.2, -1, 3.9), 'glow', .8), ((-1, -1.6, -3), (1, 1.4, .6), 'glove', 0), ((-.8, -11.5, 1.2), (.8, -10.4, 2.8), 'inner', 0)])
def blade():
    pts = [(-1.4, 4, 0), (-1.8, -3, 0), (-1.4, -12, 0), (1.6, -21, 0), (2.4, -11, 0), (2.4, -2, 0), (1.4, 4, 0)]; vs = [V((0, y, x*1.15+1)) for x, y, _ in pts]; e = [V((.55, y, x*1.15+1)) for x, y, _ in pts]
    n = len(pts); fs = [tuple(range(n)), tuple(n+i for i in range(n))[::-1]] + [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]
    cs = [col('glow', .85) if i in (1, 2, 3) else col('metal', .2) for i in range(n)]*2
    return mesh('blade', vs+e, fs, cs, None, True, False)
bl = blade()

# ---------- 포즈 ----------
def rot(yaw=0, pitch=0, roll=0): return (M.Rotation(math.radians(yaw), 3, 'Z') @ M.Rotation(math.radians(pitch), 3, 'X') @ M.Rotation(math.radians(roll), 3, 'Y'))
def setb(n, head, R): arm.pose.bones[n].matrix = M.Translation(head) @ (R @ REST[n].to_3x3()).to_4x4(); bpy.context.view_layer.update()
def limb(b1, b2, root, tgt, l1, l2, hint, base, r1, r2):
    d = tgt - root; L = min(max(d.length, abs(l1-l2)+.5), (l1+l2)*.997); u = d.normalized(); a = (l1*l1 - l2*l2 + L*L)/(2*L); h = math.sqrt(max(0, l1*l1-a*a))
    p = (hint - u*hint.dot(u)).normalized(); mid = root + u*a + p*h; end = root + u*L
    for b, h0, d1, rr in ((b1, root, (mid-root), r1), (b2, mid, (end-mid), r2)):
        q = (base @ rr).normalized().rotation_difference(d1.normalized()).to_matrix(); setb(b, h0, q @ base)
    return mid, end
def pose(p):
    """hip=(x,y,z) 이동, hy 골반 회전, cy/cp/cr 가슴 회전(도), R/L 손 목표(캐릭터 좌표), er/el 팔꿈치 방향, fr/fl 발목 이동"""
    hp = J['hips'] + V(p.get('hip', (0, 0, 0))); Rh = rot(p.get('hy', 0)); cy, cp, cr = p.get('cy', 0), p.get('cp', 0), p.get('cr', 0); Rc = rot(cy, cp, cr); Rs = rot((cy+p.get('hy', 0))/2, cp/2, cr/2)
    setb('hips', hp, Rh); sp = hp + Rh @ (J['spine']-J['hips']); setb('spine', sp, Rs); ch = sp + Rs @ (J['chest']-J['spine']); setb('chest', ch, Rc); nk = ch + Rc @ (J['neck']-J['chest']); setb('neck', nk, rot(cy*.3, 0, 0))
    info = {'neck': nk}
    for k in 'RL':
        sh = ch + Rc @ (J['sh'+k]-J['chest']); t = V(p[k]) if k in p else ch + Rc @ (J['wr'+k]-J['chest'])
        el, wr = limb('ua'+k, 'fa'+k, sh, t, (J['el'+k]-J['sh'+k]).length, (J['wr'+k]-J['el'+k]).length, V(p.get('e'+k, (0, 1, -.3))), Rc, J['el'+k]-J['sh'+k], J['wr'+k]-J['el'+k])
        fd = (wr-el).normalized(); hd = V(p['h'+k]).normalized() if 'h'+k in p else fd
        q = (Rc @ (J['ha'+k]-J['wr'+k])).normalized().rotation_difference(hd).to_matrix(); setb('hd'+k, wr, q @ Rc); info['wr'+k] = wr; info['fd'+k] = fd; info['hd'+k] = hd
        th = hp + Rh @ (J['th'+k]-J['hips']); an = J['an'+k] + V(p.get('f'+k, (0, 0, 0)))
        kn, a2 = limb('ut'+k, 'sn'+k, th, an, (J['kn'+k]-J['th'+k]).length, (J['an'+k]-J['kn'+k]).length, V((p.get('kh', .25)*(1 if k == 'L' else -1), -1, 0)), Rh, J['kn'+k]-J['th'+k], J['an'+k]-J['kn'+k])
        setb('ft'+k, a2, rot(p.get('fy'+k, 0)))
        if 'lw' in p:   # 달릴 때 바지통을 가늘게
            for bn in ('ut'+k, 'sn'+k): arm.pose.bones[bn].matrix = arm.pose.bones[bn].matrix @ M.Diagonal((p['lw'], 1, p['lw'], 1)); bpy.context.view_layer.update()
            setb('ft'+k, a2, rot(p.get('fy'+k, 0), p.get('fp'+k, 0)))
    for k in 'RL':
        b_ = arm.pose.bones['ft'+k].matrix @ REST['ft'+k].inverted(); setb('tb'+k, b_ @ J['ba'+k], b_.to_3x3() @ rot(0, -p.get('tb'+k, 0)))   # tb: 발가락이 발등에 대해 꺾인 각도
    return info
def place(o, pos, d, up=V((0, 0, 1))):
    y = -d.normalized(); x = y.cross(up).normalized(); zz = x.cross(y); m = M((x, y, zz)).transposed().to_4x4(); m.translation = pos; o.matrix_world = m
# 총: 오른손으로 겨누고 왼손 받침. 반동 r
def aimp(r=0, up=0):
    y = -19 + r*3.2; zz = 55.5 + r*1.6 + up; return dict(cy=16 - r*3, cp=-2 + r*-3 if False else 2 - r*4, hip=(0, .3+r*.7, -1.6), R=(-2.6, y, zz), L=(1.4, y+1.2, zz-1.6), eR=(-1, .2, -.8), eL=(1, .2, -.9), hR=(0, -1, .02+r*.28), hL=(-.35, -1, .1), fR=(-.6, 3, 0), fL=(.6, -3.4, 0), fyR=-22, gun=V((0, -1, .02+r*.32)))
MOT = {
 'idle': [dict()],
 'shoot': [dict(cy=8, hip=(0, 0, -.8), R=(-6, -11, 44), L=(4, -11, 43), eR=(-1, .5, -.4), eL=(1, .5, -.4), hR=(0, -1, -.5), hL=(-.4, -1, -.3), fR=(-.3, 1.5, 0), fL=(.3, -1.7, 0), gun=V((0, -1, -.75))), aimp(0), aimp(1), aimp(.55), aimp(.15), aimp(0)],
 'slash': [
  dict(cy=-28, cp=2, hip=(0, 1, -2), R=(-17, 6, 57), L=(8, -9, 47), eR=(-.6, .6, -1), eL=(1, .3, -.6), fR=(-1, 4, 0), fL=(1, -2, 0), fyR=-25),
  dict(cy=-42, cp=0, hip=(-.6, 2, -2.6), R=(-16, 10, 63), L=(6, -13, 50), eR=(-1, .4, -1), eL=(1, .2, -.6), fR=(-1, 5, 0), fL=(1, -2.5, 0), fyR=-30),
  dict(cy=6, cp=6, hip=(0, -2.2, -3.4), R=(-17, -12, 56), L=(12, -3, 46), eR=(-.5, .5, -1), eL=(1, .6, -.4), fR=(-1, 6, 0), fL=(1, -6, 0), fyR=-25),
  dict(cy=36, cp=9, hip=(.4, -3.6, -4.2), R=(2, -20, 50), L=(16, 5, 45), eR=(-1, 0, -.5), eL=(1, 1, -.2), fR=(-1, 7, 0), fL=(1, -7.5, 0), fyR=-20),
  dict(cy=58, cp=9, hip=(.6, -3.8, -4.4), R=(14, -13, 43), L=(15, 9, 45), eR=(-.6, -1, -.2), eL=(1, 1, 0), fR=(-1, 7, 0), fL=(1, -7.5, 0), fyR=-15),
  dict(cy=46, cp=6, hip=(.4, -2.6, -3), R=(11, -12, 40), L=(14, 6, 42), eR=(-.8, -.8, -.2), eL=(1, 1, 0), fR=(-1, 6, 0), fL=(1, -6, 0), fyR=-15),
  dict(cy=16, cp=3, hip=(.1, -1, -1.4), R=(-5, -13, 41), L=(12, 1, 38), eR=(-1, .4, -.2), eL=(1, .8, 0), fR=(-.6, 3, 0), fL=(.5, -3, 0), fyR=-12)],
}
# ---------- 카메라·빛·렌더 ----------
cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); sc.collection.objects.link(cam); sc.camera = cam; cd.type = 'ORTHO'; cd.ortho_scale = max(W, H); cd.clip_end = 1000
fwd = V((0, math.cos(TILT), -math.sin(TILT))); upv = V((0, math.sin(TILT), math.cos(TILT))); ctr = V((0, 0, 0)) + upv*(FY-H/2) + V((1, 0, 0))*(W/2-FX)
cm = M((V((1, 0, 0)), upv, -fwd)).transposed().to_4x4(); cm.translation = ctr - fwd*300; cam.matrix_world = cm
for d, e in ((V((.6, .55, -1)), 4.4), (V((-.9, .1, -.2)), 1.6)):
    ld = bpy.data.lights.new('s', 'SUN'); ld.energy = e; ld.angle = .15; lo = bpy.data.objects.new('s', ld); sc.collection.objects.link(lo); lo.rotation_mode = 'QUATERNION'; lo.rotation_quaternion = d.to_track_quat('-Z', 'Y')
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (.85, .92, 1, 1); bg.inputs[1].default_value = .55
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 1; sc.render.threads_mode = 'FIXED'; sc.render.threads = 1
sc.render.resolution_x, sc.render.resolution_y = W*SS, H*SS; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.use_persistent_data = True
proj = lambda p: (FX + p.x, FY - p.dot(upv))
YAW = dict(s=0, se=45, e=90, ne=135, n=180, nw=225, w=270, sw=315)
meta = {}
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root); arm.parent = root; gun.parent = root; bl.parent = root
def shot(path, kind, smp):
    for o in objs: o.data.materials[0] = MCOL if kind == 'c' else MNRM if kind == 'n' else (MFR if o['arm'] else MBLK)
    sc.view_settings.view_transform = 'Standard' if kind == 'c' else 'Raw'; sc.cycles.samples = smp; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
rest_neck = None
for mo in MO:
    for i, p in enumerate(MOT[mo]):
        root.matrix_world = M.Identity(4); bpy.context.view_layer.update()
        f = pose(p); gun.hide_render = mo != 'shoot'; bl.hide_render = mo != 'slash'
        gm = bm_ = None
        if mo == 'shoot': place(gun, f['wrR'] + f['hdR']*2.6, p['gun'])
        if mo == 'slash': place(bl, f['wrR'] - f['fdR']*1.5, f['fdR'], V((0, 0, 1)) if abs(f['fdR'].z) < .9 else V((0, 1, 0)))
        for d in DS:
            root.matrix_world = M.Rotation(math.radians(YAW[d]), 4, 'Z'); bpy.context.view_layer.update()
            R = M.Rotation(math.radians(YAW[d]), 3, 'Z'); nk = R @ f['neck']; r0 = R @ J['neck']; a, b = proj(nk), proj(r0)
            HEADZ[0].inputs[1].default_value = (nk + V((0, 0, 8)) - cam.matrix_world.translation).dot(fwd) - 3.5
            n = f'{who}_{mo}_{d}_{i:02d}'; meta[n] = [a[0]-b[0], a[1]-b[1]]
            for kd, sm in (('c', 12), ('n', 3), ('f', 3)): shot(f'{out}/{n}_{kd}.png', kd, sm)
json.dump(meta, open(f'{out}/meta_{who}_{DS[0]}_{MO[0]}.json', 'w'))
if len(DS) == 8 or os.environ.get('BLEND'): bpy.ops.wm.save_as_mainfile(filepath=f'{out}/{who}.blend')
