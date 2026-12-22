import numpy as np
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
# 투영 재질
def texmat(k):
    m = bpy.data.materials.new('t'+k); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); acc = None
    for i, d in enumerate(D8):
        uv = t.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'uv_'+d; im = t.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{os.getcwd()}/tex/{who}_{d}.png', check_existing=True); im.interpolation = 'Closest'; im.extension = 'EXTEND'; t.links.new(uv.outputs[0], im.inputs[0])
        a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = f'w{i}'; s = t.nodes.new('ShaderNodeVectorMath'); s.operation = 'SCALE'; t.links.new(im.outputs[0], s.inputs[0]); t.links.new(a.outputs['Fac'], s.inputs['Scale'])
        if acc: q = t.nodes.new('ShaderNodeVectorMath'); q.operation = 'ADD'; t.links.new(acc, q.inputs[0]); t.links.new(s.outputs[0], q.inputs[1]); acc = q.outputs[0]
        else: acc = s.outputs[0]
    t.links.new(acc, e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return m
MT = texmat('a')
# 방향마다 원본 자세로 놓고 투영 좌표·보이는 면을 잰다
FAC = {o.name: np.zeros((len(o.data.vertices), 8)) for o in TX}; VIS = {o.name: np.zeros((len(o.data.vertices), 8), bool) for o in TX}
for i, d in enumerate(D8):
    root.matrix_world = M.Identity(4); pose(bindp(d)); root.matrix_world = rootm(d); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); Q = {}; av, af = [], []
    for o in TX:
        oe_ = o.evaluated_get(dg); me = oe_.to_mesh(); mw = oe_.matrix_world; n = len(me.vertices); co = np.empty(n*3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); no = np.array([v.normal for v in me.vertices])
        R = np.array(mw); co = co @ R[:3, :3].T + R[:3, 3]; no = no @ np.linalg.inv(R[:3, :3]); no /= np.linalg.norm(no, axis=1, keepdims=True)+1e-9
        Q[o.name] = (co, no); k0 = len(av); av += [V(c) for c in co]; af += [tuple(k0+v for v in p.vertices) for p in me.polygons]; oe_.to_mesh_clear()
    bvh = BVHTree.FromPolygons(av, af)
    for o in TX:
        co, no = Q[o.name]; FAC[o.name][:, i] = no @ -np.array(fwd)
        uv = np.stack([(FX+co[:, 0])/W, 1-(FYB-co @ np.array(upv))/H], 1)
        l = o.data.uv_layers.new(name='uv_'+d); vi = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', uv[vi].ravel().astype('f'))
        VIS[o.name][:, i] = [bvh.ray_cast(V(c)+V(n_)*.35, -fwd)[0] is None for c, n_ in zip(co, no)]
CW = [3.2, 1.5, 1, .8, .7]
def setw(o, t):
    f = FAC[o.name]; c = np.array([CW[min((i-t) % 8, (t-i) % 8)] for i in range(8)]); s = np.clip(f, 0, .55)*c*np.where(VIS[o.name] & (f > .1), 1, .02) + f*1e-4; b = s.argmax(1)
    for i in range(8):
        a = o.data.attributes.get(f'w{i}') or o.data.attributes.new(f'w{i}', 'FLOAT', 'POINT'); a.data.foreach_set('value', (b == i).astype('f'))
    o.data.update()
def shot(path, kind, smp):
    for o in objs: o.data.materials[0] = (MT if o in TX else MCOL) if kind == 'c' else MNRM if kind == 'n' else (MFR if o['arm'] else MBLK)
    sc.view_settings.view_transform = 'Standard' if kind == 'c' else 'Raw'; sc.cycles.samples = smp; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
meta = {}; FEET = {}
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
                for k, ball in p['ct'].items():
                    ft = arm.pose.bones['ft'+k]; bs = R3 @ (ft.matrix @ REST['ft'+k].inverted() @ (J['an'+k]+V((0, -5, -4.18)))); FEET.setdefault(f'{who}_{m}_{d}', []).append([i, k, *proj(bs)])
            HEADZ[0].inputs[1].default_value = (nk + V((0, 0, 8)) - cam.matrix_world.translation).dot(fwd) - 3.5
            n = f'{who}_{lay}_{m}_{d}_{i:02d}'; meta[n] = [a[0]-b[0], a[1]-b[1], hp[0]-h0[0], hp[1]-h0[1]]
            if os.environ.get('NOSHOT'): continue
            shot(f'{out}/{n}_c.png', 'c', 4)
            if not os.environ.get('CONLY'): shot(f'{out}/{n}_n.png', 'n', 2)
            if lay == 'up': shot(f'{out}/{n}_f.png', 'f', 1)
json.dump(meta, open(f'{out}/meta_{who}_{DS[0]}.json', 'w'))

json.dump(dict(f=FEET, D=STRIDE), open(f'{out}/feet_{who}_{DS[0]}.json', 'w'))
