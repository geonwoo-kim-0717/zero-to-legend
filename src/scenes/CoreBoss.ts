import Phaser from 'phaser';
import rigJson from '../data/core_rig.json';
import { Settings } from '../systems/Settings';
import { Sound, type BossSfx, type SfxKey } from '../systems/Sound';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { CoreLegs, type LegDef, type LegRig } from './CoreLegs';

/**
 * 아르코난 코어(3챕터 최종 보스). 3D 뼈대로 뽑은 상체 16방향(저격 조준은 30방향 × 숙임 4단계) 그림과
 * IK로 잇는 다리 조각(CoreLegs), 스킬 6종.
 * GameScene은 언제 어떤 스킬을 쓸지(점수 AI)와 공통 규칙(빈틈·콤보·무적)을 맡고, 이 파일은 스킬 진행과 그리기를 맡는다.
 * 수치는 모두 game.json bosses[boss3].core
 */
export type CoreSkill = 'grav' | 'emp' | 'scan' | 'cut' | 'needle' | 'hunt';

export interface CoreDef {
  turn: number;
  footOff: number;
  ground: number;
  turnAcc: number;
  legs: LegDef;
  grav: { cast: number; radius: number; warn: number; warnNext: number; gap: number; pull: number[]; damage: number; end: number; chain: number[][]; big: number };
  emp: { cast: number; inner: number; outer: number; speed: number; width: number; damage: number; lockDash: number; lockWeapon: number; end: number; p2: { waves: number; gap: number; outer: number } };
  scan: { cast: number; warn: number; lock: number; gap: number; width: number; damage: number; end: number; lines: number; p2: { lines: number; gap: number } };
  cut: { wind: number; swing: number; end: number; radius: number; inner: number; arc: number; lunge: number; damage: number; knock: number };
  needle: { track: number; trackNext: number; lock: number; turn: number; gunTurn: number; length: number; width: number; damage: number; end: number; shots: number; p2: { shots: number } };
  hunt: { cast: number; speed: number; orbit: number; warn: number; every: number; zaps: number; reach: number; damage: number; slow: number; slowTime: number; p2: { every: number } };
}

/** GameScene이 넘겨주는 도구 */
export interface CoreHost {
  scene: Phaser.Scene;
  player: () => Player;
  /** 노릴 자리 (투명 중이면 마지막으로 본 자리) */
  target: () => { x: number; y: number };
  pvel: () => { x: number; y: number };
  elapsed: () => number;
  arena: () => { x: number; y: number; w: number; h: number } | null;
  fx: () => Phaser.GameObjects.Graphics;
  ground: () => Phaser.GameObjects.Graphics;
  glow: (x: number, y: number, r: number, color: number, i: number) => void;
  hurt: (dmg: number, id: string) => void;
  shake: (ms: number, i: number) => void;
  flash: (color: number, a: number, ms: number) => void;
  burst: (x: number, y: number, color: number, n: number) => void;
  lock: (dash: number, weapon: number) => void;
  slow: (mul: number, t: number) => void;
  /** hitIn초 뒤에 소리가 가장 커지게 예약 */
  cue: (key: SfxKey, hitIn: number, o?: BossSfx) => void;
}

type Pt = [number, number, number];
type RigF = { o: number[]; d?: number[] | null; c?: number[] | null; p?: Pt[]; b?: number[] };
const RIG = rigJson as unknown as LegRig & { pt: string[]; aim: { d: number[]; p: number }; n: Record<string, number>; f: Record<string, RigF>; at: Record<string, number[]> };
const TAU = Math.PI * 2;
/** 바닥 범위의 세로 눌림 */
const FLAT = 0.62;
const nn = (i: number) => String(i).padStart(2, '0');
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sfx = (k: SfxKey, o?: BossSfx) => Sound.boss(k, o);

type Zone = { x: number; y: number; t: number; warn: number; pit?: Phaser.GameObjects.Image; back?: Phaser.GameObjects.Image; front?: Phaser.GameObjects.Image; rocks?: Phaser.GameObjects.Image; hit: boolean };
/** 중력장 그림 장 수: 시전 WARN_F, 찍힌 뒤 구덩이 PIT_F, 원기둥 WALL_F (떨어짐 2장부터, 뒷면은 앞면 다음), 돌 ROCK_F */
const WARN_F = 16;
const PIT_F = 22;
const WALL_F = 7;
const ROCK_F = 16;
/** 원기둥이 바닥에 닿기 전에 떨어지는 시간(초)과 구덩이가 남는 시간 */
const FALL = 0.07;
const PIT_T = 1;
type Wave = { x: number; y: number; r: number; outer: number; hit: boolean };
type Line = { h: boolean; pos: number; t: number; done: boolean; ox: number; oy: number };
type Shot = { x0: number; y0: number; x1: number; y1: number; t: number };
type Hunter = { x: number; y: number; vx: number; vy: number; mode: 'fly' | 'warn' | 'back'; t: number; left: number; side: number; img?: Phaser.GameObjects.Image; zap: number; dir: number };

export class CoreBoss {
  /** 상체가 향하는 각도 (바닥 기준 라디안) */
  aim = Math.PI / 2;
  private aimV = 0;
  private legs: CoreLegs | null = null;
  /** 저격 조준: 총이 향하는 실제 3D 각도와 고른 그림 (방향 번호, 숙임 번호) */
  private gun = Math.PI / 2;
  private gunPick: [number, number] = [0, 1];
  /** 진행 중인 스킬과 그 단계 */
  private sk: CoreSkill | null = null;
  private stage = 0;
  private t = 0;
  private left = 0;
  private spun = 0;
  private p2 = false;
  private cutHit = false;
  private cutFrom = 0;
  private ret = { x: 0, y: 0, ang: 0 };
  private zones: Zone[] = [];
  /** 중력장이 마지막으로 땅을 찍은 뒤 지난 시간 */
  private stamped = 9;
  private waves: Wave[] = [];
  private lines: Line[] = [];
  private shots: Shot[] = [];
  private hunters: Hunter[] = [];
  private layers: { coil: Phaser.GameObjects.Image; hot: Phaser.GameObjects.Image; dock: Phaser.GameObjects.Image } | null = null;
  private pose: RigF | null = null;
  private gx = 0;
  private gy = 0;

  constructor(
    private h: CoreHost,
    private D: CoreDef,
  ) {}

  get ready(): boolean {
    return this.h.scene.textures.exists(RIG.tex);
  }
  get busy(): boolean {
    return this.sk !== null;
  }
  get docked(): boolean {
    return this.hunters.length === 0;
  }

