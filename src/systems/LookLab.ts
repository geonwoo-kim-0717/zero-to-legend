import Phaser from 'phaser';

/**
 * 빛 기법 실험실 (12/8 사용자 요청: pixelcore 스킬의 빛 기법을 지금 Phaser 게임에 시험 적용해 비교).
 * 주소에 ?look=ao,bloom,pal 처럼 붙였을 때만 켜진다. 평소 게임에는 아무 영향이 없다.
 *  - ao:    접촉 그림자. 땅에 선 적 발밑에 작은 어두운 타원 (pixelcore: contact occlusion, "그림 위에 붙은 게 아니라 그림 안에 있게")
 *  - bloom: 밝은 곳만 골라 번지게 하는 빛 번짐 (문턱값 + 가로·세로 흐림 + 더하기). pixelcore: bloom from emitters
 *  - pal:   마지막에 색을 정해 둔 팔레트로 맞추고(가장 가까운 색) 대비·채도를 살짝 정리. pixelcore: grade + palette snap
 * bloom·pal은 화면 전체 효과라 HUD까지 물들지 않게 HUD 전용 카메라를 따로 둔다 (HUD = scrollFactor 0이고 깊이 50 이상).
 */
export type LookFlags = { ao: boolean; bloom: boolean; pal: boolean };

export function lookFlags(): LookFlags | null {
  const q = new URLSearchParams(location.search).get('look');
  if (!q) return null;
  const s = new Set(q.split(','));
  const all = s.has('all');
  return { ao: all || s.has('ao'), bloom: all || s.has('bloom'), pal: all || s.has('pal') };
}

const BLOOM_FRAG = `
#define SHADER_NAME LOOK_BLOOM_FS
precision mediump float;
uniform sampler2D uMainSampler;
uniform vec2 offset;
uniform float threshold;
uniform int mode;
varying vec2 outTexCoord;
void main() {
  if (mode == 0) {
    vec4 c = texture2D(uMainSampler, outTexCoord);
    // 밝기(휘도) 기준: 빛나는 간판·이펙트만 번지고, 채도가 높을 뿐인 옷 색은 번지지 않게
    float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    float k = smoothstep(threshold, threshold + 0.12, l);
    gl_FragColor = vec4(c.rgb * k, 1.0);
  } else {
    vec3 s = texture2D(uMainSampler, outTexCoord).rgb * 0.2270;
    s += texture2D(uMainSampler, outTexCoord + offset * 1.385).rgb * 0.3162;
    s += texture2D(uMainSampler, outTexCoord - offset * 1.385).rgb * 0.3162;
    s += texture2D(uMainSampler, outTexCoord + offset * 3.231).rgb * 0.0703;
    s += texture2D(uMainSampler, outTexCoord - offset * 3.231).rgb * 0.0703;
    gl_FragColor = vec4(s, 1.0);
  }
}`;

/** 문턱값 빛 번짐: 밝은 곳만 뽑아 흐리게 해서 원래 화면에 더한다 */
export class LookBloom extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  threshold = 0.62;
  strength = 0.9;
  radius = 2.2;
  constructor(game: Phaser.Game) {
    super({ game, name: 'LookBloom', fragShader: BLOOM_FRAG });
  }
  onDraw(target1: Phaser.Renderer.WebGL.RenderTarget): void {
    const t2 = this.fullFrame1;
    const t3 = this.fullFrame2;
    this.copyFrame(target1, t3);
    this.set1i('mode', 0);
    this.set1f('threshold', this.threshold);
    this.copySprite(target1, t2);
    this.set1i('mode', 1);
    const x = (this.radius / target1.width) * 2;
    const y = (this.radius / target1.height) * 2;
    for (let i = 0; i < 2; i++) {
      this.set2f('offset', x, 0);
      this.copySprite(t2, target1);
      this.set2f('offset', 0, y);
      this.copySprite(target1, t2);
    }
    this.blendFramesAdditive(t3, t2, target1, this.strength, true);
    this.copyToGame(target1);
  }
}

