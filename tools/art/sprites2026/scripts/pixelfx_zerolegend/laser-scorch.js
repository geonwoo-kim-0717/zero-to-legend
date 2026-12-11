// Zero to Legend: 레이저가 닿은 바닥이 지져지는 자국 (한 번). pixelfx lightning/_lib scorch(그을음 자국)와 fire 잔불을 빌려
// 녹은 듯한 흰·노란 점 → 주황으로 식으며 불티가 튐 → 검게 그을린 자국이 연기 한 줄기와 함께 옅어짐.
// 위에서 본 시점(세로 0.55배). 게임에선 레이저 끝이 지나가는 자리마다 촘촘히 깔아 지져진 선을 만든다. 원점 = 자국 가운데.
import { fit, rng, clamp, mix, WHITE } from "../../core/index.js";

export const meta = {
  name: "Laser scorch",
  desc: "Where the beam touches, the floor glows white-hot, cools through orange while sparks spit up, then leaves a black scorch with a thin smoke wisp that fades.",
  tags: ["scorch", "burn", "ground", "laser", "one-shot"],
  size: [28, 34],
  origin: [14, 26],
  duration: 1.6,
  loop: false,
  fps: 15,
  bg: "ground",
  options: { palette: ["#2a0606", "#6a0e0a", "#b0200f", "#ff4a1a", "#ff8a3a", "#ffd08a", "#fff4d8", "#ffffff"], soot: ["#0d0a0c", "#1c1518", "#2e2428"], seed: 2 },
};

const SY = 0.55;
export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = fit(o.soot, 3), D = meta.duration;
  const heat = clamp(1 - t / 0.55), fade = clamp(1 - (t - 0.9) / 0.7);
  // 그을음: 가장자리가 들쭉날쭉한 타원
  const R = rng(o.seed, 1, 1), rx = 6;
  for (let y = -5; y <= 5; y++)
    for (let x = -9; x <= 9; x++) {
      const d = Math.hypot(x / rx, y / (rx * SY)) + (R.next() - 0.5) * 0.25;
      if (d > 1.05) continue;
      // 가운데는 뜨겁게 빛나다 식고, 바깥은 그을음
      // 단색으로 칠하고(점묘 없이), 사라질 때만 옅게 흩어짐
      const put = (c) => (fade >= 1 ? p.px(x, y, c) : p.dot(x, y, c, fade));
      if (d < 0.55 && heat > 0.05) put(heat > 0.75 ? WHITE : heat > 0.5 ? C[6] : heat > 0.3 ? C[5] : heat > 0.15 ? C[4] : C[3]);
      else if (d < 0.8 && heat > 0.15) put(heat > 0.5 ? C[4] : C[2]);
      else put(d > 0.85 ? S[2] : S[1]);
    }
  if (heat > 0) p.glow(0, 0, 9, C[4], 0.7 * heat);
  // 불티: 처음 0.4초 위로 튀었다 떨어짐
  for (let i = 0; i < 6; i++) {
    const r = rng(o.seed, i, 7), vx = r.range(-28, 28), vy = -r.range(30, 60), life = r.range(0.25, 0.45);
    if (t > life) continue;
    const k = t / life, x = vx * t, y = vy * t + 90 * t * t;
    p.px(Math.round(x), Math.round(y), k < 0.4 ? C[6] : C[4]);
  }
  // 연기 한 줄기: 식는 동안 올라가며 옅어짐
  for (let i = 0; i < 3; i++) {
    const s = t - 0.25 - i * 0.18;
    if (s <= 0 || s > 1) continue;
    p.disc(Math.sin(s * 6 + i) * 2, -4 - s * 18, 1.5 + s * 2, mix(S[2], C[0], 0.3), 0.35 * (1 - s) * fade);
  }
}
