import type Phaser from 'phaser';

/**
 * 포탑 그림 (사용자 시안): 받침(turret_base, 26×22, 검은 테두리 1px 포함) 위에 머리(turret_head_00..15, 27×27)를 얹는다.
 * 머리는 그림 전체를 돌리지 않고 16방향 그림 중 조준 방향에 가장 가까운 것을 고른다 (회전 영상에서 뽑음, 00 = 오른쪽, 시계 방향 22.5°씩).
 * 포탑 자리(x, y)는 바닥 기준: 받침 밑변은 y + 9, 머리 회전 중심은 받침 위 고리보다 3px 위 (y - 12, 사용자 결정).
 */
export const TURRET_HEAD_DY = -12;
/** 머리 회전 중심에서 포구까지 */
export const TURRET_MUZZLE = 11;
const DIRS = 16;

export interface TurretArt {
  base: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
}

export function makeTurretArt(scene: Phaser.Scene, x: number, y: number, depth = 9): TurretArt {
  const base = scene.add.image(x, y + 9, 'turret_base').setOrigin(0.5, 1).setDepth(depth);
  const head = scene.add.image(x, y + TURRET_HEAD_DY, 'turret_head_00').setDepth(depth + 0.01);
  return { base, head };
}

export function moveTurretArt(t: TurretArt, x: number, y: number): void {
  t.base.setPosition(x, y + 9);
  t.head.setPosition(x, y + TURRET_HEAD_DY);
}

/** 조준 각(라디안, 화면 기준 오른쪽 0·아래 +)에 맞는 머리 그림 */
export function aimTurretArt(t: TurretArt, a: number): void {
  const i = ((Math.round((a / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  t.head.setTexture(`turret_head_${String(i).padStart(2, '0')}`);
}

/** 포구 위치 (발사 그림·탄·빛) */
export function turretMuzzle(x: number, y: number, a: number): { x: number; y: number } {
  return { x: x + Math.cos(a) * TURRET_MUZZLE, y: y + TURRET_HEAD_DY + Math.sin(a) * TURRET_MUZZLE };
}

export function tintTurretArt(t: TurretArt, color: number): void {
  t.base.setTint(color);
  t.head.setTint(color);
}

export function alphaTurretArt(t: TurretArt, a: number): void {
  t.base.setAlpha(a);
  t.head.setAlpha(a);
}

export function destroyTurretArt(t: TurretArt): void {
  t.base.destroy();
  t.head.destroy();
}
