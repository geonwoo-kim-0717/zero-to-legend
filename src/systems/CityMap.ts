import Phaser from "phaser";
import SHAPES from "../data/city_shapes.json";
import SURFACE from "../data/ground_surface.json";
import RULES_JSON from "../data/city_rules.json";
import FACTORY from "../data/city_rules_factory.json";
import TOWER from "../data/city_rules_tower.json";

/**
 * 1챕터 도시 시안 (사용자 결정): 바닥 그림(ground.png)을 아스팔트와 바닥 타일로 나눠 두고,
 * 그 표면에 맞는 조건으로 구조물을 놓는다. 640px 구획마다 같은 씨앗이면 언제 다시 와도 같은 모습.
 * - 아스팔트: 폐차(타일 가장자리 가까이 = 갓길), 공사 방벽 줄
 * - 바닥 타일: 컨테이너 줄과 나무 상자, 쓰레기 수거함(아스팔트 가장자리), 노점(앞이 아스팔트 = 길을 바라봄)과 자판기, 표지판(아스팔트와 맞닿은 모서리)
 * - 구조물마다 놓일 표면(발밑 모양 전체가 한 표면 위, 경계에 걸치지 않음), 함께 놓일 것, 같이 있으면 안 되는 거리,
 *   빛나는 부분은 src/data/city_rules.json에 정한다. 새 구조물도 거기에 먼저 규칙을 적는다.
 * - 이어 붙이는 구조물(컨테이너 줄·방벽 줄·수거함+폐기물·노점+자판기)은 간격과 높이를 조금씩 흔듦
 * 충돌: 구조물마다 그림 아래쪽(땅에 닿는 면) 모양을 볼록 다각형(최대 8각, src/data/city_shapes.json)으로 두고,
 * 캐릭터는 발밑 작은 원으로 부딪힌다. 탄은 발밑 높이로 내려 본 점이 다각형 안이면 막힌다.
 * 조명: 바닥·구조물은 엔진 조명(Light2D, 노멀맵). 캐릭터는 조명 없이 그대로.
 */
export const BLOCK = 640;
const MARGIN = 24;
const CELL = 64;

/** 구조물 종류 (규칙 파일의 열쇠 이름) */
type Kind = string;
type Pt = [number, number];

/** 구조물마다 놓일 표면·함께 놓일 것·같이 있으면 안 되는 것·빛나는 부분 (src/data/city_rules.json에 설명) */
interface Rule {
  surface: "floor" | "asphalt";
  edge: number;
  with?: Kind[];
  never?: Partial<Record<Kind, number>>;
  lights?: {
    part: string;
    x: number;
    y: number;
    r: number;
    color: string;
    i: number;
  }[];
}
interface Group {
  name: string;
  p: number;
  anchor: Kind;
  mates: { kind: Kind; p: number }[];
}
/** 챕터(구역 id)마다 바닥 표면과 묶음. slum은 아래 makeBlock의 1챕터 전용 배치를 쓴다 */
type Surface =
  | { type: "grid" }
  | { type: "bands"; period: number; floor: [number, number] }
  | {
      type: "lines";
      period: number;
      x: [number, number][];
      y: [number, number][];
    };
