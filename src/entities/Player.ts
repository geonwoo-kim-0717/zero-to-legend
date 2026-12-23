import Phaser from 'phaser';
import { PLAYER } from '../config';
import zeroAnim from '../data/zero_anim.json';
import girlAnim from '../data/girl_anim.json';
import zeroRig from '../data/zero_rig.json';
import girlRig from '../data/girl_rig.json';
import { SilhouetteShade } from '../systems/SilhouetteShade';

type ZeroAnim = { frames: string[]; origin: [number, number]; frameRate: number };
/** 8방향 동작 그림 묶음 (src/data/<캐릭터>_anim.json): 방향표 dirs(그림이 없는 방향은 다른 방향을 좌우 반전), 걷기 문턱 walkBelow */
type AnimSet = { scale: number; dirs: Record<string, string | { from: string; flipX: boolean }>; walkBelow?: number; anims: Record<string, ZeroAnim> };
/** 러너 텍스처 → 8방향 그림 묶음. 첫 프레임 텍스처가 불러와져 있을 때만 쓴다 */
const ANIM_SETS: Record<string, AnimSet> = {
  player: zeroAnim as unknown as AnimSet,
  runner_girl: girlAnim as unknown as AnimSet,
};
/**
 * 3D 뼈대로 뽑은 상체·하체 그림 묶음 (src/data/<캐릭터>_rig.json, 만드는 법은 tools/art/zero/rig3d/README.md).
 * stride[<걸음>] = 한 바퀴(다리 24장, 상체 12장)에 가는 거리(px). 이 거리에 재생을 묶어야 디딘 발이 안 미끄러진다.
 * f[<up|lo>_<동작>_<방향>] = 장마다 [원점 x, 원점 y](발 기준, px). lo는 뒤에 엉덩이가 움직인 만큼 [dx, dy]가 붙고, 상체를 그만큼 옮겨 그린다
 */
/** 걸음 세 단계: 걷기 / 중간 속도 달리기 / 최고 속도 전력 질주 */
type Gait = 'walk' | 'jog' | 'run';
type RigSet = { tex: string; scale: number; stride: Record<Gait, number>; f: Record<string, number[][]> };
const RIG_SETS: Record<string, RigSet> = {
  player: zeroRig as unknown as RigSet,
  runner_girl: girlRig as unknown as RigSet,
};
/** 무기별 공격 동작: 상체 그림 이름 m, 초당 장 수 fps, 끝난 뒤 멈춰 있을 장 rest(총은 겨눈 자세 0, 휘두르기는 마지막 장) */
const RIG_ATTACKS: Record<string, { m: string; fps: number; rest: number }> = {
  smartPistol: { m: 'smartPistol', fps: 18, rest: 0 },
  shotgun: { m: 'shotgun', fps: 14, rest: 0 },
  railgun: { m: 'railgun', fps: 11, rest: 0 },
  mantisBlade: { m: 'mantisBlade', fps: 18, rest: 4 },
  monowire: { m: 'monowire', fps: 16, rest: 3 },
  arcCoil: { m: 'arcCoil', fps: 14, rest: 2 },
  plasmaGrenade: { m: 'throw', fps: 13, rest: 3 },
  proxMine: { m: 'throw', fps: 13, rest: 3 },
  hackDrone: { m: 'device', fps: 8, rest: 2 },
  empField: { m: 'device', fps: 8, rest: 2 },
  turret: { m: 'device', fps: 8, rest: 2 },
  microMissile: { m: 'device', fps: 10, rest: 2 },
};
/** 마지막 공격 뒤 이만큼은 겨눈 자세를 유지한다 (초). 그동안 다리는 움직이는 쪽, 상체는 겨눈 쪽 */
const AIM_HOLD = 0.6;
/** 이 속도 비율(기본 이동 속도 = 1)부터 전력 질주 자세, 출발 뒤 이만큼(초)은 중간 달리기 */
const SPRINT_AT = 0.85;
const SPRINT_WAIT = 0.25;
/** 조작 세기가 이 아래면 걷기. 걷는 보폭으로는 이보다 빠르면 종종걸음이 된다 */
const WALK_BELOW = 0.35;