  // ───────── 스킬 ─────────
  /** 스킬 시작. 끝날 때까지 update가 true를 돌려준다. 돌려주는 값은 빈틈·콤보용 이름 */
  start(k: CoreSkill, hp: number, p2: boolean): string {
    const D = this.D;
    this.sk = k;
    this.stage = 0;
    this.t = 0;
    this.p2 = p2;
    this.left = 0;
    this.spun = 0;
    let name: string = k;
    if (k === 'grav') {
      // 체력이 낮을수록 연속 횟수가 는다: [이 비율 이하, 횟수]
      this.left = D.grav.chain.reduce((n, [at, c]) => (hp <= at ? c : n), 1);
      if (this.left >= D.grav.big) name = 'grav3';
      sfx('lungewarn');
    } else if (k === 'emp') {
      this.left = p2 ? D.emp.p2.waves : 1;
      sfx('lungewarn');
      this.h.cue('bosscharge', D.emp.cast);
    } else if (k === 'scan') {
      this.left = p2 ? D.scan.p2.lines : D.scan.lines;
      sfx('lungewarn');
    } else if (k === 'cut') {
      const tg = this.h.target();
      this.aim = Math.atan2((tg.y - this.gy) / FLAT, tg.x - this.gx);
      this.aimV = 0;
      this.cutHit = false;
      sfx('lungewarn');
      // 휘두르는 가운데에서 소리가 가장 크게
      this.h.cue('corecut', D.cut.wind + D.cut.swing * 0.5);
    } else if (k === 'needle') {
      this.left = p2 ? D.needle.p2.shots : D.needle.shots;
      const tg = this.h.target();
      this.ret = { x: tg.x + (Math.random() < 0.5 ? -60 : 60), y: tg.y - 40, ang: 0 };
      this.gun = Math.atan2(Math.sin(this.aim) * (FLAT / RIG.sin), Math.cos(this.aim));
      sfx('lungewarn');
    } else if (k === 'hunt') sfx('lunge');
    return name;
  }

  /** 스킬 한 프레임. 끝났으면 false */
  update(b: Enemy, dt: number): boolean {
    this.t += dt;
    this.stamped += dt;
    const D = this.D;
    const next = () => {
      this.stage++;
      this.t = 0;
    };
    const tg = this.h.target();
    switch (this.sk) {
      case 'grav': {
        const G = D.grav;
        this.turn(tg, dt, 0.5);
        if (this.stage === 0) {
          // 팔을 들기 시작하는 순간 바닥에 고리가 깔리고, warn초 뒤 원기둥이 내리찍는다
          next();
          this.addZone(G.warn);
        } else if (this.stage === 1) {
          const last = this.zones[this.zones.length - 1];
          // 앞 구덩이가 무너지고 gap초 뒤 다음 구덩이
          if (!last || last.t <= -G.gap) {
            if (this.left > 0) this.addZone(G.warnNext);
            else next();
          }
        } else if (this.t >= G.end) this.sk = null;
        break;
      }
      case 'emp': {
        const E = D.emp;
        if (this.stage === 0) {
          this.drawDonut(b, clamp01(this.t / E.cast));
          if (this.t >= E.cast) {
            next();
            this.pulse();
          }
        } else if (this.stage === 1) {
          if (this.left > 0) {
            this.drawDonut(b, clamp01(this.t / E.p2.gap));
            if (this.t >= E.p2.gap) {
              this.t = 0;
              this.pulse();
            }
          } else next();
        } else if (this.t >= E.end) this.sk = null;
        break;
      }
      case 'scan': {
        const C = D.scan;
        this.turn(tg, dt, 0.7);
        if (this.stage === 0) {
          if (this.t >= C.cast) {
            next();
            this.t = 99;
          }
        } else if (this.stage === 1) {
          if (this.t >= (this.p2 ? C.p2.gap : C.gap)) {
            this.t = 0;
            this.lines.push({ h: this.spun % 2 === 0, pos: 0, t: C.warn, done: false, ox: 0, oy: 0 });
            this.spun++;
            this.left--;
            this.h.cue('corescan', C.warn);
            if (this.left <= 0) next();
          }
        } else if (!this.lines.some((l) => !l.done) && this.t >= C.end) this.sk = null;
        break;
      }
      case 'cut':
        this.stepCut(b, dt, next);
        break;
      case 'needle':
        this.stepNeedle(b, dt, tg, next);
        break;
      case 'hunt':
        this.turn(tg, dt, 1);
        if (this.stage === 0 && this.t >= D.hunt.cast) {
          next();
          this.launch();
        } else if (this.stage === 1 && this.t >= 0.35) this.sk = null;
        break;
      default:
        return false;
    }
    return this.sk !== null;
  }

  /** 스킬과 상관없이 늘 진행: 이미 깔린 구덩이·파동·절단선·저격 빛·드론 */
  always(b: Enemy, dt: number): void {
    this.stepZones(b, dt);
    this.stepWaves(b, dt);
    this.stepLines(b, dt);
    this.stepShots(dt);
    this.stepHunters(b, dt);
    if (!this.busy) this.turn(this.h.target(), dt, 1);
  }

  private turn(tg: { x: number; y: number }, dt: number, mul: number): void {
    const a = Math.atan2((tg.y - this.gy) / FLAT, tg.x - this.gx);
    // 무거운 상체: 서서히 돌기 시작해 서서히 멈춘다
    const df = Phaser.Math.Angle.Wrap(a - this.aim);
    const acc = Phaser.Math.DegToRad(this.D.turnAcc) * mul;
    const want = Math.sign(df) * Math.min(Phaser.Math.DegToRad(this.D.turn) * mul, Math.sqrt(2 * acc * Math.abs(df)));
    this.aimV += Phaser.Math.Clamp(want - this.aimV, -acc * dt * 1.5, acc * dt * 1.5);
    const st = this.aimV * dt;
    if (Math.abs(df) < 0.01 || (Math.sign(st) === Math.sign(df) && Math.abs(st) >= Math.abs(df))) {
      this.aim = a;
      this.aimV = 0;
    } else this.aim = Phaser.Math.Angle.Wrap(this.aim + st);
  }

  /** 납작한 바닥 원 안 거리 비율 (1이면 가장자리) */
  private inEllipse(x: number, y: number, cx: number, cy: number, r: number): number {
    return Math.hypot(x - cx, (y - cy) / FLAT) / r;
  }
  private get foot(): { x: number; y: number } {
    const p = this.h.player();
    return { x: p.x, y: p.y + 10 };
  }
  private safe(): boolean {
    const p = this.h.player();
    return p.invuln > 0 || p.dashing;
  }

  // ── 중력장 ──
  private addZone(warn: number): void {
    const s = this.h.scene;
    const f = this.foot;
    const v = this.h.pvel();
    // 첫 구덩이는 지금 자리, 다음부터는 달리는 쪽으로 조금 앞
    const lead = this.spun > 0 ? 0.3 : 0;
    this.spun++;
    this.left--;
    let x = f.x + v.x * lead;
    let y = f.y + v.y * lead;
    const a = this.h.arena();
    if (a) {
      x = Phaser.Math.Clamp(x, a.x + 20, a.x + a.w - 20);
      y = Phaser.Math.Clamp(y, a.y + 20, a.y + a.h - 10);
    }
    const z: Zone = { x, y, t: warn, warn, hit: false };
    const k = this.D.grav.radius / 72;
    if (s.textures.exists('fx_core_grav')) z.pit = s.add.image(x, y, 'fx_core_grav', '0').setDepth(9.4).setScale(k);
    if (s.textures.exists('fx_core_wall')) {
      // 속이 빈 원기둥: 뒷벽은 캐릭터 뒤, 앞벽은 캐릭터 앞. 떨어질 때만 보인다
      const wall = (f: number, d: number) => s.add.image(x, y, 'fx_core_wall', String(f)).setOrigin(0.5, 152 / 208).setDepth(d).setScale(k).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      z.back = wall(WALL_F, 9.45);
      z.front = wall(0, 20.5);
    }
    if (s.textures.exists('fx_core_debris')) z.rocks = s.add.image(x, y, 'fx_core_debris', '0').setOrigin(0.5, 104 / 160).setDepth(20.4).setScale(k).setVisible(false);
    this.zones.push(z);
    // 내리찍는 순간까지 점점 커진다
    sfx('coregrav', { detune: -200, vol: 1.2, rise: warn * 0.9 });
  }

