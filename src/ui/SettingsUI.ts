import Phaser from 'phaser';
import { BASE_TEXT } from './text';
import { VIEW_W, VIEW_H } from '../config';
import { Sound } from '../systems/Sound';
import { Settings } from '../systems/Settings';
import { toggleFullscreen, isEmbedded, isTouch } from '../systems/Fullscreen';
import { Ads } from '../systems/Ads';
import { t } from '../i18n';

/**
 * 일시정지 → '설정' 창 (사용자 선택: 시안 A 칸 막대 + −/+ 버튼, '모두 끄기' 줄 없음, UI 세션)
 * 소리: 배경음·효과음 음량 10칸 (칸을 직접 눌러도 그 값). 화면: 화면 효과 V · 피해 숫자 H · 진의 적 소개 U · 전체화면 F
 * 전체화면 줄은 앱 속 화면·iframe·포털(CrazyGames)·지원 안 하는 브라우저에서는 숨긴다.
 * 키(M·V·H·U·F)는 GameScene에 숨겨 둔 토글이 그대로 받고, 창이 열려 있으면 다시 그려 값을 맞춘다.
 */
const W = 340;
const ROW = 22;
const CYAN = 0x00f0ff;

const T = (size: number, color: string, extra: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}) => ({ ...BASE_TEXT, fontSize: `${size}px`, color, strokeThickness: 0, ...extra });