/** 8방향 이름: 화면 각도 45도 단위 (0 = 동쪽, 시계 방향) */
const DIR8_NAMES = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
/** 평소 걸을 때 달리기 그림 재생 속도 비율 (뉴럴 오버클럭 중에는 1) */
const WALK_RATE = 0.7;

export class Player {
  x = 0;
  y = 0;
  hp = PLAYER.maxHp;
  maxHp = PLAYER.maxHp;
  radius = PLAYER.radius;
  invuln = 0;
  dashTime = 0;
  dashCd = 0;
  dashCooldownMax = PLAYER.dashCooldown;
  /** 마지막 대시 이후 경과 시간 (반격 자세용) */
  sinceDash = 99;
  /** 해커에게 해킹당한 남은 시간: 느려지고 대시를 못 씀 */
  hackT = 0;
  /** 아르코난 코어 EMP: 대시·OS가 잠긴 시간, 무기가 잠긴 시간, 잠금 전체 길이(표시용) */
  empDashT = 0;
  empGunT = 0;
  empMax = 1;
  /** 헌터 드론 테이저: 느려진 시간과 이동 속도 배율 */
  zapT = 0;
  zapMul = 1;
  /** 순간 재부팅 쉴드: 남은 흡수량과 남은 시간 */
  shield = 0;
  shieldT = 0;
  /** 고스트 특성: 대시 직후 투명화 남은 시간 (적이 놓침) */
  cloakT = 0;
  dirX = 1;
  dirY = 0;
  /** 조준점 x (예전 러너 그림은 그쪽을 바라봄, 제로 리모델은 움직이는 쪽) */
  aimX: number | null = null;
  readonly sprite: Phaser.GameObjects.Image;
  /** 걷기 그림이 있는 러너는 움직일 때 두 장을 번갈아 보여준다 */
  private readonly baseTex: string;
  private readonly walkTex: [string, string] | null;
  private walkT = 0;
  /** 공격 그림(<러너>_atk)이 있으면 공격하는 순간 잠깐 보여준다 */
  private readonly atkTex: string | null;
  private atkT = 0;
  private atkX = 0;
  readonly glow: Phaser.GameObjects.Image;
  /** 8방향 동작 그림 묶음(제로 리모델 등)이 있으면 그것으로 그린다 */
  private readonly anim: AnimSet | null;
  /** 지금 조작 세기 (조이스틱 0~1, 키보드는 1). 걷기·달리기 고르기에 쓴다 */
  private moveMag = 0;
  private dir8 = 2;
  /** 3D 뼈대 그림이 있으면 sprite는 하체, upper는 상체(머리·팔·무기) */
  private readonly rig: RigSet | null;
  readonly upper: Phaser.GameObjects.Image | null = null;
  private upperShade: SilhouetteShade | null = null;
  /** 지금 공격 동작: 무엇을, 어느 쪽으로, 시작한 지 몇 초 */
  private swing: { m: string; fps: number; rest: number; dir: number; t: number } | null = null;
  private hipX = 0;
  private hipY = 0;
  private runPhase = 0;
  /** 직전 프레임에 그린 자리: 실제로 간 거리만큼 다리를 돌린다 */
  private rigX = 0;
  private rigY = 0;
  private gait: Gait = 'jog';
  /** 멈췄다 움직이기 시작한 뒤 지난 시간 (초) */
  private goT = 0;
  /** 뉴럴 오버클럭 중: 달리기 그림을 제 속도로 재생 (GameScene이 매 프레임 넣음) */
  runFast = false;
  /**
   * 제로 그림자: 지금 그림을 검게 칠해 발밑에서 바닥으로 눕힌 것 (같은 텍스처를 써서 그림 파일·메모리가 더 들지 않음).
   * 발 줄은 실제 발에 붙인 채 가장 센 고정 광원의 반대쪽으로 기울여 눕힌다(SilhouetteShade). 바닥 바로 위 층(1.5)에 그려 모든 것 아래에 깔린다
   */
  private shade: SilhouetteShade | null = null;
  /** 그림자를 비추는 광원 (GameScene이 0.1초마다 넣음). 없으면 null */
  shadowLight: { x: number; y: number; k: number } | null = null;

