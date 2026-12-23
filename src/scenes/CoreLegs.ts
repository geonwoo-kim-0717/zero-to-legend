import Phaser from 'phaser';

/**
 * 아르코난 코어의 네 다리와 몸통 무게감.
 * 발은 바닥(월드 좌표)에 붙어 있고, 몸이 멀어지면 대각선 두 발씩 옮긴다. 매 프레임 고관절 → 무릎 → 발목을 IK로 풀어
 * 방향·기울기별로 뽑아 둔 조각(허벅지 th, 정강이 sn, 발 ft, 골반 pv)을 그 자리에 놓는다.
 * 좌표: 바닥 단위 1 = px칸. X 화면 오른쪽, Y 카메라 쪽(화면 아래), Z 위. 화면 y = (Y*sin - Z*cos)*px
 */
export interface LegRig {
  tex: string;
  px: number;
  sin: number;
  cos: number;
  leg: { l1: number; l2: number; pel: number; hip: number[]; foot: number[]; ankle: number; na: number; th: number[]; sn: number[]; np: number };
}
/** game.json core.legs */
export interface LegDef {
  swing: number;
  hold: number;
  stepX: number;
  stepY: number;
  lift: number;
  turn: number;
  /** 발이 뻗는 한계: 고관절에서 수평 거리(칸)와 다리가 펴지는 정도(1 = 일자) */
  reach: number;
  extend: number;
  /** 걷는 동안 발을 몸 쪽으로 모으는 배율 (서 있을 땐 1) */
  tuck: number;
  drop: number[];
}
export interface LegHost {
  add: (x: number, y: number) => Phaser.GameObjects.Image;
  put: (im: Phaser.GameObjects.Image, key: string, x: number, y: number) => void;
  /** 발이 닿음: 자리와 세기(0~1) */
  land: (x: number, y: number, power: number) => void;
}

interface Foot {
  x: number;
  y: number;
  lift: number;
  /** 디딘 동안 발이 보는 방향 */
  az: number;
  /** 옮기는 중이면 0~1, 아니면 -1. delay는 짝보다 늦게 떼는 시간 */
  u: number;
  delay: number;
  dur: number;
  x0: number;
  y0: number;
}

const TAU = Math.PI * 2;
const SIGN = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];
const nn = (i: number) => String(i).padStart(2, '0');
const clamp = Phaser.Math.Clamp;
const wrap = Phaser.Math.Angle.Wrap;
/** 발 자리가 세로로 어긋났을 때 깊이로 넘기는 비율: 나머지는 높이로 흡수해 화면의 발 자리는 정확히 지킨다 */
const DEPTH = 0.7;

export class CoreLegs {
  /** 다리(골반)가 보는 바닥 각도 */
  yaw = Math.PI / 2;
  private turning = false;
  private feet: Foot[] = [];
  private ims: Phaser.GameObjects.Image[] = [];
  private pair = 0;
  private holdT = 0;
  private stillT = 0;
  private tuck = 1;
  private vx = 0;
  private vy = 0;
  private gx = 0;
  private gy = 0;
  /** 몸통: 가라앉음(바닥 단위)과 화면 밀림(px), 그 속도 */
  private z = 0;
  private vz = 0;
  private ox = 0;
  private oy = 0;
  private ovx = 0;
  private ovy = 0;

  constructor(
    private R: LegRig,
    private D: LegDef,
    private h: LegHost,
  ) {}

