/**
 * 무기 범위 원·장판 표시 세기 (사용자 결정): 원래보다 70% 희미하게.
 * 채우기는 0.3배, 테두리 선은 0.3배로 하되 범위를 알아볼 수 있게 최소 0.12(원래 값이 더 낮으면 원래 값)
 * 그리는 곳은 groundFx(캐릭터·적·구조물보다 아래 층)
 */
export const RANGE_FILL = 0.3;
export const ra = (a: number): number => a * RANGE_FILL;
export const rs = (a: number): number => Math.max(a * RANGE_FILL, Math.min(a, 0.12));
