import { WeaponBase } from './WeaponBase';
import type { Enemy } from '../entities/Enemy';
import { COLORS } from '../config';

/** 기본 빔 굵기 (블랙마켓 상향: 5 → 6.5) */
const BASE_W = 6.5;
/** 굴절 칩셋: 꺾인 빔 길이 */
const REFRACT_LEN = 320;

/** 레일건: 가장 체력이 많은 적을 향해 화면을 꿰뚫는 빔 */
export class Railgun extends WeaponBase {
  protected readonly tag = 'beam' as const;
  private beams: { x1: number; y1: number; x2: number; y2: number; w: number; life: number }[] = [];
  /** 신화 차지 샷: 충전 중이면 남은 시간과 조준 각도 */
  private charge = -1;
  private chargeAngles: number[] = [];
  private orbitT = 5;

  update(dt: number): void {
    const { player: p, fx } = this.ctx;
    const chargeShot = this.has('chargeShot');
    this.timer -= dt;
    if (this.charge >= 0) {
      this.charge -= dt;
      // 충전 중: 조준선이 점점 굵어진다
      const k = 1 - Math.max(0, this.charge);
      for (const a of this.chargeAngles) fx.lineStyle(1 + k * 3, COLORS.cyan, 0.2 + k * 0.5).lineBetween(p.x, p.y, p.x + Math.cos(a) * 700, p.y + Math.sin(a) * 700);
      if (this.charge < 0) {
        for (const a of this.chargeAngles) this.fire(a, 3);
        this.ctx.sfx('bosscharge');
        this.ctx.screenFlash(0xe8f7ff, 0.1, 120);
      }
    } else if (this.timer <= 0 && this.trigger) {
      {
        this.timer = this.interval;
        // 조준점(가까운 적) 방향으로. 여러 발이면 좁은 부채꼴
        const n = Math.max(1, this.cnt);
        const angles = Array.from({ length: n }, (_, i) => this.aimAngle + (i - (n - 1) / 2) * 0.08);
        p.attackPose(p.x + Math.cos(angles[0]) * 10, 0.2);
        p.attack(this.id, this.aimAngle);
        if (chargeShot) {
          this.charge = 1;
          this.chargeAngles = angles;
        } else {
          this.ctx.sfx('bosscharge');
          for (const a of angles) this.fire(a, 1);
        }
      }
    }
    // 신화: 궤도 레일 (화면을 가로지르는 거대 빔 3줄)
    if (this.has('orbitalRail') && (this.orbitT -= dt) <= 0) {
      this.orbitT = 5;
      const v = this.ctx.view();
      for (let i = 0; i < 3; i++) {
        const e = this.randomOnScreen();
        const cx = e ? e.x : v.x + Math.random() * v.width;
        const cy = e ? e.y : v.y + Math.random() * v.height;
        const a = Math.random() * Math.PI;
        const L = Math.hypot(v.width, v.height);
        const x1 = cx - Math.cos(a) * L;
        const y1 = cy - Math.sin(a) * L;
        const x2 = cx + Math.cos(a) * L;
        const y2 = cy + Math.sin(a) * L;
        const w = BASE_W * this.area * 2.5;
        this.hitLine(x1, y1, x2, y2, w, this.damage * 3);
        this.beams.push({ x1, y1, x2, y2, w, life: 0.35 });
      }
      this.ctx.screenFlash(0x00f0ff, 0.15, 200);
      this.ctx.sfx('netcrash');
    }
    for (const b of this.beams) {
      b.life -= dt;
      const a = Math.max(0, b.life / 0.25);
      fx.lineStyle(b.w * 2 + 4, COLORS.cyan, a * 0.18).lineBetween(b.x1, b.y1, b.x2, b.y2);
    }
    // 빔 빛: 가장 최근 빔 두 줄, 쏜 자리 가까이와 조금 먼 곳 두 군데
    for (const b of this.beams.slice(-2)) {
      const a = Math.max(0, b.life / 0.25);
      const len = Math.hypot(b.x2 - b.x1, b.y2 - b.y1) || 1;
      for (const d of [50, 200]) {
        const t = Math.min(1, d / len);
        this.ctx.glow(b.x1 + (b.x2 - b.x1) * t, b.y1 + (b.y2 - b.y1) * t, 110, COLORS.cyan, 1.6 * a);
      }
    }
    this.beams = this.beams.filter((b) => b.life > 0);
    this.tickEffects(dt, COLORS.orange);
  }

