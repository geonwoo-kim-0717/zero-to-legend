import Phaser from 'phaser';
import { WeaponBase } from './WeaponBase';
import { COLORS } from '../config';
import { ra, rs } from './rangeFx';
import type { Enemy } from '../entities/Enemy';

const BASE_ORBIT = 60;
/** 드론 판정 반경 (그림 8px보다 조금 넉넉하게) */
const HIT_R = 8;
/** 드론 레이저 색 (사용자 결정: 빨간 레이저) */
const LASER_RED = 0xff2a3a;
/** 드론 눈 밝기 (움짤 30장, 0~1): 눈 빛 세기에 씀 */
const EYE = [0.16, 0.14, 0.16, 0.14, 0.1, 0.05, 0, 0.03, 0.76, 0.9, 0.89, 0.96, 0.96, 0.92, 0.9, 0.85, 0.83, 0.81, 0.71, 0.71, 0.78, 0.9, 0.94, 0.97, 1, 0.98, 0.96, 0.96, 0.88, 0.82];

interface Zap {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

export class HackDrone extends WeaponBase {
  protected readonly tag = 'electric' as const;
  private angle = 0;
  private sprites: Phaser.GameObjects.Image[] = [];
  /** 적마다 다음에 맞을 수 있는 시각. 드론이 닿는 순간 바로 맞고, 같은 적은 공격 간격마다 한 번 */
  private readonly nextHit = new Map<Enemy, number>();
  private clock = 0;
  private pruneT = 2;
  /** 지난 프레임의 드론 위치 (빠르게 돌 때 사이를 건너뛰지 않도록 이어서 검사) */
  private prev: { x: number; y: number }[] = [];
  private readonly spreadBuf: Enemy[] = [];
  private zaps: Zap[] = [];
  private seekT = 1.5;
  private crashT = 10;
  /** 전설 자폭 드론: 다음 자폭까지 남은 시간, 자폭한 드론이 다시 생길 때까지 남은 시간 */
  private boomT = 1;
  private gone: number[] = [];
  private boomNext = 0;

  private get droneCount(): number {
    // 개편 2-2: 기계 2단계 드론 +n
    return this.cnt * (this.has('swarm') ? 2 : 1) + (this.ctx.mod('syn.mech2')?.n ?? 0);
  }

  protected onLevel(): void {
    this.syncSprites();
  }

  // ── 원거리 레이저: 드론 저격망 조합(해킹 드론 + 타겟팅 아이), 택티컬 OS 2줄(표식된 적만) ──
  private snipeT = 0;
  private beams: { x1: number; y1: number; x2: number; y2: number; life: number }[] = [];
  private readonly snipeBuf: Enemy[] = [];

  private snipe(dt: number, n: number, orbit: number, dmg: number): void {
    const combo = this.ctx.mod('combo.droneScanner');
    const focus = !!this.ctx.mod('tactical.focus');
    const fx = this.ctx.fx;
    const gfx = this.ctx.groundFx;
    for (const b of this.beams) {
      b.life -= dt;
      const a = Math.max(0, b.life / 0.12);
      // 빨간 레이저 (사용자 결정): 바깥 번짐 + 밝은 심 + 맞은 자리 빛
      fx.lineStyle(3, LASER_RED, a * 0.35).lineBetween(b.x1, b.y1, b.x2, b.y2);
      fx.lineStyle(1, 0xffd0d0, a).lineBetween(b.x1, b.y1, b.x2, b.y2);
      this.ctx.glow(b.x2, b.y2, 50, LASER_RED, 1.3 * a);
    }
    this.beams = this.beams.filter((b) => b.life > 0);
    if ((!combo && !focus) || (this.snipeT -= dt) > 0) return;
    this.snipeT = combo?.gap ?? 1;
    const range = combo?.range ?? 150;
    const pct = (combo?.pct ?? 60) / 100;
    const p = this.ctx.player;
    for (let i = 0; i < n; i++) {
      if ((this.gone[i] ?? 0) > 0) continue;
      const a = this.angle + (i / n) * Math.PI * 2;
      const x = p.x + Math.cos(a) * orbit;
      const y = p.y + Math.sin(a) * orbit;
      if (this.ctx.jammed(x, y)) continue;
      // 표식된 적 먼저, 조합이 있으면 그다음 가까운 적 (택티컬 2줄만이면 표식된 적만)
      let best: Enemy | null = null;
      let bd = range * range;
      let bestMarked = false;
      for (const e of this.ctx.grid.query(x, y, range, this.snipeBuf)) {
        if (!e.active) continue;
        const marked = this.ctx.isMarked(e);
        if (!marked && !combo) continue;
        const d = (e.x - x) ** 2 + (e.y - y) ** 2;
        if (d > range * range) continue;
        if ((marked && !bestMarked) || ((marked === bestMarked) && d < bd)) {
          best = e;
          bd = d;
          bestMarked = marked;
        }
      }
      if (!best) continue;
      if (this.beams.length < 30) this.beams.push({ x1: x, y1: y, x2: best.x, y2: best.y, life: 0.12 });
      this.ctx.damage(best, dmg * pct, this.tag);
    }
  }

