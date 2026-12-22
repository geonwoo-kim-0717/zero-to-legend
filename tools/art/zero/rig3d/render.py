import json
import numpy as np, cv2
from scipy import ndimage as nd
from mathutils.bvhtree import BVHTree
cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); sc.collection.objects.link(cam); sc.camera = cam; cd.type = 'ORTHO'; cd.ortho_scale = max(W, H); cd.clip_end = 1000
fwd = V((0, math.cos(TILT), -math.sin(TILT))); upv = V((0, math.sin(TILT), math.cos(TILT))); FYB = FY-BASE
ctr = upv*(FYB-H/2) + V((1, 0, 0))*(W/2-FX); cm = M((V((1, 0, 0)), upv, -fwd)).transposed().to_4x4(); cm.translation = ctr - fwd*300; cam.matrix_world = cm
ld = bpy.data.lights.new('s', 'SUN'); ld.energy = 3.5; lo = bpy.data.objects.new('s', ld); sc.collection.objects.link(lo); lo.rotation_mode = 'QUATERNION'; lo.rotation_quaternion = V((.5, .6, -1)).to_track_quat('-Z', 'Y')
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND') if any(n.type == 'BACKGROUND' for n in w.node_tree.nodes) else None
if bg: bg.inputs[0].default_value = (.8, .9, 1, 1); bg.inputs[1].default_value = .6
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.render.threads_mode = 'FIXED'; sc.render.threads = 1
sc.render.resolution_x, sc.render.resolution_y = W*SS, H*SS; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.compression = 5; sc.render.use_persistent_data = False
proj = lambda p: (FX + p.x, FYB - p.dot(upv))
def rootm(d): return M.Rotation(math.radians(YAW[d]), 4, 'Z') @ M.Diagonal((1, 1, ZS, 1))
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root); arm.parent = root
for o in WP.values(): o.parent = root
TX = [o for o in objs if o.get('tex')]; LOW = [o for o in objs if o.name.startswith(('waist', 'leg', 'boot'))]; UPR = [o for o in TX if o not in LOW]
BODY = [o for o in TX if o.name.startswith(('waist', 'leg', 'boot', 'torso', 'belly'))]
# 투영 재질
def texmat(k, path=lambda d: f'{os.getcwd()}/tex/{who}_{d}.png'):
    m = bpy.data.materials.new('t'+k); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); acc = None
    for i, d in enumerate(D8):
        uv = t.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'uv_'+d; im = t.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(path(d), check_existing=True); im.interpolation = 'Closest'; im.extension = 'EXTEND'; t.links.new(uv.outputs[0], im.inputs[0])
        a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = f'w{i}'; s = t.nodes.new('ShaderNodeVectorMath'); s.operation = 'SCALE'; t.links.new(im.outputs[0], s.inputs[0]); t.links.new(a.outputs['Fac'], s.inputs['Scale'])
        if acc: q = t.nodes.new('ShaderNodeVectorMath'); q.operation = 'ADD'; t.links.new(acc, q.inputs[0]); t.links.new(s.outputs[0], q.inputs[1]); acc = q.outputs[0]
        else: acc = s.outputs[0]
    t.links.new(acc, e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return m
MT = texmat('a')
# 원본에서 늘어뜨린 팔이 몸통·허리·바지를 가린 자리: 몸에는 그 자국을 입히지 않는다. 다른 방향에서 보이면 그쪽을 쓰고, 없으면 둘레의 천으로 메운다
def legtex(d, Q):
    a = cv2.cvtColor(cv2.imread(f'{os.getcwd()}/tex/{who}_{d}.png'), cv2.COLOR_BGR2RGB); K = a.shape[0]//H; f = a.astype(int)
    def sil(os_):
        m = np.zeros(a.shape[:2], np.uint8)
        for o in os_:
            c = Q[o.name][0]; q = np.stack([(FX+c[:, 0])*K, (FYB-c @ np.array(upv))*K], 1).round().astype(np.int32)
            for p in o.data.polygons: cv2.fillConvexPoly(m, q[list(p.vertices)], 1)
        return m > 0
    def front():   # 화면에서 실제로 앞에 보이는 팔만 (먼 면부터 덮어 그린다)
        L_ = []
        for o in TX:
            c = Q[o.name][0]; q = np.stack([(FX+c[:, 0])*K, (FYB-c @ np.array(upv))*K], 1).round().astype(np.int32); dp = c @ np.array(fwd); v_ = int(o.name.startswith('arm'))
            for p in o.data.polygons: i_ = list(p.vertices); L_.append((dp[i_].mean(), v_, q[i_]))
        m = np.zeros(a.shape[:2], np.uint8)
        for _, v_, q in sorted(L_, key=lambda t: -t[0]): cv2.fillConvexPoly(m, q, v_)
        return m > 0
    grow = lambda m, r_: nd.distance_transform_edt(~m) < r_*K if m.any() else m
    Y = np.arange(a.shape[0])[:, None]; hip = (FYB-J['hips'].z*math.cos(TILT)+2)*K; hem = (FYB-49*math.cos(TILT))*K; low = sil(BODY)
    skin = (f[..., 0] > f[..., 1]+22) & (f[..., 0] > f[..., 2]+18) & (f[..., 0] > 80) & (Y > hip)
    hand = grow(front(), 1.9) | grow(skin & grow(low, 2), 1.3)
    if d in 'ew':   # 옆모습: 팔이 등 쪽 절반을 다 가린다. 허리 위에서는 팔 앞선부터 등 쪽을 모두 지우고, 앞쪽에 보이는 깨끗한 몸으로 메운다
        h_ = hand if d == 'e' else hand[:, ::-1]; xs = np.arange(a.shape[1]); edge = np.where(h_.any(1), (h_*xs).max(1), 0); body = low if d == 'e' else low[:, ::-1]; fr_ = np.where(body.any(1), (body*xs).max(1), 0)
        edge = np.minimum(nd.maximum_filter1d(edge, 5*K), np.maximum(fr_-int(2.6*K), 0)); h2 = h_ | ((xs[None] <= edge[:, None]) & (Y < hip+K)); hand = h2 if d == 'e' else h2[:, ::-1]
    good = nd.binary_erosion(low, iterations=K) & ~hand; dark = good & ((f.max(-1) < 85) | ((Y < hip) & (Y > hem)) | (Y > (FYB-13)*K)); ix = nd.distance_transform_edt(~dark, return_indices=True)[1]
    i2 = nd.distance_transform_edt(~dark, sampling=(6, 1), return_indices=True)[1]; up_ = np.broadcast_to(Y < hip, low.shape); ix = np.where(up_, i2, ix)   # 허리·몸통은 같은 높이의 옆 색으로 메운다 (맨살 띠와 허리띠가 섞이지 않게)
    b = a.copy(); bad = np.where(up_, hand | ~sil(TX), ~good & ((Y < (FYB-13)*K) | ~low)); b[bad] = a[ix[0], ix[1]][bad]; os.makedirs(out, exist_ok=True); hh_ = a.copy(); hh_[hand] = (255, 0, 255); cv2.imwrite(f'{out}/mask_{d}.png', cv2.cvtColor(hh_, cv2.COLOR_RGB2BGR)); cv2.imwrite(f'{out}/legtex_{d}.png', cv2.cvtColor(b, cv2.COLOR_RGB2BGR)); return hand
# 방향마다 원본 자세로 놓고 투영 좌표·보이는 면을 잰다
FAC = {o.name: np.zeros((len(o.data.vertices), 8)) for o in TX}; VIS = {o.name: np.zeros((len(o.data.vertices), 8), bool) for o in TX}
for i, d in enumerate(D8):
    root.matrix_world = M.Identity(4); pose(bindp(d)); root.matrix_world = rootm(d); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); Q = {}; av, af, bf = [], [], []
    for o in TX:
        oe_ = o.evaluated_get(dg); me = oe_.to_mesh(); mw = oe_.matrix_world; n = len(me.vertices); co = np.empty(n*3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); no = np.array([v.normal for v in me.vertices])
        R = np.array(mw); co = co @ R[:3, :3].T + R[:3, 3]; no = no @ np.linalg.inv(R[:3, :3]); no /= np.linalg.norm(no, axis=1, keepdims=True)+1e-9
        Q[o.name] = (co, no); k0 = len(av); av += [V(c) for c in co]; af += [tuple(k0+v for v in p.vertices) for p in me.polygons]; bf += [] if o.name.startswith(('arm', 'hand')) else [tuple(k0+v for v in p.vertices) for p in me.polygons]; oe_.to_mesh_clear()
    bvh = BVHTree.FromPolygons(av, af); bvb = BVHTree.FromPolygons(av, bf); hand = legtex(d, Q)
    for o in TX:
        co, no = Q[o.name]; FAC[o.name][:, i] = no @ -np.array(fwd)
        uv = np.stack([(FX+co[:, 0])/W, 1-(FYB-co @ np.array(upv))/H], 1)
        l = o.data.uv_layers.new(name='uv_'+d); vi = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', uv[vi].ravel().astype('f'))
        side_ = d in 'ew' and o in BODY and not o.name.startswith(('leg', 'boot'))   # 옆 그림은 팔 자리를 이미 메웠으니 팔에 가린 면도 그대로 쓴다
        VIS[o.name][:, i] = [(bvb if side_ else bvh).ray_cast(V(c)+V(n_)*.35, -fwd)[0] is None for c, n_ in zip(co, no)]
        if o in BODY and not side_: hh = hand.shape; VIS[o.name][:, i] &= ~hand[np.clip(((1-uv[:, 1])*hh[0]).astype(int), 0, hh[0]-1), np.clip((uv[:, 0]*hh[1]).astype(int), 0, hh[1]-1)]
