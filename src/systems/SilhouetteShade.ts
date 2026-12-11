import Phaser from 'phaser';

/** 광원이 없을 때 그림자가 눕는 쪽: 오른쪽 아래 (발밑 체력바를 피함). 바닥 위 방향 벡터 */
const DEFAULT_DIR = { x: 0.89, y: 0.45 };
/** 그림자가 옆으로 거의 수평이면 납작하게 사라지므로 세로 성분을 이만큼은 남긴다 */
const MIN_DY = 0.35;

/**
 * 실루엣 그림자: 지금 그림을 검게 칠해 위아래로 뒤집고, 발 줄은 그대로 둔 채 몸 쪽만 광원 반대쪽으로 기울여 바닥에 눕힌다.
 * 예전처럼 발밑 한 점을 축으로 돌리면 두 발이 벌어진 그림에서 그림자 발이 실제 발에서 벗어난다.
 * 기울이기(밀림 변환)는 이미지 하나로 못 하므로 컨테이너(회전·늘림) 안에 이미지(회전)를 넣어 만든다:
 * 바라는 행렬 M = 회전(phi) × 늘림(sx, sy) × 회전(theta).
 * 그림의 원점은 발 줄(맨 아래 발의 아래 끝)이어야 한다. 제로·보스 동작 그림은 모두 그렇게 맞춰 두었다.
 */
export class SilhouetteShade {
  private readonly box: Phaser.GameObjects.Container;
  private readonly img: Phaser.GameObjects.Image;
  private ang = Math.atan2(DEFAULT_DIR.y, DEFAULT_DIR.x);
  private k = 0;

  constructor(scene: Phaser.Scene, texture: string, depth = 1.5) {
    this.img = scene.add.image(0, 0, texture).setTintFill(0x000000).setFlipY(true);
    this.box = scene.add.container(0, 0, [this.img]).setDepth(depth);
  }

  /**
   * sp: 그림자를 만들 그림. light: 발밑을 가장 세게 비추는 고정 광원(없으면 null).
   * len: 광원이 없을 때 그림자 길이(그림 키 대비), lenK: 광원 세기에 따라 늘어나는 길이, alpha: 진하기.
   * groundY: 그림이 떠오르는 동작(도약 등)에서 바닥 높이. 주면 그림자는 바닥에 남고 높이 뜰수록 옅어진다
   */
  update(sp: Phaser.GameObjects.Image, light: { x: number; y: number; k: number } | null, dt: number, len = 0.6, lenK = 0.25, alpha = 0.6, groundY?: number): void {
    let want = Math.atan2(DEFAULT_DIR.y, DEFAULT_DIR.x);
    let k = 0;
    if (light) {
      const dx = sp.x - light.x;
      const dy = sp.y - light.y;
      if (dx * dx + dy * dy > 16) {
        want = Math.atan2(dy, dx);
        k = light.k;
      }
    }
    const f = Math.min(1, dt * 6);
    this.ang = Phaser.Math.Angle.RotateTo(this.ang, want, Math.PI * f);
    this.k += (k - this.k) * f;
    let dx = Math.cos(this.ang);
    let dy = Math.sin(this.ang);
    if (Math.abs(dy) < MIN_DY) {
      dy = dy < 0 ? -MIN_DY : MIN_DY;
      dx = Math.sign(dx || 1) * Math.sqrt(1 - MIN_DY * MIN_DY);
    }
    const sc = Math.abs(sp.scaleX);
    const l = Math.abs(sp.scaleY) * (len + lenK * this.k);
    // 발 줄(그림 가로)은 그대로, 그림 세로(뒤집혀 발에서 머리 쪽)는 (dx, dy) 방향으로 l배
    const a = sc;
    const b = l * dx;
    const c = 0;
    const d = l * dy;
    const E = (a + d) / 2;
    const F = (a - d) / 2;
    const G = (c + b) / 2;
    const H = (c - b) / 2;
    const Q = Math.hypot(E, H);
    const R = Math.hypot(F, G);
    const a1 = Math.atan2(G, F);
    const a2 = Math.atan2(H, E);
    if (this.img.texture.key !== sp.texture.key || this.img.frame.name !== sp.frame.name) this.img.setTexture(sp.texture.key, sp.frame.name);
    this.img
      .setFlipX(sp.flipX)
      .setOrigin(sp.originX, 1 - sp.originY)
      .setRotation((a2 - a1) / 2);
    const gy = groundY ?? sp.y;
    const air = Phaser.Math.Clamp(1 - Math.max(0, gy - sp.y) / 100, 0.25, 1);
    this.box
      .setPosition(sp.x, gy)
      .setRotation((a2 + a1) / 2)
      .setScale(Q + R, Q - R)
      .setAlpha((alpha + 0.1 * this.k) * sp.alpha * air)
      .setVisible(sp.visible);
  }

  setVisible(on: boolean): void {
    this.box.setVisible(on);
  }

  destroy(): void {
    this.box.destroy();
  }
}
