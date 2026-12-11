// Zero to Legend: 그레고르 전자석 집게의 끌어당김. pixelfx lightning/electrified·charge-up(MIT, Copyright (c) 2026 Patch,
// 번개 그리기는 Sprite Fusion lightning, MIT, Copyright (c) 2026 Hugo Duprez)의 번개 선·잔불꽃을 빌려,
// 집게 끝(꼭짓점, 왼쪽)에서 오른쪽으로 벌어지는 원뿔 안에 자기장 고리가 바깥에서 집게 쪽으로 빨려 들어가고,
// 빛 알갱이가 꼭짓점으로 끌려가며, 집게 끝엔 작은 전기가 튄다. 게임에선 보스 방향으로 돌리고 사거리에 맞춰 늘인다.
import { fit, cycle, rng, clamp, WHITE } from "../../core/index.js";
import { VOLT, zigzag, crackle } from "../lightning/_lib.js";

export const meta = {
  name: "Magnet pull",
  desc: "A cone opens from the claw tip; field rings sweep in from the far end and shrink into the tip, motes are dragged in, and the tip crackles.",
  tags: ["magnet", "pull", "electric", "cone", "loop"],
  size: [308, 284],
  origin: [4, 142],
  duration: 1,
  loop: true,
  fps: 15,
  bg: "dark",
  options: { palette: VOLT, length: 300, half: 25, rings: 4, motes: 34, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), L = o.length, A = (o.half * Math.PI) / 180, tn = Math.tan(A), ph = t / meta.duration;
  const fr = Math.floor(t * meta.fps);
  // 원뿔: 아주 옅은 몸, 가장자리는 집게 쪽으로 흘러가는 점선
  for (let x = 2; x <= L; x++) {
    const w = x * tn, v = x / L;
    for (let y = Math.floor(-w); y <= Math.ceil(w); y++) {
      const q = Math.abs(y + 0.5) / w;
      if (q > 1) continue;
      if (q > 1 - 1.2 / w) {
        if (((x + Math.floor(ph * 48)) % 6) < 3) p.px(x, y, v < 0.25 ? C[6] : C[5]);
      } else p.blend(x + 0.5, y + 0.5, C[4], 0.05 + 0.1 * (1 - v) + 0.12 * q ** 6);
    }
  }
  // 자기장 고리: 꼭짓점을 중심으로 한 원호가 먼 끝에서 다가오며 빨라지고 밝아진다
  for (let i = 0; i < o.rings; i++) {
    const k = (((i / o.rings + ph) % 1) + 1) % 1, r = L * (1 - k) ** 1.35 + 3;
    if (r < 6) continue;
    const R = rng(o.seed, i, fr >> 1), steps = Math.max(8, Math.ceil(r * A * 2));
    const pts = [];
    for (let s = 0; s <= steps; s++) {
      const a = -A + (2 * A * s) / steps, rr = r + R.range(-1.6, 1.6) * (s % 2);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    crackle(p, { paths: [{ pts, w: 1 }] }, clamp(0.35 + 0.65 * k), C, 0.35, clamp(0.4 + k));
  }
  // 빛 알갱이: 원뿔 안 아무 데서나 꼭짓점으로 끌려가며 꼬리를 남긴다
  cycle(t, meta.duration, o.motes, o.seed + 1, (r) => r.range(0.45, 0.9), (age, life, r) => {
    const k = age / life, r0 = r.range(0.35, 1) * L, a = r.range(-0.9, 0.9) * A;
    const d = r0 * (1 - k * k), d1 = r0 * (1 - Math.max(0, k - 0.12) ** 2);
    const x = Math.cos(a) * d, y = Math.sin(a) * d, x1 = Math.cos(a) * d1, y1 = Math.sin(a) * d1;
    const c = r.chance(0.4) ? WHITE : C[6];
    p.line(x1, y1, x, y, (u) => (u > 0.6 ? c : C[4]), Math.min(1, k * 4));
    if (k > 0.6) p.glow(x, y, 4, C[5], 0.4 * k);
  });
  // 집게 끝: 짧은 전기가 매 장 새로 튄다
  const R = rng(o.seed + 7, fr, 3);
  for (let i = 0; i < 3; i++) {
    const a = R.range(-1.6, 1.6), l = R.range(6, 13);
    crackle(p, zigzag(R, 0, 0, Math.cos(a) * l, Math.sin(a) * l, 0.4, 0.3), R.range(0.5, 1), C, 0.6);
  }
  p.glow(0, 0, 16, C[5], 0.8);
  p.glow(0, 0, 6, WHITE, 0.8);
}