const THEMES: Record<string, { surface: Surface; groups: Group[] }> = {
  slum: { surface: { type: "grid" }, groups: [] },
  industrial: {
    surface: FACTORY.surface as unknown as Surface,
    groups: FACTORY.groups as Group[],
  },
  tower: {
    surface: TOWER.surface as unknown as Surface,
    groups: TOWER.groups as Group[],
  },
};
const RULES = {
  ...(RULES_JSON as unknown as Record<Kind, Rule>),
  ...(FACTORY.kinds as unknown as Record<Kind, Rule>),
  ...(TOWER.kinds as unknown as Record<Kind, Rule>),
};
/** 지금 챕터 (바닥 표면 판정용) */
let theme = "slum";
/** 챕터별 조명 조절 (아티팩트에서 맞춘 값): 구조물 빛 세기·반지름 배율, 빛나는 그림 진하기 */
export interface CityTune {
  light: number;
  radius: number;
  emis: number;
}
/** a와 b 사이에 둬야 하는 최소 거리 (양쪽 규칙 중 큰 값) */
const apart = (a: Kind, b: Kind) =>
  Math.max(RULES[a].never?.[b] ?? 0, RULES[b].never?.[a] ?? 0);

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
  /** 빛나는 부분 그림 (조명 없이 밝게) */
  emis: Phaser.GameObjects.Image | null;
  glows: CityLight[];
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
const overlap = (a: Rect, b: Rect, pad = 0) =>
  a.x - pad < b.x + b.w &&
  a.x + a.w + pad > b.x &&
  a.y - pad < b.y + b.h &&
  a.y + a.h + pad > b.y;
const cellKey = (cx: number, cy: number) =>
  ((cx & 0xffff) << 16) | (cy & 0xffff);