MTL = texmat('b', lambda d: f'{out}/legtex_{d}.png')
# 부츠: 원본 도트의 부츠 색(어두움·바탕·밝음·밑창, bootcol.json)을 모양에 맞춰 칠한다. 시트를 입히면 끈 무늬가 작은 크기에서 얼룩진다
BC = [np.array([((v/255+.055)/1.055)**2.4 if v > 10 else v/255/12.92 for v in c]) for c in json.load(open('bootcol.json'))[who]]
MBT = bpy.data.materials.new('bootm'); MBT.use_nodes = True; _t = MBT.node_tree; _t.nodes.clear(); _o = _t.nodes.new('ShaderNodeOutputMaterial'); _e = _t.nodes.new('ShaderNodeEmission'); _a = _t.nodes.new('ShaderNodeAttribute'); _a.attribute_name = 'bootc'; _t.links.new(_a.outputs['Color'], _e.inputs[0]); _t.links.new(_e.outputs[0], _o.inputs[0])
BOOT = [o for o in LOW if o.name.startswith('boot')]
for o in BOOT:
    k = o.name[len('bootsh') if o.name.startswith('bootsh') else len('boot')]; N_ = J['an'+k]; d_ = J['to'+k]-N_; d_.z = 0; d_.normalize(); sd = V((d_.y, -d_.x, 0)); at = o.data.attributes.new('bootc', 'FLOAT_COLOR', 'POINT'); cs = []
    for v in o.data.vertices:
        q = v.co-N_; a_, x_, z_, n_ = q.dot(d_), q.dot(sd), v.co.z, v.normal
        c = BC[1] if n_.z > -.2 else BC[0]
        if a_ < 1.2 and abs(n_.dot(sd)) > .75 and z_ < 4.2: c = BC[0]                 # 옆면 그늘
        if n_.z > .5 and a_ > 5.4: c = BC[2]*.6+BC[1]*.4                             # 앞코 윗면
        if abs(x_) < 1.7 and 1.4 < a_ < 5.4 and z_ > 2.4: c = BC[2] if int((a_-1.4)/1.35) % 2 == 0 else BC[0]   # 끈
        if o.name.startswith('bootsh'):
            if z_ > 7.5: c = BC[2]                                                      # 목 테두리
            elif z_ > 6.6: c = BC[0]
            elif n_.dot(d_) > .5: c = BC[2] if 5 < z_ < 6 else BC[1]                  # 발목 끈
        elif z_ < 2.1: c = BC[0]*.55+BC[2]*.45 if n_.z < -.6 else BC[3]              # 밑창: 옆 테두리만 밝고 바닥면은 어둡다
        if a_ < -2.2 and abs(x_) < 1.1 and 2.1 < z_ < 6: c = BC[2]                   # 뒤꿈치 띠
        cs += [*c, 1]
    at.data.foreach_set('color', np.array(cs, 'f'))
