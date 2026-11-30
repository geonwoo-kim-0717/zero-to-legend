// Zero to Legend: 수리 포탑 회복 장판 (계속 켜져 있는 장판). pixelfx holy/heal-aoe(MIT, Copyright (c) 2026 Patch)의
// 퍼져 나간 뒤 고리(41번째 장 무렵)를 그대로 두고, 작은 + 표시만 옅게 떠오르게 한 것. 위에서 본 시점(SY 0.55).
import { fit, sparkle, band, rand, TAU, WHITE } from "../../core/index.js";
import { GREEN, plus, oval } from "../holy/_lib.js";
import { looped } from "../fire/_lib.js";

export const meta = {
  name: "Repair field",
  desc: "A thin green ring of light lies on the floor, small lights circle it, and faint little plus signs drift up inside.",
  tags: ["heal", "aoe", "ring", "plus", "ground", "loop"],
  size: [80, 56],
  origin: [40, 36],
  duration: 3,
  loop: true,
  fps: 15,
  bg: "ground",
  options: { palette: GREEN, reach: 25, plusAlpha: 0.4, seed: 6 },
};

const SY = 0.55, D = meta.duration;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), fr = o.reach, S = o.seed;
  const breathe = 0.82 + 0.18 * Math.sin((t / D) * TAU * 2);
  const back = (g) => Math.sin(g) < 0, front = (g) => Math.sin(g) >= 0;
  // 작은 + 표시: 장판 안 아무 데서나 옅게 떠올랐다 사라짐 (뒤쪽 것 먼저)
  const sprout = (isBack) =>
    looped(t, D, 7, S + 40, (r) => {
      const a = r.range(0, TAU), d = fr * Math.sqrt(r.range(0.05, 0.8));
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, rise: r.range(7, 12), life: r.range(0.9, 1.3) };
    }, (q, age) => {
      if (q.z < 0 !== isBack) return;
      const u = age / q.life, a = Math.sin(u * Math.PI) * o.plusAlpha;
      plus(p, q.x, q.z * SY - 2 - q.rise * u, 1, 1, C, a, false);
    });
  sprout(true);
  // 고리: 뒤쪽 반 → 앞쪽 반 (41번째 장 무렵처럼 가늘고 밝은 띠)
  for (const keep of [back, front]) {
    const k = breathe * (keep === back ? 0.75 : 1);
    band(p, 0, 0, fr, SY, 2, k * 0.9, C.slice(2), keep, false);
    oval(p, 0, 0, fr + 1, (fr + 1) * SY, (g) => (Math.sin(g) > 0.3 ? WHITE : C[6]), k * 0.85, keep);
  }
  // 고리를 따라 도는 작은 빛 (한 바퀴 = 3초, 이음매 없이 돎)
  for (let i = 0; i < 8; i++) {
    const dir = i % 2 ? 1 : -1, g = (i / 8) * TAU + dir * (t / D) * TAU + rand(i, S) * 0.3;
    const x = Math.cos(g) * fr, y = Math.sin(g) * fr * SY;
    if (Math.sin(g) >= 0) sparkle(p, x, y - 1, 1 + (Math.sin(t * 9 + i) > 0.4 ? 1 : 0), WHITE, C[6], 0.3 * breathe);
    else p.dot(x, y, C[6], 0.6 * breathe);
  }
  sprout(false);
  for (let i = 0; i < 6; i++) {
    const g = (i / 6) * TAU;
    p.glow(Math.cos(g) * fr, Math.sin(g) * fr * SY - 1, 12, C[4], 0.12 * breathe);
  }
}
