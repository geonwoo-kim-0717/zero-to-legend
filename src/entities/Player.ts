import Phaser from 'phaser';
import { PLAYER } from '../config';
import zeroAnim from '../data/zero_anim.json';
import girlAnim from '../data/girl_anim.json';

type ZeroAnim = { frames: string[]; origin: [number, number]; frameRate: number };
/** 8방향 동작 그림 묶음 (src/data/<캐릭터>_anim.json): 방향표 dirs(그림이 없는 방향은 다른 방향을 좌우 반전), 걷기 문턱 walkBelow */
type AnimSet = { scale: number; dirs: Record<string, string | { from: string; flipX: boolean }>; walkBelow?: number; anims: Record<string, ZeroAnim> };
/** 러너 텍스처 → 8방향 그림 묶음. 첫 프레임 텍스처가 불러와져 있을 때만 쓴다 */
const ANIM_SETS: Record<string, AnimSet> = {
  player: zeroAnim as unknown as AnimSet,
  runner_girl: girlAnim as unknown as AnimSet,
};
/** 8방향 이름: 화면 각도 45도 단위 (0 = 동쪽, 시계 방향) */
const DIR8_NAMES = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
/** 평소 걸을 때 달리기 그림 재생 속도 비율 (뉴럴 오버클럭 중에는 1) */
const WALK_RATE = 0.7;
/** 광원이 없을 때 그림자 방향: 오른쪽 아래 (아래에서 약 63도, 발밑 체력바를 피함) */
const SHADE_DEFAULT_ROT = -1.1;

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
  private runPhase = 0;
  /** 뉴럴 오버클럭 중: 달리기 그림을 제 속도로 재생 (GameScene이 매 프레임 넣음) */
  runFast = false;
  /**
   * 제로 그림자: 지금 그림을 검게 칠해 발밑에서 바닥으로 눕힌 것 (같은 텍스처를 써서 그림 파일·메모리가 더 들지 않음).
   * 가장 센 고정 광원의 반대쪽으로 눕고, 광원이 없으면 바로 아래로 짧게. 바닥 바로 위 층(1.5)에 그려 모든 것 아래에 깔린다
   */
  private shade: Phaser.GameObjects.Image | null = null;
  /** 그림자를 비추는 광원 (GameScene이 0.1초마다 넣음). 없으면 null */
  shadowLight: { x: number; y: number; k: number } | null = null;
  private shadeRot = SHADE_DEFAULT_ROT;
  private shadeK = 0;

  constructor(scene: Phaser.Scene, texture = 'player') {
    this.glow = scene.add.image(0, 0, 'glow').setDepth(19).setTint(0x00f0ff).setAlpha(0.45).setScale(1.5).setBlendMode(Phaser.BlendModes.ADD);
    this.sprite = scene.add.image(0, 0, texture).setDepth(20);
    this.baseTex = texture;
    this.walkTex = scene.textures.exists(`${texture}_w1`) ? [`${texture}_w1`, `${texture}_w2`] : null;
    this.atkTex = scene.textures.exists(`${texture}_atk`) ? `${texture}_atk` : null;
    const set = ANIM_SETS[texture];
    const idle = set?.anims.idle_s;
    this.anim = set && idle && scene.textures.exists(idle.frames[0]) ? set : null;
    if (this.anim && idle) {
      // 첫 프레임부터 새 그림 (예전 32px 그림이 한 번 비치지 않게)
      this.sprite.setTexture(idle.frames[0]).setOrigin(idle.origin[0], idle.origin[1]).setScale(this.anim.scale);
      this.shade = scene.add.image(0, 0, idle.frames[0]).setDepth(1.5).setTintFill(0x000000).setFlipY(true);
    }
  }

  /** 그림 위치를 몸 위치에 맞춘다. 제로 리모델(서 있을 때 40px)은 발 기준 원점이라 예전 32px 그림의 발 높이(중심에서 16px 아래)에 둔다 */
  syncSprite(): void {
    this.sprite.setPosition(this.x, this.y + (this.anim ? 16 : 0));
    this.shade?.setPosition(this.sprite.x, this.sprite.y);
  }

  /** 엔진 조명(Light2D) 켜기·끄기: 조명이 켜진 도시 구역에서만 제로 그림이 노멀맵으로 빛을 받는다 */
  setLit(on: boolean): void {
    if (!this.anim) return;
    if (on) this.sprite.setPipeline('Light2D');
    else this.sprite.resetPipeline();
  }

  /** 쓰러질 때 등: 그림과 그림자를 함께 숨긴다 */
  hide(): void {
    this.sprite.setVisible(false);
    this.shade?.setVisible(false);
  }

  /** 그림자: 지금 그림·방향을 따라 하고, 광원 반대쪽으로 눕힌다 */
  private drawShade(dt: number): void {
    const sh = this.shade;
    if (!sh) return;
    const sp = this.sprite;
    const L = this.shadowLight;
    // 광원 반대 방향(바닥 위 각도). 그림은 기본으로 아래(+y)를 향하므로 그만큼 뺀다.
    // 광원이 없으면 오른쪽 아래로 비스듬히 (바로 아래면 발밑 체력바에 가려진다)
    let want = SHADE_DEFAULT_ROT;
    let k = 0;
    if (L) {
      const dx = sp.x - L.x;
      const dy = sp.y - L.y;
      if (dx * dx + dy * dy > 16) {
        want = Math.atan2(dy, dx) - Math.PI / 2;
        k = L.k;
      }
    }
    const f = Math.min(1, dt * 6);
    this.shadeRot = Phaser.Math.Angle.RotateTo(this.shadeRot, want, Math.PI * f);
    this.shadeK += (k - this.shadeK) * f;
    const sc = sp.scaleX;
    sh.setTexture(sp.texture.key)
      .setFlipX(sp.flipX)
      .setOrigin(sp.originX, 1 - sp.originY)
      .setScale(sc, sc * (0.6 + 0.25 * this.shadeK))
      .setRotation(this.shadeRot)
      .setPosition(sp.x, sp.y)
      .setAlpha((0.6 + 0.1 * this.shadeK) * sp.alpha)
      .setVisible(sp.visible);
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
    if (this.dashCd > 0 || this.hackT > 0) return false;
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
      this.drawAnim(dt, len > 0.1, moveMul * Math.min(1, len));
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
