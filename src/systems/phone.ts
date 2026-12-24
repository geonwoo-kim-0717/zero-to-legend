/**
 * 손가락이 주 입력인 기기(휴대폰·태블릿)인지. 버튼·작은 글자 크기와 PC 키 표시를 이 값으로 가른다.
 * 터치 화면이 달린 노트북은 마우스가 주 입력이라 PC로 친다 (그래서 isTouch와 다르다)
 */
export const PHONE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/** 글자 크기: 휴대폰에서 10보다 작은 글자만 조금(최대 1.5) 키운다. 10 이상은 그대로 */
export const fs = (n: number): number => (!PHONE || n >= 10 ? n : n < 8 ? n + 1.5 : Math.min(10, n + 1));

/** 휴대폰이면 a, PC면 b */
export const pp = <T>(a: T, b: T): T => (PHONE ? a : b);