  constructor(scene: Phaser.Scene, texture = 'player') {
    this.glow = scene.add.image(0, 0, 'glow').setDepth(19).setTint(0x00f0ff).setAlpha(0.45).setScale(1.5).setBlendMode(Phaser.BlendModes.ADD);
    this.sprite = scene.add.image(0, 0, texture).setDepth(20);
    this.baseTex = texture;
    this.walkTex = scene.textures.exists(`${texture}_w1`) ? [`${texture}_w1`, `${texture}_w2`] : null;
    this.atkTex = scene.textures.exists(`${texture}_atk`) ? `${texture}_atk` : null;
    const set = ANIM_SETS[texture];
    const idle = set?.anims.idle_s;
    const rig = RIG_SETS[texture];
    this.rig = rig && scene.textures.exists(rig.tex) ? rig : null;
    this.anim = set && idle && scene.textures.exists(idle.frames[0]) ? set : null;
    if (this.anim && idle) {
      // 첫 프레임부터 새 그림 (예전 32px 그림이 한 번 비치지 않게)
      this.sprite.setTexture(idle.frames[0]).setOrigin(idle.origin[0], idle.origin[1]).setScale(this.anim.scale);
      this.shade = new SilhouetteShade(scene, idle.frames[0], 1.5);
    }
    if (this.rig && this.anim) {
      this.upper = scene.add.image(0, 0, this.rig.tex, 'up_idle_s_00').setDepth(20.001).setScale(this.rig.scale);
      this.sprite.setScale(this.rig.scale);
      this.upperShade = new SilhouetteShade(scene, this.rig.tex, 1.5);
      // 첫 갱신 전에는 묶음 그림 전체가 그림자로 비치므로 숨겨 둔다 (update가 다시 켠다)
      this.upperShade.setVisible(false);
      this.shade?.setVisible(false);
      this.rigFrame(this.sprite, 'lo', 'idle', 's', 0);
      this.rigFrame(this.upper, 'up', 'idle', 's', 0);
      // 투명도·색·층·위치는 GameScene이 하체(sprite)에만 넣으므로, 장면 갱신이 끝날 때마다 상체에 옮긴다
      scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.syncUpper, this);
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.syncUpper, this));
    }
  }

  /** 그림 위치를 몸 위치에 맞춘다. 제로 리모델(서 있을 때 40px)은 발 기준 원점이라 예전 32px 그림의 발 높이(중심에서 16px 아래)에 둔다 */
  syncSprite(): void {
    this.sprite.setPosition(this.x, this.y + (this.anim ? 16 : 0));
  }

  private syncUpper(): void {
    const u = this.upper;
    const s = this.sprite;
    if (!u) return;
    const k = this.rig!.scale;
    u.setPosition(s.x + this.hipX * k, s.y + this.hipY * k).setAlpha(s.alpha).setDepth(s.depth + 0.001).setVisible(s.visible);
    if (s.isTinted) u.setTint(s.tintTopLeft);
    else if (u.isTinted) u.clearTint();
  }

  /** 상체·하체 그림 한 장을 고르고 발 기준 원점을 맞춘다 */
  private rigFrame(img: Phaser.GameObjects.Image, part: 'up' | 'lo', motion: string, dir: string, i: number): void {
    const o = this.rig!.f[`${part}_${motion}_${dir}`][i];
    img.setTexture(this.rig!.tex, `${part}_${motion}_${dir}_${String(i).padStart(2, '0')}`).setDisplayOrigin(o[0], o[1]);
    if (part === 'lo') {
      this.hipX = o[2];
      this.hipY = o[3];
    }
  }

  /** 무기가 공격한 순간: 무기에 맞는 자세로 angle 쪽을 공격한다. 다리는 계속 움직이는 쪽으로 달린다 */
  attack(id: string, angle: number): void {
    const a = RIG_ATTACKS[id];
    if (!a) return;
    this.swing = { ...a, dir: (Math.round(angle / (Math.PI / 4)) + 16) % 8, t: 0 };
  }

  /**
   * 3D 뼈대 그림: 하체는 움직이는 쪽, 상체는 공격하는 쪽을 본다.
   * 둘이 90도 넘게 벌어지면 다리는 반대쪽을 보고 거꾸로 재생해 뒷걸음질한다. 공격하지 않으면 상체도 움직이는 쪽
   */
  private drawRig(dt: number, moving: boolean, speedMul: number): void {
    const up = this.upper!;
    const go = moving || this.dashing;
    if (go) this.dir8 = (Math.round(Math.atan2(this.dirY, this.dirX) / (Math.PI / 4)) + 8) % 8;
    const sw = this.swing;
    if (sw && (sw.t += dt) > this.rig!.f[`up_${sw.m}_s`].length / sw.fps + AIM_HOLD) {
      this.swing = null;
      if (!go) this.dir8 = sw.dir;
    }
    const aim = this.swing;
    const gait = this.pickGait(go, dt, speedMul);
    let legs = this.dir8;
    let back = false;
    if (aim) {
      const gap = Math.abs(((aim.dir - this.dir8 + 12) % 8) - 4);
      if (!go) legs = aim.dir;
      else if (gap > 2) {
        legs = (this.dir8 + 4) % 8;
        back = true;
      }
    }
    // 재생은 시간이 아니라 실제로 간 거리를 따른다: 디딘 발이 바닥에서 미끄러지지 않는다. 벽에 막히면 제자리걸음, 대시는 두 발이 뜬 도약 자세
    let gone = Math.hypot(this.x - this.rigX, this.y - this.rigY);
    this.rigX = this.x;
    this.rigY = this.y;
    if (gone > 60) gone = 0;
    if (this.dashing) this.runPhase = this.runPhase < 0.17 || this.runPhase >= 0.67 ? 0.84 : 0.34;
    else if (go) this.runPhase = (this.runPhase + (Math.max(gone, PLAYER.speed * speedMul * dt * 0.35) / this.rig!.stride[gait]) * (back ? -1 : 1) + 1) % 1;
    const n = this.rig!.f[`lo_${gait}_s`].length;
    const f = Math.round(this.runPhase * n) % n;
    this.rigFrame(this.sprite, 'lo', go ? gait : aim ? 'stand' : 'idle', DIR8_NAMES[legs], go ? f : 0);
    if (aim) {
      const n = this.rig!.f[`up_${aim.m}_s`].length;
      const i = Math.floor(aim.t * aim.fps);
      // 앞(45도 안)으로 달리며 공격하면 상체를 숙인 그림(<동작>R), 옆·뒤로 움직이면 세운 그림
      const front = Math.abs(((aim.dir - this.dir8 + 12) % 8) - 4) <= 1;
      const m = go && gait === 'run' && front ? `${aim.m}R` : aim.m;
      this.rigFrame(up, 'up', this.rig!.f[`up_${m}_s`] ? m : aim.m, DIR8_NAMES[aim.dir], i < n ? i : aim.rest);
    } else this.rigFrame(up, 'up', go ? gait : 'idle', DIR8_NAMES[this.dir8], go ? Math.floor((f * 12) / n) : 0);
    this.sprite.setFlipX(false);
    this.syncUpper();
  }

  /**
   * 속도에 맞는 걸음: 조작이 약하면 걷기, 기본 속도의 SPRINT_AT 이상이면 전력 질주, 그 사이는 중간 달리기.
   * 출발 직후 SPRINT_WAIT초는 중간 달리기로 속도를 붙인다. 달리기끼리는 두 발이 떠 있을 때만 바꿔 디딘 발이 튀지 않는다
   */
  private pickGait(go: boolean, dt: number, speedMul: number): Gait {
    const first = go && this.goT === 0;
    this.goT = go ? this.goT + dt : 0;
    if (!go) return this.gait;
    let want: Gait = 'jog';
    if (this.dashing || this.runFast) want = 'run';
    else if (this.moveMag <= WALK_BELOW) want = 'walk';
    else if (speedMul >= SPRINT_AT - (this.gait === 'run' ? 0.07 : 0) && this.goT > SPRINT_WAIT) want = 'run';
    const air = this.runPhase % 0.5 > 0.26;
    if (first || air || this.dashing || want === 'walk' || this.gait === 'walk') this.gait = want;
    return this.gait;
  }

  /** 엔진 조명(Light2D) 켜기·끄기: 조명이 켜진 도시 구역에서만 제로 그림이 노멀맵으로 빛을 받는다 */
  setLit(on: boolean): void {
    if (!this.anim) return;
    for (const s of this.upper ? [this.sprite, this.upper] : [this.sprite]) {
      if (on) s.setPipeline('Light2D');
      else s.resetPipeline();
    }
  }

  /** 쓰러질 때 등: 그림과 그림자를 함께 숨긴다 */
  hide(): void {
    this.sprite.setVisible(false);
    this.shade?.setVisible(false);
    this.upper?.setVisible(false);
    this.upperShade?.setVisible(false);
  }

  /** 그림자: 지금 그림·방향을 따라 하고, 발 줄을 붙인 채 광원 반대쪽으로 기울인다 */
  private drawShade(dt: number): void {
    this.shade?.update(this.sprite, this.shadowLight, dt);
    if (this.upper) this.upperShade?.update(this.upper, this.shadowLight, dt);
  }

  /** 방향 이름 → [그림 방향, 좌우 반전] (그림 묶음의 dirs 표) */
  private dirOf(name: string): [string, boolean] {
    const e = this.anim!.dirs[name] ?? name;
    return typeof e === 'string' ? [e, false] : [e.from, e.flipX];
  }

  /**
   * 8방향 그림 묶음: 움직이는 방향으로 서 있기·걷기·달리기·대시 프레임을 고른다.
   * 걷기 그림(walk_<방향>)이 있으면 조작이 약할 때(조이스틱 walkBelow 이하) 걷기, 그보다 세거나 뉴럴 오버클럭·대시면 달리기.
   * 걷기 그림이 없으면(제로) 달리기 그림을 걸을 때 느리게(WALK_RATE) 재생한다. 대시 그림이 없으면 달리기를 빠르게
   */
  private drawAnim(dt: number, moving: boolean, speedMul: number): void {
    const A = this.anim!.anims;
    if (moving || this.dashing) this.dir8 = (Math.round(Math.atan2(this.dirY, this.dirX) / (Math.PI / 4)) + 8) % 8;
    let [d, flip] = this.dirOf(DIR8_NAMES[this.dir8]);
    let a: ZeroAnim;
    let f: number;
    if (this.dashing && A.dash_e) {
      // 대시: 대시 시간 안에 한 번 재생. 대각선은 옆 대시를 씀
      const dd = d === 'n' || d === 's' ? d : 'e';
      a = A[`dash_${dd}`];
      f = Math.min(a.frames.length - 1, Math.floor((1 - this.dashTime / PLAYER.dashTime) * a.frames.length));
      d = dd;
    } else if (this.dashing) {
      a = A[`run_${d}`];
      this.runPhase += dt * a.frameRate * 2;
      f = Math.floor(this.runPhase) % a.frames.length;
    } else {
      // 서 있을 때는 영상 시작 자세(idle)
      const walk = A[`walk_${d}`];
      const slow = !this.runFast && this.moveMag <= (this.anim!.walkBelow ?? 0.5);
      a = !moving ? A[`idle_${d}`] : walk && slow ? walk : A[`run_${d}`];
      const rate = walk ? 1 : this.runFast ? 1 : WALK_RATE;
      // 방향을 바꿔도 프레임 번호를 이어 가서 걸음이 튀지 않게 한다
      if (moving) this.runPhase += dt * a.frameRate * rate * Math.min(1.5, walk ? 1 : speedMul);
      f = moving ? Math.floor(this.runPhase) % a.frames.length : 0;
    }
    // 서쪽: 미리 좌우를 뒤집어 둔 텍스처(<이름>_m, 노멀맵도 뒤집힘)가 있으면 쓴다. flipX는 엔진 조명이 노멀맵에 반영하지 않는다
    const base = a.frames[f];
    const key = flip && this.sprite.scene.textures.exists(`${base}_m`) ? `${base}_m` : base;
    if (this.sprite.texture.key !== key) this.sprite.setTexture(key);
    this.sprite.setOrigin(flip ? 1 - a.origin[0] : a.origin[0], a.origin[1]).setFlipX(flip && key === base);
  }

  /** 무기가 공격한 순간: 공격 그림을 seconds 동안 보여주고 targetX 쪽을 바라본다 */
  attackPose(targetX: number, seconds = 0.15): void {
    this.atkT = Math.max(this.atkT, seconds);
    this.atkX = targetX;
  }

  get dashing(): boolean {
    return this.dashTime > 0;
  }

  tryDash(): boolean {
    if (this.dashCd > 0 || this.hackT > 0 || this.empDashT > 0) return false;
    this.dashTime = PLAYER.dashTime;
    this.dashCd = this.dashCooldownMax;
    this.sinceDash = 0;
    this.invuln = Math.max(this.invuln, PLAYER.dashInvuln);
    return true;
  }

  update(dt: number, mx: number, my: number, moveMul = 1): void {
    const len = Math.hypot(mx, my);
    if (len > 0.01) {
      this.dirX = mx / Math.max(len, 1);
      this.dirY = my / Math.max(len, 1);
    }
    let speed = PLAYER.speed * moveMul;
    let vx = mx * speed;
    let vy = my * speed;
    if (this.dashing) {
      // 대시 중에는 마지막 이동 방향으로 고속 돌진
      const d = Math.hypot(this.dirX, this.dirY) || 1;
      speed *= PLAYER.dashSpeedMul;
      vx = (this.dirX / d) * speed;
      vy = (this.dirY / d) * speed;
    }
    this.x += vx * dt;
    this.y += vy * dt;
    this.dashTime = Math.max(0, this.dashTime - dt);
    this.sinceDash += dt;
    this.hackT = Math.max(0, this.hackT - dt);
    this.empDashT = Math.max(0, this.empDashT - dt);
    this.empGunT = Math.max(0, this.empGunT - dt);
    this.zapT = Math.max(0, this.zapT - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.cloakT = Math.max(0, this.cloakT - dt);
    if (this.shieldT <= 0) this.shield = 0;
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);

    this.syncSprite();
    this.glow.setPosition(this.x, this.y);
    // 피격 무적 중 깜빡임
    this.sprite.setAlpha(this.invuln > 0 && !this.dashing ? (Math.floor(this.invuln * 20) % 2 ? 0.3 : 1) : 1);
    // 조준점(가까운 적) 쪽을 바라봄 (조준점이 없으면 움직이는 쪽)
    if (this.aimX !== null) this.sprite.setFlipX(this.aimX < this.x);
    else if (Math.abs(mx) > 0.01) this.sprite.setFlipX(mx < 0);
    // 걷기 애니메이션 (초당 약 8프레임)
    this.atkT = Math.max(0, this.atkT - dt);
    if (this.anim) {
      this.moveMag = Math.min(1, len);
      if (this.rig) this.drawRig(dt, len > 0.1, moveMul * Math.min(1, len));
      else this.drawAnim(dt, len > 0.1, moveMul * Math.min(1, len));
      this.drawShade(dt);
    }
    else if (this.walkTex) {
      const moving = len > 0.1 && !this.dashing;
      this.walkT = moving ? this.walkT + dt : 0;
      let key = moving ? this.walkTex[Math.floor(this.walkT * 8) % 2] : this.baseTex;
      if (this.atkT > 0 && this.atkTex) {
        key = this.atkTex;
        this.sprite.setFlipX(this.atkX < this.x);
      }
      if (this.sprite.texture.key !== key) this.sprite.setTexture(key);
    }
  }
}