  private stepZones(b: Enemy, dt: number): void {
    const G = this.D.grav;
    const p = this.h.player();
    for (const z of this.zones) {
      z.t -= dt;
      if (z.t > 0) {
        // 바닥에 고리와 그림자가 깔리고, 끝나기 직전 원기둥이 위에서 떨어진다
        const k = 1 - z.t / z.warn;
        z.pit?.setFrame(String(Math.min(WARN_F - 1, Math.floor(k * WARN_F))));
        if (z.t < FALL) this.wallFrame(z, z.t > FALL / 2 ? 0 : 1);
        this.h.glow(z.x, z.y, G.radius * 1.3, 0x5a3cff, z.t < FALL ? 1.8 : 0.4 + 0.7 * k);
        const f = this.foot;
        const e = this.inEllipse(f.x, f.y, z.x, z.y, G.radius);
        if (e < 1.15 && e > 0.05 && !p.dashing) {
          const d = Math.hypot(z.x - f.x, z.y - f.y) || 1;
          const pull = Phaser.Math.Linear(G.pull[0], G.pull[1], k) * dt;
          p.x += ((z.x - f.x) / d) * Math.min(d, pull);
          p.y += ((z.y - f.y) / d) * Math.min(d, pull * FLAT);
        }
      } else {
        if (!z.hit) {
          z.hit = true;
          const f = this.foot;
          if (!this.safe() && this.inEllipse(f.x, f.y, z.x, z.y, G.radius) <= 0.95) this.h.hurt(G.damage, b.id);
          this.stamped = 0;
          this.legs?.kick(0, 0, 4.5);
          this.h.shake(240, 0.016);
          this.h.burst(z.x, z.y - 6, 0xa58cff, 14);
          sfx('corecrush');
          // 저음뿐인 소리라 작은 스피커에서도 들리게 폭발음을 얕게 겹친다
          sfx('explode', { vol: 0.6, detune: -500 });
        }
        // 바닥에 닿은 원기둥은 그대로 땅속으로 사라지고 구덩이가 남는다
        const age = -z.t;
        const fr = Math.floor((age / PIT_T) * PIT_F);
        const rf = Math.floor(age * 18);
        z.pit?.setVisible(fr < PIT_F).setFrame(String(WARN_F + Math.min(PIT_F - 1, fr)));
        this.wallFrame(z, 2 + Math.floor(age * 30));
        z.rocks?.setVisible(rf < ROCK_F).setFrame(String(Math.min(ROCK_F - 1, rf)));
        this.h.glow(z.x, z.y, G.radius * 1.6, 0x9a80ff, 2.2 * Math.max(0, 1 - age / 0.22) + 0.6 * Math.max(0, 1 - age / 0.6));
      }
      if (z.t <= -PIT_T) this.dropZone(z);
    }
    this.zones = this.zones.filter((z) => z.t > -PIT_T);
  }
  private wallFrame(z: Zone, f: number): void {
    z.front?.setVisible(f < WALL_F).setFrame(String(Math.min(WALL_F - 1, f)));
    z.back?.setVisible(f < WALL_F).setFrame(String(WALL_F + Math.min(WALL_F - 1, f)));
  }
  private dropZone(z: Zone): void {
    for (const o of [z.pit, z.back, z.front, z.rocks]) o?.destroy();
    z.pit = z.back = z.front = z.rocks = undefined;
  }