/** 팔레트 맞추기 + 색 정리: 색마다 팔레트에서 가장 가까운 색으로 (밝기를 더 무겁게 따짐) */
export const LOOK_PALETTE = 48;
const PAL_FRAG = `
#define SHADER_NAME LOOK_PAL_FS
precision mediump float;
uniform sampler2D uMainSampler;
uniform vec3 pal[${LOOK_PALETTE}];
uniform float contrast;
uniform float saturation;
uniform float mixAmt;
varying vec2 outTexCoord;
void main() {
  vec4 c = texture2D(uMainSampler, outTexCoord);
  vec3 g = (c.rgb - 0.5) * contrast + 0.5;
  float l = dot(g, vec3(0.299, 0.587, 0.114));
  g = clamp(mix(vec3(l), g, saturation), 0.0, 1.0);
  vec3 best = g;
  float bd = 1e9;
  for (int i = 0; i < ${LOOK_PALETTE}; i++) {
    vec3 d = g - pal[i];
    float dl = dot(d, vec3(0.299, 0.587, 0.114));
    float dist = dot(d, d) + dl * dl * 3.0;
    if (dist < bd) { bd = dist; best = pal[i]; }
  }
  gl_FragColor = vec4(mix(g, best, mixAmt), c.a);
}`;

export class LookPalette extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  palette: number[] = new Array(LOOK_PALETTE * 3).fill(0);
  contrast = 1.08;
  saturation = 1.06;
  /** 팔레트를 뽑기 전에는 0 (색 정리만) */
  mixAmt = 0;
  constructor(game: Phaser.Game) {
    super({ game, name: 'LookPalette', fragShader: PAL_FRAG });
  }
  onPreRender(): void {
    this.set3fv('pal', this.palette);
    this.set1f('contrast', this.contrast);
    this.set1f('saturation', this.saturation);
    this.set1f('mixAmt', this.mixAmt);
  }
}

/** 화면에서 팔레트 뽑기: 지금 장면을 내려받아 밝기·색으로 나눈 칸마다 평균 (median cut 비슷한 간단판) */
export function paletteFromPixels(data: Uint8ClampedArray, n = LOOK_PALETTE): number[] {
  const px: [number, number, number][] = [];
  for (let i = 0; i < data.length; i += 4 * 7) if (data[i + 3] > 0) px.push([data[i], data[i + 1], data[i + 2]]);
  let boxes: [number, number, number][][] = [px];
  while (boxes.length < n) {
    boxes.sort((a, b) => b.length - a.length);
    const b = boxes.shift()!;
    if (b.length < 2) {
      boxes.push(b);
      break;
    }
    const rng = [0, 1, 2].map((k) => Math.max(...b.map((p) => p[k])) - Math.min(...b.map((p) => p[k])));
    const k = rng.indexOf(Math.max(...rng));
    b.sort((p, q) => p[k] - q[k]);
    const m = b.length >> 1;
    boxes.push(b.slice(0, m), b.slice(m));
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = boxes[i % boxes.length];
    const avg = [0, 1, 2].map((k) => b.reduce((s, p) => s + p[k], 0) / Math.max(1, b.length) / 255);
    out.push(...avg);
  }
  return out;
}

/**
 * HUD를 따로 그리는 카메라: 월드 카메라(main)는 scrollFactor 0인 것을 빼고, HUD 카메라는 그것만 그린다.
 * 매 프레임 새로 생긴 것까지 나눈다 (cameraFilter 비트)
 */
export function splitHudCamera(scene: Phaser.Scene): () => void {
  const main = scene.cameras.main;
  const hud = scene.cameras.add(main.x, main.y, main.width, main.height, false, 'lookHud');
  hud.setZoom(main.zoom).setOrigin(main.originX, main.originY);
  return () => {
    hud.setZoom(main.zoom);
    for (const o of scene.children.list as (Phaser.GameObjects.GameObject & { scrollFactorX?: number; depth?: number })[]) {
      // 화면 고정이면서 깊이 50 이상만 HUD (바닥 무늬·하늘 같은 화면 고정 배경은 월드로)
      const ui = o.scrollFactorX === 0 && (o.depth ?? 0) >= 50;
      o.cameraFilter = ui ? main.id : hud.id;
    }
  };
}
