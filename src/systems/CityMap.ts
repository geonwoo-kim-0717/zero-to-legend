import Phaser from 'phaser';
import SHAPES from '../data/city_shapes.json';
import SURFACE from '../data/ground_surface.json';

/**
 * 1챕터 도시 시안 (사용자 결정): 바닥 그림(ground.png)을 아스팔트와 바닥 타일로 나눠 두고,
 * 그 표면에 맞는 조건으로 구조물을 놓는다. 640px 구획마다 같은 씨앗이면 언제 다시 와도 같은 모습.
 * - 아스팔트: 폐차(타일 가장자리 가까이 = 갓길), 공사 방벽 줄
 * - 바닥 타일: 컨테이너 줄과 나무 상자, 쓰레기 수거함(아스팔트 가장자리), 노점(앞이 아스팔트 = 길을 바라봄)과 자판기, 표지판(아스팔트와 맞닿은 모서리)
 * - 폐기물 더미는 수거함 바로 옆. 노점 근처에는 수거함·폐기물을 두지 않음
 * - 이어 붙이는 구조물(컨테이너 줄·방벽 줄·수거함+폐기물·노점+자판기)은 간격과 높이를 조금씩 흔듦
 * 충돌: 구조물마다 그림 아래쪽(땅에 닿는 면) 모양을 볼록 다각형(최대 8각, src/data/city_shapes.json)으로 두고,
 * 캐릭터는 발밑 작은 원으로 부딪힌다. 탄은 발밑 높이로 내려 본 점이 다각형 안이면 막힌다.
 * 조명: 바닥·구조물은 엔진 조명(Light2D, 노멀맵). 캐릭터는 조명 없이 그대로.
 */
export const BLOCK = 640;
const MARGIN = 24;
const CELL = 64;

type Kind = 'container' | 'crates' | 'dumpster' | 'car' | 'stall' | 'barrier' | 'vending' | 'junk' | 'sign';
type Pt = [number, number];

/** 스스로 빛나는 구조물: 빛 색·반지름·세기, 그림 바닥에서 빛까지 높이 */
const GLOW: Partial<Record<Kind, { color: number; r: number; i: number; dy: number }>> = {
  stall: { color: 0xff5a8a, r: 130, i: 1.3, dy: -40 },
  vending: { color: 0x4aa8ff, r: 80, i: 0.9, dy: -30 },
  sign: { color: 0x3ac8ff, r: 110, i: 1.2, dy: -60 },
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CityLight {
  light: Phaser.GameObjects.Light;
  /** 원래 세기 */
  i: number;
}

interface Piece {
  kind: Kind;
  /** 땅에 닿는 면 (볼록 다각형, 월드 좌표) */
  poly: Pt[];
  /** poly를 감싸는 사각형 */
  box: Rect;
  /** 그림 영역 (뒤에 선 캐릭터 가리기) */
  img: Rect;
  sprite: Phaser.GameObjects.Image | null;
  glow: CityLight | null;
  dead: boolean;
}

interface Block {
  pieces: Piece[];
}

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
const cellKey = (cx: number, cy: number) => ((cx & 0xffff) << 16) | (cy & 0xffff);

/** 바닥 그림의 표면: true = 바닥 타일, false = 아스팔트 */
const S = SURFACE as { period: number; cell: number; n: number; grid: string };
export function isFloor(x: number, y: number): boolean {
  const P = S.period;
  const u = ((x % P) + P) % P;
  const v = ((y % P) + P) % P;
  return S.grid.charCodeAt(Math.floor(v / S.cell) * S.n + Math.floor(u / S.cell)) === 102; // 'f'
}

/** 볼록 다각형 안인지 (꼭짓점 순서와 무관) */
function inPoly(poly: Pt[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c === 0) continue;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}
/** 다각형 테두리에서 가장 가까운 점 */
function closestOnPoly(poly: Pt[], x: number, y: number): Pt {
  let best: Pt = poly[0];
  let bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey || 1;
    const t = Phaser.Math.Clamp(((x - ax) * ex + (y - ay) * ey) / l2, 0, 1);
    const px = ax + ex * t;
    const py = ay + ey * t;
    const d = (px - x) ** 2 + (py - y) ** 2;
    if (d < bd) {
      bd = d;
      best = [px, py];
    }
  }
  return best;
}

