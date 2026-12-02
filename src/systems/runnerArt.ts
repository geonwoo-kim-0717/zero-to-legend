import Phaser from 'phaser';

/**
 * 메뉴 화면(아지트 등)에 그릴 러너 그림. 제로(texture 'player')는 리모델 그림이 있으면
 * 정면 서 있기 그림(zero_idle_s_00, 80px대)을 쓴다. 정수 배율(ZOOM 2에서 0.5·1배)로만 그려 픽셀이 고르게 보이게 한다.
 */
export function runnerArtKey(scene: Phaser.Scene, texture: string): { key: string; remodel: boolean } {
  if (texture === 'player' && scene.textures.exists('zero_idle_s_00')) return { key: 'zero_idle_s_00', remodel: true };
  // 여자 제로(runner_girl): 정면 서 있기 그림 (80px대, 제로 리모델과 같은 배율)
  if (texture === 'runner_girl' && scene.textures.exists('girl_idle_s_00')) return { key: 'girl_idle_s_00', remodel: true };
  return { key: texture, remodel: false };
}

/** 대화창 얼굴 칸(72px)용 러너 그림. 제로 리모델은 어깨 아래까지 오린 도트(zero_portrait, 2배로 그림) */
export function runnerPortrait(scene: Phaser.Scene, texture: string): { key: string; bust: boolean } {
  if (texture === 'player' && scene.textures.exists('zero_portrait')) return { key: 'zero_portrait', bust: true };
  if (texture === 'runner_girl' && scene.textures.exists('girl_portrait')) return { key: 'girl_portrait', bust: true };
  return { key: texture, bust: false };
}
