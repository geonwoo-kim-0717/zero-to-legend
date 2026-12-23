import gameData from '../data/game.json';

/**
 * 보스(코박) 행동 선택 (유틸리티 AI). 블랙 실드 SquadBrain과 같은 방식:
 * 행동마다 상황을 0~1 반응곡선으로 만들어 곱하고 가중치를 곱한 점수 중 가장 높은 행동을 고른다.
 * 걷는 동안 think초마다 다시 판단한다. 공격은 지난 공격 뒤 시간(준비도)이 차야 점수가 오른다.
 */

export type BossAct = 'walk' | 'charge' | 'hook' | 'slam' | 'summon';

export interface BossSense {
  /** 플레이어까지 거리 (px) */
  d: number;
  /** 플레이어 체력 비율 0~1 */
  playerHp: number;
  /** 플레이어 이동 속도 비율 0~1 (최고 이동 속도 대비) */
  moving: number;
  /** 플레이어가 보스에게서 멀어지는 속도 비율 0~1 */
  fleeing: number;
  /** 플레이어 대시가 재사용 대기 중인지 (방금 대시를 써서 피할 수단이 없음) */
  dashSpent: boolean;
  /** 지난 공격 뒤 지난 시간 (초) */
  sinceAttack: number;
  /** 지난 소환 뒤 지난 시간 (초) */
  sinceSummon: number;
  /** 살아 있는 부하 비율 0~1 (목표 수 대비) */
  minions: number;
  /** 분노 배율 (속도·예고용) */
  rage: number;
  /** 분노 중인지 (공격 준비가 maxGap2초에 다 참) */
  p2: boolean;
  /** 지금 하던 행동 (관성 가산점용) */
  current: BossAct;
  /** 지금 콤보로 이어 쓸 수 있는 공격 (공격 준비도를 기다리지 않음) */
  combo?: string[];
  /** 직전에 쓴 공격 (반복 억제용) */
  last?: string;
}

const B = gameData.bossBrain;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ramp = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
const band = (x: number, lo: number, hi: number, soft: number) => (x < lo ? ramp(x, lo - soft, lo) : x > hi ? ramp(x, hi + soft, hi) : 1);

export function scoreBoss(s: BossSense): Record<BossAct, number> {
  // 공격 준비도: 지난 공격이 끝난 뒤 minGap까지 0, maxGap에서 1 (분노면 maxGap2에서 1)
  const ready = ramp(s.sinceAttack, B.minGap, s.p2 ? B.maxGap2 : B.maxGap);
  // 마무리 욕심: 플레이어 체력이 낮을수록
  const finish = clamp01(1 - s.playerHp) ** 1.5;
  // 노리기 좋은 때: 멈춰 있거나 방금 대시를 써서 피할 수단이 없을 때
  const opening = Math.max(1 - s.moving, s.dashSpent ? 1 : 0);
  const R = B.range;
  const charge = band(s.d, 0, R.chargeMax, R.soft) * ready * (1 - 0.6 * s.fleeing) * (0.8 + 0.2 * finish) * B.w.charge;
  // 갈고리: 체력 낮은 플레이어를 끌어와 마무리
  const hook = band(s.d, R.hookMin, R.hookMax, R.soft) * ready * (0.6 + 0.4 * opening) * (0.7 + 0.3 * finish) * B.w.hook;
  // 점프: 멀리 도망가는 플레이어를 따라잡는다
  const slam = ramp(s.d, R.slamMin, R.slamMin + R.soft * 2) * ready * (0.6 + 0.4 * Math.max(opening, s.fleeing)) * (0.8 + 0.2 * finish) * B.w.slam;
  // 소환: 부하가 적을수록, 지난 소환 뒤 시간이 지날수록
  const summon = ramp(s.sinceSummon, B.summonMin, B.summonMax) * (1 - s.minions) ** 1.5 * B.w.summon;
  // 걷기: 기본값 (공격 준비가 덜 됐을수록 높음)
  // 콤보: 방금 끝난 공격에 이어 쓸 공격은 준비도 대신 거리만 보고 콤보 가중치로 (거리가 맞으면 거의 확정)
  const C = s.p2 ? B.combo.weight2 : B.combo.weight;
  const cb = s.combo ?? [];
  // 콤보가 열려 있으면 걷기는 combo.walk로 (콤보 점수가 이 값을 넘어야 이어짐)
  const walk = (cb.length ? B.combo.walk : B.walkBase + B.walkIdle * (1 - ready)) * B.w.walk;
  // 콤보일 때 거리 조건은 combo.range (평소보다 넓게: 갈고리가 빗나간 중간 거리에서도 돌진·점프 중 하나가 맞도록)
  const CR = B.combo.range.kovac as Record<string, number[]>;
  const comboOf = (a: BossAct, v: number) => (cb.includes(a) && CR[a] ? Math.max(v, band(s.d, CR[a][0], CR[a][1], B.combo.range.soft) * C) : v);
  return {
    walk: clamp01(walk),
    charge: clamp01(comboOf('charge', charge)),
    hook: clamp01(comboOf('hook', hook)),
    slam: clamp01(comboOf('slam', slam)),
    summon: clamp01(summon),
  };
}