export class CityMap {
  enabled = false;
  private seed = 1;
  private blocks = new Map<string, Block>();
  private cells = new Map<number, Piece[]>();
  /** 비워 둘 곳 (시작 지점·상점·보스 경계): 겹치는 구조물은 치우고 다시 만들지 않는다 */
  private clears: { x: number; y: number; r: number }[] = [];
  private clearRects: Rect[] = [];
  /** 스스로 빛나는 구조물의 빛 (조명 우선순위 계산용) */
  readonly glows = new Set<CityLight>();
  /** 위 빛들 (빛 고르기에서 간판인지 빨리 보기) */
  readonly glowLights = new Set<Phaser.GameObjects.Light>();

  constructor(private readonly scene: Phaser.Scene) {}

  setEnabled(on: boolean, startX = 0, startY = 0): void {
    if (on === this.enabled) return;
    this.enabled = on;
    for (const b of this.blocks.values()) this.dropBlock(b);
    this.blocks.clear();
    this.cells.clear();
    if (on) {
      this.seed = (Math.random() * 1e9) | 0;
      this.clears = [{ x: startX, y: startY, r: 150 }];
      this.clearRects = [];
    }
  }

  clearCircle(x: number, y: number, r: number): void {
    if (!this.enabled) return;
    this.clears.push({ x, y, r });
    this.killWhere((p) => this.circleHitsImg(p.img, x, y, r));
  }

  clearRect(r: Rect): void {
    if (!this.enabled) return;
    this.clearRects.push({ ...r });
    this.killWhere((p) => overlap(p.img, r, 8) || overlap(p.box, r, 24));
  }

  private circleHitsImg(img: Rect, x: number, y: number, r: number): boolean {
    const nx = Phaser.Math.Clamp(x, img.x, img.x + img.w);
    const ny = Phaser.Math.Clamp(y, img.y, img.y + img.h + 8);
    return (nx - x) ** 2 + (ny - y) ** 2 < r * r;
  }

  private killWhere(f: (p: Piece) => boolean): void {
    for (const b of this.blocks.values())
      for (const p of b.pieces) {
        if (p.dead || !f(p)) continue;
        p.dead = true;
        this.freePiece(p);
      }
  }

  private freePiece(p: Piece): void {
    p.sprite?.destroy();
    p.sprite = null;
    if (p.glow) {
      this.scene.lights.removeLight(p.glow.light);
      this.glows.delete(p.glow);
      this.glowLights.delete(p.glow.light);
    }
    p.glow = null;
  }