  private syncSprites(): void {
    while (this.sprites.length < this.droneCount) {
      // 해킹 드론 그림 (사용자 시안, 16px). 어두운 몸체라 더하기 섞기 없이 그대로
      this.sprites.push(this.ctx.phaser.add.image(0, 0, 'hackdrone_anim', '0').setDepth(18));
    }
  }

  private poseCd = 0;

  update(dt: number): void {
    // 보조무기: 사거리 안에 적이 오면 자동으로 켜져 정해진 시간 동안만 드론이 돈다
    if (!this.activeWindow(dt)) {
      for (const sp of this.sprites) sp.setVisible(false);
      this.prev.length = 0;
      return;
    }
    if (this.sprites.length < this.droneCount) this.syncSprites();
    const { player: p, fx } = this.ctx;
    const gfx = this.ctx.groundFx;
    this.angle += this.s.speed * (this.ctx.overdrive ? 2 : 1) * dt;
    const orbit = BASE_ORBIT * this.area;
    const n = this.droneCount;
    const dmg = this.damage;
    // 러너 공격 자세: 드론 궤도 안에 적이 있으면 0.9초마다 잠깐 공격 그림
    if ((this.poseCd -= dt) <= 0) {
      const reach = (orbit + 8) ** 2;
      for (const e of this.ctx.enemies) {
        if (e.active && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < reach) {
          p.attackPose(p.x + Math.cos(this.angle) * orbit, 0.2);
          this.poseCd = 0.9;
          break;
        }
      }
    }

    this.clock += dt;
    const gap = this.interval;
    if ((this.pruneT -= dt) <= 0) {
      this.pruneT = 2;
      for (const [e, t] of this.nextHit) if (!e.active || t < this.clock) this.nextHit.delete(e);
    }
    const canHit = (e: Enemy) => {
      if ((this.nextHit.get(e) ?? -1) > this.clock) return false;
      this.nextHit.set(e, this.clock + gap);
      return true;
    };
    // 전설 방어 궤도: 궤도 표시 (탄 차단·밀어내기는 드론 몸에 닿은 것만, 아래 드론마다 처리)
    if (this.has('defenseOrbit')) {
      const pulse = 0.25 + Math.sin(this.angle * 3) * 0.08;
      gfx.fillStyle(COLORS.cyan, ra(0.06)).fillCircle(p.x, p.y, orbit + 6);
      gfx.lineStyle(2, COLORS.cyan, rs(pulse)).strokeCircle(p.x, p.y, orbit);
    }
    const jamT = this.wc('t');
    if (this.prev.length !== n) this.prev = [];
    for (let i = 0; i < n; i++) {
      const a = this.angle + (i / n) * Math.PI * 2;
      const x = p.x + Math.cos(a) * orbit;
      const y = p.y + Math.sin(a) * orbit;
      // 자폭한 드론은 잠깐 비었다가 다시 생김
      if ((this.gone[i] ?? 0) > 0) {
        this.gone[i] -= dt;
        this.sprites[i].setVisible(false);
        this.prev[i] = { x, y };
        continue;
      }
      // 드론 그림은 돌지 않고 궤도만 돎 (사용자 결정). 붉은 눈 깜빡임(10fps 30장)에 맞춰 붉은 빛
      const fr = (Math.floor(this.clock * 10) + i * 7) % 30;
      this.sprites[i].setVisible(true).setPosition(x, y).setFrame(String(fr));
      this.ctx.glow(x, y, 42, LASER_RED, 0.35 + 0.9 * EYE[fr]);
      const pv = this.prev[i] ?? { x, y };
      this.prev[i] = { x, y };
      // 해킹 방벽 드론 근처에서는 드론이 먹통
      const jam = this.ctx.jammed(x, y);
      if (jam) this.sprites[i].setTint(0x39ff88);
      else this.sprites[i].clearTint();
      if (jam) continue;
      // 전설: 방어 궤도 — 드론 몸(+약간의 여유)에 닿은 적 탄만 지움
      if (this.has('defenseOrbit')) {
        this.ctx.blockEnemyBullets(x, y, HIT_R + 3);
        // 드론 몸에 닿은 적만 플레이어 바깥쪽으로 밀어냄
        for (const e of this.ctx.grid.query(x, y, HIT_R + 30, this.spreadBuf)) {
          if (!e.active || e.isBoss) continue;
          const rr = HIT_R + e.radius;
          if ((e.x - x) ** 2 + (e.y - y) ** 2 > rr * rr) continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
          const k = 60 * dt * this.ctx.ccMul(e);
          e.x += ((e.x - p.x) / d) * k;
          e.y += ((e.y - p.y) / d) * k;
        }
      }
      // 지난 위치에서 지금 위치까지 몇 군데를 나눠 검사 (빠르게 돌아도 지나친 적을 놓치지 않음)
      const steps = Math.min(4, Math.max(1, Math.ceil(Math.hypot(x - pv.x, y - pv.y) / HIT_R)));
      for (let k = 1; k <= steps; k++) this.hitCircle(
        pv.x + ((x - pv.x) * k) / steps,
        pv.y + ((y - pv.y) * k) / steps,
        HIT_R,
        dmg,
        canHit,
        (e, killed) => {
          // 닿아서 주는 피해는 원래 방전 그림 (빨간 레이저는 원거리 공격 조건에서만, 사용자 결정)
          this.ctx.playFx('hackDrone_zap', e.x, e.y);
          // 무기 전용 칩셋 교란: 닿은 원거리 적은 t초 동안 쏘지 못함 (다음 사격까지 남은 시간을 늘림)
          if (jamT > 0 && !killed) e.cd = Math.max(e.cd, jamT);
          // 전설: 방어 궤도 — 바깥으로 밀어냄
          if (this.has('defenseOrbit') && !killed && !e.isBoss) {
            const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
            const k = 14 * this.ctx.ccMul(e);
            e.x += ((e.x - p.x) / d) * k;
            e.y += ((e.y - p.y) / d) * k;
          }
        },
      );
    }

    this.snipe(dt, n, orbit, dmg);

    // 전설: 자폭 드론 — 1초마다 드론 1기가 가장 가까운 적에게 돌진해 자폭(피해 ×5), 0.8초 뒤 다시 생김
    if (this.has('kamikazeDrone') && (this.boomT -= dt) <= 0) {
      this.boomT = 1;
      const t = this.nearest(p.x, p.y, 320);
      if (t) {
        let i = -1;
        for (let k = 0; k < n; k++) {
          const j = (this.boomNext + k) % n;
          if ((this.gone[j] ?? 0) <= 0) {
            i = j;
            break;
          }
        }
        if (i >= 0) {
          this.boomNext = (i + 1) % n;
          this.gone[i] = 0.8;
          const a = this.angle + (i / n) * Math.PI * 2;
          const sx = p.x + Math.cos(a) * orbit;
          const sy = p.y + Math.sin(a) * orbit;
          this.ctx.fireBullet(sx, sy, Math.atan2(t.y - sy, t.x - sx), 340, dmg * 5, {
            target: t,
            texture: 'hackdrone_art',
            upright: true,
            pierce: 0,
            turnRate: 14,
            life: 1.2,
            tag: this.tag,
            onHit: (e) => {
              this.ctx.burst(e.x, e.y, COLORS.green, 10);
              this.ctx.playFx('hackDrone_zap', e.x, e.y);
              // 자폭 폭발 빛
              if (this.beams.length < 30) this.beams.push({ x1: e.x, y1: e.y, x2: e.x, y2: e.y, life: 0.12 });
            },
          });
        }
      }
    }
    // 신화: 드론 군집 — 주기적으로 먼 적에게 돌격하는 드론 발사
    if (this.has('swarm') && (this.seekT -= dt) <= 0) {
      this.seekT = 1.5;
      const list = this.ctx.enemies;
      for (let t = 0; t < 12 && list.length; t++) {
        const e = list[(Math.random() * list.length) | 0];
        if (e.active && this.ctx.onScreen(e.x, e.y)) {
          this.ctx.fireBullet(p.x, p.y, Math.atan2(e.y - p.y, e.x - p.x), 300, dmg * 3, { target: e, texture: 'hackdrone_art', upright: true, pierce: 1, turnRate: 10 });
          break;
        }
      }
    }
    // 신화: 넷 붕괴
    if (this.has('netCrash') && (this.crashT -= dt) <= 0) {
      this.crashT = 10;
      this.ctx.sfx('netcrash');
      this.ctx.screenFlash(0x00f0ff, 0.25, 250);
      for (const e of this.ctx.enemies) {
        if (!e.active || !this.ctx.onScreen(e.x, e.y)) continue;
        this.ctx.stun(e, 2);
        this.ctx.damage(e, dmg * 5, this.tag);
      }
    }

    for (const z of this.zaps) {
      z.life -= dt;
      fx.lineStyle(1.5, COLORS.green, Math.max(0, z.life / 0.2)).lineBetween(z.x1, z.y1, z.x2, z.y2);
    }
    this.zaps = this.zaps.filter((z) => z.life > 0);
  }

  destroy(): void {
    for (const s of this.sprites) s.destroy();
  }
}