export function pickBoss(s: BossSense): { act: BossAct; scores: Record<BossAct, number> } {
  const scores = scoreBoss(s);
  const act = pickMixed(scores, s.current, s.last, (s.combo ?? []).length > 0, ['charge', 'hook', 'slam'] as const);
  return { act, scores };
}

// ─── 바실리(최종 보스) ───
export type BasiliAct = 'walk' | 'gatling' | 'charge' | 'call' | 'stomp' | 'focus';

export interface BasiliSense {
  d: number;
  playerHp: number;
  moving: number;
  fleeing: number;
  dashSpent: boolean;
  sinceAttack: number;
  /** 지난 호출 뒤 지난 시간 (초) */
  sinceCall: number;
  /** 지난 집중 사격 뒤 지난 시간 (초) */
  sinceFocus: number;
  /** 살아 있는 호위 수 */
  guards: number;
  /** 2페이즈인지 (공격 준비가 maxGap2초에 다 참) */
  p2: boolean;
  /** 지난번에 쓴 공격 (같은 공격 연속 억제) */
  last: BasiliAct;
  current: BasiliAct;
  /** 지금 콤보로 이어 쓸 수 있는 공격 */
  combo?: string[];
}

export function pickBasili(s: BasiliSense): { act: BasiliAct; scores: Record<BasiliAct, number> } {
  const Z = B.basili;
  const ready = ramp(s.sinceAttack, B.minGap, s.p2 ? B.maxGap2 : B.maxGap);
  const finish = clamp01(1 - s.playerHp) ** 1.5;
  const opening = Math.max(1 - s.moving, s.dashSpent ? 1 : 0);
  const R = Z.range;
  // 개틀링: 중간~먼 거리, 멈춰 있거나 대시를 막 썼을 때
  const gatling = band(s.d, R.gatlingMin, R.gatlingMax, R.soft) * ready * (0.6 + 0.4 * opening) * Z.w.gatling;
  // 박치기: 가까울 때, 도망치는 중이면 내려감
  const charge = band(s.d, 0, R.chargeMax, R.soft) * ready * (1 - 0.6 * s.fleeing) * (0.8 + 0.2 * finish) * Z.w.charge;
  // 발구르기: 아주 가까이 붙었을 때 (밀어내기)
  const stomp = band(s.d, 0, R.stompMax, R.soft) * ready * (0.8 + 0.2 * finish) * Z.w.stomp;
  // 집중 사격(2페이즈): 어느 거리든 가끔, 끝나면 큰 빈틈
  const focus = s.p2 ? band(s.d, 0, R.focusMax, R.soft) * ready * ramp(s.sinceFocus, Z.focusMin, Z.focusMax) * Z.w.focus : 0;
  // 호출: 호위가 모두 죽었고 지난 호출 뒤 충분히 지났을 때
  const call = s.guards > 0 ? 0 : ramp(s.sinceCall, Z.callMin, Z.callMax) * Z.w.call;
  const walk = ((s.combo ?? []).length ? B.combo.walk : B.walkBase + B.walkIdle * (1 - ready)) * B.w.walk;
  const scores: Record<BasiliAct, number> = { walk: clamp01(walk), gatling: clamp01(gatling), charge: clamp01(charge), call: clamp01(call), stomp: clamp01(stomp), focus: clamp01(focus) };
  if (s.last !== 'walk' && s.last !== 'call') scores[s.last] *= Z.repeat;
  // 콤보: 방금 끝난 공격에 이어 쓸 공격은 준비도·연속 억제 대신 거리만 보고 콤보 가중치로
  const cb = s.combo ?? [];
  const C = s.p2 ? B.combo.weight2 : B.combo.weight;
  const CR = B.combo.range.basili as Record<string, number[]>;
  for (const a of cb as BasiliAct[]) if (CR[a]) scores[a] = clamp01(Math.max(scores[a], band(s.d, CR[a][0], CR[a][1], B.combo.range.soft) * C));
  // 연속 억제(repeat)는 위 점수에 이미 들어 있어 직전 공격은 넘기지 않는다
  const act = pickMixed(scores, s.current, undefined, cb.length > 0, ['gatling', 'charge', 'stomp', 'focus'] as const);
  return { act, scores };
}