  /** 몸통 그림이 발밑 기준에서 밀린 자리 (정수 px) */
  get bodyX(): number {
    return Math.round(this.ox);
  }
  get bodyY(): number {
    return Math.round(this.oy + this.z * this.R.px * this.R.cos);
  }
  /** 몸통이 화면 세로로 밀린 만큼(oy)을 깊이 4 : 높이 6으로 나눈다 (모두 깊이로 넘기면 다리가 안 닿는다) */
  private get bodyDepth(): number {
    return (this.oy * 0.4) / this.R.px / this.R.sin;
  }
  private get bodyRise(): number {
    return (-this.oy * 0.6) / this.R.px / this.R.cos;
  }
  /** 지금 걸음의 추진: 발을 옮기는 동안 몸이 밀려 나가고, 디딘 순간 멈칫한다. 디딘 다리가 다 펴져 가면 몸이 더 못 나간다 */
  get surge(): number {
    const f = this.feet.find((q) => q.u >= 0);
    const push = f ? 0.7 + 0.65 * Math.sin(Math.PI * clamp(f.u, 0, 1)) : 0.55;
    return push * clamp((0.995 - this.stretch()) / 0.05, 0.08, 1);
  }
  /** 디딘 다리 가운데 가장 멀리 뻗은 정도 (1 = 한계) */
  private stretch(): number {
    let m = 0;
    this.feet.forEach((f, i) => {
      if (f.u < 0 || f.delay > 0) m = Math.max(m, this.solve(i).ext);
    });
    return m;
  }
  /** 몸통에 충격: 화면 x·y로 px/초, 아래로 단위/초 */
  kick(x: number, y: number, down = 0): void {
    this.ovx += x;
    this.ovy += y;
    this.vz += down;
  }

  /** 몸 기준 제자리 (바닥 단위) */
  private spot(i: number, fx: number, fy: number): { x: number; y: number } {
    const X = SIGN[i][0] * fx;
    const Y = SIGN[i][1] * fy;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return { x: -X * s + Y * c, y: X * c + Y * s };
  }
  private rest(i: number): { x: number; y: number } {
    const r = this.spot(i, this.R.leg.foot[0] * this.tuck, this.R.leg.foot[1] * this.tuck);
    return { x: this.gx + r.x * this.R.px, y: this.gy + r.y * this.R.px * this.R.sin };
  }
  private err(i: number): number {
    const r = this.rest(i);
    return Math.hypot((this.feet[i].x - r.x) / this.D.stepX, (this.feet[i].y - r.y) / this.D.stepY);
  }

  private reset(): void {
    this.feet = SIGN.map((_, i) => {
      const r = this.rest(i);
      return { x: r.x, y: r.y, lift: 0, az: 0, u: -1, delay: 0, dur: 1, x0: r.x, y0: r.y };
    });
    this.vx = this.vy = 0;
    for (let i = 0; i < 4; i++) this.feet[i].az = this.solve(i).az;
  }

  /** aim: 상체가 보는 각도, pose: 자세마다 가라앉는 정도(0~2, -1은 평소) */
  update(gx: number, gy: number, aim: number, pose: number, dt: number): void {
    const D = this.D;
    const dx = gx - this.gx;
    const dy = gy - this.gy;
    this.gx = gx;
    this.gy = gy;
    // 첫 프레임이거나 순간이동: 발을 새로 놓는다
    if (!this.feet.length || Math.hypot(dx, dy) > 60) {
      this.yaw = aim;
      this.reset();
      return;
    }
    if (dt <= 0) return;
    dt = Math.min(dt, 0.05);
    const k = Math.min(1, dt * 9);
    this.vx += (clamp(dx / dt, -260, 260) - this.vx) * k;
    this.vy += (clamp(dy / dt, -260, 260) - this.vy) * k;
    const sp = Math.hypot(this.vx, this.vy);
    this.stillT = sp < 4 ? this.stillT + dt : 0;
    this.tuck += ((this.stillT > 0.25 ? 1 : D.tuck) - this.tuck) * Math.min(1, dt * 5);

    // 골반은 상체보다 늦게, 많이 틀어졌을 때만 따라 돈다
    const df = wrap(aim - this.yaw);
    if (Math.abs(df) > 0.75) this.turning = true;
    else if (Math.abs(df) < 0.12) this.turning = false;
    if (this.turning) this.yaw = Phaser.Math.Angle.RotateTo(this.yaw, aim, Phaser.Math.DegToRad(D.turn) * dt);

    this.steps(sp, dt);

    // 몸통: 무거운 용수철. 움직이기 시작하면 뒤처지고, 멈추면 앞으로 쏠렸다가 돌아온다
    const swing = this.feet.some((f) => f.u >= 0);
    const zt = pose >= 0 ? D.drop[pose] : swing ? -0.04 : 0.05;
    this.vz += (-150 * (this.z - zt) - 12 * this.vz) * dt;
    this.z = clamp(this.z + this.vz * dt, -0.2, 0.95);
    const sway = swing && pose < 0 ? (this.pair ? 2.2 : -2.2) : 0;
    this.ovx += (-95 * (this.ox - sway + clamp(this.vx, -60, 60) * 0.07) - 9 * this.ovx) * dt;
    this.ovy += (-95 * (this.oy + clamp(this.vy, -60, 60) * 0.05) - 9 * this.ovy) * dt;
    this.ox = clamp(this.ox + this.ovx * dt, -12, 12);
    this.oy = clamp(this.oy + this.ovy * dt, -7, 7);
  }