  /** 빔 그림: 가로로 이어지는 빔 조각을 길게 깔고 0.25초 동안 가늘어지며 사라진다 */
  private beamSprite(x: number, y: number, angle: number, len: number, w: number): void {
    const sc = this.ctx.phaser;
    if (!sc.textures.exists('fx_railgun_beam_1')) return;
    const b = sc.add.tileSprite(x, y, len, 10, 'fx_railgun_beam_1').setOrigin(0, 0.5).setRotation(angle).setDepth(18).setBlendMode(1);
    b.setScale(1, Math.max(0.6, w / 6));
    let t = 0;
    const ev = sc.time.addEvent({
      delay: 40,
      repeat: 6,
      callback: () => {
        t++;
        b.setTexture(t % 2 ? 'fx_railgun_beam_2' : 'fx_railgun_beam_1');
        b.setScale(1, Math.max(0.2, (w / 6) * (1 - t / 7)));
        b.tilePositionX -= 6;
        if (t >= 7) {
          b.destroy();
          ev.remove();
        }
      },
    });
  }

  /** 빔 한 줄과 신화 십자 포화 */
  private fire(a: number, mul: number): void {
    this.beam(a, mul);
    if (this.has('crossfire')) for (let k = 1; k < 4; k++) this.beam(a + (k * Math.PI) / 2, mul);
  }

  private beam(angle: number, mul: number): void {
    const p = this.ctx.player;
    const w = BASE_W * this.area * mul;
    const x2 = p.x + Math.cos(angle) * 700;
    const y2 = p.y + Math.sin(angle) * 700;
    const amp = this.has('piercingAmp');
    const weak = this.has('weakSpot');
    let kill: Enemy | null = null;
    const hit = this.hitLine(
      p.x,
      p.y,
      x2,
      y2,
      w,
      (e: Enemy, n) => {
        this.ctx.playFx('railgun_impact', e.x, e.y, { angle });
        let d = this.damage * mul * (amp ? Math.min(2, 1 + 0.15 * n) : 1);
        // 전설: 약점 저격
        if (weak && e.hp >= e.maxHp * 0.5) d *= 1.5;
        return d;
      },
      (e, killed) => {
        if (killed && !kill) kill = e;
      },
    );
    // 무기 전용 칩셋 굴절: 빔이 적을 처치하면 그 자리에서 가장 가까운 적 쪽으로 꺾임 (최대 r번)
    const bends = Math.floor(this.wc('r'));
    if (bends > 0 && kill) this.refract(kill as Enemy, bends, new Set(hit), w, mul);
    this.beams.push({ x1: p.x, y1: p.y, x2, y2, w, life: 0.25 });
    this.beamSprite(p.x, p.y, angle, 700, w);
    // 전설: 과열 잔상 (2초 동안 타는 선)
    if (this.has('heatTrail')) this.addZone(p.x, p.y, x2, y2, Math.max(3, w * 0.6), 2, this.damage * 0.2, COLORS.orange);
  }

  /** 굴절 빔: from 자리에서 가장 가까운 (안 맞은) 적 쪽으로 REFRACT_LEN px. 이 빔도 처치하면 남은 횟수만큼 또 꺾임 */
  private refract(from: Enemy, left: number, done: Set<Enemy>, w: number, mul: number): void {
    const x = from.x;
    const y = from.y;
    const t = this.nearest(x, y, REFRACT_LEN, done);
    if (!t) return;
    const a = Math.atan2(t.y - y, t.x - x);
    const x2 = x + Math.cos(a) * REFRACT_LEN;
    const y2 = y + Math.sin(a) * REFRACT_LEN;
    let kill: Enemy | null = null;
    const hit = this.hitLine(x, y, x2, y2, w, this.damage * mul, (e, killed) => {
      if (done.has(e)) return;
      if (killed && !kill) kill = e;
    });
    for (const e of hit) done.add(e);
    this.beams.push({ x1: x, y1: y, x2, y2, w, life: 0.25 });
    this.beamSprite(x, y, a, REFRACT_LEN, w);
    if (left > 1 && kill) this.refract(kill as Enemy, left - 1, done, w, mul);
  }

  /** 화면 안에서 지금 체력이 가장 많은 적 n명 */
  private toughest(n: number): Enemy[] {
    const out: Enemy[] = [];
    for (const e of this.ctx.enemies) {
      if (!e.active || !this.ctx.onScreen(e.x, e.y)) continue;
      out.push(e);
    }
    out.sort((a, b) => b.hp - a.hp);
    return out.slice(0, n);
  }
}