// ─── 그레고르(2챕터 중간보스) ───
export type GregorAct = 'walk' | 'charge' | 'sweep' | 'drop' | 'summon' | 'magnet' | 'throw';

export interface GregorSense {
  d: number;
  playerHp: number;
  moving: number;
  fleeing: number;
  dashSpent: boolean;
  sinceAttack: number;
  sinceSummon: number;
  /** 살아 있는 부하 비율 0~1 */
  minions: number;
  /** 분노 중인지 (공격 준비가 maxGap2초에 다 참, 콤보 가중치 weight2) */
  p2: boolean;
  current: GregorAct;
  /** 지금 콤보로 이어 쓸 수 있는 공격 */
  combo?: string[];
  /** 직전에 쓴 공격 (반복 억제용, 'sweepMiss'처럼 빗나감 포함) */
  last?: string;
}

/**
 * 점수로 행동 고르기 (모든 점수 AI 보스). 1등이 걷기·소환이거나 콤보가 열려 있으면 그대로 1등.
 * 공격이 1등이면 mix: 1등 공격 점수의 ratio배 이상이고 걷기보다 높은 공격들 중 점수 비례 추첨, 직전 공격은 ×repeat
 */
function pickMixed<A extends string>(scores: Record<A, number>, current: A, last: string | undefined, combo: boolean, attacks: readonly A[]): A {
  let act = 'walk' as A;
  let best = -1;
  for (const [a, v] of Object.entries(scores) as [A, number][]) {
    const w = v + (a === current ? B.stick : 0);
    if (w > best) {
      best = w;
      act = a;
    }
  }
  const M = (B as { mix?: { ratio: number; repeat: number } }).mix;
  if (!M || combo || !attacks.includes(act)) return act;
  const walk = scores['walk' as A];
  const top = Math.max(...attacks.map((a) => scores[a]));
  const lastAtk = last?.replace(/(Miss|3)$/, '');
  const cands = attacks.filter((a) => scores[a] > walk && scores[a] >= top * M.ratio).map((a) => ({ a, w: scores[a] * (a === lastAtk ? M.repeat : 1) }));
  const sum = cands.reduce((s, c) => s + c.w, 0);
  if (sum <= 0) return act;
  let r = Math.random() * sum;
  for (const c of cands) if ((r -= c.w) <= 0) return c.a;
  return cands[cands.length - 1].a;
}