  private steps(sp: number, dt: number): void {
    const D = this.D;
    // 한 걸음 동안 몸이 보폭을 넘지 않게: 세로로 갈 때(보폭이 짧음)와 돌진·밀쳐질 때는 더 빨리 디딘다
    const reach = sp > 4 ? sp / Math.hypot(this.vx / D.stepX, this.vy / D.stepY) : D.stepX;
    const dur = clamp((1.4 * reach) / Math.max(sp, 4) - D.hold * 0.7, 0.14, D.swing);
    this.holdT -= dt;
    if (!this.feet.some((f) => f.u >= 0) && this.holdT <= 0) {
      const e = [Math.max(this.err(0), this.err(2)), Math.max(this.err(1), this.err(3))];
      const p = e[0] >= e[1] ? 0 : 1;
      // 걷는 중엔 한 걸음만큼 뒤처졌을 때, 멈춘 뒤엔 조금만 어긋나도 자세를 고쳐 딛는다
      if (e[p] > (this.stillT > 0.3 ? 0.42 : this.stretch() > 0.95 ? 0.3 : 1)) {
        this.pair = p;
        [p, p + 2].forEach((i, n) => {
          const f = this.feet[i];
          Object.assign(f, { u: 0, delay: n === 0 ? 0 : dur * 0.2, dur, x0: f.x, y0: f.y });
        });
      }
    }
    const lead = (dur + D.hold * 2) / 2;
    // 디딘 다리가 펴질수록 옮기는 발을 서두른다
    const rush = 1 + 1.6 * clamp((this.stretch() - 0.92) / 0.07, 0, 1);
    this.feet.forEach((f, i) => {
      if (f.u >= 0) {
        if ((f.delay -= dt * rush) > 0) return;
        f.u += (dt * rush) / f.dur;
        const r = this.rest(i);
        const rem = Math.max(0, 1 - f.u) * f.dur + (sp > 4 ? lead : 0);
        const tx = r.x + clamp(this.vx * rem, -D.stepX, D.stepX);
        const ty = r.y + clamp(this.vy * rem, -D.stepY, D.stepY);
        // 떼는 데 뜸을 들이고, 들어 올린 뒤 내리꽂는다
        const m = clamp((f.u - 0.12) / 0.7, 0, 1);
        const e = m * m * (3 - 2 * m);
        f.x = f.x0 + (tx - f.x0) * e;
        f.y = f.y0 + (ty - f.y0) * e;
        const q = (f.u - 0.58) / 0.42;
        f.lift = f.u < 0.58 ? D.lift * Math.sin((Math.PI / 2) * (f.u / 0.58)) : D.lift * Math.max(0, 1 - q * q);
        f.az += wrap(this.solve(i).az - f.az) * Math.min(1, dt * 14);
        if (f.u >= 1) {
          f.u = -1;
          f.lift = 0;
          this.holdT = (D.hold * (f.dur / D.swing)) / rush;
          const pw = clamp(Math.hypot(tx - f.x0, ty - f.y0) / D.stepX, 0.3, 1);
          this.vz += 2.1 * pw;
          this.h.land(f.x, f.y, pw);
        }
      }
      // 다리가 안 닿을 만큼 멀어지면 발이 끌려온다
      for (let n = 0; n < 30 && this.solve(i).over; n++) {
        const r = this.rest(i);
        f.x += (r.x - f.x) * 0.03;
        f.y += (r.y - f.y) * 0.03;
      }
    });
  }

