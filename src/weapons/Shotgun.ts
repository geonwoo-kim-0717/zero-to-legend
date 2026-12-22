import { WeaponBase } from './WeaponBase';
import type { Enemy } from '../entities/Enemy';
import { COLORS } from '../config';

/** 기본 넉백 거리 */
const KNOCK = 12;
/** 처음 맞은 뒤 넉백까지 (같은 발사의 산탄이 몰려 맞을 시간) */
const KNOCK_DELAY = 0.06;
const SPREAD = 0.6;
/** 근거리 사냥 거리 */
const CLOSE = 60;

/** 스캐터 샷건: 가까운 적 방향으로 관통 산탄을 부채꼴로 */
export class Shotgun extends WeaponBase {
  private again = -1;
  private lastAngle = 0;
  /**
   * 넉백은 적마다 발사당 한 번: 처음 맞은 뒤 KNOCK_DELAY 지나서 민다 (같은 발사의 다른 산탄이 마저 맞게).
   * 예전엔 발사 0.15초 뒤 한꺼번에 처리해, 그보다 늦게(약 48px 밖) 맞은 적은 넉백이 빠졌다.
   */
  private knocks: { t: number; dmg: number; crashed: Set<Enemy>; hits: Map<Enemy, { a: number; d: number; t: number; done?: boolean }> }[] = [];
  private crashBuf: Enemy[] = [];

  update(dt: number): void {
    this.timer -= dt;
    this.tickEffects(dt, COLORS.orange);
    const crash = this.wc('c');
    for (const k of this.knocks) {
      k.t -= dt;
      const hitBy = k.crashed;
      for (const [e, v] of k.hits) {
        if (v.done || (v.t -= dt) > 0) continue;
        v.done = true;
        if (!e.active) continue;
        const m = this.ctx.ccMul(e);
        e.x += Math.cos(v.a) * v.d * m;
        e.y += Math.sin(v.a) * v.d * m;
        // 무기 전용 칩셋 충돌: 밀려난 적이 다른 적과 부딪히면 둘 다 피해 (발사마다 적 하나에 한 번)
        if (crash > 0 && m > 0 && !hitBy.has(e)) {
          for (const o of this.ctx.grid.query(e.x, e.y, 40, this.crashBuf)) {
            if (o === e || !o.active || hitBy.has(o) || (o.x - e.x) ** 2 + (o.y - e.y) ** 2 > (e.radius + o.radius) ** 2) continue;
            const dmg = (k.dmg * crash) / 100;
            hitBy.add(e).add(o);
            this.ctx.burst((e.x + o.x) / 2, (e.y + o.y) / 2, COLORS.orange, 4);
            this.ctx.damage(e, dmg);
            this.ctx.damage(o, dmg);
            break;
          }
        }
      }
    }
    this.knocks = this.knocks.filter((k) => k.t > 0);
    if (this.again > 0 && (this.again -= dt) <= 0) this.volley(this.lastAngle);
    if (this.timer > 0 || !this.trigger) return;
    this.timer = this.interval;
    // 조준점(가까운 적) 방향으로
    this.lastAngle = this.aimAngle;
    this.ctx.player.attackPose(this.ctx.player.x + Math.cos(this.lastAngle) * 10, 0.15);
    this.ctx.player.attack(this.id, this.lastAngle);
    this.volley(this.lastAngle);
    // 신화: 이중 장전
    if (this.has('doubleTap')) this.again = 0.2;
  }

  private volley(angle: number): void {
    const p = this.ctx.player;
    const fire = this.has('dragonBreath');
    const close = this.has('closeHunt');
    const shrapnel = this.has('shrapnel');
    const dmg = this.damage;
    this.ctx.sfx('shotgun');
    this.ctx.playFx('shotgun_blast', p.x + Math.cos(angle) * 6, p.y + Math.sin(angle) * 6, { angle, originX: 0 });
    // 산탄 수명(최대 0.7초)이 끝나고 넉백까지 처리할 때까지 유지
    const vol = { t: 0.7 + KNOCK_DELAY + 0.05, dmg, crashed: new Set<Enemy>(), hits: new Map<Enemy, { a: number; d: number; t: number; done?: boolean }>() };
    this.knocks.push(vol);
    const onHit = (a: number, knock: number) => (e: Enemy, killed: boolean) => {
      // 전설: 근거리 사냥 (가까운 적에게 ×1.6)
      if (close && !killed && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < CLOSE * CLOSE) killed = this.ctx.damage(e, dmg * 0.6);
      // 신화: 파편 분열
      if (shrapnel) for (let k = 0; k < 3; k++) this.ctx.fireBullet(e.x, e.y, Math.random() * Math.PI * 2, 260, dmg * 0.4, { life: 0.25, turnRate: 0 });
      if (killed) return;
      // 전설: 드래곤 브레스
      if (fire) this.addDot(e, 2, dmg * 0.6);
      // 기본 넉백 (보스 제외): 발사가 끝난 뒤 한 번에
      if (!e.isBoss && !vol.hits.has(e)) vol.hits.set(e, { a, d: knock, t: KNOCK_DELAY });
    };
    // 전설: 슬러그 탄 — 산탄 대신 관통하는 큰 탄 1발 (피해 = 1발 피해 × 산탄 수)
    if (this.has('slug')) {
      const k = this.has('flechette') ? 4 : 1;
      for (let i = 0; i < k; i++) {
        const a = angle + (i * Math.PI * 2) / k;
        this.ctx.fireBullet(p.x, p.y, a, this.s.speed * 1.2, dmg * this.cnt, {
          pierce: 999,
          falloff: false,
          texture: 'fx_shotgun_pellet_1',
          life: 0.7,
          turnRate: 0,
          radius: 7,
          scale: 2.4,
          onHit: onHit(a, KNOCK * 2),
        });
      }
      return;
    }
    // 신화 플레셰트 폭풍: 사방 360도로 두 배
    const ring = this.has('flechette');
    const n = ring ? this.cnt * 2 : this.cnt;
    for (let i = 0; i < n; i++) {
      const a = ring ? angle + (i / n) * Math.PI * 2 : angle + (n > 1 ? (i / (n - 1) - 0.5) * SPREAD : 0) + (Math.random() - 0.5) * 0.06;
      this.ctx.fireBullet(p.x, p.y, a, this.s.speed * (0.9 + Math.random() * 0.2), dmg, {
        pierce: this.s.pierce,
        texture: 'fx_shotgun_pellet_1',
        life: 0.6,
        turnRate: 0,
        onHit: onHit(a, KNOCK),
      });
    }
  }
}
