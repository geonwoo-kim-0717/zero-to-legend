import Phaser from 'phaser';

/**
 * 1챕터 도시 시안 (사용자 결정): 끝없는 맵을 640px 구획으로 나눠 도로망을 깔고, 구획마다 배치 규칙에 맞춰 구조물을 놓는다.
 * - 도로: 구획 경계선(x = k·B, y = k·B)마다 폭 168 (인도 28 + 차도 112 + 인도 28), 만나는 곳은 교차로
 * - 구획 안쪽(472×472)은 성격을 하나 정해 구조물을 놓는다: 야적장·뒷골목·노점 거리·빈 광장
 * - 구조물 아래쪽(바닥에 닿는 면, footprint)이 플레이어·적·탄을 막는다. 그림 윗부분은 뒤로 지나갈 수 있다
 * - 같은 구획은 언제 다시 와도 같은 모습 (판마다 씨앗만 다름)
 * 조명: 바닥·도로·구조물은 엔진 조명(Light2D, 노멀맵)으로 그린다. 캐릭터는 조명 없이 그대로.
 */
export const BLOCK = 640;
const STRIP = 168;
const HALF = STRIP / 2;
const LANE_HALF = 56;
const INNER = BLOCK - STRIP; // 472

type Kind = 'container' | 'crates' | 'dumpster' | 'car' | 'stall' | 'barrier' | 'vending' | 'junk' | 'pipes' | 'sign';

