import type Phaser from 'phaser';
import type { Player } from '../entities/Player';
import type { Enemy } from '../entities/Enemy';
import type { BulletOpts } from '../entities/Projectile';
import type { SpatialGrid } from '../systems/SpatialGrid';
import type { SfxKey } from '../systems/Sound';

export interface Stats {
  damageMul: number;
  cooldownMul: number;
  areaMul: number;
  pickupMul: number;
  maxHpBonus: number;
  moveMul: number;
  /** 근접 무기(맨티스 블레이드) 피해 배율: 바이퍼 특성·광전사 모드 */
  meleeMul: number;
  /** 폭발물(플라즈마 유탄·궤도 폭격) 피해 배율: 노바 특성 */
  explosiveMul: number;
}

/** 피해 종류: 러너 특성 배율과 카운터 몬스터의 저항에 쓰인다 */
export interface FxOpts {
  angle?: number;
  scale?: number;
  /** 프레임 한 장 시간 (초) */
  frameTime?: number;
  originX?: number;
  originY?: number;
  alpha?: number;
  depth?: number;
  /** 늦게 시작 (초). 그동안은 보이지 않음 */
  delay?: number;
  /** true면 엔진 조명 빛을 따로 켜지 않음 (playBoom이 한 번만 켬) */
  noLight?: boolean;
}

/** 폭발 이펙트 한 방: 범위가 커져도 불길 한 덩이 크기는 그대로 두고 여러 덩이로 범위를 채운다 */
export interface BoomOpts {
  /** 반지름 1px당 그림 배율 (예전 scale = r × perR) */
  perR: number;
  /** 불길 한 덩이의 기준 반지름 (무기 기본 폭발 반지름) */
  unit: number;
  frameTime?: number;
  alpha?: number;
}

export type DamageTag = 'melee' | 'explosive' | 'electric' | 'beam' | 'bullet';

/** 무기가 게임 세계와 상호작용할 때 쓰는 창구 (GameScene이 구현) */
export interface GameContext {
  phaser: Phaser.Scene;
  player: Player;
  enemies: readonly Enemy[];
  grid: SpatialGrid<Enemy>;
  stats: Stats;
  overdrive: boolean;
  /** 뉴럴 오버클럭 중 공격속도 배율 (꺼져 있으면 1). OS 레벨마다 다름 */
  readonly odFireMul: number;
  /** 택티컬 OS: 표식된 적인지 (포탑이 먼저 노림) */
  isMarked(e: Enemy): boolean;
  fx: Phaser.GameObjects.Graphics;
  /** 바닥 층 그림판: 범위 원·장판 (캐릭터·적보다 아래, 사용자 결정) */
  groundFx: Phaser.GameObjects.Graphics;
  /** 이번 프레임 무기 발광 (엔진 조명 구역에서만 켜짐): 맨티스 블레이드·모노와이어·EMP 필드 */
  glow(x: number, y: number, r: number, color: number, intensity: number): void;
  /** 마지막 damage()가 치명타였는지 (약점 방전 조합) */
  readonly lastCrit: boolean;
  /** 피해를 주고, 그 공격으로 죽었으면 true */
  damage(e: Enemy, amount: number, tag?: DamageTag): boolean;
  fireBullet(x: number, y: number, angle: number, speed: number, damage: number, opts?: BulletOpts): void;
  burst(x: number, y: number, color: number, count: number): void;
  heal(v: number, silent?: boolean): void;
  stun(e: Enemy, seconds: number): void;
  onScreen(x: number, y: number): boolean;
  sfx(key: SfxKey): void;
  /** 화면 전체에 옅은 색을 잠깐 덮는다 (화면 효과 줄이기면 생략) */
  screenFlash(color: number, alpha: number, ms: number): void;
  /** (x,y) 반경 r 안의 적 탄을 지운다. 지운 수 반환 */
  blockEnemyBullets(x: number, y: number, r: number): number;
  /** (x,y) 반경 r 안에서 inArc를 만족하는 적 탄을 되받아친다 (쏜 쪽으로 dmg 피해 탄). 되받아친 수 반환 */
  reflectEnemyBullets(x: number, y: number, r: number, inArc: (bx: number, by: number) => boolean, dmg: number): number;
  /** (x,y) 반경 r 안의 가장 가까운 적 탄(미사일 포함)을 터뜨리고 그 자리를 돌려준다 (없으면 null) */
  interceptEnemyBullet(x: number, y: number, r: number): { x: number; y: number } | null;
  /** 적들을 seconds초 동안 이어, 하나가 입은 피해의 pct%를 나머지도 입게 한다 (연결 칩셋) */
  linkEnemies(list: Enemy[], seconds: number, pct: number): void;
  /** 적을 seconds초 동안 띄움: 공격·이동 못 하고, 떨어질 때 dmg 피해 (띄우기 칩셋, 보스 제외) */
  launchEnemy(e: Enemy, seconds: number, dmg: number): void;
  /** 폭발 한 번: 폭발 5단계 '대폭발'이면 n번째 폭발에 범위·피해 배율(아니면 1) */
  boomScale(): number;
  /** 플레이어 중심 고리(안쪽 반지름~바깥 반지름)에 걸친 적 탄을 지운다 */
  blockEnemyBulletsRing(rIn: number, rOut: number): number;
  /** 적을 잠깐 느리게 (둔화 면역 카운터는 무시) */
  slow(e: Enemy, seconds: number): void;
  /** (x,y)가 해킹 방벽 드론의 방해 범위 안인지 (포탑·해킹 드론이 먹통) */
  jammed(x: number, y: number): boolean;
  /** 끌어당김·넉백 배율 (해커가 살아 있는 블랙 실드는 0.25) */
  ccMul(e: Enemy): number;
  /** 적을 잠깐 조종해 다른 적과 싸우게 (보스 제외) */
  charm(e: Enemy, seconds: number): void;
  /** 이번 프레임에 끝난 대시 경로 (없으면 null) */
  readonly dashPath: { x1: number; y1: number; x2: number; y2: number } | null;
  /** 이펙트 그림(fx_<name>_1..N)을 한 번 재생 */
  playFx(name: string, x: number, y: number, o?: FxOpts): void;
  /** 폭발 이펙트: r이 unit보다 크면 같은 크기 불길 여러 덩이로 r을 채움 (빛은 r 크기로 한 번) */
  playBoom(name: string, x: number, y: number, r: number, o: BoomOpts): void;
  /** 지금 화면에 보이는 월드 영역 */
  view(): { x: number; y: number; width: number; height: number };
  /** 자동 공격 조준: 조준점(월드, 가까운 적), 주무기 방아쇠(사거리 안에 적), 보조무기 신호(쓸 때가 됨, 아직 안 씀)와 쓸 자리 */
  readonly aim: AimState;
  /** 보조무기 신호를 썼음 (한 번 누르면 한 번만 발사) */
  consumeSecondary(): void;
  /** 개편 2-2: 켜진 효과 값 (사이버웨어·장비 cyber.·gear., 태그 단계 syn., 조합 combo.). 없으면 undefined */
  mod(hook: string): Record<string, number> | undefined;
  /** 개편 2-2: 이 무기의 배율 (dmg 피해, cd 공격 간격, sub 보조무기 재사용 대기, area 범위) */
  weaponMul(id: string): { dmg: number; cd: number; sub: number; area: number };
}

export interface AimState {
  x: number;
  y: number;
  primary: boolean;
  secondary: boolean;
  /** 보조무기를 쓸 자리 (월드) */
  subX: number;
  subY: number;
}
