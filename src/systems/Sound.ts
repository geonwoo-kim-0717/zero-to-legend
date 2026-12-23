import Phaser from 'phaser';
import audio from '../data/audio.json';
import { Ads } from './Ads';

export type SfxKey = keyof typeof audio.sfx;
export type MusicKey = keyof typeof audio.music;
export type Vol = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound;
/** 보스 소리 옵션. vol: audio.json 크기에 곱함, gap: 같은 소리 최소 간격(ms), skip: 앞부분 건너뛰기(초), rise: 이 시간(초) 동안 점점 커짐 */
export interface BossSfx {
  vol?: number;
  detune?: number;
  gap?: number;
  skip?: number;
  rise?: number;
}
const PEAKS = audio.peaks as unknown as Record<string, number | undefined>;
const centsRate = (c: number) => 2 ** (c / 1200);
/** 지금 나는 보스 소리 (보스가 죽으면 끊는다) */
const bossVoices = new Set<Vol>();

const STORAGE_KEY = 'ztl-muted';
/** 설정 창 음량 (0~100%, 슬라이더). 100이 audio.json에 맞춘 원래 크기. 예전 10칸 저장값('ztl-volume')은 ×10으로 옮김 */
const VOL_KEY = 'ztl-vol';
let musicLevel = 100;
let sfxLevel = 100;
try {
  const cur = localStorage.getItem(VOL_KEY);
  const old = cur ? null : localStorage.getItem('ztl-volume');
  const v = JSON.parse(cur ?? old ?? 'null') as { m?: number; s?: number } | null;
  const k = old ? 10 : 1;
  if (v && typeof v.m === 'number') musicLevel = Math.max(0, Math.min(100, Math.round(v.m * k)));
  if (v && typeof v.s === 'number') sfxLevel = Math.max(0, Math.min(100, Math.round(v.s * k)));
} catch {
  /* 저장소를 못 쓰는 환경 */
}
const saveVol = () => {
  try {
    localStorage.setItem(VOL_KEY, JSON.stringify({ m: musicLevel, s: sfxLevel }));
  } catch {
    /* 무시 */
  }
};
let game: Phaser.Game | null = null;
const lastPlayed = new Map<string, number>();
let current: { key: MusicKey; sound: Vol } | null = null;
let pending: MusicKey | null = null;
/** 소리 잠금이 풀리길 기다리는 곡 시작 함수 (항상 하나만 — 여러 장면이 부르면 곡이 겹쳐 재생되던 문제 방지) */
let unlockHook: (() => void) | null = null;
let duckFactor = 1;
/** 블랙 실드 습격 연출 중: 습격 소리 말고 나머지(음악·효과음)를 줄인다. 0이면 꺼짐, 값은 끝낼 시각(안전장치) */
let raidFocusUntil = 0;
const RAID_KEYS: readonly string[] = audio.raidDuck.keep;
const raidFocusOn = () => performance.now() < raidFocusUntil;
/** 사용자가 끈 소리 / 포털(CrazyGames)이 끈 소리 — 둘 중 하나라도 켜져 있으면 음소거 */
let userMuted = false;
let portalMuted = false;
const applyMute = () => {
  if (game) game.sound.mute = userMuted || portalMuted;
};
/** 이 시각까지 다른 효과음을 줄인다 (슬로우 모션 '우우웅'이 잘 들리게) */
let sfxDuckUntil = 0;
/** 뉴럴 오버클럭 중: 효과음·배경음악을 느리고 낮게 (1 = 보통) */
let sfxRate = 1;
let musicSlow = 1;
let musicBaseRate = 1;
const applyMusicRate = () => {
  if (current && 'setRate' in current.sound) current.sound.setRate(Phaser.Math.Clamp(musicBaseRate * musicSlow, 0.4, 1));
};

/** 장면 전환과 무관하게 볼륨을 서서히 바꾼다 (장면이 꺼져도 페이드가 끊기지 않게 rAF 사용) */
function fade(s: Vol, from: number, to: number, ms: number, done?: () => void): void {
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    if (!s.manager) return; // 이미 파괴됨
    s.volume = from + (to - from) * k;
    if (k < 1) requestAnimationFrame(step);
    else done?.();
  };
  requestAnimationFrame(step);
}

const target = (key: MusicKey) => (musicLevel / 100) * audio.musicVolume * audio.music[key].volume * duckFactor * (raidFocusOn() ? audio.raidDuck.factor : 1);

/** 소리 파일 버전: 파일을 같은 이름으로 바꾸면 audio.json assetVersion을 올려 브라우저 캐시에 남은 옛 소리를 피한다 */
const AV = `?v=${(audio as { assetVersion?: number }).assetVersion ?? 1}`;

const duckFor = (key: SfxKey, now: number) =>
  (key !== 'slowmo' && now < sfxDuckUntil ? audio.slowmoDuck.factor : 1) * (raidFocusOn() && !RAID_KEYS.includes(key) ? audio.raidDuck.factor : 1);

