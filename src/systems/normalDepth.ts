import Phaser from 'phaser';

/**
 * 노멀맵 깊이(요철 세기) 바꾸기: 원본 노멀맵의 기울기(x, y)에 배율을 곱하고 다시 정규화한다.
 * 1 = 원본, 0 = 평평함(빛이 고르게), 2 = 요철이 두 배로 깊어 보임.
 * 조명 조절 아티팩트에서 맞춘 값을 챕터마다 게임에 적용할 때 쓴다 (game.json city.stages.<구역>.depthGround·depthObject).
 */
const orig = new Map<string, ImageData>();
const applied = new Map<string, number>();

export function setNormalDepth(scene: Phaser.Scene, key: string, depth: number): void {
  if (!scene.textures.exists(key)) return;
  if (Math.abs((applied.get(key) ?? 1) - depth) < 1e-3) return;
  const src = scene.textures.get(key).dataSource[0] as unknown as { image: HTMLImageElement | HTMLCanvasElement; isCanvas: boolean; update: () => void } | undefined;
  if (!src?.image) return;
  const w = src.image.width;
  const h = src.image.height;
  let cv = src.image as HTMLCanvasElement;
  if (!(cv instanceof HTMLCanvasElement)) {
    cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    cv.getContext('2d')!.drawImage(src.image, 0, 0);
    src.image = cv;
    src.isCanvas = true;
  }
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  if (!orig.has(key)) orig.set(key, ctx.getImageData(0, 0, w, h));
  const o = orig.get(key)!.data;
  const out = ctx.createImageData(w, h);
  const d = out.data;
  for (let i = 0; i < o.length; i += 4) {
    const nx = (o[i] / 255) * 2 - 1;
    const ny = (o[i + 1] / 255) * 2 - 1;
    const nz = Math.max(0.05, (o[i + 2] / 255) * 2 - 1);
    const x = nx * depth;
    const y = ny * depth;
    const l = Math.hypot(x, y, nz) || 1;
    d[i] = (x / l * 0.5 + 0.5) * 255;
    d[i + 1] = (y / l * 0.5 + 0.5) * 255;
    d[i + 2] = (nz / l * 0.5 + 0.5) * 255;
    d[i + 3] = o[i + 3];
  }
  ctx.putImageData(out, 0, 0);
  src.update();
  applied.set(key, depth);
}
