# 원본 자세로 놓고 윤곽만 그려 원본과의 차이를 잰다 (FIT=1)
import numpy as np, cv2
from heads import head, FLIP, A, AN, nd
from PIL import Image
fwd = V((0, math.cos(TILT), -math.sin(TILT))); upv = V((0, math.sin(TILT), math.cos(TILT))); FYB = FY-BASE; res = {}; KS = 4
TX = [o for o in objs if o.get('tex')]; tot = 0
for i, d in enumerate(D8):
    if d not in os.environ.get('FITD', ','.join(D8)).split(','): continue
    pose(bindp(d)); R3 = np.array((M.Rotation(math.radians(YAW[d]), 4, 'Z') @ M.Diagonal((1, 1, ZS, 1))).to_3x3()); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); m = np.zeros((H*KS, W*KS), np.uint8)
    for o in TX:
        oe_ = o.evaluated_get(dg); me = oe_.to_mesh(); co = np.empty(len(me.vertices)*3, 'f'); me.vertices.foreach_get('co', co); co = (co.reshape(-1, 3) @ np.array(oe_.matrix_world)[:3, :3].T) @ R3.T
        P = np.stack([FX+co[:, 0], FYB-co @ np.array(upv)], 1)*KS
        for p in me.polygons: cv2.fillConvexPoly(m, np.round(cv2.convexHull(P[list(p.vertices)].astype('f'))).astype(int), 1)
        oe_.to_mesh_clear()
    r = m.reshape(H, KS, W, KS).mean((1, 3)) > .45; r = nd.binary_dilation(r)
    src = FLIP.get((who, d), d); q = np.array(Image.open(f'{A}{who}/{who}_idle_{src}_00.png').convert('RGBA')); og = AN[who][f'idle_{src}']['origin']; ox, oy = round(og[0]*q.shape[1]), round(og[1]*q.shape[0])
    if src != d: q = q[:, ::-1]; ox = q.shape[1]-ox
    T = np.zeros((H, W), bool); T[FY-oy:FY-oy+q.shape[0], FX-ox:FX-ox+q.shape[1]] = q[..., 3] > 99
    h_, _, hx, hy = head(who, d); hm = np.zeros((H, W), bool); hm[FY-hy:FY-hy+h_.shape[0], FX-hx:FX-hx+h_.shape[1]] = h_[..., 3] > 0; hm = nd.binary_dilation(hm)
    x = (T ^ r) & ~hm; wt = np.ones((H, 1)); wt[FY-65:FY-47] = 3; wt[FY-8:] = .5; e = float((x*wt).sum()); res[d] = [round(e), round(float(((T & r).sum())/((T | r | hm).sum())), 3)]; tot += e
    if os.environ.get('FITPNG'): c = np.zeros((H, W, 3), np.uint8)+60; c[T] = (90, 90, 220); c[r] = (220, 120, 60); c[T & r] = (150, 150, 150); c[hm] = (30, 30, 30); res.setdefault('im', []).append(c)
if os.environ.get('FITPNG'): Image.fromarray(np.vstack([np.hstack(res['im'][:4]), np.hstack(res['im'][4:])])[:, :, ::1]).resize((W*4*4, H*2*4), 0).save(os.environ['FITPNG']); res.pop('im')
print('FITLOSS', json.dumps(dict(t=tot, d=res)))