export function pickGregor(s: GregorSense): { act: GregorAct; scores: Record<GregorAct, number> } {
  const Z = B.gregor;
  const ready = ramp(s.sinceAttack, B.minGap, s.p2 ? B.maxGap2 : B.maxGap);
  const finish = clamp01(1 - s.playerHp) ** 1.5;
  const opening = Math.max(1 - s.moving, s.dashSpent ? 1 : 0);
  const R = Z.range;
  // 팔 훑기: 가까울 때 (부채꼴 안)
  const sweep = band(s.d, 0, R.sweepMax, R.soft) * ready * (0.8 + 0.2 * finish) * Z.w.sweep;
  // 무한궤도 돌진: 중간 거리, 도망치면 내려감
  const charge = band(s.d, R.chargeMin, R.chargeMax, R.soft) * ready * (1 - 0.6 * s.fleeing) * (0.8 + 0.2 * finish) * Z.w.charge;
  // 컨테이너 낙하: 멀거나, 멈춰 있거나 도망칠 때
  const drop = ramp(s.d, R.dropMin, R.dropMin + R.soft * 2) * ready * (0.6 + 0.4 * Math.max(opening, s.fleeing)) * Z.w.drop;
  const summon = ramp(s.sinceSummon, B.summonMin, B.summonMax) * (1 - s.minions) ** 1.5 * Z.w.summon;
  // 전자석 집게: 팔 훑기에 안 닿는 중간~먼 거리, 도망칠수록 올라감 (끌어온 뒤 팔 훑기 콤보)
  const magnet = band(s.d, R.magnetMin, R.magnetMax, R.soft) * ready * (0.7 + 0.3 * s.fleeing) * Z.w.magnet;
  // 컨테이너 던지기: 분노에서만, 중간~먼 거리
  const toss = s.p2 ? band(s.d, R.throwMin, R.throwMax, R.soft) * ready * (0.8 + 0.2 * opening) * Z.w.throw : 0;
  const cb = s.combo ?? [];
  const walk = (cb.length ? B.combo.walk : B.walkBase + B.walkIdle * (1 - ready)) * B.w.walk;
  const scores: Record<GregorAct, number> = { walk: clamp01(walk), charge: clamp01(charge), sweep: clamp01(sweep), drop: clamp01(drop), summon: clamp01(summon), magnet: clamp01(magnet), throw: clamp01(toss) };
  const C = s.p2 ? B.combo.weight2 : B.combo.weight;
  const CR = B.combo.range.gregor as Record<string, number[]>;
  for (const a of cb as GregorAct[]) if (CR[a]) scores[a] = clamp01(Math.max(scores[a], band(s.d, CR[a][0], CR[a][1], B.combo.range.soft) * C));
  const act = pickMixed(scores, s.current, s.last, cb.length > 0, ['sweep', 'charge', 'drop', 'magnet', 'throw'] as const);
  return { act, scores };
}

// ─── 아르코난 경호 안드로이드(3챕터 중간보스) ───
export type AndroidAct = 'walk' | 'dash' | 'tp' | 'clones' | 'flash' | 'summon';

export interface AndroidSense extends GregorSense {
  /** 지난 분신 / 섬광 뒤 지난 시간 (초) */
  sinceClones: number;
  sinceFlash: number;
}

export function pickAndroid(s: AndroidSense): { act: AndroidAct; scores: Record<AndroidAct, number> } {
  const Z = B.android;
  const ready = ramp(s.sinceAttack, B.minGap, s.p2 ? B.maxGap2 : B.maxGap);
  const finish = clamp01(1 - s.playerHp) ** 1.5;
  const R = Z.range;
  // 돌진 베기: 중간 거리, 도망치면 조금 내려감
  const dash = band(s.d, R.dashMin, R.dashMax, R.soft) * ready * (1 - 0.4 * s.fleeing) * (0.8 + 0.2 * finish) * Z.w.dash;
  // 순간이동 내려베기: 멀거나 도망칠 때
  const tp = ramp(s.d, R.tpMin - R.soft, R.tpMin + R.soft) * ready * (0.7 + 0.3 * s.fleeing) * Z.w.tp;
  // 홀로그램 분신: 지난번 뒤 cloneMin~cloneMax초에 걸쳐 준비
  const clones = ramp(s.sinceClones, Z.cloneMin, Z.cloneMax) * ready * Z.w.clones;
  // 디스플레이 섬광: 분노에서만
  const flash = s.p2 ? ramp(s.sinceFlash, Z.flashMin, Z.flashMax) * ready * Z.w.flash : 0;
  const summon = ramp(s.sinceSummon, B.summonMin, B.summonMax) * (1 - s.minions) ** 1.5 * ((Z.w as { summon?: number }).summon ?? B.w.summon);
  const cb = s.combo ?? [];
  const walk = (cb.length ? B.combo.walk : B.walkBase + B.walkIdle * (1 - ready)) * B.w.walk;
  const scores: Record<AndroidAct, number> = { walk: clamp01(walk), dash: clamp01(dash), tp: clamp01(tp), clones: clamp01(clones), flash: clamp01(flash), summon: clamp01(summon) };
  const C = s.p2 ? B.combo.weight2 : B.combo.weight;
  const CR = B.combo.range.android as Record<string, number[]>;
  for (const a of cb as AndroidAct[]) if (CR[a]) scores[a] = clamp01(Math.max(scores[a], band(s.d, CR[a][0], CR[a][1], B.combo.range.soft) * C));
  const act = pickMixed(scores, s.current as AndroidAct, s.last, cb.length > 0, ['dash', 'tp', 'clones', 'flash'] as const);
  return { act, scores };
}

