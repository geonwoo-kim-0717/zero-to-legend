import Phaser from 'phaser';
import { COLORS, VIEW_W, VIEW_H } from '../config';
import { Sound } from '../systems/Sound';
import { setupCamera, FONT } from '../ui/text';
import { Ads } from '../systems/Ads';
import enemies from '../data/enemies.json';
import zeroRig from '../data/zero_rig.json';
import girlRig from '../data/girl_rig.json';
import coreRig from '../data/core_rig.json';
// src/assets/*.png 를 모두 data URI로 포함하고, 파일 이름을 텍스처 키로 쓴다
const PNGS = import.meta.glob('../assets/*.png', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const PIXEL_ART: [string, string][] = Object.entries(PNGS).map(([path, url]) => [path.split('/').pop()!.replace('.png', ''), url]);
// 1챕터 도시 시안: 도로·구조물 그림과 엔진 조명용 노멀맵(<이름>_n). 파일로 따로 내보낸다 (data URI로 넣으면 첫 화면이 무거워짐)
const CITY = import.meta.glob('../assets/city/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const CITY_URL = new Map(Object.entries(CITY).map(([path, url]) => [path.split('/').pop()!.replace('.png', ''), url]));
// 제로 리모델·여자 주인공(girl_, 80px 그림, 0.5배로 표시): 서 있기·걷기·달리기·대시 프레임과 노멀맵(<이름>_n, 엔진 조명용).
// 엔진 조명(Light2D)은 좌우 반전(flipX)을 노멀맵에 반영하지 않으므로, 동쪽 계열(e·ne·se) 그림은
// 좌우를 뒤집고 노멀맵 R(좌우 기울기)도 뒤집은 서쪽용 텍스처(<이름>_m)를 불러올 때 따로 만든다
const ZERO = import.meta.glob(['../assets/zero/*.png', '../assets/girl/*.png'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ZERO_URL = new Map(Object.entries(ZERO).map(([path, url]) => [path.split('/').pop()!.replace('.png', ''), url]));
// 3D 뼈대로 뽑은 상체·하체 그림 한 장(<캐릭터>_rig.png)과 노멀맵. 장마다 자리는 src/data/<캐릭터>_rig.json의 at
const RIG = import.meta.glob('../assets/rig/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
async function loadRig(scene: Phaser.Scene): Promise<void> {
  for (const d of [zeroRig, girlRig] as { tex: string; at: Record<string, number[]> }[]) {
    try {
      const [img, nm] = await Promise.all([loadImg(RIG[`../assets/rig/${d.tex}.png`]), loadImg(RIG[`../assets/rig/${d.tex}_n.png`])]);
      const t = scene.textures.addImage(d.tex, img, nm);
      if (t) for (const [k, r] of Object.entries(d.at)) t.add(k, 0, r[0], r[1], r[2], r[3]);
    } catch {
      /* 실패하면 예전 8방향 그림으로 그린다 */
    }
  }
  // 아르코난 코어: 보스는 엔진 조명을 받지 않아 노멀맵이 없다
  try {
    const t = scene.textures.addImage(coreRig.tex, await loadImg(RIG[`../assets/rig/${coreRig.tex}.png`]));
    if (t) for (const [k, r] of Object.entries(coreRig.at as Record<string, number[]>)) t.add(k, 0, r[0], r[1], r[2], r[3]);
  } catch {
    /* 실패하면 예전 코어 그림으로 그린다 */
  }
}
function mirrored(img: HTMLImageElement, normal: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  const cx = cv.getContext('2d')!;
  cx.translate(img.width, 0);
  cx.scale(-1, 1);
  cx.drawImage(img, 0, 0);
  if (normal) {
    const d = cx.getImageData(0, 0, cv.width, cv.height);
    for (let i = 0; i < d.data.length; i += 4) d.data[i] = 255 - d.data[i];
    cx.putImageData(d, 0, 0);
  }
  return cv;
}
async function loadZero(scene: Phaser.Scene): Promise<void> {
  const keys = [...ZERO_URL.keys()].filter((k) => !k.endsWith('_n'));
  await Promise.all(
    keys.map(async (k) => {
      try {
        const [img, nm] = await Promise.all([loadImg(ZERO_URL.get(k)!), ZERO_URL.has(`${k}_n`) ? loadImg(ZERO_URL.get(`${k}_n`)!) : Promise.resolve(undefined)]);
        scene.textures.addImage(k, img, nm);
        if (/^zero_.*_(e|ne|se)_\d+$/.test(k)) {
          const t = scene.textures.addCanvas(`${k}_m`, mirrored(img, false));
          if (t && nm) t.setDataSource(mirrored(nm, true));
        }
      } catch {
        /* 한 장이 실패해도 예전 그림으로 돌아가도록 둔다 */
      }
    }),
  );
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image ${url} failed to load`));
    img.src = url;
  });
}
/** 도시 그림을 노멀맵과 짝지어 등록. ground_n은 바닥 텍스처에 나중에 붙이도록 따로 둔다 */
async function loadCity(scene: Phaser.Scene): Promise<void> {
  const keys = [...CITY_URL.keys()].filter((k) => !k.endsWith('_n'));
  await Promise.all(
    keys.map(async (k) => {
      const [img, nm] = await Promise.all([loadImg(CITY_URL.get(k)!), CITY_URL.has(`${k}_n`) ? loadImg(CITY_URL.get(`${k}_n`)!) : Promise.resolve(undefined)]);
      scene.textures.addImage(k, img, nm);
    }),
  );
  // 바닥 노멀맵 (ground_n = 1챕터, ground_industrial_n·ground_tower_n = 2·3챕터)
  for (const k of CITY_URL.keys()) if (k.startsWith('ground') && k.endsWith('_n')) scene.textures.addImage(k, await loadImg(CITY_URL.get(k)!));
}

/**
 * 적 그림의 바깥 윤곽선(검정)을 옅은 보라빛으로 바꾼다.
 * 어두운 바닥 위에서 어두운 적(타워 경비, 드론, 부패 경찰 등)의 실루엣이 묻히지 않게 하는 림 라이트.
 * 원본 PNG는 그대로 두고, 불러올 때만 바꾼다. 안쪽 윤곽선(팔다리 구분선)은 건드리지 않는다.
 */
const ENEMY_IDS = Object.keys(enemies);
const ENEMY_SKINS = ['guard_baton', 'guard_rifle', 'guard_shotgun', 'guard_charger', 'spider_bot'];
const RIM: [number, number, number] = [0x8a, 0x7a, 0xa8];
/** 적 테두리 빛: 11/30 사용자 결정으로 끔 (새 적 그림에서 흰 선처럼 보임). 다시 켜려면 true */
const ENEMY_RIM = false;
function isEnemyKey(key: string): boolean {
  const base = key.replace(/_(w1|w2|aim|charge|drop|land|walk_\d+|swing_\d+|atk_\d+|leap_\d+|charge_\d+|slam_\d+|hook_\d+|gatling_\d+|call_\d+|stomp_\d+|phase_\d+)$/, '');
  return ENEMY_IDS.includes(base) || ENEMY_SKINS.includes(base);
}
function rimLight(img: HTMLImageElement): HTMLCanvasElement {
  const w = img.width;
  const h = img.height;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext('2d')!;
  cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, w, h);
  const a = d.data;
  const clear = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || a[(y * w + x) * 4 + 3] === 0;
  const hit: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (a[i + 3] === 0 || a[i] !== 7 || a[i + 1] !== 6 || a[i + 2] !== 15) continue;
      if (clear(x - 1, y) || clear(x + 1, y) || clear(x, y - 1) || clear(x, y + 1)) hit.push(i);
    }
  for (const i of hit) {
    a[i] = RIM[0];
    a[i + 1] = RIM[1];
    a[i + 2] = RIM[2];
  }
  cx.putImageData(d, 0, 0);
  return cv;
}

/** 프레임 시트: [칸 너비, 칸 높이, 프레임 수, 열 수] */
const SHEETS: Record<string, [number, number, number, number]> = {
  // 코어 중력장 (반지름 72px, tools/art/core3d/fx.py): 땅 0~15 가라앉음, 16~27 무너짐 / 원기둥 앞면 0~21, 뒷면 22~43
  fx_core_grav: [160, 112, 38, 7],
  fx_core_wall: [160, 208, 14, 7],
  fx_core_debris: [160, 160, 16, 8],
  fx_ship_wash: [136, 120, 12, 4],
  fx_ship_wash_move: [136, 120, 12, 4],
  fx_ship_dust: [176, 40, 24, 3],
  fx_land_dust: [112, 40, 18, 3],
  // 남는 장판 불길 (pixelfx 바탕 zerolegend/ground-fire, 15fps 고리). 원점 = 장판 가운데 (fire 0.5,0.6 / plasma 0.5,0.645)
  fx_groundfire_fire: [62, 60, 30, 6],
  // 큰 장판용 불길 (장판 원은 그대로 크고 불길 한 줄기는 원본 크기): 반지름 32·44·60·80·104
  fx_groundfire_fire_r32: [82, 79, 30, 6],
  fx_groundfire_fire_r44: [98, 94, 30, 6],
  fx_groundfire_fire_r60: [128, 97, 30, 6],
  fx_groundfire_fire_r80: [172, 100, 30, 6],
  fx_groundfire_fire_r104: [224, 122, 30, 6],
  // 수리 포탑 회복 장판 (pixelfx holy/heal-aoe 바탕 zerolegend/heal-pulse, 15fps 45장 한 번 → 3초마다 다시). 원점 0.49, 0.65
  fx_repair_field: [70, 41, 45, 9],
  // 해킹 드론 (사용자 시안 움짤: 10fps 30장, 붉은 눈이 깜빡임)
  hackdrone_anim: [16, 17, 30, 10],
  fx_groundfire_plasma: [104, 76, 30, 6],
  fx_groundfire_plasma_r56: [120, 98, 30, 6],
  fx_shield_bash: [64, 40, 8, 3],
  fx_baton_slash: [136, 104, 10, 3],
  fx_hack_pulse: [64, 48, 10, 3],
  // 그레고르 손바닥 레이저 (pixelfx_zerolegend/palm-laser, 30fps 고리, 빔 길이 160px을 가로로 늘려 씀). 원점 = 손바닥 (4, 12)
  fx_palm_laser: [168, 24, 12, 2],
  // 레이저가 지나간 바닥 지짐 (pixelfx_zerolegend/laser-scorch, 15fps 한 번). 원점 = 자국 가운데 (14, 26)
  fx_laser_scorch: [28, 34, 25, 6],
  // 안드로이드 얼굴 LED 표정 조각 (face_patch.py, 프레임마다 한 칸)
  midboss3_face_normal: [32, 48, 51, 10],
  midboss3_face_attack: [32, 48, 51, 10],
  midboss3_face_hit: [32, 48, 51, 10],
  midboss3_face_angry: [32, 48, 51, 10],
  midboss3_face_warning: [32, 48, 51, 10],
  midboss3_face_flash: [32, 48, 51, 10],
  fx_sniper_muzzle: [96, 72, 23, 5],
  fx_boss_muzzle: [24, 30, 5, 5],
  fx_boss_stomp: [208, 172, 37, 8],
  fx_boss_stomp_p2: [116, 99, 37, 8],
  fx_boss_casing: [35, 62, 84, 28],
  fx_hook_trail: [48, 9, 3, 3],
  fx_hook_flash: [11, 11, 3, 3],
  fx_hook_hit: [9, 9, 3, 3],
  // XM-4 (boss2_anim.json fx): 방향 시트는 열 = 16방향, 행 = 프레임
  fx_boss2_missile: [22, 22, 48, 16],
  fx_boss2_missile_smoke: [12, 12, 6, 6],
  fx_boss2_missile_hit: [32, 32, 8, 8],
  fx_boss2_mg_flash: [22, 22, 48, 16],
  fx_boss2_mg_lit: [144, 123, 32, 16],
  fx_boss2_cannon_flash: [30, 30, 48, 16],
  fx_boss2_plasma_bolt: [40, 40, 48, 16],
  fx_boss2_plasma_warn: [104, 48, 8, 8],
  fx_boss2_plasma_boom: [224, 200, 52, 7],
  fx_boss2_casing: [72, 124, 102, 34],
};

/** data URI 이미지를 텍스처로 등록 */
function loadTexture(scene: Phaser.Scene, key: string, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // 블랙 실드(trooper_)와 보스(boss·midboss)는 밝은 테두리 빛 없이 원래 검정 외곽선 (사용자 결정: 실루엣이 흐려짐)
      if (ENEMY_RIM && isEnemyKey(key) && !/^(trooper_|boss|midboss)/.test(key)) scene.textures.addCanvas(key, rimLight(img));
      else scene.textures.addImage(key, img);
      resolve();
    };
    img.onerror = () => reject(new Error(`texture ${key} failed to load`));
    img.src = url;
  });
}

/** 픽셀아트 PNG(src/assets)를 불러오고, 아직 그림이 없는 항목(보스·탄·아이템)은 도형으로 임시 텍스처를 만든다 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    setupCamera(this);
    const bar = this.add.rectangle(VIEW_W / 2 - 100, VIEW_H / 2 + 14, 0, 4, COLORS.cyan).setOrigin(0, 0.5);
    this.add.rectangle(VIEW_W / 2, VIEW_H / 2 + 14, 200, 4).setStrokeStyle(1, COLORS.gridLine);
    this.add.text(VIEW_W / 2, VIEW_H / 2 - 6, 'LOADING', { fontFamily: FONT, fontStyle: '700', fontSize: '12px', color: '#8a7aa8', resolution: 2 }).setOrigin(0.5);
    this.load.on('progress', (v: number) => (bar.width = 200 * v));
    Sound.preload(this);
    Ads.loadingStart();
  }

  create(): void {
    Sound.init(this.game);
    this.children.removeAll(true);
    const g = this.add.graphics();
    const make = (key: string, w: number, h: number, draw: () => void) => {
      g.clear();
      draw();
      g.generateTexture(key, w, h);
    };

    make('glow', 32, 32, () => {
      for (let r = 16; r > 0; r -= 2) g.fillStyle(0xffffff, 0.04 + (16 - r) * 0.012).fillCircle(16, 16, r);
    });
    make('bullet', 6, 6, () => {
      g.fillStyle(COLORS.yellow).fillCircle(3, 3, 3);
      g.fillStyle(0xffffff).fillCircle(3, 3, 1);
    });
    make('xp', 6, 8, () => {
      g.fillStyle(COLORS.green).fillPoints([{ x: 3, y: 0 }, { x: 6, y: 4 }, { x: 3, y: 8 }, { x: 0, y: 4 }], true);
    });
    make('ebullet', 6, 6, () => {
      g.fillStyle(0xff2a3a).fillCircle(3, 3, 3);
      g.fillStyle(0xffffff).fillCircle(3, 3, 1);
    });
    make('hackdrone', 8, 8, () => {
      g.fillStyle(COLORS.cyan).fillRect(1, 1, 6, 6);
      g.fillStyle(0xffffff).fillRect(3, 3, 2, 2);
    });
    make('grenade', 6, 6, () => {
      g.fillStyle(COLORS.magenta).fillCircle(3, 3, 3);
      g.fillStyle(COLORS.yellow).fillCircle(3, 3, 1);
    });
    make('heal', 10, 10, () => {
      g.fillStyle(0xffffff).fillRect(0, 0, 10, 10);
      g.fillStyle(COLORS.green).fillRect(4, 1, 2, 8).fillRect(1, 4, 8, 2);
    });
    // 칩 (판 안 재화, 임시 그림: 하늘색 마름모)
    make('chip', 8, 8, () => {
      g.fillStyle(0x00e5f2).fillTriangle(4, 0, 8, 4, 4, 8).fillTriangle(4, 0, 0, 4, 4, 8);
      g.fillStyle(0xe8f7ff).fillTriangle(4, 1, 6, 4, 4, 4);
    });
    // 개편 2단계 임시 보급 상자 (등급 색은 Pickup에서 틴트)
    make('chest', 16, 12, () => {
      g.fillStyle(0x2a2440).fillRect(0, 2, 16, 10);
      g.fillStyle(0xffffff).fillRect(0, 2, 16, 2).fillRect(7, 2, 2, 10);
      g.lineStyle(1, 0xffffff, 1).strokeRect(0.5, 2.5, 15, 9);
      g.fillStyle(0xffffff).fillRect(6, 0, 4, 3);
    });
    make('wave', 18, 8, () => {
      g.fillStyle(COLORS.cyan, 0.5).fillEllipse(9, 4, 18, 8);
      g.fillStyle(0xffffff).fillEllipse(11, 4, 10, 3);
    });
    make('missile', 8, 4, () => {
      g.fillStyle(0xe8f7ff).fillRect(0, 1, 6, 2);
      g.fillStyle(0xff2a3a).fillRect(6, 0, 2, 4);
      g.fillStyle(COLORS.orange).fillRect(0, 1, 1, 2);
    });
    make('mine', 8, 8, () => {
      g.fillStyle(0x1a1030).fillCircle(4, 4, 4);
      g.fillStyle(0x8a7aa8).fillCircle(4, 4, 3);
      g.fillStyle(0xff2a3a).fillRect(3, 3, 2, 2);
    });
    make('turretw', 12, 12, () => {
      g.fillStyle(0x8a7aa8).fillRect(2, 3, 8, 6);
      g.fillStyle(0x1a1030).fillRect(3, 4, 6, 4);
      g.fillStyle(0xe8f7ff).fillRect(8, 5, 4, 2);
      g.fillStyle(COLORS.yellow).fillRect(4, 5, 2, 2);
    });
    make('spark', 3, 3, () => g.fillStyle(0xffffff).fillRect(0, 0, 3, 3));
    make('scan', 4, 2, () => g.fillStyle(0x000000, 0.25).fillRect(0, 1, 4, 1));
    g.destroy();

    // 웹 폰트가 준비된 뒤 글자를 그려야 대체 글꼴로 굳지 않는다 (최대 2초 대기)
    const ready = document.fonts
      ? Promise.race([
          Promise.all([document.fonts.load('700 16px "Noto Sans KR"'), document.fonts.load('900 16px "Noto Sans KR"')]),
          new Promise((r) => setTimeout(r, 2000)),
        ])
      : Promise.resolve();
    Promise.all([ready.catch(() => undefined), loadCity(this), loadZero(this), loadRig(this), ...PIXEL_ART.map(([k, u]) => loadTexture(this, k, u))])
      .then(() => {
        // 효과 시트: 한 장 그림을 같은 크기 칸으로 잘라 프레임 '0'..'n-1' 로 등록 (왼쪽 위부터 가로 순서)
        for (const [key, [fw, fh, n, cols]] of Object.entries(SHEETS)) {
          if (!this.textures.exists(key)) continue;
          const tex = this.textures.get(key);
          for (let i = 0; i < n; i++) tex.add(String(i), 0, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
        }
        Ads.loadingStop();
        // index.html의 첫 접속 로딩 표시를 걷어 낸다
        document.getElementById('boot')?.classList.add('done');
        // CrazyGames: 한 번의 클릭으로 플레이할 수 있게 타이틀을 건너뛰고 아지트로
        this.scene.start(Ads.provider === 'crazygames' ? 'Hideout' : 'Title');
      })
      .catch((e) => console.error(e));
  }
}