/** 바닥 그림의 표면: true = 바닥 타일, false = 아스팔트 */
const S = SURFACE as { period: number; cell: number; n: number; grid: string };
export function isFloor(x: number, y: number): boolean {
  const sf = THEMES[theme]?.surface;
  if (sf?.type === "bands") {
    const m = ((y % sf.period) + sf.period) % sf.period;
    return m >= sf.floor[0] && m < sf.floor[1];
  }
  if (sf?.type === "lines") {
    const u = ((x % sf.period) + sf.period) % sf.period;
    const v = ((y % sf.period) + sf.period) % sf.period;
    return (
      !sf.x.some(([a, b]) => u >= a && u < b) &&
      !sf.y.some(([a, b]) => v >= a && v < b)
    );
  }
  const P = S.period;
  const u = ((x % P) + P) % P;
  const v = ((y % P) + P) % P;
  return (
    S.grid.charCodeAt(Math.floor(v / S.cell) * S.n + Math.floor(u / S.cell)) ===
    102
  ); // 'f'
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

  /** 그 자리가 바닥 타일인지 (시험·디버그용) */
  isFloorAt(x: number, y: number): boolean {
    return isFloor(x, y);
  }

  /** 챕터별 조명 조절 */
  tune: CityTune = { light: 1, radius: 1, emis: 1 };

  /** zone: 구역 id (slum·industrial·tower). 바뀌면 다시 만든다 */
  setEnabled(on: boolean, startX = 0, startY = 0, zone = "slum"): void {
    if (on === this.enabled && (!on || zone === theme)) return;
    theme = zone;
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
    p.emis?.destroy();
    p.emis = null;
    for (const g of p.glows) {
      this.scene.lights.removeLight(g.light);
      this.glows.delete(g);
      this.glowLights.delete(g.light);
    }
    p.glows = [];
  }

  /** 카메라 근처 구획을 만들고 먼 구획은 지움 */
  update(
    cam: Phaser.Cameras.Scene2D.Camera,
    viewW: number,
    viewH: number,
  ): void {
    if (!this.enabled) return;
    const m = 260;
    const bx0 = Math.floor((cam.scrollX - m) / BLOCK);
    const bx1 = Math.floor((cam.scrollX + viewW + m) / BLOCK);
    const by0 = Math.floor((cam.scrollY - m) / BLOCK);
    const by1 = Math.floor((cam.scrollY + viewH + m) / BLOCK);
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++)
        if (!this.blocks.has(`${bx},${by}`)) this.makeBlock(bx, by);
    for (const [k, b] of this.blocks) {
      const [bx, by] = k.split(",").map(Number);
      // 한 칸 여유를 두고 지운다 (경계에서 만들고 지우기를 되풀이하지 않게)
      if (bx >= bx0 - 1 && bx <= bx1 + 1 && by >= by0 - 1 && by <= by1 + 1)
        continue;
      this.dropBlock(b);
      this.blocks.delete(k);
    }
  }

  /** 정해진 자리의 구조물(블랙마켓·리퍼닥 컨테이너): 그림은 부른 쪽이 관리, 여기서는 충돌·가리기만 */
  addFixed(poly: Pt[], img: Rect): unknown {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const box = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
    };
    const p: Piece = {
      kind: "container",
      poly,
      box,
      img,
      sprite: null,
      emis: null,
      glows: [],
      dead: false,
    };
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
    const l = this.cells.get(
      cellKey(Math.floor(x / CELL), Math.floor(y / CELL)),
    );
    if (!l) return false;
    for (const p of l)
      if (
        !p.dead &&
        x > p.box.x &&
        x < p.box.x + p.box.w &&
        y > p.box.y &&
        y < p.box.y + p.box.h &&
        inPoly(p.poly, x, y)
      )
        return true;
    return false;
  }

  /**
   * 발밑 원(x, y = 발 위치)을 구조물 밖으로 밀어냄. slide가 있으면 벽을 따라 그만큼 미끄러진다 (부호 = 도는 방향).
   * behind: 그림 뒤(바닥 면보다 위)에 서 있어 구조물이 캐릭터를 가려야 함
   */
  resolve(
    x: number,
    y: number,
    rad: number,
    slide = 0,
  ): { x: number; y: number; behind: boolean; hit: boolean } {
    const res = { x, y, behind: false, hit: false };
    if (!this.enabled) return res;
    for (const p of this.near(
      x - rad - 2,
      y - rad - 2,
      x + rad + 2,
      y + rad + 90,
    )) {
      const b = p.box;
      if (
        res.x > b.x - rad &&
        res.x < b.x + b.w + rad &&
        res.y > b.y - rad &&
        res.y < b.y + b.h + rad
      ) {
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
          if (inside) ((nx = -nx), (ny = -ny));
          res.x = cx + nx * rad;
          res.y = cy + ny * rad;
          if (slide !== 0) {
            res.x += -ny * slide;
            res.y += nx * slide;
          }
        }
      }
      if (
        res.y < b.y + 3 &&
        res.y > p.img.y &&
        res.x > p.img.x - 2 &&
        res.x < p.img.x + p.img.w + 2
      )
        res.behind = true;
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
    for (
      let cy = Math.floor(r.y / CELL);
      cy <= Math.floor((r.y + r.h) / CELL);
      cy++
    )
      for (
        let cx = Math.floor(r.x / CELL);
        cx <= Math.floor((r.x + r.w) / CELL);
        cx++
      )
        out.push(cellKey(cx, cy));
    return out;
  }

  /** 다각형(월드 좌표)의 바닥 타일 비율 (가게 자리 고르기) */
  floorRatioOf(poly: Pt[]): number {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    return this.floorRatio(poly, {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
    });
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
  /** 다각형과 그 둘레 edge px 안이 모두 바닥 타일(floor=true) 또는 모두 아스팔트인지 */
  private onSurface(
    poly: Pt[],
    box: Rect,
    floor: boolean,
    edge: number,
  ): boolean {
    const n = poly.length;
    const near = (x: number, y: number) => {
      if (inPoly(poly, x, y)) return true;
      for (let i = 0; i < n; i++) {
        const [ax, ay] = poly[i];
        const [bx, by] = poly[(i + 1) % n];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Phaser.Math.Clamp(
          ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1),
          0,
          1,
        );
        if ((ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2 <= edge * edge)
          return true;
      }
      return false;
    };
    for (let y = box.y - edge; y <= box.y + box.h + edge; y += 2)
      for (let x = box.x - edge; x <= box.x + box.w + edge; x += 2)
        if (near(x, y) && isFloor(x, y) !== floor) return false;
    return true;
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
    /** 이미 만든 옆 구획의 구조물 (같이 있으면 안 되는 거리는 구획 경계를 넘어서도 지킴) */
    const neighbors: Piece[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if (dx || dy)
          neighbors.push(
            ...(this.blocks.get(`${bx + dx},${by + dy}`)?.pieces ?? []),
          );

    /** 그림 바닥 가운데(ax, ay)에 kind를 놓을 수 있는지 보고 다각형·사각형을 돌려줌 */
    const shapeAt = (kind: Kind, ax: number, ay: number) => {
      const poly = (SHAPES as unknown as Record<string, Pt[]>)[kind].map(
        ([x, y]) => [ax + x, ay + y] as Pt,
      );
      const xs = poly.map((p) => p[0]);
      const ys = poly.map((p) => p[1]);
      const box = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      };
      const tex = s.textures
        .get(`city_${kind}`)
        .getSourceImage() as HTMLImageElement;
      const img = {
        x: ax - tex.width / 2,
        y: ay - tex.height,
        w: tex.width,
        h: tex.height,
      };
      return { poly, box, img };
    };
    /** 놓기. gap = 다른 구조물과 띄울 거리, mates = 붙여도 되는 짝 (이어 붙이기), dry = 놓지 않고 자리만 확인 */
    const put = (
      kind: Kind,
      ax: number,
      ay: number,
      gap = 40,
      mates: Rect[] = [],
      dry = false,
    ): Rect | null => {
      const rule = RULES[kind];
      const { poly, box, img } = shapeAt(kind, ax, ay);
      if (
        box.x < ox + MARGIN ||
        box.x + box.w > ox + BLOCK - MARGIN ||
        box.y < oy + MARGIN ||
        box.y + box.h > oy + BLOCK - MARGIN
      )
        return null;
      if (
        placed.some((o) => overlap(o.box, box, mates.includes(o.box) ? 1 : gap))
      )
        return null;
      // 같이 있으면 안 되는 것과의 거리
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      if (
        placed.some(
          (o) =>
            Math.hypot(o.box.x + o.box.w / 2 - cx, o.box.y + o.box.h / 2 - cy) <
            apart(kind, o.kind),
        )
      )
        return null;
      if (
        neighbors.some(
          (o) =>
            !o.dead &&
            Math.hypot(o.box.x + o.box.w / 2 - cx, o.box.y + o.box.h / 2 - cy) <
              apart(kind, o.kind),
        )
      )
        return null;
      // 발밑 모양 전체(경계에서 edge만큼 더)가 정한 표면 위여야 함. 조금이라도 걸치면 안 됨
      if (!this.onSurface(poly, box, rule.surface === "floor", rule.edge))
        return null;
      for (const c of this.clears)
        if (this.circleHitsImg(img, c.x, c.y, c.r)) return null;
      if (
        this.clearRects.some((c) => overlap(img, c, 8) || overlap(box, c, 24))
      )
        return null;
      if (dry) return box;
      placed.push({ box, kind });
      const sprite = s.add
        .image(ax, ay, `city_${kind}`)
        .setOrigin(0.5, 1)
        .setDepth(9.5)
        .setPipeline("Light2D");
      // 빛나는 부분: 그 모양대로 오린 그림을 조명 없이 위에 덮고, 큰 부분 자리에 바닥 빛
      const emis = s.textures.exists(`city_${kind}_e`)
        ? s.add
            .image(ax, ay, `city_${kind}_e`)
            .setOrigin(0.5, 1)
            .setDepth(9.51)
            .setAlpha(this.tune.emis)
        : null;
      const glows: CityLight[] = [];
      for (const l of rule.lights ?? []) {
        const i = l.i * this.tune.light;
        const g = {
          light: s.lights.addLight(
            img.x + l.x,
            img.y + l.y,
            l.r * this.tune.radius,
            Phaser.Display.Color.HexStringToColor(l.color).color,
            i,
          ),
          i,
        };
        glows.push(g);
        this.glows.add(g);
        this.glowLights.add(g.light);
      }
      const p: Piece = {
        kind,
        poly,
        box,
        img,
        sprite,
        emis,
        glows,
        dead: false,
      };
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
      for (let i = 0; i < n; i++)
        if (f(rand(ox + 60, ox + BLOCK - 60), rand(oy + 80, oy + BLOCK - 30)))
          return true;
      return false;
    };

    // 2·3챕터: 규칙 파일의 묶음대로 (중심 구조물 먼저, 짝은 좌우 → 위아래 순으로 붙임)
    const th = THEMES[theme];
    if (theme !== "slum" && th) {
      const widthOf = (k: Kind) =>
        (s.textures.get(`city_${k}`).getSourceImage() as HTMLImageElement)
          .width;
      for (const g of th.groups) {
        if (R() >= g.p) continue;
        // 짝을 함께 놓을지는 자리를 찾기 전에 정함 (짝 없는 쪽이 자리 찾기 쉬워 많아지지 않게)
        const mates = g.mates.filter((m) => R() < m.p).map((m) => m.kind);
        tryN(60, (ax, ay) => {
          const a = put(g.anchor, ax, ay, 48, [], true);
          if (!a) return false;
          const first = put(g.anchor, ax, ay, 48)!;
          const row: Rect[] = [first];
          let left = ax - widthOf(g.anchor) / 2;
          let right = ax + widthOf(g.anchor) / 2;
          for (const k of mates) {
            const w = widthOf(k);
            const spots: Pt[] = [
              [right + w / 2 + rand(2, 10), ay + rand(-3, 3)],
              [left - w / 2 - rand(2, 10), ay + rand(-3, 3)],
              [ax + rand(-6, 6), ay + 40 + rand(2, 8)],
              [ax + rand(-6, 6), ay - 36 - rand(2, 8)],
            ];
            for (let i = 0; i < spots.length; i++) {
              const r = put(k, spots[i][0], spots[i][1], 48, row);
              if (!r) continue;
              row.push(r);
              if (i === 0) right = spots[i][0] + w / 2;
              if (i === 1) left = spots[i][0] - w / 2;
              break;
            }
          }
          return true;
        });
      }
      return;
    }

    // 노점 거리: 노점은 타일 위, 바로 앞(아래)이 아스팔트 = 길을 바라봄. 옆에 자판기 1~2대, 가까운 아스팔트 모서리에 표지판
    if (R() < 0.35)
      tryN(80, (ax, ay) => {
        if (this.asphaltIn(ax - 24, ay + 8, ax + 24, ay + 34) < 0.7)
          return false;
        const st = put("stall", ax, ay, 48);
        if (!st) return false;
        const mates = [st];
        let vx = ax + 40 + 18 + rand(3, 9);
        for (let i = 0; i < (R() < 0.5 ? 2 : 1); i++) {
          const v = put("vending", vx, ay + rand(-2, 2), 40, mates);
          if (!v) break;
          mates.push(v);
          vx += 46 + rand(2, 7);
        }
        put("sign", ax - 48 - rand(0, 10), ay + rand(4, 12), 12, mates);
        return true;
      });
    // 야적장: 타일 위 컨테이너 1~3개 줄 (간격·높이 조금씩 다름) + 끝에 나무 상자
    if (R() < 0.55)
      tryN(80, (ax, ay) => {
        if (this.asphaltIn(ax - 50, ay - 44, ax + 50, ay + 10) > 0.3)
          return false; // 길가에 바짝 붙이지 않음
        const first = put("container", ax, ay, 56);
        if (!first) return false;
        const mates = [first];
        let x = ax;
        const n = 1 + Math.floor(R() * 3);
        for (let i = 1; i < n; i++) {
          x += 80 + rand(2, 10);
          const r = put("container", x, ay + rand(-3, 3), 56, mates);
          if (!r) break;
          mates.push(r);
        }
        // 나무 상자: 줄 끝 오른쪽, 안 되면 왼쪽
        if (!put("crates", x + 72 + rand(2, 8), ay + rand(-2, 4), 56, mates))
          put("crates", ax - 72 - rand(2, 8), ay + rand(-2, 4), 56, mates);
        return true;
      });
    // 뒷골목: 쓰레기 수거함은 타일 가장자리(바로 옆이 아스팔트), 폐기물 더미는 수거함 바로 옆. 노점 근처는 피함
    const dumps = R() < 0.6 ? 1 + Math.floor(R() * 2) : 0;
    for (let d = 0; d < dumps; d++) {
      const withJunk = R() < 0.95; // 자리를 찾기 전에 정함 (폐기물 없는 쪽이 자리 찾기 쉬워 혼자 선 수거함이 많아지지 않게)
      tryN(80, (ax, ay) => {
        if (this.asphaltIn(ax - 44, ay - 30, ax + 44, ay + 14) < 0.15)
          return false;
        const d = put("dumpster", ax, ay, 48, [], true);
        if (!d) return false;
        // 폐기물(95%): 수거함 좌우, 안 되면 앞뒤. 폐기물 자리가 타일 위에 없으면 이 자리는 버리고 다른 데를 찾음
        let junk: Pt | null = null;
        if (withJunk) {
          const side = R() < 0.5 ? 1 : -1;
          const spots: Pt[] = [
            [side * (30 + 38 + rand(2, 8)), rand(-2, 3)],
            [-side * (30 + 38 + rand(2, 8)), rand(-2, 3)],
            [rand(-8, 8), 34 + rand(2, 6)],
            [rand(-8, 8), -30 - rand(2, 6)],
          ];
          junk =
            spots.find(([dx, dy]) => {
              const j = put("junk", ax + dx, ay + dy, 48, [], true);
              return !!j && !overlap(j, d, 1);
            }) ?? null;
          if (!junk) return false;
        }
        const r = put("dumpster", ax, ay, 48)!;
        if (junk) put("junk", ax + junk[0], ay + junk[1], 48, [r]);
        return true;
      });
    }
    // 폐차: 아스팔트 위, 가까이에 타일(갓길)이 있는 곳. 길 한가운데 금지
    const cars = Math.floor(R() * 2.4);
    for (let c = 0; c < cars; c++)
      tryN(30, (ax, ay) => {
        const curb =
          this.asphaltIn(ax - 44, ay - 60, ax + 44, ay - 34) < 0.6 ||
          this.asphaltIn(ax - 44, ay + 4, ax + 44, ay + 30) < 0.6;
        return curb && !!put("car", ax, ay, 56);
      });
    // 공사 방벽: 아스팔트 위 2~3개 한 줄 (간격·높이 조금씩 다름)
    if (R() < 0.3)
      tryN(30, (ax, ay) => {
        const first = put("barrier", ax, ay, 56);
        if (!first) return false;
        const mates = [first];
        let x = ax;
        const n = 2 + Math.floor(R() * 2);
        for (let i = 1; i < n; i++) {
          x += 70 + rand(1, 8);
          const r = put("barrier", x, ay + rand(-2, 2), 56, mates);
          if (!r) break;
          mates.push(r);
        }
        return true;
      });
    // 표지판: 타일이 아스팔트와 맞닿은 모서리
    if (R() < 0.35)
      tryN(30, (ax, ay) => {
        if (!isFloor(ax, ay - 4)) return false;
        const edge = [
          !isFloor(ax + 22, ay - 4),
          !isFloor(ax - 22, ay - 4),
          !isFloor(ax, ay + 18),
          !isFloor(ax, ay - 26),
        ].filter(Boolean).length;
        return edge >= 2 && !!put("sign", ax, ay, 48);
      });
    // 홀로 선 자판기: 타일 위, 아스팔트 가장자리
    if (R() < 0.2)
      tryN(
        20,
        (ax, ay) =>
          this.asphaltIn(ax - 20, ay + 4, ax + 20, ay + 24) > 0.5 &&
          !!put("vending", ax, ay, 48),
      );
  }
}
