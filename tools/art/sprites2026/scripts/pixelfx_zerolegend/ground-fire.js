// Zero to Legend: a calm, shallow fire burning on a patch of floor (incendiary missile, plasma pool).
// Built on pixelfx's fire recipe (flame tongues, licks, embers, floor light), which is adapted from Sprite Fusion's
// open-source fire (https://www.spritefusion.com/pixel-art-vfx/fire), MIT License, Copyright (c) 2026 Hugo Duprez.
import { Rng, fit, mix, rand, WHITE } from "../../core/index.js";
import { noiseFor, hotFirst, flameTongue, lick, ember, drift, floorLight, looped, LAYERS, BACK_LAYERS } from "../fire/_lib.js";

export const meta = {
  name: "Ground fire",
  desc: "A patch of floor quietly burning: a scorched, glowing bed and many low flames rocking gently across it, a few embers rising.",
  tags: ["fire", "ground", "patch", "area", "burn", "loop"],
  size: [144, 80],
  origin: [72, 52],
  duration: 2,
  loop: true,
  fps: 30,
  bg: "ground",
  options: {
    palette: ["#4a1712", "#8a1f17", "#c9281f", "#f2561d", "#ff8a2a", "#ffc23d", "#ffe26b", "#fff3a6", "#ffffff"],
    char: ["#120a08", "#24120c", "#3a1a10"],
    rx: 24,
    height: 12,
    seed: 4,
  },
};

const D = meta.duration, NL = noiseFor(D);

export function draw(p, t, o) {
  const F = fit(o.palette, 9), H = hotFirst(F), C = fit(o.char, 3), S = o.seed, RX = o.rx, RY = RX * 0.55, HC = o.height;
  const N = (rate, seed = 0, off = 0) => NL(t, rate, seed, off);
  const fl = 0.85 + 0.15 * N(3, S + 1);
  const GLOW = mix(mix(H[3], H[4], 0.5), WHITE, 0.2);

  // the scorched bed: charred floor, darker at the middle, embers breathing in the cracks
  p.shade(-RX - 1, -RY - 1, RX + 1, RY + 1, (x, y, out) => {
    const dx = x / RX, dy = y / RY, d = dx * dx + dy * dy;
    if (d > 1) return;
    const h = rand(Math.floor(x / 2), Math.floor(y / 1.5), S + 20);
    const edge = d > 0.7;
    if (edge && h < 0.45) return; // ragged rim
    if (h > 0.9 && d < 0.8) {
      const g = 0.5 + 0.5 * Math.sin((t / D) * Math.PI * 4 + h * 40);
      out.k = 0.2 * g;
      return g > 0.7 ? H[5] : H[7];
    }
    return d < 0.35 ? C[0] : d < 0.7 ? C[1] : C[2];
  });

  // low tongues scattered over the bed, back rows first, each rocking slowly
  const R = new Rng(S);
  const n = Math.round(RX / 2.3);
  const T = [];
  for (let i = 0; i < n; i++) {
    const a = R.range(0, Math.PI * 2), r = Math.sqrt(R.next()) * 0.82;
    const x = Math.cos(a) * RX * r, y = Math.sin(a) * RY * r;
    T.push({ x, y, h: HC * R.range(0.55, 1.1) * (1 - 0.35 * r), w: R.range(1.8, 2.8), n: (S * 7 + i) * 13 });
  }
  T.sort((a, b) => a.y - b.y);
  const height = (q, tt) => q.h * (0.8 + 0.2 * NL(tt, 2, q.n) + 0.12 * Math.max(0, NL(tt, 3, q.n + 70) - 0.5));
  for (const q of T) {
    const h = height(q, t);
    flameTongue(p, Math.round(q.x), Math.round(q.y), h, q.w, NL(t, 1, q.n + 40) * 1.2, N, q.n, H, q.y < 0 ? BACK_LAYERS : LAYERS, 0.4, 0.6);
  }
  // little licks lifting off the tips now and then
  looped(t, D, n * 3, S + 220, (r, j) => ({ i: j % n, vx: r.range(-2, 2), vy: -r.range(8, 14), s: r.range(0.8, 1.2), life: 0.22 }), (q, age) => {
    const T0 = T[q.i], h = height(T0, t - age);
    lick(p, T0.x + q.vx * age, T0.y - h + q.vy * age, 1 - age / q.life, q.s, H);
  });
  // a few embers drifting up
  const EMB = [H[1], H[2], H[4], H[6]];
  looped(t, D, Math.round(n * 0.8), S + 500, (r) => ({ x: r.range(-RX * 0.7, RX * 0.7), y: r.range(-RY * 0.5, RY * 0.5) - 2, vx: r.range(-6, 6), vy: -r.range(14, 26), life: r.range(0.7, 1.3), s: r.range(1, 1.4), a: r.range(0, 6.3) }), (q, age) => {
    const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 0, -20, 1.6, 1.6);
    ember(p, x + 3 * (Math.sin(age * 2.3 + q.a) - Math.sin(q.a)), y, 1 - age / q.life, q.s, EMB, age * 40 + q.a);
  });
  // soft light over the patch
  floorLight(p, 0, 0, RX * 1.25, RY * 1.25, GLOW, 0.22 * fl);
  p.glow(0, -HC * 0.5, RX * 1.6, GLOW, 0.12 * fl);
}
