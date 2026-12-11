// Zero to Legend: 그레고르 집게 손바닥에서 나가는 절단 레이저 (빔 한 줄기, 고리). pixelfx lightning·scifi의 빔 그리기
// (흰 심, 밝은 몸, 옅은 테두리, 빛)를 빌려 가로로 곧게 뻗는 붉은 주황 빔으로. 원점 = 손바닥(왼쪽 끝).
// 게임에선 빔 길이에 맞춰 가로로만 늘리고(빔은 길이 방향으로 같아 늘려도 모양이 같다) 보스가 쓰는 각도로 돌린다.
import { fit, rand, WHITE } from "../../core/index.js";

export const meta = {
  name: "Palm laser",
  desc: "A hot red-orange cutting beam leaves a flaring palm emitter: white core, bright body that flickers in width, pale fringe, and heat specks running along it.",
  tags: ["laser", "beam", "scifi", "cut", "loop"],
  size: [168, 24],
  origin: [4, 12],
  duration: 0.4,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: ["#2a0606", "#6a0e0a", "#b0200f", "#ff4a1a", "#ff8a3a", "#ffd08a", "#fff4d8", "#ffffff"], length: 160, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), L = o.length, fr = Math.round(t * meta.fps);
  // 빔 굵기가 장마다 조금씩 떨림 (2~3px 몸, 1px 흰 심)
  const wob = (x) => (rand(o.seed, fr, Math.floor(x / 6)) > 0.5 ? 1 : 0);
  for (let x = 0; x <= L; x++) {
    const w = 1 + wob(x), tail = x > L - 6 ? (L - x) / 6 : 1;
    for (let y = -w - 2; y <= w + 2; y++) {
      const ay = Math.abs(y);
      if (ay === 0) p.px(x, y, WHITE);
      else if (ay <= w - 1 || (ay === 1 && w >= 1)) p.dot(x, y, ay <= 1 ? C[6] : C[5], tail);
      else if (ay <= w) p.dot(x, y, C[4], 0.9 * tail);
      else p.dot(x, y, C[3], (ay === w + 1 ? 0.45 : 0.18) * tail);
    }
    if (x % 10 === 0) p.glow(x, 0, 9, C[3], 0.28 * tail);
  }
  // 열 알갱이: 빔을 따라 바깥으로 흘러간다
  for (let i = 0; i < 9; i++) {
    const x = ((rand(o.seed, i, 1) * L + t * 520) % L), y = (rand(o.seed, i, 2) - 0.5) * 6;
    p.px(Math.round(x), Math.round(y), rand(o.seed, i, 3) > 0.5 ? C[6] : C[5]);
  }
  // 손바닥 방출구: 흰 섬광이 장마다 크기를 바꾼다
  const f = 3 + (fr % 3);
  p.disc(0, 0, f, C[5], 0.9);
  p.disc(0, 0, f - 1.5, WHITE, 1);
  p.glow(0, 0, 14, C[4], 0.8);
}