  /** 고관절 → 무릎 → 발목. 각도는 도 */
  private solve(i: number): { az: number; ey: number; th: number; sn: number; hip: number[]; knee: number[]; ank: number[]; over: boolean; ext: number } {
    const { px, sin, cos, leg: L } = this.R;
    const f = this.feet[i];
    const hp = this.spot(i, L.hip[0], L.hip[1]);
    const rs = this.spot(i, L.foot[0], L.foot[1]);
    const hx = hp.x + this.ox / px;
    const hy = hp.y + this.bodyDepth;
    const hz = L.pel + L.hip[2] - this.z + this.bodyRise;
    const ax = (f.x - this.gx) / px;
    const sy = (f.y - this.gy) / px;
    const ay = rs.y + (sy - rs.y * sin) / DEPTH;
    const az = L.ankle + (ay * sin - sy) / cos + f.lift;
    const dx = ax - hx;
    const dy = ay - hy;
    const w = Math.hypot(dx, dy) || 0.01;
    const ex = dx / w;
    const ey = dy / w;
    const full = Math.hypot(w, az - hz);
    const ext = Math.max(full / ((L.l1 + L.l2) * this.D.extend), w / this.D.reach);
    const len = clamp(full, 0.6, L.l1 + L.l2 - 0.03);
    const t = Math.atan2(az - hz, w) + Math.acos(clamp((L.l1 * L.l1 + len * len - L.l2 * L.l2) / (2 * L.l1 * len), -1, 1));
    const kw = L.l1 * Math.cos(t);
    const kz = hz + L.l1 * Math.sin(t);
    return {
      az: Math.atan2(ey, ex),
      ey,
      th: Phaser.Math.RadToDeg(t),
      sn: Phaser.Math.RadToDeg(Math.atan2(w - kw, kz - az)),
      hip: [hx, hy, hz],
      knee: [hx + ex * kw, hy + ey * kw, kz],
      ank: [ax, ay, az],
      ext,
      over: ext > 1,
    };
  }

  /** 발마다 바닥 그림자 자리: x, y, 들린 정도(0~1) */
  shadows(): [number, number, number][] {
    return this.feet.map((f) => [f.x, f.y, f.lift / this.D.lift]);
  }
  /** 지금 디디고 있는 발 자리 (시험용) */
  planted(): { x: number; y: number; on: boolean }[] {
    return this.feet.map((f) => ({ x: f.x, y: f.y, on: f.u < 0 }));
  }

  draw(jx: number, tint: number | null, alpha: number): void {
    const { px, sin, cos, leg: L } = this.R;
    while (this.ims.length < 13) this.ims.push(this.h.add(0, 0).setDepth(11.9 + this.ims.length * 0.005));
    let n = 0;
    const at = (key: string, p: number[], shift = 0) => {
      const im = this.ims[n++];
      this.h.put(im, key, Math.round(this.gx + p[0] * px + shift), Math.round(this.gy + (p[1] * sin - p[2] * cos) * px));
      if (tint !== null) im.setTint(tint);
      else im.clearTint();
      im.setAlpha(alpha);
    };
    const pick = (v: number, q: number[]) => clamp(Math.round((v - q[0]) / q[1]), 0, q[2] - 1);
    const dir = (a: number, N: number) => ((Math.round((a / TAU) * N) % N) + N) % N;
    const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const T = this.feet.map((f, i) => ({ ...this.solve(i), fa: f.az }));
    T.sort((a, b) => a.ey - b.ey);
    const leg = (q: (typeof T)[number], front: boolean) => {
      const A = dir(q.az, L.na);
      const foot = () => at(`lg_ft_${nn(dir(q.fa, L.na))}_00`, q.ank);
      const shin = () => at(`lg_sn_${nn(A)}_${nn(pick(q.sn, L.sn))}`, mid(q.knee, q.ank));
      const thigh = () => at(`lg_th_${nn(A)}_${nn(pick(q.th, L.th))}`, mid(q.hip, q.knee), jx / 2);
      // 카메라 쪽 다리는 발이 앞, 반대쪽 다리는 허벅지가 앞
      for (const d of front ? [thigh, shin, foot] : [foot, shin, thigh]) d();
    };
    leg(T[0], T[0].ey > 0.25);
    leg(T[1], T[1].ey > 0.25);
    at(`lg_pv_${nn(dir(this.yaw, L.np))}_00`, [this.ox / px, this.bodyDepth, L.pel - this.z + this.bodyRise], jx);
    leg(T[2], T[2].ey > -0.25);
    leg(T[3], T[3].ey > -0.25);
  }

  destroy(): void {
    for (const o of this.ims) o.destroy();
    this.ims = [];
    this.feet = [];
  }
}
