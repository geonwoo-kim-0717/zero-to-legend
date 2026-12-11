import Phaser from 'phaser';

/**
 * 그레고르 전자석: 원뿔 안 화면 픽셀이 집게 쪽으로 울렁이며 끌려가는 카메라 후처리.
 * 꼭짓점에서 먼 쪽부터 물결이 집게로 다가오고, 물결마다 바깥 픽셀을 안쪽으로 당겨 그린다(도트가 뭉개지지 않게 화면 2px 격자에 맞춤).
 * 값은 매 프레임 MagnetWarp.params에 화면 픽셀 기준(아래쪽 원점)으로 넣는다.
 */
const FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform vec2 uRes;
uniform vec2 uApex;
uniform float uDir;
uniform float uHalf;
uniform float uRange;
uniform float uTime;
uniform float uAmp;
uniform float uGrid;
varying vec2 outTexCoord;
void main() {
  vec2 frag = outTexCoord * uRes;
  vec2 d = frag - uApex;
  float r = length(d);
  float ang = atan(d.y, d.x);
  float diff = abs(mod(ang - uDir + 3.14159265, 6.2831853) - 3.14159265);
  vec4 col = texture2D(uMainSampler, outTexCoord);
  if (r > 1.0 && r < uRange && diff < uHalf) {
    float edge = smoothstep(uHalf, uHalf * 0.6, diff) * smoothstep(uRange, uRange * 0.75, r) * smoothstep(8.0, 40.0, r);
    // 물결: 바깥에서 집게 쪽으로 다가옴 (r이 작아지는 쪽으로 이동)
    float wave = sin(r * 0.075 + uTime * 10.0);
    float crest = pow(max(0.0, wave), 3.0);
    vec2 n = d / r;
    vec2 src = frag + n * uAmp * edge * (0.35 + 0.65 * crest);
    src = (floor(src / uGrid) + 0.5) * uGrid;
    col = texture2D(uMainSampler, src / uRes);
    // 물마루에 옅은 푸른빛
    col.rgb += vec3(0.05, 0.12, 0.22) * edge * crest;
  }
  gl_FragColor = col;
}`;

export class MagnetWarp extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  static readonly KEY = 'MagnetWarp';
  /** 꼭짓점·방향은 화면 픽셀(아래쪽이 0)·라디안(위쪽이 +), 범위·세기도 화면 픽셀 */
  static params = { x: 0, y: 0, dir: 0, half: 0.4, range: 600, amp: 8, t: 0 };
  constructor(game: Phaser.Game) {
    super({ game, name: MagnetWarp.KEY, fragShader: FRAG });
  }
  onPreRender(): void {
    const P = MagnetWarp.params;
    this.set2f('uRes', this.renderer.width, this.renderer.height);
    this.set2f('uApex', P.x, P.y);
    this.set1f('uDir', P.dir);
    this.set1f('uHalf', P.half);
    this.set1f('uRange', P.range);
    this.set1f('uTime', P.t);
    this.set1f('uAmp', P.amp);
    this.set1f('uGrid', this.renderer.width / 640);
  }
}