// ─── XM-4 스웜하운드(2챕터 최종 보스) ───
export type Xm4Act = 'walk' | 'mg' | 'missile' | 'plasma' | 'jump' | 'summon' | 'stab' | 'block';

export interface Xm4Sense {
  d: number;
  playerHp: number;
  moving: number;
  fleeing: number;
  dashSpent: boolean;
  sinceAttack: number;
  sinceSummon: number;
  /** 살아 있는 부하 비율 0~1 */
  minions: number;
  /** 2페이즈인지 (공격 준비가 maxGap2초에 다 참, 콤보 가중치 weight2) */
  p2: boolean;
  /** 지난 미사일 길막기 뒤 지난 시간 (초) */
  sinceBlock: number;
  /** 지난번에 쓴 공격 (같은 공격 연속 억제) */
  last: Xm4Act;
  current: Xm4Act;
  combo?: string[];
}

export function pickXm4(s: Xm4Sense): { act: Xm4Act; scores: Record<Xm4Act, number> } {
  const Z = B.xm4;
  const ready = ramp(s.sinceAttack, B.minGap, s.p2 ? B.maxGap2 : B.maxGap);
  const finish = clamp01(1 - s.playerHp) ** 1.5;
  const opening = Math.max(1 - s.moving, s.dashSpent ? 1 : 0);
  const R = Z.range;
  // 기관총: 가까이~중간 (언제나 쓸 수 있는 기본기)
  const mg = band(s.d, 0, R.mgMax, R.soft) * ready * (0.8 + 0.2 * finish) * Z.w.mg;
  // 플라즈마 포격: 중간 거리, 멈춰 있거나 대시를 막 썼을 때 (착탄점 예고 뒤 떨어짐)
  const plasma = band(s.d, s.p2 ? R.plasmaMin : R.plasmaMinP1, R.plasmaMax, R.soft) * ready * (0.6 + 0.4 * opening) * Z.w.plasma;
  // 유도 미사일: 멀거나 도망칠 때
  const missile = ramp(s.d, R.missileMin, R.missileMin + R.soft * 2) * ready * (0.6 + 0.4 * s.fleeing) * Z.w.missile;
  // 다리 찍기: 바짝 붙었을 때
  const stab = band(s.d, 0, R.stabMax, R.soft) * ready * (0.8 + 0.2 * finish) * Z.w.stab;
  // 미사일 길막기 + 플라즈마(2페이즈): 중간 거리에서 가끔
  const block = s.p2 ? band(s.d, R.blockMin, R.blockMax, R.soft) * ready * ramp(s.sinceBlock, Z.blockMin, Z.blockMax) * Z.w.block : 0;
  // 점프 낙하: 아주 멀리 벌어졌을 때 거리 좁히기 (도망치거나 멈춰 있으면 더)
  const jump = ramp(s.d, R.jumpMin, R.jumpMin + R.soft * 2) * ready * (0.6 + 0.4 * Math.max(s.fleeing, opening)) * (0.8 + 0.2 * finish) * Z.w.jump;
  const summon = ramp(s.sinceSummon, B.summonMin, B.summonMax) * (1 - s.minions) ** 1.5 * Z.w.summon;
  const cb = s.combo ?? [];
  const walk = (cb.length ? B.combo.walk : B.walkBase + B.walkIdle * (1 - ready)) * B.w.walk;
  const scores: Record<Xm4Act, number> = { walk: clamp01(walk), mg: clamp01(mg), missile: clamp01(missile), plasma: clamp01(plasma), jump: clamp01(jump), summon: clamp01(summon), stab: clamp01(stab), block: clamp01(block) };
  // 같은 공격 연속 억제 (소환 포함: 콤보가 골고루 섞이게)
  if (s.last !== 'walk') scores[s.last] *= Z.repeat;
  const C = s.p2 ? B.combo.weight2 : B.combo.weight;
  const CR = B.combo.range.xm4 as Record<string, number[]>;
  // 소환 콤보는 부하가 적을수록 (이미 많으면 안 부름)
  for (const a of cb as Xm4Act[]) if (CR[a]) scores[a] = clamp01(Math.max(scores[a], band(s.d, CR[a][0], CR[a][1], B.combo.range.soft) * C * (a === 'summon' ? (1 - s.minions) ** 1.5 : 1)));
  // 1페이즈 몸통엔 기관총·미사일 포드가 없음 (콤보로도 못 씀)
  if (!s.p2) scores.mg = scores.missile = 0;
  const act = pickMixed(scores, s.current, undefined, cb.length > 0, ['mg', 'plasma', 'missile', 'jump', 'stab', 'block'] as const);
  return { act, scores };
}