CW = [3.2, 1.5, 1, .8, .7]
def setw(o, t):
    f = FAC[o.name]; c = np.array([CW[min((i-t) % 8, (t-i) % 8)] for i in range(8)]); s = np.clip(f, 0, .55)*c*np.where(VIS[o.name] & (f > .1), 1, .02) + f*1e-4; b = s.argmax(1)
    for i in range(8):
        a = o.data.attributes.get(f'w{i}') or o.data.attributes.new(f'w{i}', 'FLOAT', 'POINT'); a.data.foreach_set('value', (b == i).astype('f'))
    o.data.update()
def shot(path, kind, smp):
    for o in objs: o.data.materials[0] = (MBT if o in BOOT else MTL if o in BODY else MT if o in TX else MCOL) if kind == 'c' else MNRM if kind == 'n' else (MFR if o['arm'] else MBLK)
    sc.view_settings.view_transform = 'Standard' if kind == 'c' else 'Raw'; sc.cycles.samples = smp; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
meta = {}; FEET = {}; KNEE = {}
for d in DS:
    yi = D8.index(d); R3 = rootm(d).to_3x3()
    for mo in MO:
        lay, m = mo.split('.'); fr = [bindp(d)] if m == 'idle' else (UP if lay == 'up' else LO)[m]; fr = fr(d) if callable(fr) else fr
        for o in objs: o.hide_render = not (o in (UPR if lay == 'up' else LOW))
        for i, p in enumerate(fr):
            root.matrix_world = M.Identity(4); f = pose(p); on = p.get('wp', [])
            for o in WP.values(): o.hide_render = True
            tt = (yi + round((p.get('cy', 0) if lay == 'up' else 0)/45)) % 8
            for o in (UPR if lay == 'up' else LOW):
                if o.get('t') != tt: setw(o, tt); o['t'] = tt
            root.matrix_world = M.Identity(4); bpy.context.view_layer.update()
            for nm, hand, dr, off in on:
                o = WP[nm]; o.hide_render = False
                dv = dr if dr is not None else f['fd'+hand] if nm != 'orb' else f['hd'+hand]; pos = f['wr'+hand] + (f['fd'+hand]*(-1.5 if 'blade' in nm else .5) if nm in ('coil', 'bladeR', 'bladeL') else f['hd'+hand]*3.6) + off
                place(o, pos, dv, V((0, 0, 1)) if abs(dv.normalized().z) < .9 else V((0, 1, 0)))
            root.matrix_world = rootm(d); bpy.context.view_layer.update()
            nk = R3 @ f['neck']; a, b = proj(nk), proj(R3 @ J['neck']); hp = proj(R3 @ (J['hips']+V(p.get('hip', (0, 0, 0))))); h0 = proj(R3 @ J['hips'])
            if p.get('ct') is not None:   # 디딘 앞꿈치의 화면 자리 (미끄럼 검사용)
                for k in 'RL':   # 무릎이 굽은 각도 (0 = 곧게 폄)
                    b_ = arm.pose.bones; q0, q1, q2 = (b_[x+k].matrix.translation for x in ('ut', 'sn', 'ft')); KNEE.setdefault(f'{who}_{m}_{d}', {}).setdefault(k, []).append(round(math.degrees((q1-q0).angle(q2-q1))))
                for k, ball in p['ct'].items():
                    ft = arm.pose.bones['ft'+k]; bs = R3 @ (ft.matrix @ REST['ft'+k].inverted() @ (J['an'+k]+V((0, -5, -4.18)))); FEET.setdefault(f'{who}_{m}_{d}', []).append([i, k, *proj(bs)])
            HEADZ[0].inputs[1].default_value = (nk + V((0, 0, 8)) - cam.matrix_world.translation).dot(fwd) - 3.5
            n = f'{who}_{lay}_{m}_{d}_{i:02d}'; meta[n] = [a[0]-b[0], a[1]-b[1], hp[0]-h0[0], hp[1]-h0[1]]
            if os.environ.get('NOSHOT'): continue
            shot(f'{out}/{n}_c.png', 'c', 4)
            if not os.environ.get('CONLY'): shot(f'{out}/{n}_n.png', 'n', 2)
            if lay == 'up': shot(f'{out}/{n}_f.png', 'f', 1)
json.dump(meta, open(f'{out}/meta_{who}_{DS[0]}.json', 'w'))

json.dump(dict(f=FEET, knee=KNEE, D=STRIDE), open(f'{out}/feet_{who}_{DS[0]}.json', 'w'))