  /** 카메라 근처 구획을 만들고 먼 구획은 지움 */
  update(cam: Phaser.Cameras.Scene2D.Camera, viewW: number, viewH: number): void {
    if (!this.enabled) return;
    const m = 260;
    const bx0 = Math.floor((cam.scrollX - m) / BLOCK);
    const bx1 = Math.floor((cam.scrollX + viewW + m) / BLOCK);
    const by0 = Math.floor((cam.scrollY - m) / BLOCK);
    const by1 = Math.floor((cam.scrollY + viewH + m) / BLOCK);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) if (!this.blocks.has(`${bx},${by}`)) this.makeBlock(bx, by);
    for (const [k, b] of this.blocks) {
      const [bx, by] = k.split(',').map(Number);
      // 한 칸 여유를 두고 지운다 (경계에서 만들고 지우기를 되풀이하지 않게)
      if (bx >= bx0 - 1 && bx <= bx1 + 1 && by >= by0 - 1 && by <= by1 + 1) continue;
      this.dropBlock(b);
      this.blocks.delete(k);
    }
  }

  /** 정해진 자리의 구조물(블랙마켓·리퍼닥 컨테이너): 그림은 부른 쪽이 관리, 여기서는 충돌·가리기만 */
  addFixed(poly: Pt[], img: Rect): unknown {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    const p: Piece = { kind: 'container', poly, box, img, sprite: null, glow: null, dead: false };
    for (const k of this.cellsOf(box)) {
      let l = this.cells.get(k);
      if (!l) this.cells.set(k, (l = []));
      l.push(p);
    }
    return p;
  }

  removeFixed(h: unknown): void {
    const p = h as Piece;
    p.dead = true;
    for (const k of this.cellsOf(p.box)) {
      const l = this.cells.get(k);
      if (!l) continue;
      const i = l.indexOf(p);
      if (i >= 0) l.splice(i, 1);
      if (!l.length) this.cells.delete(k);
    }
  }

  // ───────────── 충돌 ─────────────
  private buf: Piece[] = [];
  private near(x0: number, y0: number, x1: number, y1: number): Piece[] {
    const out = this.buf;
    out.length = 0;
    for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++)
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
        const l = this.cells.get(cellKey(cx, cy));
        if (l) for (const p of l) if (!p.dead && !out.includes(p)) out.push(p);
      }
    return out;
  }

  /** 이 점(발밑 높이)이 구조물 바닥 면 안인지 (탄 막기) */
  blocked(x: number, y: number): boolean {
    if (!this.enabled) return false;
    const l = this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!l) return false;
    for (const p of l) if (!p.dead && x > p.box.x && x < p.box.x + p.box.w && y > p.box.y && y < p.box.y + p.box.h && inPoly(p.poly, x, y)) return true;
    return false;
  }

  /**
   * 발밑 원(x, y = 발 위치)을 구조물 밖으로 밀어냄. slide가 있으면 벽을 따라 그만큼 미끄러진다 (부호 = 도는 방향).
   * behind: 그림 뒤(바닥 면보다 위)에 서 있어 구조물이 캐릭터를 가려야 함
   */
  resolve(x: number, y: number, rad: number, slide = 0): { x: number; y: number; behind: boolean; hit: boolean } {
    const res = { x, y, behind: false, hit: false };
    if (!this.enabled) return res;
    for (const p of this.near(x - rad - 2, y - rad - 2, x + rad + 2, y + rad + 90)) {
      const b = p.box;
      if (res.x > b.x - rad && res.x < b.x + b.w + rad && res.y > b.y - rad && res.y < b.y + b.h + rad) {
        const inside = inPoly(p.poly, res.x, res.y);
        const [cx, cy] = closestOnPoly(p.poly, res.x, res.y);
        let nx = res.x - cx;
        let ny = res.y - cy;
        const d = Math.hypot(nx, ny);
        if (inside || d < rad) {
          res.hit = true;
          if (d > 0.0001) {
            nx /= d;
            ny /= d;
          } else {
            // 테두리 위: 다각형 가운데에서 바깥쪽으로
            const mx = b.x + b.w / 2;
            const my = b.y + b.h / 2;
            const l = Math.hypot(res.x - mx, res.y - my) || 1;
            nx = (res.x - mx) / l;
            ny = (res.y - my) / l;
          }
          if (inside) (nx = -nx), (ny = -ny);
          res.x = cx + nx * rad;
          res.y = cy + ny * rad;
          if (slide !== 0) {
            res.x += -ny * slide;
            res.y += nx * slide;
          }
        }
      }
      if (res.y < b.y + 3 && res.y > p.img.y && res.x > p.img.x - 2 && res.x < p.img.x + p.img.w + 2) res.behind = true;
    }
    return res;
  }

  // ───────────── 생성 ─────────────
  private dropBlock(b: Block): void {
    for (const p of b.pieces) {
      this.freePiece(p);
      for (const k of this.cellsOf(p.box)) {
        const l = this.cells.get(k);
        if (!l) continue;
        const i = l.indexOf(p);
        if (i >= 0) l.splice(i, 1);
        if (!l.length) this.cells.delete(k);
      }
    }
  }

  private cellsOf(r: Rect): number[] {
    const out: number[] = [];
    for (let cy = Math.floor(r.y / CELL); cy <= Math.floor((r.y + r.h) / CELL); cy++) for (let cx = Math.floor(r.x / CELL); cx <= Math.floor((r.x + r.w) / CELL); cx++) out.push(cellKey(cx, cy));
    return out;
  }

  /** 다각형(월드 좌표)의 바닥 타일 비율 (가게 자리 고르기) */
  floorRatioOf(poly: Pt[]): number {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    return this.floorRatio(poly, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
  }

  /** 다각형 안쪽 점들 중 바닥 타일 비율 */
  private floorRatio(poly: Pt[], box: Rect): number {
    let n = 0;
    let f = 0;
    for (let y = box.y + 3; y < box.y + box.h; y += 6)
      for (let x = box.x + 3; x < box.x + box.w; x += 6) {
        if (!inPoly(poly, x, y)) continue;
        n++;
        if (isFloor(x, y)) f++;
      }
    return n ? f / n : isFloor(box.x + box.w / 2, box.y + box.h / 2) ? 1 : 0;
  }
  /** 사각형 띠 안 아스팔트 비율 */
  private asphaltIn(x0: number, y0: number, x1: number, y1: number): number {
    let n = 0;
    let a = 0;
    for (let y = y0; y <= y1; y += 6)
      for (let x = x0; x <= x1; x += 6) {
        n++;
        if (!isFloor(x, y)) a++;
      }
    return n ? a / n : 0;
  }

  private makeBlock(bx: number, by: number): void {
    const s = this.scene;
    const ox = bx * BLOCK;
    const oy = by * BLOCK;
    const b: Block = { pieces: [] };
    this.blocks.set(`${bx},${by}`, b);
    const R = rng(hash(bx, by, this.seed));
    const rand = (a: number, z: number) => a + R() * (z - a);
    const placed: { box: Rect; kind: Kind }[] = [];

    /** 그림 바닥 가운데(ax, ay)에 kind를 놓을 수 있는지 보고 다각형·사각형을 돌려줌 */
    const shapeAt = (kind: Kind, ax: number, ay: number) => {
      const poly = (SHAPES as unknown as Record<string, Pt[]>)[kind].map(([x, y]) => [ax + x, ay + y] as Pt);
      const xs = poly.map((p) => p[0]);
      const ys = poly.map((p) => p[1]);
      const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      const tex = s.textures.get(`city_${kind}`).getSourceImage() as HTMLImageElement;
      const img = { x: ax - tex.width / 2, y: ay - tex.height, w: tex.width, h: tex.height };
      return { poly, box, img };
    };
    /** 놓기. gap = 다른 구조물과 띄울 거리, mates = 붙여도 되는 짝 (이어 붙이기) */
    const put = (kind: Kind, ax: number, ay: number, need: 'floor' | 'asphalt' | 'any', gap = 40, mates: Rect[] = []): Rect | null => {
      const { poly, box, img } = shapeAt(kind, ax, ay);
      if (box.x < ox + MARGIN || box.x + box.w > ox + BLOCK - MARGIN || box.y < oy + MARGIN || box.y + box.h > oy + BLOCK - MARGIN) return null;
      if (placed.some((o) => overlap(o.box, box, mates.includes(o.box) ? 1 : gap))) return null;
      if (need !== 'any') {
        const fr = this.floorRatio(poly, box);
        if (need === 'floor' ? fr < 0.75 : fr > 0.1) return null;
      }
      for (const c of this.clears) if (this.circleHitsImg(img, c.x, c.y, c.r)) return null;
      if (this.clearRects.some((c) => overlap(img, c, 8) || overlap(box, c, 24))) return null;
      placed.push({ box, kind });
      const sprite = s.add.image(ax, ay, `city_${kind}`).setOrigin(0.5, 1).setDepth(9.5).setPipeline('Light2D');
      let glow: CityLight | null = null;
      const g = GLOW[kind];
      if (g) {
        glow = { light: s.lights.addLight(ax, ay + g.dy, g.r, g.color, g.i), i: g.i };
        this.glows.add(glow);
        this.glowLights.add(glow.light);
      }
      const p: Piece = { kind, poly, box, img, sprite, glow, dead: false };
      b.pieces.push(p);
      for (const k of this.cellsOf(box)) {
        let l = this.cells.get(k);
        if (!l) this.cells.set(k, (l = []));
        l.push(p);
      }
      return box;
    };
    /** 조건에 맞는 자리를 여러 번 찾아봄 */
    const tryN = (n: number, f: (ax: number, ay: number) => boolean) => {
      for (let i = 0; i < n; i++) if (f(rand(ox + 60, ox + BLOCK - 60), rand(oy + 80, oy + BLOCK - 30))) return true;
      return false;
    };
    const nearKinds = (x: number, y: number, r: number, kinds: Kind[]) => placed.some((o) => kinds.includes(o.kind) && Math.hypot(o.box.x + o.box.w / 2 - x, o.box.y + o.box.h / 2 - y) < r);

    // 노점 거리: 노점은 타일 위, 바로 앞(아래)이 아스팔트 = 길을 바라봄. 옆에 자판기 1~2대, 가까운 아스팔트 모서리에 표지판
    if (R() < 0.35)
      tryN(30, (ax, ay) => {
        if (this.asphaltIn(ax - 24, ay + 8, ax + 24, ay + 34) < 0.7) return false;
        const st = put('stall', ax, ay, 'floor', 48);
        if (!st) return false;
        const mates = [st];
        let vx = ax + 40 + 18 + rand(3, 9);
        for (let i = 0; i < (R() < 0.5 ? 2 : 1); i++) {
          const v = put('vending', vx, ay + rand(-2, 2), 'floor', 40, mates);
          if (!v) break;
          mates.push(v);
          vx += 46 + rand(2, 7);
        }
        put('sign', ax - 48 - rand(0, 10), ay + rand(4, 12), 'any', 12, mates);
        return true;
      });
    // 야적장: 타일 위 컨테이너 1~3개 줄 (간격·높이 조금씩 다름) + 끝에 나무 상자
    if (R() < 0.55)
      tryN(30, (ax, ay) => {
        if (this.asphaltIn(ax - 50, ay - 44, ax + 50, ay + 10) > 0.3) return false; // 길가에 바짝 붙이지 않음
        const first = put('container', ax, ay, 'floor', 56);
        if (!first) return false;
        const mates = [first];
        let x = ax;
        const n = 1 + Math.floor(R() * 3);
        for (let i = 1; i < n; i++) {
          x += 80 + rand(2, 10);
          const r = put('container', x, ay + rand(-3, 3), 'floor', 56, mates);
          if (!r) break;
          mates.push(r);
        }
        // 나무 상자: 줄 끝 오른쪽, 안 되면 왼쪽
        if (!put('crates', x + 72 + rand(2, 8), ay + rand(-2, 4), 'floor', 56, mates)) put('crates', ax - 72 - rand(2, 8), ay + rand(-2, 4), 'floor', 56, mates);
        return true;
      });
    // 뒷골목: 쓰레기 수거함은 타일 가장자리(바로 옆이 아스팔트), 폐기물 더미는 수거함 바로 옆. 노점 근처는 피함
    const dumps = R() < 0.6 ? 1 + Math.floor(R() * 2) : 0;
    for (let d = 0; d < dumps; d++)
      tryN(30, (ax, ay) => {
        if (nearKinds(ax, ay, 160, ['stall', 'vending'])) return false;
        if (this.asphaltIn(ax - 44, ay - 30, ax + 44, ay + 14) < 0.15) return false;
        const r = put('dumpster', ax, ay, 'floor', 48);
        if (!r) return false;
        if (R() < 0.85) {
          const side = R() < 0.5 ? 1 : -1;
          put('junk', ax + side * (30 + 38 + rand(2, 8)), ay + rand(-2, 3), 'any', 48, [r]);
        }
        return true;
      });
    // 폐차: 아스팔트 위, 가까이에 타일(갓길)이 있는 곳. 길 한가운데 금지
    const cars = Math.floor(R() * 2.4);
    for (let c = 0; c < cars; c++)
      tryN(30, (ax, ay) => {
        const curb = this.asphaltIn(ax - 44, ay - 60, ax + 44, ay - 34) < 0.6 || this.asphaltIn(ax - 44, ay + 4, ax + 44, ay + 30) < 0.6;
        return curb && !!put('car', ax, ay, 'asphalt', 56);
      });
    // 공사 방벽: 아스팔트 위 2~3개 한 줄 (간격·높이 조금씩 다름)
    if (R() < 0.3)
      tryN(30, (ax, ay) => {
        const first = put('barrier', ax, ay, 'asphalt', 56);
        if (!first) return false;
        const mates = [first];
        let x = ax;
        const n = 2 + Math.floor(R() * 2);
        for (let i = 1; i < n; i++) {
          x += 70 + rand(1, 8);
          const r = put('barrier', x, ay + rand(-2, 2), 'asphalt', 56, mates);
          if (!r) break;
          mates.push(r);
        }
        return true;
      });
    // 표지판: 타일이 아스팔트와 맞닿은 모서리
    if (R() < 0.35)
      tryN(30, (ax, ay) => {
        if (!isFloor(ax, ay - 4)) return false;
        const edge = [!isFloor(ax + 22, ay - 4), !isFloor(ax - 22, ay - 4), !isFloor(ax, ay + 18), !isFloor(ax, ay - 26)].filter(Boolean).length;
        return edge >= 2 && !!put('sign', ax, ay, 'any', 48);
      });
    // 홀로 선 자판기: 타일 위, 아스팔트 가장자리
    if (R() < 0.2) tryN(20, (ax, ay) => this.asphaltIn(ax - 20, ay + 4, ax + 20, ay + 24) > 0.5 && !!put('vending', ax, ay, 'floor', 48));
  }
}