// ─── 아르코난 코어(3챕터 최종 보스) ───
export type CoreAct = 'walk' | 'grav' | 'emp' | 'scan' | 'cut' | 'needle' | 'hunt';

export interface CoreSense {
  d: number;
  playerHp: number;
  moving: number;
  fleeing: number;
  /** 플레이어가 대시를 막 썼거나 EMP로 잠겼는지 */
  dashSpent: boolean;
  sinceAttack: number;
  sinceEmp: number;
  /** 지난 드론 사출 뒤 지난 시간 (드론이 아직 나가 있으면 0) */
  sinceHunt: number;
  p2: boolean;
  /** 지난번에 쓴 스킬 (같은 스킬 연속 억제) */
  last: string;
  current: CoreAct;
  combo?: string[];
}

export function pickCore(s: CoreSense): { act: CoreAct; scores: Record<CoreAct, number> } {
  const Z = B.core;
  const R = Z.range;
  const ready = ramp(s.sinceAttack, B.minGap, s.p2 ? B.maxGap2 : B.maxGap);
  const finish = clamp01(1 - s.playerHp) ** 1.5;
  const opening = Math.max(1 - s.moving, s.dashSpent ? 1 : 0);
  // 고열 커터: 바짝 붙으면 받아친다
  const cut = band(s.d, 0, R.cutMax, R.soft) * ready * (0.85 + 0.15 * finish) * Z.w.cut;
  // 중력장: 어디서든, 멈춰 있거나 대시를 쓴 뒤면 더
  const grav = band(s.d, 0, R.gravMax, R.soft * 2) * ready * (0.7 + 0.3 * opening) * Z.w.grav;
  // EMP: 고리가 닿는 거리에서 가끔. 대시가 남아 있을수록 빼앗으려 한다
  const emp = band(s.d, R.empMin, R.empMax, R.soft) * ready * ramp(s.sinceEmp, Z.empMin, Z.empMax) * (0.75 + 0.25 * (s.dashSpent ? 0 : 1)) * Z.w.emp;
  // 스캔라인: 중간 거리부터, 움직이는 상대에게도
  const scan = ramp(s.d, R.scanMin - R.soft, R.scanMin + R.soft) * ready * (0.8 + 0.2 * s.moving) * Z.w.scan;
  // 락온 니들: 멀리서, 도망치거나 멈춰 있을 때
  const needle = ramp(s.d, R.needleMin - R.soft, R.needleMin + R.soft) * ready * (0.7 + 0.3 * Math.max(opening, s.fleeing)) * Z.w.needle;
  // 헌터 드론: 드론이 어깨에 있고 한동안 안 썼으면
  const hunt = ready * ramp(s.sinceHunt, Z.huntMin, Z.huntMax) * Z.w.hunt;
  const cb = s.combo ?? [];
  const walk = (cb.length ? B.combo.walk : B.walkBase + B.walkIdle * (1 - ready)) * B.w.walk;
  const scores: Record<CoreAct, number> = { walk: clamp01(walk), grav: clamp01(grav), emp: clamp01(emp), scan: clamp01(scan), cut: clamp01(cut), needle: clamp01(needle), hunt: clamp01(hunt) };
  const C = s.p2 ? B.combo.weight2 : B.combo.weight;
  const CR = B.combo.range.core as Record<string, number[]>;
  for (const a of cb as CoreAct[]) if (CR[a]) scores[a] = clamp01(Math.max(scores[a], band(s.d, CR[a][0], CR[a][1], B.combo.range.soft) * C));
  const act = pickMixed(scores, s.current, s.last, cb.length > 0, ['grav', 'emp', 'scan', 'cut', 'needle', 'hunt'] as const);
  return { act, scores };
}
