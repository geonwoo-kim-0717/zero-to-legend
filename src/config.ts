export const VIEW_W = 640;
export const VIEW_H = 360;

export const PLAYER = {
  speed: 112,
  maxHp: 100,
  radius: 6,
  pickupRadius: 48,
  hurtInvuln: 0.6,
  /** 보스 몸통·돌진에 맞은 뒤의 무적 시간: 연속 돌진에 한 번에 녹지 않고 빠져나올 틈 */
  bossHurtInvuln: 1.2,
  /** 기본 이동 속도의 배수. 기본 속도를 140→112로 낮출 때 대시 거리(73.5px)는 그대로 두려고 3.5→4.375 */
  dashSpeedMul: 4.375,
  dashTime: 0.15,
  dashInvuln: 0.2,
  dashCooldown: 3,
  /** 대시 예약: 재사용 대기가 이만큼(초) 남았을 때 누른 대시는 대기가 끝나는 순간 나간다 */
  dashBuffer: 0.3,
};

export const MAX_ENEMIES = 600;
export const GRID_CELL = 48;

export const COLORS = {
  cyan: 0x00f0ff,
  magenta: 0xff2bd6,
  yellow: 0xfff23a,
  orange: 0xff8a1f,
  green: 0x39ff88,
  bg: 0x07060f,
  gridLine: 0x2a1747,
};

/** 공간 분할 질의 시 여유 반경 (가장 큰 적인 보스 반지름 이상: 바실리 36 × bossScale 1.3 ≈ 47) */
export const MAX_ENEMY_RADIUS = 48;

/** 실제 캔버스는 논리 해상도의 2배로 그려 글자를 선명하게 한다 */
export const ZOOM = 2;
