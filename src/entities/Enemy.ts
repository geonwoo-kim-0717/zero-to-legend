import Phaser from 'phaser';
import type { Act } from '../systems/SquadBrain';
import enemies from '../data/enemies.json';
import gameData from '../data/game.json';

/** 보스 그림·판정 크기 배율 (game.json bossScale) */
export const BOSS_SCALE = (gameData as { bossScale?: number }).bossScale ?? 1;

export type EnemyId = keyof typeof enemies;
export type EnemyDef = (typeof enemies)[EnemyId];

export class Enemy {
  active = false;
  id: EnemyId = 'drone';
  /** 기본 그림 키 (구역별 겉모습이 있으면 그 키). 걷기·공격 프레임은 <tex>_w2, <tex>_aim */
  tex = 'drone';
  isBoss = false;
  /** 그림·판정 배율 (보스는 enemies.json scale, 없으면 bossScale. 일반 적은 1) */
  baseScale = 1;
  x = 0;
  y = 0;
  hp = 0;
  maxHp = 0;
  speed = 0;
  damage = 0;
  radius = 0;
  xp = 0;
  flash = 0;
  lastFlash = 0;
  stun = 0;
  /** 사이버 사이코의 돌진 베기 상태 */
  state: 'walk' | 'wind' | 'lunge' | 'swing' = 'walk';
  t = 0;
  dirX = 0;
  dirY = 0;
  /** 원거리 적의 다음 사격까지 남은 시간 */
  cd = 0;
  /** EMP 필드 등으로 느려진 남은 시간 */
  slowT = 0;
  /** 실 인형에 조종당한 남은 시간 (다른 적을 공격) */
  charmT = 0;
  charmCd = 0;
  /** 해킹 시너지 5 '사이코시스'로 광폭화된 아군 (공격력·이동속도·크기 증가, 빨간빛) */
  psycho = false;
  /** 띄우기 칩셋: 공중에 떠 있는 남은 시간·전체 시간, 떨어질 때 피해 */
  airT = 0;
  airMax = 0;
  airDmg = 0;
  /** 진압대 회피 기동: 남은 시간, 다음 회피까지, 회피 속도 */
  dodgeT = 0;
  dodgeCd = 0;
  /** 체력 30% 미만 도주(연속 회피): 이미 썼는지, 남은 횟수, 다음 회피까지 */
  fled = false;
  fleeLeft = 0;
  fleeCd = 0;
  dodgeVX = 0;
  dodgeVY = 0;
  ghostT = 0;
  /** 공격 프레임(_aim)을 보여줄 남은 시간 (사격·순간이동 직후) */
  atkT = 0;
  /** 블랙 실드 강하: 떨어지는 남은 시간, 착지 충격 남은 시간(둘 다 무적), 떨어지기 시작한 높이, 착지 지점 */
  dropT = 0;
  landT = 0;
  dropFromY = 0;
  landX = 0;
  landY = 0;
  /** 진압대 공격 동작: 지난 프레임의 상태, 재생 중인 프레임 시퀀스, 탱커 방패 치기 다음 가능 시각 */
  prevState: 'walk' | 'wind' | 'lunge' | 'swing' = 'walk';
  seq: { start: number; frames: number[]; durs: number[]; fxAt: number; fxDone: boolean } | null = null;
  atkCd = 0;
  /** 공격 그림(발 기준 origin 0.5,1)을 쓸 때, 기본 그림 중심에서 발까지의 거리 */
  footOff = 0;
  /** 걷기 루프 재생 위치(프레임 단위). 바라보는 반대쪽으로 움직이면 거꾸로 감는다 */
  walkPh = 0;
  /** 공격 루프 그림(<id>_swing_NN) 재생 위치 (공격 중이 아니면 0으로 되돌림) */
  swingPh = 0;
  /** 돌진형(사이코): 돌진이 끝난 뒤 휘두른 자세를 잠깐 유지하는 남은 시간 */
  lungeHold = 0;
  /** 블랙 실드 행동 선택 (SquadBrain): 지금 행동, 다시 생각할 때까지, 마지막 점수, 마지막으로 맞은 시각, 회피 가능 시각 */
  act: Act = 'approach';
  thinkT = 0;
  scores: Partial<Record<Act, number>> = {};
  lastHitAt = -99;
  dodgeReadyAt = 0;
  /** 근접 요원 진압봉 휘두르기: 남은 시간, 이번 휘두르기에서 이미 판정했는지 */
  swingT = 0;
  swingHit = false;
  /** 드론: 선회 방향(±1), 흔들림 위상, 기울기 */
  side = 1;
  phase = 0;
  tilt = 0;
  readonly sprite: Phaser.GameObjects.Image;
  /** 떠 있는 적(드론)의 바닥 그림자 */
  readonly shadow: Phaser.GameObjects.Ellipse;
  /** 블랙 실드 바이저 빛 (Add 합성, 매 프레임 GameScene.placeVisorGlows가 위치를 잡음) */
  readonly glow: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.sprite = scene.add.image(0, 0, 'drone').setDepth(10).setVisible(false);
    this.shadow = scene.add.ellipse(0, 0, 16, 6, 0x000000, 0.55).setDepth(9).setVisible(false);
    this.glow = scene.add.image(0, 0, 'fx_visor_glow_red').setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
  }

  get flying(): boolean {
    return this.id === 'drone';
  }

  spawn(id: EnemyId, x: number, y: number, hpScale: number): void {
    const def = enemies[id];
    this.active = true;
    this.id = id;
    this.tex = def.texture;
    this.isBoss = id.startsWith('boss') || id.startsWith('midboss');
    this.x = x;
    this.y = y;
    this.hp = this.maxHp = def.hp * hpScale;
    this.speed = def.speed * (this.isBoss ? 1 : Phaser.Math.FloatBetween(0.9, 1.1));
    this.damage = def.damage;
    this.baseScale = this.isBoss ? ((def as { scale?: number }).scale ?? BOSS_SCALE) : 1;
    this.radius = def.radius * this.baseScale;
    this.xp = def.xp;
    this.flash = 0;
    this.dropT = 0;
    this.landT = 0;
    this.prevState = 'walk';
    this.seq = null;
    this.atkCd = 0;
    this.sprite.setOrigin(0.5);
    this.stun = 0;
    this.slowT = 0;
    this.atkT = 0;
    this.charmT = 0;
    this.psycho = false;
    this.airT = 0;
    this.dodgeT = 0;
    this.dodgeCd = 1 + Math.random() * 2;
    this.fled = false;
    this.fleeLeft = 0;
    this.fleeCd = 0;
    this.act = 'approach';
    this.thinkT = 0;
    this.scores = {};
    this.lastHitAt = -99;
    this.dodgeReadyAt = 0;
    this.state = 'walk';
    this.lungeHold = 0;
    this.t = 2 + Math.random() * 2;
    this.cd = 1 + Math.random() * 1.5;
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.phase = Math.random() * Math.PI * 2;
    this.tilt = 0;
    this.shadow.setPosition(x, y).setVisible(this.flying);
    this.sprite.setRotation(0);
    this.sprite.setTexture(def.texture).setPosition(x, y).setVisible(true).clearTint().setFlipX(false).setScale(this.baseScale).setAlpha(1).setDepth(this.isBoss ? 12 : 10);
  }

  /** 피해를 주고, 죽었으면 true */
  hit(dmg: number): boolean {
    this.hp -= dmg;
    // 피격 표시: 흰색으로 덮지 않고 옅은 붉은 틴트를 짧게, 0.15초에 한 번만 (계속 맞아도 형체가 보이게. 보스와 같은 방식)
    const now = performance.now();
    if (now - this.lastFlash >= 150) {
      this.lastFlash = now;
      this.flash = 0.05;
      this.sprite.setTint(0xff9a9a);
    }
    return this.hp <= 0;
  }

  kill(): void {
    this.active = false;
    this.flash = 0;
    this.sprite.setVisible(false);
    this.shadow.setVisible(false);
    this.glow.setVisible(false);
  }
}