/** 그림 크기와 바닥 면(막는 영역) 크기. 바닥 면은 그림 아래쪽 가운데에 붙는다 */
const DEF: Record<Kind, { fw: number; fh: number; light?: { color: number; r: number; i: number; dy: number } }> = {
  container: { fw: 84, fh: 40 },
  crates: { fw: 60, fh: 32 },
  dumpster: { fw: 58, fh: 28 },
  car: { fw: 84, fh: 30 },
  stall: { fw: 76, fh: 32, light: { color: 0xff5a8a, r: 130, i: 1.3, dy: -40 } },
  barrier: { fw: 72, fh: 20 },
  vending: { fw: 36, fh: 22, light: { color: 0x4aa8ff, r: 90, i: 1.1, dy: -30 } },
  junk: { fw: 70, fh: 26 },
  pipes: { fw: 80, fh: 28 },
  sign: { fw: 10, fh: 8, light: { color: 0x3ac8ff, r: 110, i: 1.2, dy: -60 } },
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Piece {
  kind: Kind;
  /** 바닥 면 (막는 영역) */
  r: Rect;
  /** 그림이 차지하는 영역 (뒤에 선 캐릭터 가리기 판정) */
  img: Rect;
  sprite: Phaser.GameObjects.Image | null;
  light: Phaser.GameObjects.Light | null;
  dead: boolean;
}

interface Block {
  key: string;
  floor: Phaser.GameObjects.GameObject[];
  pieces: Piece[];
}

const CELL = 64;

function hash(a: number, b: number, s: number): number {
  let h = (a * 374761393 + b * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function rng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const overlap = (a: Rect, b: Rect, pad = 0) => a.x - pad < b.x + b.w && a.x + a.w + pad > b.x && a.y - pad < b.y + b.h && a.y + a.h + pad > b.y;

export class CityMap {
  enabled = false;
  private seed = 1;
  private blocks = new Map<string, Block>();
  private cells = new Map<number, Piece[]>();
  /** 비워 둘 곳 (시작 지점·보스 경계·상점): 겹치는 구조물은 치우고 다시 만들지 않는다 */
  private clears: { x: number; y: number; r: number }[] = [];
  private clearRects: Rect[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  setEnabled(on: boolean, startX = 0, startY = 0): void {
    if (on === this.enabled) return;
    this.enabled = on;
    for (const b of this.blocks.values()) this.dropBlock(b);
    this.blocks.clear();
    this.cells.clear();
    if (on) {
      this.seed = (Math.random() * 1e9) | 0;
      this.clears = [{ x: startX, y: startY, r: 170 }];
      this.clearRects = [];
    }
  }

  /** 이 원 안의 구조물을 치우고 앞으로도 비워 둠 (상점 자리 등) */
  clearCircle(x: number, y: number, r: number): void {
    if (!this.enabled) return;
    this.clears.push({ x, y, r });
    this.killWhere((p) => this.hitsCircle(p, x, y, r));
  }

  /** 이 사각형 안의 구조물을 치우고 앞으로도 비워 둠 (보스 경계) */
  clearRect(r: Rect): void {
    if (!this.enabled) return;
    this.clearRects.push({ ...r });
    this.killWhere((p) => overlap(p.img, r, 8) || overlap(p.r, r, 24));
  }

  private hitsCircle(p: Piece, x: number, y: number, r: number): boolean {
    const nx = Phaser.Math.Clamp(x, p.img.x, p.img.x + p.img.w);
    const ny = Phaser.Math.Clamp(y, p.img.y, p.img.y + p.img.h + 8);
    return (nx - x) ** 2 + (ny - y) ** 2 < r * r;
  }

  private killWhere(f: (p: Piece) => boolean): void {
    for (const b of this.blocks.values())
      for (const p of b.pieces) {
        if (p.dead || !f(p)) continue;
        p.dead = true;
        p.sprite?.destroy();
        p.sprite = null;
        if (p.light) this.scene.lights.removeLight(p.light);
        p.light = null;
      }
  }

  /** 카메라 근처 구획을 만들고 먼 구획은 지움 */
  update(cam: Phaser.Cameras.Scene2D.Camera, viewW: number, viewH: number): void {
    if (!this.enabled) return;
    const m = 260;
    const bx0 = Math.floor((cam.scrollX - m) / BLOCK);
    const bx1 = Math.floor((cam.scrollX + viewW + m) / BLOCK);
    const by0 = Math.floor((cam.scrollY - m) / BLOCK);
    const by1 = Math.floor((cam.scrollY + viewH + m) / BLOCK);
    const keep = new Set<string>();
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++) {
        const k = `${bx},${by}`;
        keep.add(k);
        if (!this.blocks.has(k)) this.makeBlock(bx, by);
      }
    for (const [k, b] of this.blocks) {
      if (keep.has(k)) continue;
      // 화면에서 충분히 멀어졌을 때만 지운다 (경계에서 깜빡이지 않게 한 칸 여유)
      const [bx, by] = k.split(',').map(Number);
      if (bx >= bx0 - 1 && bx <= bx1 + 1 && by >= by0 - 1 && by <= by1 + 1) continue;
      this.dropBlock(b);
      this.blocks.delete(k);
    }
  }

  // ───────────── 충돌 ─────────────
  private near(x0: number, y0: number, x1: number, y1: number, out: Piece[]): Piece[] {
    out.length = 0;
    const cx0 = Math.floor(x0 / CELL);
    const cx1 = Math.floor(x1 / CELL);
    const cy0 = Math.floor(y0 / CELL);
    const cy1 = Math.floor(y1 / CELL);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const l = this.cells.get(cellKey(cx, cy));
        if (l) for (const p of l) if (!p.dead && !out.includes(p)) out.push(p);
      }
    return out;
  }
  private buf: Piece[] = [];

  /** 탄이 구조물 바닥 면 안에 있는지 */
  blocked(x: number, y: number): boolean {
    if (!this.enabled) return false;
    const l = this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!l) return false;
    for (const p of l) if (!p.dead && x > p.r.x && x < p.r.x + p.r.w && y > p.r.y && y < p.r.y + p.r.h) return true;
    return false;
  }

  /**
   * 원(캐릭터)을 구조물 밖으로 밀어냄. slide가 있으면 벽을 따라 그만큼 미끄러진다 (부호 = 시계·반시계).
   * 돌려주는 값: 밀린 뒤 위치와, 그림 뒤에 서 있는지(가려야 하는지)
   */
  resolve(x: number, y: number, rad: number, slide = 0): { x: number; y: number; behind: boolean; hit: boolean } {
    const res = { x, y, behind: false, hit: false };
    if (!this.enabled) return res;
    for (const p of this.near(x - rad - 4, y - rad - 4, x + rad + 4, y + rad + 90, this.buf)) {
      const r = p.r;
      const nx = Phaser.Math.Clamp(res.x, r.x, r.x + r.w);
      const ny = Phaser.Math.Clamp(res.y, r.y, r.y + r.h);
      let dx = res.x - nx;
      let dy = res.y - ny;
      const d2 = dx * dx + dy * dy;
      if (d2 < rad * rad) {
        res.hit = true;
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2);
          res.x = nx + (dx / d) * rad;
          res.y = ny + (dy / d) * rad;
          dx /= d;
          dy /= d;
        } else {
          // 중심이 바닥 면 안: 가장 가까운 변으로 꺼냄
          const l = res.x - r.x;
          const rt = r.x + r.w - res.x;
          const t = res.y - r.y;
          const b = r.y + r.h - res.y;
          const m = Math.min(l, rt, t, b);
          if (m === l) (res.x = r.x - rad), (dx = -1), (dy = 0);
          else if (m === rt) (res.x = r.x + r.w + rad), (dx = 1), (dy = 0);
          else if (m === t) (res.y = r.y - rad), (dx = 0), (dy = -1);
          else (res.y = r.y + r.h + rad), (dx = 0), (dy = 1);
        }
        // 막혔을 때 벽을 따라 미끄러져 돌아 나감. slide 부호 = 도는 방향(캐릭터마다 고정)이라
        // 컨테이너 여러 개가 붙은 줄에서도 이음매마다 방향이 바뀌어 끼는 일이 없다
        if (slide !== 0) {
          res.x += -dy * slide;
          res.y += dx * slide;
        }
      }
      // 그림 뒤 (바닥 면보다 위, 그림 안)
      if (res.y < r.y + 2 && res.x > p.img.x - 4 && res.x < p.img.x + p.img.w + 4 && res.y + 12 > p.img.y) res.behind = true;
    }
    return res;
  }

  /** 이 자리가 구조물 바닥 면과 겹치는지 (아이템 떨어뜨릴 자리 고르기) */
  freeAt(x: number, y: number, rad: number): boolean {
    if (!this.enabled) return true;
    for (const p of this.near(x - rad, y - rad, x + rad, y + rad, this.buf)) {
      const nx = Phaser.Math.Clamp(x, p.r.x, p.r.x + p.r.w);
      const ny = Phaser.Math.Clamp(y, p.r.y, p.r.y + p.r.h);
      if ((nx - x) ** 2 + (ny - y) ** 2 < rad * rad) return false;
    }
    return true;
  }

  // ───────────── 생성 ─────────────
  private dropBlock(b: Block): void {
    for (const o of b.floor) o.destroy();
    for (const p of b.pieces) {
      p.sprite?.destroy();
      if (p.light) this.scene.lights.removeLight(p.light);
      const c = cellsOf(p.r);
      for (const k of c) {
        const l = this.cells.get(k);
        if (!l) continue;
        const i = l.indexOf(p);
        if (i >= 0) l.splice(i, 1);
        if (!l.length) this.cells.delete(k);
      }
    }
  }

  private makeBlock(bx: number, by: number): void {
    const s = this.scene;
    const ox = bx * BLOCK;
    const oy = by * BLOCK;
    const floor: Phaser.GameObjects.GameObject[] = [];
    const lit = <T extends Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite>(o: T): T => o.setPipeline('Light2D') as T;
    floor.push(lit(s.add.image(ox, oy, 'road_x').setDepth(0.5)));
    floor.push(lit(s.add.tileSprite(ox + HALF, oy - HALF, INNER, STRIP, 'road_h').setOrigin(0).setDepth(0.5)));
    floor.push(lit(s.add.tileSprite(ox - HALF, oy + HALF, STRIP, INNER, 'road_v').setOrigin(0).setDepth(0.5)));
    const b: Block = { key: `${bx},${by}`, floor, pieces: [] };
    this.blocks.set(b.key, b);
    const R = rng(hash(bx, by, this.seed));
    const placed: Rect[] = [];
    /** 놓기: 바닥 면 왼쪽 위(fx, fy) 기준. gap = 다른 구조물과 띄울 거리 */
    const put = (kind: Kind, fx: number, fy: number, gap = 40, ignore: Rect[] = []): Rect | null => {
      const d = DEF[kind];
      const r = { x: fx, y: fy, w: d.fw, h: d.fh };
      if (placed.some((o) => !ignore.includes(o) && overlap(o, r, gap))) return null;
      const tex = s.textures.get(`city_${kind}`).getSourceImage() as HTMLImageElement;
      const img = { x: fx + d.fw / 2 - tex.width / 2, y: fy + d.fh - tex.height, w: tex.width, h: tex.height };
      for (const c of this.clears) {
        const nx = Phaser.Math.Clamp(c.x, img.x, img.x + img.w);
        const ny = Phaser.Math.Clamp(c.y, img.y, img.y + img.h + 8);
        if ((nx - c.x) ** 2 + (ny - c.y) ** 2 < c.r * c.r) return null;
      }
      if (this.clearRects.some((c) => overlap(img, c, 8) || overlap(r, c, 24))) return null;
      placed.push(r);
      const sprite = lit(s.add.image(fx + d.fw / 2, fy + d.fh, `city_${kind}`).setOrigin(0.5, 1).setDepth(9.5));
      let light: Phaser.GameObjects.Light | null = null;
      if (d.light) light = s.lights.addLight(fx + d.fw / 2, fy + d.fh + d.light.dy, d.light.r, d.light.color, d.light.i);
      const p: Piece = { kind, r, img, sprite, light, dead: false };
      b.pieces.push(p);
      for (const k of cellsOf(r)) {
        let l = this.cells.get(k);
        if (!l) this.cells.set(k, (l = []));
        l.push(p);
      }
      return r;
    };
    const pick = <T>(a: T[]): T => a[Math.floor(R() * a.length)];
    const between = (a: number, z: number) => a + R() * (z - a);

    // ── 도로 위 (가로 도로만: 차·방벽 그림이 가로 방향) ──
    // 차도 y 범위: oy-56 ~ oy+56. 한가운데는 비우고 갓길(연석 쪽)에만
    const roadX0 = ox + HALF + 30;
    const roadX1 = ox + BLOCK - HALF - 30;
    const rv = R();
    if (rv < 0.35) {
      const d = DEF.car;
      const top = R() < 0.5;
      put('car', between(roadX0, roadX1 - d.fw), top ? oy - LANE_HALF + 6 : oy + LANE_HALF - 6 - d.fh, 20);
    } else if (rv < 0.5) {
      // 공사 구간: 한쪽 차선에만 방벽 2~3개 (다른 차선은 늘 열려 있음)
      const d = DEF.barrier;
      const n = 2 + Math.floor(R() * 2);
      const top = R() < 0.5;
      const x0 = between(roadX0, roadX1 - n * (d.fw + 2));
      const y = top ? oy - LANE_HALF + 4 : oy + LANE_HALF - 4 - d.fh;
      const row: Rect[] = [];
      for (let i = 0; i < n; i++) {
        const r = put('barrier', x0 + i * (d.fw + 2), y, 1, row);
        if (r) row.push(r);
      }
    }
    // 갈림길 모서리 인도에 네온 표지판 (도로 쪽을 향함)
    if (R() < 0.3) {
      const cx = pick([-1, 1]);
      const cy = pick([-1, 1]);
      put('sign', ox + cx * (HALF - 14) - DEF.sign.fw / 2, oy + cy * (HALF - 14) - DEF.sign.fh / 2, 10);
    }

    // ── 구획 안쪽 ──
    const ix = ox + HALF;
    const iy = oy + HALF;
    const t = R();
    const kind = t < 0.3 ? 'yard' : t < 0.55 ? 'alley' : t < 0.8 ? 'market' : 'plaza';
    const EDGE = 18; // 안쪽 가장자리에서 띄움 (차도와 최소 46 떨어짐)
    if (kind === 'yard') {
      // 야적장: 컨테이너 2~3개 한 줄 + 끝에 나무 상자, 다른 가장자리에 배관, 가끔 고철 더미
      const d = DEF.container;
      const n = 2 + Math.floor(R() * 2);
      const top = R() < 0.5;
      const y = top ? iy + EDGE + 40 : iy + INNER - EDGE - d.fh;
      const x0 = ix + EDGE + Math.floor(R() * (INNER - 2 * EDGE - n * (d.fw + 4) - DEF.crates.fw - 6));
      const row: Rect[] = [];
      for (let i = 0; i < n; i++) {
        const r = put('container', x0 + i * (d.fw + 4), y, 4, row);
        if (r) row.push(r);
      }
      if (row.length) put('crates', x0 + n * (d.fw + 4) + 2, y + d.fh - DEF.crates.fh, 4, row);
      if (R() < 0.6) {
        const py = top ? iy + INNER - EDGE - DEF.pipes.fh : iy + EDGE + 40;
        put('pipes', ix + EDGE + R() * (INNER - 2 * EDGE - DEF.pipes.fw), py, 48);
      }
      if (R() < 0.4) put('junk', ix + between(80, INNER - 160), iy + between(160, INNER - 160), 64);
    } else if (kind === 'alley') {
      // 뒷골목: 쓰레기 수거함은 가장자리(인도 안쪽)에, 폐기물 더미는 수거함 바로 옆
      const n = 1 + Math.floor(R() * 2);
      for (let i = 0; i < n; i++) {
        const d = DEF.dumpster;
        const side = pick(['top', 'bottom', 'left', 'right'] as const);
        let fx: number;
        let fy: number;
        if (side === 'top' || side === 'bottom') {
          fx = ix + EDGE + R() * (INNER - 2 * EDGE - d.fw - DEF.junk.fw);
          fy = side === 'top' ? iy + 40 : iy + INNER - 8 - d.fh;
        } else {
          fx = side === 'left' ? ix + 8 : ix + INNER - 8 - d.fw - DEF.junk.fw - 4;
          fy = iy + 60 + R() * (INNER - 120 - d.fh);
        }
        const r = put('dumpster', fx, fy, 48);
        if (r && R() < 0.85) put('junk', fx + d.fw + 4, fy + d.fh - DEF.junk.fh, 4, [r]);
      }
      if (R() < 0.4) put('crates', ix + between(100, INNER - 160), iy + between(140, INNER - 140), 64);
    } else if (kind === 'market') {
      // 노점 거리: 라멘 노점은 아래 가장자리에서 길을 바라봄(앞은 인도), 옆에 자판기 1~2대. 폐기물·수거함은 두지 않음
      const d = DEF.stall;
      const fx = ix + EDGE + R() * (INNER - 2 * EDGE - d.fw - 2 * (DEF.vending.fw + 6));
      const fy = iy + INNER - 10 - d.fh;
      const r = put('stall', fx, fy, 48);
      if (r) {
        const row = [r];
        const v1 = put('vending', fx + d.fw + 6, fy + d.fh - DEF.vending.fh, 4, row);
        if (v1) row.push(v1);
        if (R() < 0.5) put('vending', fx + d.fw + 6 + DEF.vending.fw + 4, fy + d.fh - DEF.vending.fh, 4, row);
        // 노점 쪽 모서리 인도에 표지판
        put('sign', (R() < 0.5 ? ox + BLOCK - HALF + 14 : ox + HALF - 14) - DEF.sign.fw / 2, oy + BLOCK - HALF + 14, 10);
      }
    } else if (R() < 0.4) {
      // 빈 광장: 숨 돌릴 곳. 가끔 가장자리에 자판기 하나
      put('vending', ix + EDGE + R() * (INNER - 2 * EDGE - DEF.vending.fw), iy + EDGE + 40, 48);
    }
  }
}

function cellKey(cx: number, cy: number): number {
  return ((cx & 0xffff) << 16) | (cy & 0xffff);
}
function cellsOf(r: Rect): number[] {
  const out: number[] = [];
  for (let cy = Math.floor(r.y / CELL); cy <= Math.floor((r.y + r.h) / CELL); cy++)
    for (let cx = Math.floor(r.x / CELL); cx <= Math.floor((r.x + r.w) / CELL); cx++) out.push(cellKey(cx, cy));
  return out;
}
