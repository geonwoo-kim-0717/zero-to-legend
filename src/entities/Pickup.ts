import Phaser from 'phaser';
import { CRATE_COLOR, crateKey } from '../ui/CrateArt';

/** chip: 판 안 재화 칩 (value = 개수) */
export type PickupKind = 'xp' | 'heal' | 'chest' | 'chip';

export class Pickup {
  /** 엔진 조명이 켜진 구역이면 상자 그림 발광을 끄고 빛으로 대신함 */
  static litByLights = false;
  active = false;
  kind: PickupKind = 'xp';
  x = 0;
  y = 0;
  value = 0;
  magnet = false;
  vel = 0;
  /** 떨어진 뒤 지난 시간 (오래되면 플레이어에게 끌려옴) */
  age = 0;
  /** 보급 상자: 떨어질 때 미리 뽑아 둔 내용물 3개의 등급 (상자 그림은 그중 최고 등급) */
  rolls: string[] = [];
  /** 보급 상자 흰 후광 (모든 등급, 눈에 띄게) */
  private readonly halo: Phaser.GameObjects.Image;
  readonly sprite: Phaser.GameObjects.Image;
  /** 상자 효과 (UI 세션): 영웅부터 빛, 전설부터 빛기둥, 신화는 불꽃 입자. 상자가 아니면 숨김 */
  private readonly glow: Phaser.GameObjects.Image;
  private readonly beam: Phaser.GameObjects.Image;
  private readonly sparks: Phaser.GameObjects.Rectangle[] = [];
  private fxTweens: Phaser.Tweens.Tween[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.sprite = scene.add.image(0, 0, 'xp').setDepth(5).setVisible(false);
    // 흰 후광 그림 (한 번만 만듦): 가운데가 밝고 바깥으로 옅어지는 원
    if (!scene.textures.exists('crate_halo')) {
      const c = scene.textures.createCanvas('crate_halo', 64, 64);
      if (c) {
        const x = c.getContext();
        const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 64, 64);
        c.refresh();
      }
    }
    this.halo = scene.add.image(0, 0, 'crate_halo').setDepth(4.8).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.glow = scene.add.image(0, 0, 'crate_glow').setDepth(4.9).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.beam = scene.add.image(0, 0, 'crate_beam').setOrigin(0.5, 1).setDepth(4.9).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    for (let i = 0; i < 3; i++) this.sparks.push(scene.add.rectangle(0, 0, 1, 1, 0xff8a2a).setDepth(5.1).setVisible(false));
  }

  /** 상자 효과를 상자 자리로 (끌려올 때 GameScene이 위치를 바꾼 뒤 부름) */
  follow(): void {
    if (this.kind !== 'chest') return;
    this.halo.setPosition(this.x, this.y);
    this.glow.setPosition(this.x, this.y);
    this.beam.setPosition(this.x, this.y + 4);
    this.sparks.forEach((o, i) => o.setX(this.x + (i - 1) * 7));
  }

  private stopFx(): void {
    for (const t of this.fxTweens) t.stop();
    this.fxTweens = [];
    this.halo.setVisible(false);
    this.glow.setVisible(false);
    this.beam.setVisible(false);
    for (const o of this.sparks) o.setVisible(false);
  }

  private startFx(rank: number): void {
    this.stopFx();
    const col = Phaser.Display.Color.HexStringToColor(CRATE_COLOR[rank]).color;
    const tw = this.scene.tweens;
    // 엔진 조명 구역(1챕터 도시 시안)에서는 그림 발광(후광·빛 무리) 대신 GameScene이 빛을 비춘다 (사용자 결정)
    const lit = Pickup.litByLights;
    // 흰 후광: 모든 상자 (바닥 무늬에 묻히지 않게, 천천히 숨쉬기)
    if (!lit) {
      this.halo.setVisible(true).setAlpha(0.8).setScale(1);
      this.fxTweens.push(tw.add({ targets: this.halo, alpha: { from: 0.6, to: 1 }, scale: { from: 0.9, to: 1.1 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' }));
    }
    if (rank >= 2 && !lit) {
      this.glow.setTint(col).setVisible(true).setAlpha(0.7).setScale(rank >= 4 ? 1.3 : 1);
      this.fxTweens.push(tw.add({ targets: this.glow, alpha: { from: 0.45, to: 1 }, duration: rank >= 4 ? 450 : 800, yoyo: true, repeat: -1, ease: 'Sine.inOut' }));
    }
    if (rank >= 3) {
      this.beam.setTint(col).setVisible(true).setScale(1, rank >= 4 ? 1.4 : 1.1);
      this.fxTweens.push(tw.add({ targets: this.beam, alpha: { from: 0.5, to: 1 }, duration: rank >= 4 ? 450 : 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' }));
    }
    if (rank >= 4) {
      this.sparks.forEach((o, i) => {
        o.setVisible(true).setPosition(this.x + (i - 1) * 7, this.y - 6);
        this.fxTweens.push(tw.add({ targets: o, y: { from: this.y - 4, to: this.y - 26 }, alpha: { from: 1, to: 0 }, duration: 900, delay: i * 300, repeat: -1, onRepeat: () => o.setY(this.y - 4) }));
      });
    }
    this.follow();
  }

  spawn(kind: PickupKind, x: number, y: number, value: number): void {
    this.active = true;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.value = value;
    this.magnet = false;
    this.vel = 0;
    this.age = 0;
    this.rolls = [];
    const crate = kind === 'chest' && this.scene.textures.exists(crateKey(value));
    this.sprite
      .setTexture(crate ? crateKey(value) : kind)
      .setPosition(x, y)
      .setVisible(true)
      .setScale(kind === 'xp' && value >= 3 ? 1.5 : kind === 'chip' ? 0.8 + Math.min(3, value) * 0.15 : 1)
      .setTint(kind === 'chest' && !crate ? [0xe8f7ff, 0x00f0ff, 0xff2bd6, 0xfff23a, 0xff2a3a][Math.round(value)] ?? 0xffffff : 0xffffff)
      .setBlendMode(kind === 'xp' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    if (crate) this.startFx(Math.max(0, Math.min(4, Math.round(value))));
    else this.stopFx();
  }

  kill(): void {
    this.active = false;
    this.sprite.setVisible(false);
    this.stopFx();
  }
}
