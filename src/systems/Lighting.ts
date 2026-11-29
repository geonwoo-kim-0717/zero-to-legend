import Phaser from 'phaser';

/**
 * 2D 빛 덮개 (방식 2, 사용자 결정 시안): 화면을 어둡게 덮는 층을 두고, 빛이 있는 자리만 둥글게 밝혀 뚫는다.
 * - dark: 어둠 층 (darkness 만큼 덮고, 빛 자리는 지움)
 * - tint: 빛 색 층 (ADD로 살짝 색을 입힘: 네온 빨강·파랑, 폭발 주황)
 * 노멀맵이 필요 없고 빛 개수 제한이 없다. 둘 다 월드 좌표에 카메라가 보는 영역만큼 깔아 확대(클로즈업)에도 맞는다.
 */
export interface LightCfg {
  darkness: number;
  color: string;
  /** 색 층 세기 (0~1) */
  tint: number;
}

export interface Light {
  x: number;
  y: number;
  /** 반지름 (월드 px) */
  r: number;
  /** 0이면 색 없이 밝히기만 */
  color: number;
  /** 밝히는 세기 0~1 */
  a: number;
}

const TEX = 'light_soft';
const TEX_SIZE = 128;
/** 덮개 해상도 배율: 1이면 월드 해상도(게임 카메라가 2배 확대라 실제 화면의 절반 해상도). 2 이상은 RenderTexture 배율이 어긋나 쓰지 않음 */
const RES = 1;

export class LightLayer {
  private readonly dark: Phaser.GameObjects.RenderTexture;
  private readonly tint: Phaser.GameObjects.RenderTexture;
  private readonly brush: Phaser.GameObjects.Image;
  private readonly darkColor: number;
  /** 잠깐 켜졌다 꺼지는 빛 (섬광·폭발): 남은 시간과 처음 시간 */
  private flashes: (Light & { t: number; life: number })[] = [];
  enabled = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: LightCfg,
    w: number,
    h: number,
    depth: number,
  ) {
    if (!scene.textures.exists(TEX)) {
      const c = scene.textures.createCanvas(TEX, TEX_SIZE, TEX_SIZE);
      if (c) {
        const x = c.getContext();
        const g = x.createRadialGradient(TEX_SIZE / 2, TEX_SIZE / 2, 0, TEX_SIZE / 2, TEX_SIZE / 2, TEX_SIZE / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
        g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
        c.refresh();
      }
    }
    this.darkColor = Phaser.Display.Color.HexStringToColor(cfg.color).color;
    // 카메라가 보는 크기만큼 (예전엔 2배 크기로 그려 4배 낭비)
    this.dark = scene.add.renderTexture(0, 0, Math.ceil(w / RES), Math.ceil(h / RES)).setOrigin(0).setScale(RES).setDepth(depth).setVisible(false);
    this.tint = scene.add.renderTexture(0, 0, Math.ceil(w / RES), Math.ceil(h / RES)).setOrigin(0).setScale(RES).setDepth(depth + 0.1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.brush = scene.make.image({ x: 0, y: 0, key: TEX, add: false });
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.dark.setVisible(on);
    this.tint.setVisible(on);
    if (!on) this.flashes = [];
  }

  /** 잠깐 번쩍이는 빛 (총구 섬광·폭발) */
  flash(x: number, y: number, r: number, color: number, a: number, life: number): void {
    if (!this.enabled || this.flashes.length > 80) return;
    this.flashes.push({ x, y, r, color, a, t: life, life });
  }

  /** 한 프레임 그리기: lights = 이번 프레임에 켜진 빛 (플레이어·탄·상자·네온 등) */
  draw(cam: Phaser.Cameras.Scene2D.Camera, lights: Light[], dt: number): void {
    if (!this.enabled) return;
    // 덮개를 카메라가 보는 곳에. 이 게임 카메라는 왼쪽 위 기준 확대라 worldView 대신 scrollX·Y를 쓴다 (상점 표시와 같은 기준)
    // 클로즈업으로 더 확대되면 보이는 곳이 더 좁아 그대로 덮인다
    const ox = cam.scrollX;
    const oy = cam.scrollY;
    const vw = this.dark.displayWidth;
    const vh = this.dark.displayHeight;
    const v = { x: ox, y: oy, right: ox + vw, bottom: oy + vh };
    this.dark.setPosition(ox, oy);
    this.tint.setPosition(ox, oy);
    this.dark.clear().fill(this.darkColor, this.cfg.darkness);
    this.tint.clear();
    for (const f of this.flashes) f.t -= dt;
    this.flashes = this.flashes.filter((f) => f.t > 0);
    const all: Light[] = lights.concat(this.flashes.map((f) => ({ x: f.x, y: f.y, r: f.r, color: f.color, a: f.a * (f.t / f.life) })));
    const pad = 200;
    for (const l of all) {
      if (l.x < v.x - pad || l.x > v.right + pad || l.y < v.y - pad || l.y > v.bottom + pad) continue;
      const s = (l.r * 2) / TEX_SIZE / RES;
      this.brush.setScale(s).setAlpha(Phaser.Math.Clamp(l.a, 0, 1)).clearTint();
      this.dark.erase(this.brush, (l.x - ox) / RES, (l.y - oy) / RES);
      if (l.color) {
        this.brush.setTint(l.color).setAlpha(Phaser.Math.Clamp(l.a * this.cfg.tint, 0, 1));
        this.tint.draw(this.brush, (l.x - ox) / RES, (l.y - oy) / RES);
      }
    }
  }

  destroy(): void {
    this.dark.destroy();
    this.tint.destroy();
    this.brush.destroy();
  }
}