/** 효과음·배경음악 관리. 모든 장면이 같은 전역 사운드 매니저를 쓴다 */
export const Sound = {
  preload(scene: Phaser.Scene): void {
    for (const k of Object.keys(audio.sfx)) scene.load.audio(`sfx-${k}`, `audio/sfx/${k}.mp3${AV}`);
    // 2·3챕터 곡은 첫 로딩을 늘리지 않도록 전투가 시작된 뒤 뒤에서 받는다 (lazyLoad)
    for (const [k, m] of Object.entries(audio.music)) if (!m.lazy) scene.load.audio(`music-${k}`, `audio/${m.file}${AV}`);
  },

  /** 나중에 쓰는 곡을 뒤에서 내려받는다. 받는 사이에 그 곡을 틀라고 했으면 받는 대로 튼다 */
  lazyLoad(scene: Phaser.Scene): void {
    if (!game) return;
    let n = 0;
    for (const [k, m] of Object.entries(audio.music)) {
      if (!m.lazy || game.cache.audio.exists(`music-${k}`)) continue;
      scene.load.audio(`music-${k}`, `audio/${m.file}${AV}`);
      n++;
    }
    if (!n) return;
    scene.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
      if (pending && key === `music-${pending}` && !current) {
        const k = pending;
        pending = null;
        Sound.music(k);
      }
    });
    scene.load.start();
  },

  init(g: Phaser.Game): void {
    game = g;
    let muted = false;
    try {
      muted = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
    userMuted = muted;
    applyMute();
    Ads.onPortalMute((m) => {
      portalMuted = m;
      applyMute();
    });
  },

  get muted(): boolean {
    return game?.sound.mute ?? false;
  },

  toggleMute(): boolean {
    if (!game) return false;
    userMuted = !userMuted;
    applyMute();
    try {
      localStorage.setItem(STORAGE_KEY, userMuted ? '1' : '0');
    } catch {
      /* 무시 */
    }
    return game.sound.mute;
  },

  /** 사용자가 M키(소리 끄기)로 끈 상태인지 (포털이 끈 것은 빼고) */
  get userMuted(): boolean {
    return userMuted;
  },
  /** 배경음 음량 % (0~100) */
  get musicLevel(): number {
    return musicLevel;
  },
  /** 효과음 음량 % (0~100) */
  get sfxLevel(): number {
    return sfxLevel;
  },
  setMusicLevel(n: number): void {
    musicLevel = Math.max(0, Math.min(100, Math.round(n)));
    saveVol();
    if (current) current.sound.volume = target(current.key);
  },
  setSfxLevel(n: number): void {
    sfxLevel = Math.max(0, Math.min(100, Math.round(n)));
    saveVol();
  },

  /** 효과음. 같은 소리가 minGap(ms) 안에 다시 오면 무시해서 겹쳐 시끄러워지지 않게 한다 */
  play(key: SfxKey, detune?: number): void {
    if (!game || game.sound.mute || sfxLevel === 0) return;
    const def = audio.sfx[key];
    const now = performance.now();
    if (now - (lastPlayed.get(key) ?? -1e9) < def.minGap) return;
    lastPlayed.set(key, now);
    if (!game.cache.audio.exists(`sfx-${key}`)) return;
    if (key === 'slowmo') sfxDuckUntil = now + audio.slowmoDuck.ms;
    const duck = duckFor(key, now);
    // 슬로우 모션 전용 소리는 원래 속도로, 나머지는 오버클럭 중이면 느리고 낮게
    const rate = key === 'slowmo' || key === 'slowmo_out' ? 1 : sfxRate;
    game.sound.play(`sfx-${key}`, { volume: def.volume * audio.sfxVolume * (sfxLevel / 100) * duck, detune: detune ?? (Math.random() * 2 - 1) * def.detune, rate });
  },

  /** 보스 소리. 최소 간격을 무기·잡몹 소리와 따로 재서, 같은 소리를 플레이어가 방금 냈어도 빠지지 않는다. 멈출 수 있게 소리를 돌려준다 */
  boss(key: SfxKey, o: BossSfx = {}): Vol | null {
    if (!game || game.sound.mute || sfxLevel === 0) return null;
    const now = performance.now();
    const id = `boss:${key}`;
    if (now - (lastPlayed.get(id) ?? -1e9) < (o.gap ?? 40)) return null;
    lastPlayed.set(id, now);
    if (!game.cache.audio.exists(`sfx-${key}`)) return null;
    const def = audio.sfx[key];
    const detune = (o.detune ?? 0) + (Math.random() * 2 - 1) * def.detune * 0.5;
    const volume = def.volume * (o.vol ?? 1) * audio.sfxVolume * (sfxLevel / 100) * duckFor(key, now);
    const s = game.sound.add(`sfx-${key}`) as Vol;
    const end = () => {
      bossVoices.delete(s);
      if (s.manager) s.destroy();
    };
    s.once(Phaser.Sound.Events.COMPLETE, end);
    s.once(Phaser.Sound.Events.STOP, end);
    bossVoices.add(s);
    s.play({ volume, detune, rate: sfxRate, seek: (o.skip ?? 0) * centsRate(o.detune ?? 0) * sfxRate });
    if (o.rise && 'volumeNode' in s && s.volumeNode) {
      const g = s.volumeNode.gain;
      const t = (game.sound as Phaser.Sound.WebAudioSoundManager).context.currentTime;
      g.setValueAtTime(volume * 0.3, t);
      g.linearRampToValueAtTime(volume, t + o.rise / sfxRate);
    }
    return s;
  },

  /** 소리 시작부터 가장 큰 순간까지 걸리는 시간(초) */
  lead(key: SfxKey, detune = 0): number {
    return (PEAKS[key] ?? 0) / (centsRate(detune) * sfxRate);
  },

  /** 보스 소리를 서서히 끈다. s를 주면 그 소리만, 없으면 전부 (보스 처치) */
  bossStop(s?: Vol | null, ms = 150): void {
    for (const v of s ? [s] : [...bossVoices]) if (bossVoices.has(v)) fade(v, v.volume, 0, ms, () => v.stop());
  },

  /** 배경음악 교체 (교차 페이드). null이면 끈다 */
  music(key: MusicKey | null, fadeMs = 700): void {
    if (!game) return;
    if (current?.key === key) return;
    pending = key;
    const old = current;
    current = null;
    if (old) fade(old.sound, old.sound.volume, 0, fadeMs, () => old.sound.destroy());
    if (!key) return;
    const start = () => {
      if (pending !== key || !game || !game.cache.audio.exists(`music-${key}`)) return;
      if (current?.key === key) return;
      if (current) {
        const prev = current;
        fade(prev.sound, prev.sound.volume, 0, fadeMs, () => prev.sound.destroy());
      }
      const s = game.sound.add(`music-${key}`, { loop: true, volume: 0 }) as Vol;
      s.play();
      current = { key, sound: s };
      applyMusicRate();
      fade(s, 0, target(key), fadeMs);
    };
    // 브라우저는 사용자가 한 번 누르기 전까지 소리를 막으므로, 그 뒤에 시작
    if (unlockHook) game.sound.off(Phaser.Sound.Events.UNLOCKED, unlockHook);
    unlockHook = null;
    if (game.sound.locked) {
      unlockHook = () => {
        unlockHook = null;
        start();
      };
      game.sound.once(Phaser.Sound.Events.UNLOCKED, unlockHook);
    } else start();
  },

  /** 배경음악 재생 속도 (슬로우 모션 때 음악도 느려지며 음이 내려감). 1 = 원래 속도 */
  musicRate(r: number): void {
    musicBaseRate = Phaser.Math.Clamp(r, 0.5, 1);
    applyMusicRate();
  },

  /** 뉴럴 오버클럭(산데비스탄 느낌): 켜면 배경음악과 효과음이 함께 느려지고 낮아진다 */
  slowWorld(on: boolean): void {
    sfxRate = on ? audio.overclockAudio.sfxRate : 1;
    musicSlow = on ? audio.overclockAudio.musicRate : 1;
    applyMusicRate();
  },

  /** 광고가 나오는 동안 모든 소리를 멈췄다가 다시 튼다 */
  adPause(on: boolean): void {
    if (!game) return;
    if (on) game.sound.pauseAll();
    else game.sound.resumeAll();
  },

  /** 블랙 실드 습격(사이렌 ~ 마지막 착지) 동안 습격 소리가 묻히지 않게 다른 소리를 줄인다.
   *  끄는 걸 놓쳐도 maxMs 뒤엔 저절로 풀린다 */
  raidFocus(on: boolean): void {
    const was = raidFocusOn();
    raidFocusUntil = on ? performance.now() + audio.raidDuck.maxMs : 0;
    if (was === on || !current) return;
    const s = current.sound;
    const key = current.key;
    fade(s, s.volume, target(key), audio.raidDuck.fadeMs);
    if (on) {
      // 안전장치로 풀릴 때 음악도 되돌린다
      const until = raidFocusUntil;
      setTimeout(() => {
        if (raidFocusUntil === until && current) {
          raidFocusUntil = 0;
          fade(current.sound, current.sound.volume, target(current.key), audio.raidDuck.fadeMs);
        }
      }, audio.raidDuck.maxMs + 50);
    }
  },

  /** 일시정지 등에서 배경음악을 잠시 줄인다 (1 = 원래 크기) */
  duck(f: number): void {
    duckFactor = f;
    if (current) current.sound.volume = target(current.key);
  },
};