  // ── EMP ──
  private get empOuter(): number {
    return this.p2 ? this.D.emp.p2.outer : this.D.emp.outer;
  }
  private drawDonut(_b: Enemy, k: number): void {
    const E = this.D.emp;
    const g = this.h.ground();
    const R = this.empOuter;
    const N = 64;
    const at = (a: number, r: number) => ({ x: this.gx + Math.cos(a) * r, y: this.gy + Math.sin(a) * r * FLAT });
    // 도넛 바탕: 안쪽 빈 자리는 비워 둔다
    g.fillStyle(0x40e8ff, 0.07 + 0.1 * k);
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * TAU;
      const a1 = ((i + 1) / N) * TAU;
      g.fillPoints([at(a0, E.inner), at(a0, R), at(a1, R), at(a1, E.inner)], true);
    }
    // 채워지는 띠: 안에서 바깥으로
    const r = Phaser.Math.Linear(E.inner, R, k);
    g.lineStyle(1.5, 0xe0ffff, 0.4 + 0.5 * k).strokeEllipse(this.gx, this.gy, r * 2, r * 2 * FLAT);
    g.lineStyle(2, 0x40e8ff, 0.5 + 0.35 * Math.sin(this.h.elapsed() * 24)).strokeEllipse(this.gx, this.gy, R * 2, R * 2 * FLAT);
    g.lineStyle(1.5, 0x9affc0, 0.8).strokeEllipse(this.gx, this.gy, E.inner * 2, E.inner * 2 * FLAT);
    this.h.glow(this.gx, this.gy, R, 0x40e8ff, 0.4 + 0.5 * k);
  }
  private pulse(): void {
    this.left--;
    this.waves.push({ x: this.gx, y: this.gy, r: this.D.emp.inner, outer: this.empOuter, hit: false });
    this.h.flash(0xc8ffff, 0.16, 220);
    this.h.shake(220, 0.01);
    this.legs?.kick(0, 0, 4.5);
    sfx('coreemp');
    if (this.left > 0) this.h.cue('bosscharge', this.D.emp.p2.gap);
  }
  private stepWaves(b: Enemy, dt: number): void {
    const E = this.D.emp;
    const g = this.h.ground();
    for (const w of this.waves) {
      const was = w.r;
      w.r += E.speed * dt;
      const fade = clamp01((w.outer - w.r) / 40 + 0.35);
      const N = 72;
      const t = Math.floor(this.h.elapsed() * 20);
      // 전기 고리: 세 겹 톱니 (바깥 흰빛, 안쪽 청록·파랑)
      for (const [off, col, lw, al] of [
        [0, 0xf0ffff, 3, 1],
        [-7, 0x40e8ff, 3, 0.8],
        [-15, 0x2a6cff, 2, 0.5],
      ] as const) {
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * TAU;
          const j = Math.sin((i % N) * 12.9898 + t * 78.233 + off) * 43758.5453;
          const r = Math.max(4, w.r + off + (Settings.reducedFx ? 0 : (j - Math.floor(j) - 0.5) * 9));
          pts.push({ x: w.x + Math.cos(a) * r, y: w.y + Math.sin(a) * r * FLAT });
        }
        g.lineStyle(lw, col, al * fade).strokePoints(pts);
      }
      for (let i = 0; i < 6; i++) this.h.glow(w.x + Math.cos((i / 6) * TAU) * w.r, w.y + Math.sin((i / 6) * TAU) * w.r * FLAT, 60, 0x7af4ff, 0.8 * fade);
      if (!w.hit) {
        const f = this.foot;
        const d = Math.hypot(f.x - w.x, (f.y - w.y) / FLAT);
        // 파동의 띠가 이번 프레임에 지나간 자리에 있으면 맞는다. 안쪽 빈 자리와 바깥은 안전
        if (d >= Math.max(E.inner, was - E.width) && d <= Math.min(w.outer, w.r) && !this.safe()) {
          w.hit = true;
          this.h.hurt(E.damage, b.id);
          this.h.lock(E.lockDash, E.lockWeapon);
        }
      }
    }
    this.waves = this.waves.filter((w) => w.r < w.outer);
  }

  // ── 스캔라인 ──
  private stepLines(b: Enemy, dt: number): void {
    const C = this.D.scan;
    const g = this.h.fx();
    const p = this.h.player();
    const a = this.h.arena() ?? { x: p.x - 340, y: p.y - 200, w: 680, h: 400 };
    const eye = this.point('visor');
    for (const l of this.lines) {
      l.t -= dt;
      const tg = this.h.target();
      if (l.t > C.lock) {
        // 플레이어 몸 높이로 따라붙다가 lock초 전에 멈춘다
        const want = l.h ? tg.y - 2 : tg.x;
        if (!l.pos) l.pos = want + (l.h ? -46 : -70);
        l.pos += (want - l.pos) * Math.min(1, dt * 9);
      }
      const x0 = l.h ? a.x : l.pos;
      const x1 = l.h ? a.x + a.w : l.pos;
      const y0 = l.h ? l.pos : a.y - 20;
      const y1 = l.h ? l.pos : a.y + a.h;
      if (l.t > 0) {
        const locked = l.t <= C.lock;
        const k = 1 - l.t / C.warn;
        // 바이저에서 선까지 뻗는 얇은 주사 빛
        const s = Math.sin(this.h.elapsed() * 9) * 0.5 + 0.5;
        const px = Phaser.Math.Linear(Math.max(x0, p.x - 170), Math.min(x1, p.x + 170), l.h ? s : 0.5);
        const py = l.h ? l.pos : Phaser.Math.Linear(Math.max(y0, p.y - 110), Math.min(y1, p.y + 110), s);
        g.lineStyle(1, 0xff3a30, locked ? 0.15 : 0.4).lineBetween(eye.x, eye.y, px, py);
        g.fillStyle(0xffffff, 0.9).fillRect(Math.round(px) - 1, Math.round(py) - 1, 3, 3);
        const blink = locked ? (Math.floor(l.t * 28) % 2 ? 1 : 0.45) : 0.35 + 0.35 * k;
        g.lineStyle(locked ? 2 : 1, locked ? 0xff8a70 : 0xff2a3a, blink).lineBetween(x0, y0, x1, y1);
        // 맞는 폭
        g.fillStyle(0xff2a3a, 0.05 + 0.12 * k).fillRect(l.h ? x0 : x0 - C.width, l.h ? y0 - C.width : y0, l.h ? x1 - x0 : C.width * 2, l.h ? C.width * 2 : y1 - y0);
        this.h.glow(eye.x, eye.y, 40, 0xff3a30, 0.6 + 0.6 * k);
      } else {
        if (!l.done) {
          l.done = true;
          const off = l.h ? Math.abs(p.y - 2 - l.pos) : Math.abs(p.x - l.pos);
          if (!this.safe() && off <= C.width + 3) this.h.hurt(C.damage, b.id);
          this.h.shake(110, 0.008);
          for (let i = 0; i < 7; i++) this.h.burst(l.h ? p.x + (i - 3) * 50 : l.pos, l.h ? l.pos : p.y + (i - 3) * 34, 0xff6a50, 2);
        }
        // 절단: 흰 심이 확 켜졌다가 가늘어진다
        const q = clamp01(1 + l.t / 0.26);
        g.lineStyle(11 * q, 0xff2a3a, 0.35 * q).lineBetween(x0, y0, x1, y1);
        g.lineStyle(5 * q, 0xff8a70, 0.85 * q).lineBetween(x0, y0, x1, y1);
        g.lineStyle(Math.max(1, 2.5 * q), 0xffffff, q).lineBetween(x0, y0, x1, y1);
        for (let i = -2; i <= 2; i++) this.h.glow(l.h ? p.x + i * 90 : l.pos, l.h ? l.pos : p.y + i * 60, 70, 0xff4a3a, 1.2 * q);
      }
    }
    this.lines = this.lines.filter((l) => l.t > -0.26);
  }

  // ── 고열 커터 ──
  private stepCut(b: Enemy, dt: number, next: () => void): void {
    const C = this.D.cut;
    const g = this.h.ground();
    const half = Phaser.Math.DegToRad(C.arc / 2);
    if (this.stage === 0) {
      const k = clamp01(this.t / C.wind);
      // 전방 부채꼴 예고: 안에서 바깥으로 채워짐
      this.fan(g, this.aim - half, this.aim + half, C.inner, C.radius, 0xff4a2a, 0.12);
      this.fan(g, this.aim - half, this.aim + half, C.inner, Phaser.Math.Linear(C.inner, C.radius, k), 0xff7a3a, 0.2);
      this.fanEdge(g, this.aim - half, this.aim + half, C.radius, 0.6 + 0.3 * Math.sin(this.h.elapsed() * 28));
      const c = this.point('claw');
      this.h.glow(c.x, c.y, 60, 0xff5a2a, 0.6 + 0.9 * k);
      if (this.t >= C.wind) {
        next();
        this.cutFrom = this.aim - half;
        this.legs?.kick(Math.cos(this.aim) * 90, Math.sin(this.aim) * 50, 2);
        this.h.shake(160, 0.009);
      }
    } else if (this.stage === 1) {
      const k = clamp01(this.t / C.swing);
      const e = k * k * (3 - 2 * k);
      // 몸을 던지며 파고든다
      b.x += Math.cos(this.aim) * (C.lunge / C.swing) * dt;
      b.y += Math.sin(this.aim) * FLAT * (C.lunge / C.swing) * dt;
      const cur = this.aim - half + e * half * 2;
      const f = this.foot;
      const d = Math.hypot(f.x - this.gx, (f.y - this.gy) / FLAT);
      const rel = Phaser.Math.Angle.Wrap(Math.atan2((f.y - this.gy) / FLAT, f.x - this.gx) - this.aim) + half;
      if (!this.cutHit && d <= C.radius && rel >= 0 && rel <= e * half * 2 + 0.15 && !this.safe()) {
        this.cutHit = true;
        this.h.hurt(C.damage, b.id);
        const p = this.h.player();
        p.x += ((f.x - this.gx) / (d || 1)) * C.knock;
        p.y += ((f.y - this.gy) / (d || 1)) * C.knock;
      }
      this.trail(cur, 1);
      if (k >= 1) next();
    } else {
      const k = 1 - clamp01(this.t / 0.22);
      if (k > 0) this.trail(this.aim + half, k);
      if (this.t >= C.end) this.sk = null;
    }
  }
  private pol(a: number, r: number, lift = 0): { x: number; y: number } {
    return { x: this.gx + Math.cos(a) * r, y: this.gy + Math.sin(a) * r * FLAT - lift };
  }
  private fan(g: Phaser.GameObjects.Graphics, a0: number, a1: number, r0: number, r1: number, col: number, al: number, lift = 0): void {
    const n = Math.max(2, Math.ceil((a1 - a0) / 0.12));
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) pts.push(this.pol(a0 + ((a1 - a0) * i) / n, r1, lift));
    for (let i = n; i >= 0; i--) pts.push(this.pol(a0 + ((a1 - a0) * i) / n, r0, lift));
    g.fillStyle(col, al).fillPoints(pts, true);
  }
  private fanEdge(g: Phaser.GameObjects.Graphics, a0: number, a1: number, r: number, al: number): void {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= 24; i++) pts.push(this.pol(a0 + ((a1 - a0) * i) / 24, r));
    g.lineStyle(2, 0xff5a3a, al).strokePoints(pts);
  }
  /** 달궈진 날의 궤적: 끝으로 갈수록 하얗게, 뒤로 갈수록 붉고 가늘게 */
  private trail(cur: number, k: number): void {
    const C = this.D.cut;
    const g = this.h.fx();
    const LIFT = 26;
    const span = Math.min(cur - this.cutFrom, 1.9);
    const N = 14;
    for (let i = 0; i < N; i++) {
      const q = (i + 1) / N;
      const a0 = cur - span * (1 - i / N);
      const a1 = cur - span * (1 - q);
      const w = q * q;
      this.fan(g, a0, a1, C.radius - 46 * w - 2, C.radius + 1, 0xd8281a, 0.55 * q * k, LIFT);
      this.fan(g, a0, a1, C.radius - 30 * w - 2, C.radius - 1, 0xff7a2a, 0.75 * q * k, LIFT);
      if (i > N / 2) this.fan(g, a0, a1, C.radius - 13 * w - 1, C.radius - 3, 0xfff0c0, q * k, LIFT);
    }
    for (let i = 0; i < 4; i++) {
      const o = this.pol(cur - i * 0.35, C.radius * 0.8, LIFT);
      this.h.glow(o.x, o.y, 80, 0xff5a2a, (1.5 - i * 0.3) * k);
    }
    if (k === 1) {
      const e = this.pol(cur, C.radius - 6, LIFT);
      this.h.burst(e.x, e.y, 0xffa050, 2);
    }
  }

  // ── 락온 니들 ──
  private stepNeedle(b: Enemy, dt: number, tg: { x: number; y: number }, next: () => void): void {
    const N = this.D.needle;
    const track = this.spun ? N.trackNext : N.track;
    const g = this.h.fx();
    const mz = this.point('muzzle');
    if (this.stage === 0) {
      // 조준점이 따라붙다가(track) 멈춘 뒤(lock) 발사
      const locked = this.t >= track;
      if (!locked) {
        const k = Math.min(1, dt * N.turn);
        this.ret.x += (tg.x - this.ret.x) * k;
        this.ret.y += (tg.y - this.ret.y) * k;
        this.aimGun(dt);
        this.lockD = 0;
      } else {
        // 멈추는 순간 조준점을 총열의 연장선 위로 맞춘다: 빛줄기가 총구에서 똑바로 나간다
        if (!this.lockD) {
          // 조준 고정: 짧고 높은 경고
          sfx('lungewarn', { detune: 700 });
          const r = this.point('breech');
          this.lockA = Math.atan2(mz.y - r.y, mz.x - r.x);
          this.lockD = Math.max(26, (this.ret.x - mz.x) * Math.cos(this.lockA) + (this.ret.y - mz.y) * Math.sin(this.lockA));
        }
        this.ret.x = mz.x + Math.cos(this.lockA) * this.lockD;
        this.ret.y = mz.y + Math.sin(this.lockA) * this.lockD;
      }
      const k = clamp01(this.t / track);
      const q = locked ? clamp01((this.t - track) / N.lock) : 0;
      const a = locked ? this.lockA : this.gunLine();
      const ex = mz.x + Math.cos(a) * N.length;
      const ey = mz.y + Math.sin(a) * N.length;
      const on = !locked || Math.floor(this.t * 26) % 2 === 0;
      g.lineStyle(1, 0xff2a3a, on ? 0.35 + 0.4 * k : 0.2).lineBetween(mz.x, mz.y, locked || this.over ? ex : this.ret.x, locked || this.over ? ey : this.ret.y);
      if (locked) g.lineStyle(N.width * 2, 0xff2a3a, 0.14 + 0.12 * q).lineBetween(mz.x, mz.y, ex, ey);
      this.reticle(g, this.ret.x, this.ret.y, locked ? 9 : Phaser.Math.Linear(26, 13, k), locked);
      this.h.glow(this.ret.x, this.ret.y, 34, 0xff2a3a, 0.7);
      // 레일 끝에 빛이 모인다
      const r = 2 + 4 * (locked ? q : k * 0.5);
      g.fillStyle(0xff5a4a, 0.5).fillCircle(mz.x, mz.y, r * 1.7);
      g.fillStyle(0xffffff, 0.9).fillCircle(mz.x, mz.y, r * 0.7);
      this.h.glow(mz.x, mz.y, 50, 0xff4a3a, 0.4 + 1.2 * q);
      if (this.t >= track + N.lock) {
        this.shots.push({ x0: mz.x, y0: mz.y, x1: ex, y1: ey, t: 0 });
        const p = this.h.player();
        const u = Phaser.Math.Clamp((p.x - mz.x) * Math.cos(a) + (p.y - mz.y) * Math.sin(a), 0, N.length);
        const off = Math.hypot(p.x - (mz.x + Math.cos(a) * u), p.y - (mz.y + Math.sin(a) * u));
        if (!this.safe() && off <= N.width + p.radius * 0.7) this.h.hurt(N.damage, b.id);
        this.h.burst(mz.x, mz.y, 0xffd0c0, 10);
        this.h.shake(150, 0.011);
        // 네 발로 버티며 몸이 뒤로 밀린다
        this.legs?.kick(-Math.cos(a) * 130, -Math.sin(a) * 70, 2.5);
        sfx('coreneedle');
        this.left--;
        this.spun++;
        next();
      }
    } else if (this.t >= 0.28 && this.left > 0) {
      this.stage = 0;
      this.t = 0;
    } else if (this.t >= N.end) this.sk = null;
  }
  /** 멈춘 뒤의 쏘는 방향과 조준점까지 거리 (0이면 아직 안 멈춤) */
  private lockA = 0;
  private lockD = 0;
  /** 조준점이 총 끝보다 가까운가 */
  private over = false;
  /** 총을 조준점 쪽으로 돌리고, 총열이 화면에서 조준점을 가장 정확히 가리키는 그림을 고른다 */
  private aimGun(dt: number): void {
    const at = (key: string, n: string) => RIG.f[key]?.p?.[RIG.pt.indexOf(n)];
    const N = RIG.aim.d.length;
    // 바닥의 조준점까지 실제 3D 방향: 카메라가 눕혀 본 만큼(sin) 세로를 편다
    const ideal = Math.atan2((this.ret.y - this.gy) / RIG.sin, this.ret.x - this.gx);
    this.gun = Phaser.Math.Angle.RotateTo(this.gun, ideal, Phaser.Math.DegToRad(this.D.needle.gunTurn) * dt);
    let best = 1e9;
    for (let d = 0; d < N; d++) {
      const off = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.DegToRad(RIG.aim.d[d]) - this.gun));
      if (off > 0.9) continue;
      for (let i = 0; i < RIG.aim.p; i++) {
        const key = `up_needle_${nn(d)}_${nn(i)}`;
        const m = at(key, 'muzzle');
        const r = at(key, 'breech');
        if (!m || !r) continue;
        const tx = this.ret.x - this.sx;
        const ty = this.ret.y - this.sy;
        // 총 끝에서 조준점까지의 각도와 견준다. 조준점이 총 끝보다 가까우면 총열 뒤끝에서 잰다
        const o = Math.hypot(tx - r[0], ty - r[1]) > Math.hypot(m[0] - r[0], m[1] - r[1]) + 12 ? m : r;
        const e = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(m[1] - r[1], m[0] - r[0]) - Math.atan2(ty - o[1], tx - o[0])));
        // 방금 쓰던 그림이면 조금 봐준다 (두 그림 사이에서 떨지 않게)
        const v = e + off * 0.02 - (d === this.gunPick[0] && i === this.gunPick[1] ? 0.02 : 0);
        if (v < best) {
          best = v;
          this.gunPick = [d, i];
        }
      }
    }
    this.aim = Math.atan2(Math.sin(this.gun) * (RIG.sin / FLAT), Math.cos(this.gun));
    this.aimV = 0;
  }
  /** 쏘는 방향: 총구에서 조준점으로. 조준점이 총 끝보다 가까우면 총열이 뻗은 쪽 */
  private gunLine(): number {
    const m = this.point('muzzle');
    const r = this.point('breech');
    this.over = this.sk === 'needle' && Math.hypot(this.ret.x - r.x, this.ret.y - r.y) < Math.hypot(m.x - r.x, m.y - r.y) + 12;
    return this.over ? Math.atan2(m.y - r.y, m.x - r.x) : Math.atan2(this.ret.y - m.y, this.ret.x - m.x);
  }
  private reticle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, locked: boolean): void {
    const c = locked ? 0xffffff : 0xff2a3a;
    x = Math.round(x);
    y = Math.round(y);
    r = Math.round(r);
    const L = Math.max(4, Math.round(r * 0.55));
    g.fillStyle(c, 0.95);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        g.fillRect(sx < 0 ? x - r : x + r - L, sy < 0 ? y - r : y + r - 2, L, 2);
        g.fillRect(sx < 0 ? x - r : x + r - 2, sy < 0 ? y - r : y + r - L, 2, L);
      }
    g.fillStyle(0xff2a3a, 1).fillRect(x - 1, y - 1, 3, 3);
  }
  private stepShots(dt: number): void {
    const g = this.h.fx();
    for (const s of this.shots) {
      s.t += dt;
      const q = 1 - clamp01(s.t / 0.32);
      g.lineStyle(14 * q, 0xff2a3a, 0.3 * q).lineBetween(s.x0, s.y0, s.x1, s.y1);
      g.lineStyle(6 * q, 0xff9a80, 0.9 * q).lineBetween(s.x0, s.y0, s.x1, s.y1);
      g.lineStyle(Math.max(1, 3 * q), 0xffffff, q).lineBetween(s.x0, s.y0, s.x1, s.y1);
      const dx = s.x1 - s.x0;
      const dy = s.y1 - s.y0;
      const L = Math.hypot(dx, dy) || 1;
      // 관통 자국: 선을 따라 퍼지는 충격 고리
      for (let i = 1; i <= 5; i++) {
        const u = i / 6;
        const w = (4 + 12 * (1 - q)) * (1 - u * 0.4);
        const cx = s.x0 + dx * u;
        const cy = s.y0 + dy * u;
        g.lineStyle(1, 0xffc0b0, 0.7 * q).lineBetween(cx - (dy / L) * w, cy + (dx / L) * w, cx + (dy / L) * w, cy - (dx / L) * w);
        this.h.glow(cx, cy, 80, 0xff5a4a, 1.3 * q);
      }
    }
    this.shots = this.shots.filter((s) => s.t < 0.32);
  }

  // ── 미니 헌터 드론 ──
  private launch(): void {
    const H = this.D.hunt;
    for (const side of [-1, 1]) {
      const o = this.point(side > 0 ? 'drR' : 'drL');
      const img = this.h.scene.add.image(o.x, o.y, RIG.tex, 'dr_fly_04_00').setDepth(16);
      this.hunters.push({ x: o.x, y: o.y, vx: side * 40, vy: -120, mode: 'fly', t: (this.p2 ? H.p2.every : H.every) * (side > 0 ? 0.7 : 1.1), left: H.zaps, side, img, zap: 0, dir: 4 });
      this.h.burst(o.x, o.y, 0x9ad8ff, 8);
    }
    sfx('dash');
  }
  private stepHunters(b: Enemy, dt: number): void {
    if (!this.hunters.length) return;
    const H = this.D.hunt;
    const p = this.h.player();
    const g = this.h.fx();
    const el = this.h.elapsed();
    let home = 0;
    for (const u of this.hunters) {
      u.t -= dt;
      const th = el * 1.1 * u.side + (u.side > 0 ? 0 : Math.PI);
      const dock = this.point(u.side > 0 ? 'drR' : 'drL');
      const tx = u.mode === 'back' ? dock.x : p.x + Math.cos(th) * H.orbit;
      const ty = u.mode === 'back' ? dock.y - 2 : p.y - 26 + Math.sin(th) * H.orbit * FLAT;
      const d = Math.hypot(tx - u.x, ty - u.y) || 1;
      const sp = Math.min(H.speed, d * 5) * (u.mode === 'warn' ? 0.35 : 1);
      const k = Math.min(1, dt * 6);
      u.vx += ((tx - u.x) / d * sp - u.vx) * k;
      u.vy += ((ty - u.y) / d * sp - u.vy) * k;
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      const near = Math.hypot(p.x - u.x, p.y - u.y);
      if (u.mode === 'fly' && u.t <= 0 && near < H.reach) {
        u.mode = 'warn';
        u.t = H.warn;
      } else if (u.mode === 'warn') {
        const q = 1 - clamp01(u.t / H.warn);
        g.lineStyle(1, 0xffe14a, 0.35 + 0.4 * q).strokeEllipse(u.x, u.y + 20, H.reach * 2 * 0.98, H.reach * 2 * FLAT);
        g.fillStyle(0x9af0ff, 0.9).fillRect(Math.round(u.x) - 1, Math.round(u.y) + 3, 2 + Math.round(q * 3), 2 + Math.round(q * 3));
        this.h.glow(u.x, u.y, 36, 0x9af0ff, 0.5 + q);
        if (u.t <= 0) {
          u.zap = 0.2;
          u.left--;
          const hit = this.inEllipse(p.x, p.y, u.x, u.y + 20, H.reach) <= 1 && !this.safe();
          u.t = this.p2 ? H.p2.every : H.every;
          u.mode = u.left > 0 ? 'fly' : 'back';
          sfx('corezap', { gap: 90 });
          if (hit) {
            this.h.hurt(H.damage, b.id);
            this.h.slow(H.slow, H.slowTime);
          } else u.zap = -0.2;
        }
      }
      if (Math.abs(u.zap) > 0.01) this.zapLine(g, u, p);
      u.zap = u.zap > 0 ? Math.max(0, u.zap - dt) : Math.min(0, u.zap + dt);
      if (u.mode === 'back' && d < 12) home++;
      // 그림: 싸울 땐 플레이어를, 돌아갈 땐 나는 쪽을 본다
      const a = u.mode === 'back' ? Math.atan2(u.vy, u.vx) : Math.atan2((p.y - u.y) / FLAT, p.x - u.x);
      u.dir = ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16;
      this.put(u.img!, `dr_fly_${nn(u.dir)}_00`, u.x, u.y + Math.sin(el * 7 + u.side) * 1.5);
      // 어두운 바닥에서도 보이게: 꼬리 분사 불꽃 두 점과 붉은 눈
      const fa = (u.dir * Math.PI) / 8;
      const flick = 1 + Math.sin(el * 40 + u.side) * 0.3;
      for (const s of [-3, 3]) {
        const bx = u.x - Math.cos(fa) * 10 - Math.sin(fa) * s;
        const by = u.y - Math.sin(fa) * 7 + Math.cos(fa) * s * FLAT;
        g.fillStyle(0x40c8ff, 0.55).fillCircle(bx, by, 3 * flick);
        g.fillStyle(0xe8fbff, 0.95).fillCircle(bx, by, 1.4);
      }
      this.h.glow(u.x, u.y, 34, 0x5ac8ff, 0.55);
      this.h.glow(u.x + Math.cos(fa) * 8, u.y + 4, 22, 0xff4a3a, 0.5);
      this.h.ground().fillStyle(0x000000, 0.25).fillEllipse(u.x, u.y + 44, 20, 8);
    }
    if (home === this.hunters.length) this.dropHunters();
  }
  private dropHunters(): void {
    for (const u of this.hunters) u.img?.destroy();
    this.hunters = [];
  }
  private zapLine(g: Phaser.GameObjects.Graphics, u: Hunter, p: Player): void {
    // 맞으면 플레이어까지, 빗나가면 아래 바닥으로 짧게 튄다
    const hit = u.zap > 0;
    const ex = hit ? p.x : u.x + Phaser.Math.Between(-22, 22);
    const ey = hit ? p.y : u.y + 26;
    for (const [w, c, a] of [
      [4, 0x4ab8ff, 0.45],
      [1.5, 0xf4ffff, 1],
    ] as const) {
      g.lineStyle(w, c, a).beginPath();
      g.moveTo(u.x, u.y + 4);
      for (let i = 1; i < 6; i++) g.lineTo(Phaser.Math.Linear(u.x, ex, i / 6) + Phaser.Math.Between(-5, 5), Phaser.Math.Linear(u.y + 4, ey, i / 6) + Phaser.Math.Between(-5, 5));
      g.lineTo(ex, ey);
      g.strokePath();
    }
    this.h.glow((u.x + ex) / 2, (u.y + ey) / 2, 60, 0x8ae4ff, 1.4);
  }

  // ───────── 그리기 ─────────
  /** 그림 위 점(총구·바이저·코일 등)의 월드 좌표 */
  private point(name: string): { x: number; y: number; front: boolean } {
    const q = this.pose?.p?.[RIG.pt.indexOf(name)];
    return q ? { x: this.sx + q[0], y: this.sy + q[1], front: q[2] > 0 } : { x: this.gx, y: this.gy - 80, front: true };
  }
  private sx = 0;
  private sy = 0;
  private put(im: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, key: string, x: number, y: number, o?: number[] | null): void {
    const r = RIG.at[key];
    const at = o ?? RIG.f[key]?.o;
    if (!r || !at) {
      im.setVisible(false);
      return;
    }
    im.setTexture(RIG.tex, key).setOrigin(at[0] / r[2], at[1] / r[3]).setPosition(x, y);
  }

  /** 상체 동작 이름과 장 */
  private motion(ph: string): [string, number, number] {
    const D = this.D;
    const el = this.h.elapsed();
    const seq = (k: number, a: number, b: number) => a + Math.min(b - a, Math.floor(clamp01(k) * (b - a + 1)));
    if (ph === 'stagger') return ['stun', 0, 2];
    const buzz = Settings.reducedFx ? 3 : 2 + (Math.floor(el * 16) % 2);
    switch (this.sk) {
      case 'grav':
        // 찍는 순간 들었던 팔을 내리치고 몸을 낮춘다
        if (this.stamped < 0.2 || this.stage === 2) return ['lift', this.stamped < 0.13 || this.stage === 2 ? 0 : 1, this.stamped < 0.2 ? 2 : 0];
        return this.t < D.grav.cast && this.spun <= 1 ? ['lift', seq(this.t / D.grav.cast, 0, 2), 0] : ['lift', buzz, 1];
      case 'emp':
        return this.stage === 0 ? ['cast', this.t < 0.25 ? seq(this.t / 0.25, 0, 2) : buzz, 0] : ['cast', this.stage === 1 ? 3 : seq(1 - this.t / D.emp.end, 0, 2), 1];
      case 'scan':
        return this.stage === 0 ? ['scan', seq(this.t / D.scan.cast, 0, 2), seq(this.t / D.scan.cast, 0, 2)] : ['scan', 3, 2];
      case 'cut':
        return this.stage === 0 ? ['cut', seq(this.t / D.cut.wind, 0, 2), 0] : this.stage === 1 ? ['cut', seq(this.t / D.cut.swing, 3, 6), 1] : ['cut', this.t < D.cut.end * 0.6 ? 6 : 7, this.t < D.cut.end * 0.6 ? 1 : 0];
      case 'needle':
        // 총을 드는 한 장 뒤 조준 그림. 쏜 직후 잠깐은 총구가 들린다
        if (this.stage === 0 && this.t < 0.16 && !this.spun) return ['aim', 0, 0];
        return ['needle', this.stage === 1 && this.t < 0.13 ? Math.max(0, this.gunPick[1] - 1) : this.gunPick[1], 0];
      case 'hunt':
        return ['cast', this.stage === 0 ? 0 : 1, 0];
      default:
        return ['idle', Math.floor(el * 3.2) % RIG.n.up_idle, -1];
    }
  }

  draw(b: Enemy, ph: string, dt: number): void {
    const s = this.h.scene;
    const D = this.D;
    b.footOff = D.footOff;
    this.gx = b.x;
    this.gy = b.y + D.footOff;
    if (!this.layers) {
      const mk = (d: number) => s.add.image(0, 0, RIG.tex, 'lo_stand_00_00').setDepth(d);
      this.layers = { coil: mk(12.01), hot: mk(12.015).setBlendMode(Phaser.BlendModes.ADD), dock: mk(12.02) };
      this.legs = new CoreLegs(RIG, D.legs, {
        add: (x, y) => s.add.image(x, y, RIG.tex, 'lg_pv_00_00'),
        put: (im, key, x, y) => this.put(im, key, x, y),
        land: (x, y, pw) => this.footfall(x, y, pw),
      });
    }
    const L = this.layers;
    const lg = this.legs!;
    const [mo, idx, low] = this.motion(ph);
    lg.update(this.gx, this.gy, this.aim, low, dt);
    // 그림자: 몸 아래와 발마다 (발을 들면 옅어진다)
    const g = this.h.ground();
    g.fillStyle(0x000000, 0.3).fillEllipse(this.gx + lg.bodyX, this.gy + 2, 116, 60);
    for (const [x, y, up] of lg.shadows()) g.fillStyle(0x000000, 0.34 - 0.16 * up).fillEllipse(x, y + 1, 30 - 6 * up, 13 - 3 * up);
    this.drawDust(g, dt);
    // 힘을 모으거나 빈틈일 때 떨림
    const shake = !Settings.reducedFx && (ph === 'stagger' || (this.sk === 'emp' && this.stage === 0) || (this.sk === 'grav' && this.stage === 1));
    const jx = shake ? Math.round((Math.random() - 0.5) * 2) : 0;
    const d16 = ((Math.round(this.aim / (Math.PI / 8)) % 16) + 16) % 16;
    const key = `up_${mo}_${nn(mo === 'needle' ? this.gunPick[0] : d16)}_${nn(idx)}`;
    const F = RIG.f[key];
    this.pose = F ?? null;
    this.sx = Math.round(this.gx) + lg.bodyX + jx;
    this.sy = Math.round(this.gy) + lg.bodyY;
    this.put(b.sprite, key, this.sx, this.sy);
    b.sprite.setFlipX(false).setScale(1);
    // 어깨 드론: 나가 있으면 빈 받침
    const dock = !!F?.d && this.docked;
    L.dock.setVisible(dock);
    if (dock) this.put(L.dock, `${key}_d`, this.sx, this.sy, F!.d);
    this.drawCoils(F, key, ph);
    const tint = b.sprite.isTinted ? b.sprite.tintTopLeft : null;
    if (tint !== null) L.dock.setTint(tint);
    else L.dock.clearTint();
    L.dock.setAlpha(b.sprite.alpha);
    lg.draw(jx, tint, b.sprite.alpha);
    const v = this.point('visor');
    if (v.front) this.h.glow(v.x, v.y, 26, 0xff3a30, this.sk === 'scan' ? 1.1 : 0.45);
    const c = this.point('claw');
    this.h.glow(c.x, c.y, 34, 0xff5a2a, this.sk === 'cut' ? 1 : 0.4);
  }

  /** 걸음에 맞춘 이동 배율: 발을 옮길 때 밀려 나가고 디딜 때 멈칫한다 */
  get surge(): number {
    return this.legs?.surge ?? 1;
  }
  private dust: { x: number; y: number; t: number; p: number }[] = [];
  /** 발이 바닥을 찍는 순간: 쿵 소리, 짧은 흔들림, 양옆으로 퍼지는 먼지 */
  private footfall(x: number, y: number, pw: number): void {
    if (pw > 0.45) sfx('corestep', { gap: 160 });
    this.h.shake(70, 0.0018 + 0.0022 * pw);
    this.dust.push({ x, y, t: 0, p: pw });
    this.h.burst(x, y, 0x8a8a94, Math.round(1 + 3 * pw));
  }
  private drawDust(g: Phaser.GameObjects.Graphics, dt: number): void {
    for (const d of this.dust) {
      d.t += dt;
      const k = clamp01(d.t / 0.38);
      const e = 1 - (1 - k) ** 2;
      const al = (1 - k) * 0.42 * d.p;
      for (const s of [-1, 1])
        for (const [o, r] of [
          [15, 7],
          [22, 5],
          [10, 4],
        ])
          g.fillStyle(0x9a94a4, al).fillEllipse(Math.round(d.x + s * (8 + o * e)), Math.round(d.y + 2 - r * 0.7 * e), r * (1 + 0.7 * e) * 2, r * (1 + 0.5 * e));
      g.lineStyle(1, 0xc8c0d4, al * 0.9).strokeEllipse(d.x, d.y + 1, 26 + 34 * e, 11 + 15 * e);
    }
    this.dust = this.dust.filter((d) => d.t < 0.38);
  }

  /** 등 코일: 평소 청록, 중력장은 짙은 보라가 안쪽으로, EMP는 흰 청록이 바깥으로 */
  private drawCoils(F: RigF | undefined, key: string, ph: string): void {
    const L = this.layers!;
    const el = this.h.elapsed();
    const has = !!F?.c;
    const grav = this.sk === 'grav';
    const emp = this.sk === 'emp';
    const off = ph === 'stagger';
    const k = grav ? (this.spun <= 1 ? clamp01(this.t / this.D.grav.cast) : 1) : emp ? (this.stage === 0 ? clamp01(this.t / this.D.emp.cast) : 1) : 0;
    L.coil.setVisible(has && (grav || off));
    L.hot.setVisible(has && !off);
    if (has) {
      this.put(L.coil, `${key}_c`, this.sx, this.sy, F!.c);
      this.put(L.hot, `${key}_c`, this.sx, this.sy, F!.c);
      L.coil.setTint(off ? 0x2a4a5a : 0x5a38e0).setAlpha(off ? (Math.random() < 0.15 ? 0.3 : 0.85) : k);
      if (grav) L.hot.setTint(0x6a4aff).setAlpha(0.25 + 0.25 * Math.sin(el * 18));
      else if (emp) L.hot.setTint(0xe8ffff).setAlpha(0.3 + 0.7 * k);
      else L.hot.setTint(0x2a9ac0).setAlpha(0.18 + 0.12 * Math.sin(el * 3));
    }
    const g = this.h.fx();
    for (const n of ['coilR', 'coilL']) {
      const q = this.point(n);
      const col = grav ? 0x6a48ff : emp ? 0xb8ffff : 0x40d8ff;
      this.h.glow(q.x, q.y, 40 + 30 * k, col, off ? 0.1 : 0.55 + 0.9 * k);
      if (!q.front && !k) continue;
      if (grav) {
        // 안쪽으로 수축하는 고리
        for (let i = 0; i < 3; i++) {
          const u = 1 - ((el * 1.6 + i / 3) % 1);
          g.lineStyle(1.5, i ? 0x8a6aff : 0xd8ccff, k * 0.8 * Math.min(1, (1 - u) * 3)).strokeEllipse(q.x, q.y, 14 + 36 * u, 12 + 32 * u);
        }
        g.fillStyle(0x0c0822, 0.8 * k).fillCircle(q.x, q.y, 5);
      } else if (emp) {
        // 바깥으로 튀는 방전
        const m = Settings.reducedFx ? 2 : 5;
        for (let i = 0; i < m; i++) {
          const a = Math.random() * TAU;
          const r = 12 + Math.random() * (10 + 22 * k);
          const mx = q.x + Math.cos(a + 0.3) * r * 0.6;
          const my = q.y + Math.sin(a + 0.3) * r * 0.6;
          g.lineStyle(1, i % 2 ? 0xffffff : 0x7af4ff, 0.4 + 0.6 * k).lineBetween(q.x + Math.cos(a) * 9, q.y + Math.sin(a) * 9, mx, my).lineBetween(mx, my, q.x + Math.cos(a) * r, q.y + Math.sin(a) * r);
        }
      }
    }
  }

  /** 2페이즈 방어벽: 몸 전체를 덮는 육각 전기막 */
  drawShield(): void {
    const g = this.h.fx();
    const el = this.h.elapsed();
    const cy = this.gy - 62;
    const al = 0.55 + 0.25 * Math.sin(el * 14);
    g.fillStyle(0x00c8ff, 0.1).fillEllipse(this.gx, cy, 180, 176);
    g.lineStyle(2.5, 0x7af4ff, al).strokeEllipse(this.gx, cy, 180, 176);
    g.lineStyle(1, 0x40d8ff, 0.3);
    for (let r = -4; r <= 4; r++)
      for (let c = -4; c <= 4; c++) {
        const x = c * 21 + (r & 1 ? 10.5 : 0);
        const y = r * 18;
        if ((x / 84) ** 2 + (y / 82) ** 2 > 0.92) continue;
        const pts = [0, 1, 2, 3, 4, 5].map((i) => ({ x: this.gx + x + Math.cos((i / 6) * TAU + Math.PI / 6) * 11, y: cy + y + Math.sin((i / 6) * TAU + Math.PI / 6) * 11 }));
        const w = Math.sin(el * 5 - Math.hypot(x, y) * 0.07);
        if (w > 0.6) g.fillStyle(0x9af8ff, (w - 0.6) * 0.5).fillPoints(pts, true);
        g.strokePoints(pts, true);
      }
    this.h.glow(this.gx, cy, 130, 0x00d8ff, 0.8);
  }

  /** 하던 스킬과 깔린 것을 모두 치운다 (보스 죽음·장면 시작·구역 이동) */
  clear(): void {
    this.sk = null;
    for (const z of this.zones) this.dropZone(z);
    this.zones = [];
    this.waves = [];
    this.lines = [];
    this.shots = [];
    this.dropHunters();
    if (this.layers) for (const o of Object.values(this.layers)) o.destroy();
    this.layers = null;
    this.legs?.destroy();
    this.legs = null;
    this.dust = [];
    this.pose = null;
  }
}