export function openSettings(s: Phaser.Scene, onClose: () => void): Phaser.GameObjects.Container {
  const root = s.add.container(0, 0).setScrollFactor(0).setDepth(420);
  const showFs = !isEmbedded() && Ads.provider !== 'crazygames' && s.scale.fullscreen.available;
  const keyHint = !isTouch();
  const H = 34 + 14 + ROW * 2 + 14 + 6 + 14 + ROW * (showFs ? 4 : 3) + 8;
  const x0 = Math.round((VIEW_W - W) / 2);
  const y0 = Math.max(6, Math.round((VIEW_H - 40 - H) / 2));
  const cx0 = x0 + 130;
  let alive = true;

  const add = <G extends Phaser.GameObjects.GameObject>(o: G): G => {
    (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor?.(0);
    root.add(o);
    return o;
  };
  /** 누르는 영역 (손가락용으로 그림보다 넉넉하게). up: 브라우저가 사용자 입력으로 인정하는 pointerup에서 바로 실행 (전체화면) */
  const hit = (x: number, y: number, w: number, h: number, act: () => void, up = false) => {
    const r = add(s.add.rectangle(x, y, w, h, 0xffffff, 0).setOrigin(0).setInteractive({ useHandCursor: true }));
    let armed = false;
    r.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      armed = true;
    });
    r.on('pointerout', () => (armed = false));
    r.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      if (armed || up) act();
      armed = false;
    });
    return r;
  };

  // 누른 물체의 입력 처리 도중에 지우지 않도록, 다시 그리기·닫기는 한 박자 뒤에
  const later = (f: () => void) => setTimeout(() => alive && f(), 0);
  const redraw = () => later(draw);
  const close = () => {
    if (!alive) return;
    Sound.play('hover');
    later(onClose);
  };

  const draw = () => {
    root.removeAll(true);
    // 뒤를 막는 판 (빈 곳을 눌러도 게임이 계속되지 않고 창만 닫힘)
    const back = add(s.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x04020a, 0.55).setOrigin(0).setInteractive());
    back.on('pointerup', close);
    const g = add(s.add.graphics());
    g.fillStyle(0x0c0720, 0.97).fillRect(x0, y0, W, H);
    g.lineStyle(4, CYAN, 0.18).strokeRect(x0 - 2, y0 - 2, W + 4, H + 4);
    g.lineStyle(1.5, CYAN, 1).strokeRect(x0 + 0.5, y0 + 0.5, W - 1, H - 1);
    // 창 안을 눌러도 닫히지 않게
    add(s.add.rectangle(x0, y0, W, H, 0xffffff, 0).setOrigin(0).setInteractive());
    add(s.add.text(x0 + 12, y0 + 9, t('set.title'), T(14, '#ffffff', { fontStyle: '900' })).setLetterSpacing(1));
    // 닫기 ×
    const bx = x0 + W - 26;
    const by = y0 + 7;
    g.lineStyle(1, 0x3a2a5a, 1).strokeRect(bx + 0.5, by + 0.5, 19, 19);
    g.lineStyle(2, 0xe8f7ff, 1).lineBetween(bx + 6, by + 6, bx + 14, by + 14).lineBetween(bx + 14, by + 6, bx + 6, by + 14);
    hit(bx - 8, by - 6, 36, 32, close);

    let y = y0 + 34;
    const header = (label: string) => {
      add(s.add.text(x0 + 12, y, label, T(9, '#00f0ff', { fontStyle: '900' })).setLetterSpacing(1));
      y += 14;
    };
    const rowLabel = (label: string, key: string | null) => {
      const l = add(s.add.text(x0 + 12, y + ROW / 2, label, T(11, '#e8f7ff')).setOrigin(0, 0.5));
      if (key && keyHint) add(s.add.text(l.x + l.width + 4, y + ROW / 2 + 1, key, T(8, '#5a4a78')).setOrigin(0, 0.5));
      g.lineStyle(1, 0x241a40, 1).lineBetween(x0 + 10, y + ROW + 0.5, x0 + W - 10, y + ROW + 0.5);
    };
    const muted = Sound.userMuted;

    // 음량 줄: [−] 10칸 [+] n%
    const volume = (label: string, level: number, set: (n: number) => void) => {
      rowLabel(label, null);
      const cy = y + 2;
      const change = (n: number) => {
        n = Math.max(0, Math.min(10, n));
        if (Sound.userMuted && n > 0) Sound.toggleMute();
        set(n);
        Sound.play('hover');
        redraw();
      };
      const sq = (x: number, plus: boolean, on: boolean) => {
        g.fillStyle(0x120a24, 1).fillRect(x, cy, 18, 18);
        g.lineStyle(1, on ? CYAN : 0x3a2a5a, 1).strokeRect(x + 0.5, cy + 0.5, 17, 17);
        g.lineStyle(2, on ? CYAN : 0x5a4a78, 1).lineBetween(x + 5, cy + 9, x + 13, cy + 9);
        if (plus) g.lineBetween(x + 9, cy + 5, x + 9, cy + 13);
      };
      sq(cx0, false, level > 0);
      hit(cx0 - 6, y - 1, 26, ROW + 2, () => change(level - 1));
      const lit = muted ? 0x2a6a78 : CYAN;
      for (let i = 0; i < 10; i++) {
        const x = cx0 + 22 + i * 11;
        g.fillStyle(i < level ? lit : 0x241a40, 1).fillRect(x, cy + 3, 9, 12);
        hit(x - 1, y - 1, 11, ROW + 2, () => change(i + 1 === level ? i : i + 1));
      }
      const px = cx0 + 22 + 110 + 2;
      sq(px, true, level < 10);
      hit(px - 2, y - 1, 26, ROW + 2, () => change(level + 1));
      add(s.add.text(px + 24, y + ROW / 2, `${level * 10}%`, T(10, level === 0 || muted ? '#6a5a88' : '#e8f7ff')).setOrigin(0, 0.5));
      y += ROW;
    };

    // 두 칸 고르기 줄
    const choice = (label: string, key: string, a: string, b: string, firstOn: boolean, act: () => void, up = false) => {
      rowLabel(label, key);
      const cy = y + 2;
      const bw = 44;
      [a, b].forEach((str, i) => {
        const x = cx0 + i * bw;
        const on = (i === 0) === firstOn;
        g.fillStyle(on ? CYAN : 0x120a24, 1).fillRect(x, cy, bw, 18);
        g.lineStyle(1, on ? CYAN : 0x3a2a5a, 1).strokeRect(x + 0.5, cy + 0.5, bw - 1, 17);
        const tx = add(s.add.text(x + bw / 2, cy + 9, str, T(9.5, on ? '#0a0614' : '#8a7aa8', { fontStyle: '900' })).setOrigin(0.5));
        if (tx.width > bw - 4) tx.setScale((bw - 4) / tx.width);
        // 이미 고른 쪽을 눌러도 아무 일 없음
        hit(x, y - 1, bw, ROW + 2, () => {
          if (on) return;
          act();
          Sound.play('hover');
          if (!up) redraw();
        }, up);
      });
      y += ROW;
    };

    header(t('set.sound'));
    volume(t('set.music'), Sound.musicLevel, (n) => Sound.setMusicLevel(n));
    volume(t('set.sfx'), Sound.sfxLevel, (n) => Sound.setSfxLevel(n));
    if (muted) add(s.add.text(x0 + 12, y + 2, t('set.muted'), T(8.5, '#ff8a2a')));
    y += 14 + 6;
    header(t('set.screen'));
    choice(t('set.fx'), 'V', t('set.normal'), t('set.reduced'), !Settings.reducedFx, () => Settings.toggleReducedFx());
    choice(t('set.dmg'), 'H', t('set.on'), t('set.off'), Settings.dmgNumbers, () => Settings.toggleDmgNumbers());
    choice(t('set.intro'), 'U', t('set.on'), t('set.off'), Settings.unitIntro, () => Settings.toggleUnitIntro());
    // 전체화면은 브라우저가 바뀐 뒤 알려 주는 이벤트로 다시 그린다
    if (showFs) choice(t('set.fs'), 'F', t('set.on'), t('set.off'), s.scale.isFullscreen, () => toggleFullscreen(s), true);
  };

  // 키로 바꾼 값(M·V·H·U)도 창에 바로 보이게 (키 처리가 끝난 뒤 다시 그림)
  const onKey = () => redraw();
  const onFs = () => redraw();
  s.input.keyboard?.on('keydown', onKey);
  s.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, onFs);
  s.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, onFs);
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    alive = false;
    s.input.keyboard?.off('keydown', onKey);
    s.scale.off(Phaser.Scale.Events.ENTER_FULLSCREEN, onFs);
    s.scale.off(Phaser.Scale.Events.LEAVE_FULLSCREEN, onFs);
  });
  draw();
  return root;
}
