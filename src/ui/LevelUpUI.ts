import Phaser from 'phaser';
import { BASE_TEXT } from './text';
import { Sound } from '../systems/Sound';
import { VIEW_W, VIEW_H } from '../config';
import { PHONE, fs as fpx, pp } from '../systems/phone';
import type { Choice } from '../systems/Progression';
import type { CardInfo } from './cardInfo';
import { tagName, tierShort, comboName, comboShort, tagProgress, nearCombos } from './synergyText';
import type { ActiveTier, ActiveCombo } from '../systems/Loadout';
import { t, I18n } from '../i18n';

/** 태그 색 (시안 확정본) */
export const TAG_COLOR: Record<string, number> = {
  전기: 0x3ad7ff,
  폭발: 0xff8a2a,
  정밀: 0xc8ff3a,
  근접: 0xff5a8a,
  기계: 0xb0b8d0,
  해킹: 0x39ff88,
};

type Tier = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
/** 추천 색: 시너지 단계 초록, 이름 붙은 조합 주황 */
const REC = 0x39ff88;
const REC_COMBO = 0xffb04a;
const TIER_RANK: Record<Tier, number> = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };
const BASE = 0x120a24;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const mix = (a: number, b: number, k: number) => {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  return Phaser.Display.Color.GetColor(ca.red + (cb.red - ca.red) * k, ca.green + (cb.green - ca.green) * k, ca.blue + (cb.blue - ca.blue) * k);
};

/** 아이콘 뒤 후광 텍스처 (색·빛줄기 수마다 한 번 만듦) */
function haloTex(scene: Phaser.Scene, color: number, rays: number, rayColor = color): string {
  const key = `ui_halo_${color.toString(16)}_${rays}_${rayColor.toString(16)}`;
  if (scene.textures.exists(key)) return key;
  const S = 88 * 2;
  const tex = scene.textures.createCanvas(key, S, S)!;
  const ctx = tex.getContext();
  const c = Phaser.Display.Color.IntegerToColor(color);
  const rc = Phaser.Display.Color.IntegerToColor(rayColor);
  const m = S / 2;
  if (rays > 0) {
    ctx.save();
    ctx.translate(m, m);
    const n = rays;
    for (let i = 0; i < n; i++) {
      ctx.rotate((Math.PI * 2) / n);
      const g = ctx.createLinearGradient(0, 0, m * 0.95, 0);
      g.addColorStop(0, `rgba(${rc.red},${rc.green},${rc.blue},0.45)`);
      g.addColorStop(1, `rgba(${rc.red},${rc.green},${rc.blue},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const w = n > 10 ? 0.05 : 0.035;
      ctx.lineTo(Math.cos(-w * Math.PI) * m, Math.sin(-w * Math.PI) * m);
      ctx.lineTo(Math.cos(w * Math.PI) * m, Math.sin(w * Math.PI) * m);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  const g = ctx.createRadialGradient(m, m, 0, m, m, m * 0.72);
  g.addColorStop(0, `rgba(${c.red},${c.green},${c.blue},0.55)`);
  g.addColorStop(1, `rgba(${c.red},${c.green},${c.blue},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  tex.refresh();
  return key;
}

/** 카드 배치를 바꿀 때 (상점 등): 카드 위치·너비·최소 높이, 칩이 모자란 카드는 흐리게, 제목 색 */
export interface CardLayoutOpts {
  /** 좁은 화면용(상점): 그림 칸을 줄이고 추천은 제목 한 줄, 카드 높이는 fixedH */
  tight?: boolean;
  fixedH?: number;
  top?: number;
  cw?: number;
  minH?: number;
  titleColor?: string;
  dimmed?: boolean[];
}
/** [시너지] 보기에 넘길 것 (GameScene의 kit 그대로 + 장착 id) */
export interface SynergyView {
  tagCount: ReadonlyMap<string, number>;
  tiers: readonly ActiveTier[];
  combos: readonly ActiveCombo[];
  /** 장착 중인 무기·사이버웨어 id (하나만 빠진 조합 찾기) */
  have: ReadonlySet<string>;
}

/** show()가 돌려주는 카드 자리 (그 아래에 버튼을 붙일 때) */
export interface CardLayout {
  xs: number[];
  cw: number;
  top: number;
  ch: number;
}

/**
 * 선택 카드 화면 (레벨업·보급 상자·능력 고르기).
 * 키보드(1·2·3, R 다시 뽑기, X 포기)와 클릭/터치 모두 지원.
 * 디자인: 등급 띠 + 후광 + 원판 위 아이콘, 등급이 오를수록 테두리가 화려해짐 (UI 시안 B3 확정본)
 */
export class LevelUpUI {
  private objs: Phaser.GameObjects.GameObject[] = [];
  private tweens: Phaser.Tweens.Tween[] = [];
  private keyHandler?: (e: KeyboardEvent) => void;
  private guardFn?: (i: number, act: () => void) => void;
  /** [시너지] 보기 데이터 (GameScene이 넣음, 없으면 버튼 안 보임) */
  synergy?: () => SynergyView;
  /** 인벤토리 버튼을 아래 버튼 줄 왼쪽 (x, 가운데 y)에 놓고 오른쪽 끝 x를 돌려줌. 이 화면에 인벤토리가 없으면 null (GameScene이 넣음) */
  placeInv?: (x: number, y: number) => number | null;
  private synObjs: Phaser.GameObjects.GameObject[] = [];
  private synOff?: () => void;

  /** 교체 카드면 첫 번째 누름은 확인 띠만 띄우고, 같은 카드를 한 번 더 누르면 act (상점 구매 버튼도 이걸 씀) */
  guard(i: number, act: () => void): void {
    if (this.guardFn) this.guardFn(i, act);
    else act();
  }

  constructor(private readonly scene: Phaser.Scene) {}

  get open(): boolean {
    return this.objs.length > 0;
  }

  show(choices: Choice[], rerolls: number, onPick: (i: number) => void, onReroll: () => void, title = 'LEVEL UP', skip?: { label: string; onSkip: () => void }, opts: CardLayoutOpts = {}): CardLayout {
    this.hide();
    const s = this.scene;
    const D = 300;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T, depth = D): T => {
      (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor(0);
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(depth);
      this.objs.push(o);
      return o;
    };
    const txt = (x: number, y: number, str: string, size: number, color: string, extra: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}, depth = D + 3) =>
      add(s.add.text(x, y, str, { ...BASE_TEXT, fontSize: `${fpx(size)}px`, color, ...extra }), depth);

    add(s.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.68).setOrigin(0));
    const titleCol = opts.titleColor ?? (title === 'LEVEL UP' ? '#39ff88' : '#fff23a');
    txt(VIEW_W / 2, 30, title, 20, titleCol).setOrigin(0.5).setShadow(0, 0, titleCol, 8, true, true);

    const n = choices.length;
    const gap = 14;
    const cw = opts.cw ?? Math.min(184, Math.floor((VIEW_W - 24 - gap * (n - 1)) / n));
    const top = opts.top ?? pp(56, 62);
    // 카드 아래 끝 한계 (아래 버튼 줄 자리): 휴대폰은 버튼이 커서 조금 더 비운다
    const foot = pp(66, 58);
    let armed = -1;
    const x0 = Math.round(VIEW_W / 2 - (n * cw + (n - 1) * gap) / 2);
    // 추천 이유와 별 줄·경고가 같이 있는 카드가 있으면 그림 칸을 줄여 글자 자리를 만듦
    const compact = !!opts.tight || choices.some((c) => c.card?.rec && (c.card.warn || c.card.star));

    // 1차: 카드 안 글자를 만들어 높이를 잰 뒤, 모든 카드를 같은 높이로 그림
    type Built = { x: number; tier: Tier; col: number; label: string; info: CardInfo; c: Choice; body: Phaser.GameObjects.GameObject[]; contentBottom: number };
    const built: Built[] = [];
    choices.forEach((c, i) => {
      const x = x0 + i * (cw + gap);
      // 강화 카드는 장착한 아이템의 등급으로 보여 줌 (card.rarity, 표시만)
      const R = c.card?.rarity ?? c.rarity;
      const tier = (R.id as Tier) ?? 'common';
      const col = Phaser.Display.Color.HexStringToColor(R.color).color;
      const info: CardInfo = c.card ?? {
        slot: c.pickAbility ? c.levelLabel : c.levelLabel,
        short: c.desc,
        tags: [],
        star: c.ability ? `★ ${c.ability.name}\n${c.ability.desc}` : undefined,
      };
      const cx = x + cw / 2;
      const body: Phaser.GameObjects.GameObject[] = [];
      // 이름
      const nameY = top + 17 + 6 + (compact ? 70 : 88) + 2;
      const name = txt(cx, nameY, c.title, 16, '#ffffff', { strokeThickness: 3 }).setOrigin(0.5, 0).setShadow(0, 0, hex(col), 6, true, true);
      if (name.width > cw - 12) name.setScale((cw - 12) / name.width);
      body.push(name);
      // 칩 줄: 소켓 + 태그
      const chipY = nameY + 24;
      const chips: { label: string; color: number; up: boolean; slot: boolean }[] = [];
      // 장착 부위는 태그와 헷갈리지 않게 칩 줄에서 빼고 그림 아래 흰 띠로 (테스터 피드백 → 사용자 선택 시안 C)
      if (info.slot && !info.part) chips.push({ label: info.slot, color: 0xb8a8d8, up: false, slot: true });
      for (const tg of info.tags) chips.push({ label: tg.up ? `${tagName(tg.tag)} ▲${tg.up}` : tagName(tg.tag), color: TAG_COLOR[tg.tag] ?? 0xb8a8d8, up: !!tg.up, slot: false });
      const chipTexts = chips.map((ch) => txt(0, chipY, ch.label, 9, hex(ch.color), { strokeThickness: 0, fontStyle: ch.up ? 'bold' : 'bold' }).setOrigin(0, 0));
      const pad = 4;
      const cgap = 3;
      const total = chipTexts.reduce((a, o) => a + o.width + pad * 2, 0) + cgap * Math.max(0, chipTexts.length - 1);
      let cxx = cx - total / 2;
      chipTexts.forEach((o, k) => {
        const ch = chips[k];
        const w = o.width + pad * 2;
        const h = 14;
        const bg = add(s.add.rectangle(cxx, chipY - 1, w, h, ch.color, ch.slot ? 0 : ch.up ? 0.28 : 0.1).setOrigin(0).setStrokeStyle(1, ch.color, ch.slot ? 0.4 : ch.up ? 1 : 0.5), D + 2);
        if (ch.up) {
          // 오르는 태그는 빛나게
          const glow = add(s.add.rectangle(cxx - 2, chipY - 3, w + 4, h + 4, ch.color, 0.18).setOrigin(0), D + 1);
          body.push(glow);
        }
        o.setX(cxx + pad);
        body.push(bg, o);
        cxx += w + cgap;
      });
      // 짧은 설명
      const descY = chipY + 22;
      const desc = txt(cx, descY, info.short, 11, '#e8f7ff', { align: 'center', lineSpacing: 3, strokeThickness: 2, wordWrap: { width: cw - 20, useAdvancedWrap: true } }).setOrigin(0.5, 0);
      body.push(desc);
      let bottom = desc.y + desc.height;
      if (info.star) {
        const st = txt(cx, bottom + 4, info.star, 10, hex(tier === 'common' ? 0xe8f7ff : col), { align: 'center', lineSpacing: 2, strokeThickness: 2, wordWrap: { width: cw - 16, useAdvancedWrap: true } }).setOrigin(0.5, 0);
        body.push(st);
        bottom = st.y + st.height;
      }
      // 추천 이유 (조합 완성·시너지 단계) / 경고 (조합 해제)
      if (info.rec) {
        const rc = info.rec.combo ? REC_COMBO : REC;
        const rt = txt(cx, bottom + 6, `${info.rec.combo ? '★ ' : '▲ '}${info.rec.title}`, 10, hex(rc), { strokeThickness: 2, fontStyle: '900', align: 'center', wordWrap: { width: cw - 14, useAdvancedWrap: true } }).setOrigin(0.5, 0);
        // 상점(tight)은 제목 한 줄만, 그 밖에는 짧은 효과 한 줄
        const rd = txt(cx, rt.y + rt.height + 1, opts.tight ? '' : info.rec.text, 9.5, '#d8ffe4', { strokeThickness: 2, align: 'center', lineSpacing: 1, wordWrap: { width: cw - 16, useAdvancedWrap: true } }).setOrigin(0.5, 0);
        if (opts.tight) rd.setY(rt.y + rt.height - rd.height);
        const bgR = add(s.add.rectangle(x + 6, rt.y - 3, cw - 12, rd.y + rd.height - rt.y + 6, rc, 0.1).setOrigin(0).setStrokeStyle(1, rc, 0.55), D + 2);
        body.push(rt, rd, bgR);
        bottom = rd.y + rd.height + 3;
      }
      if (info.warn) {
        const wt = txt(cx, bottom + 4, info.warn, 9.5, '#ff8a6a', { strokeThickness: 2, align: 'center', wordWrap: { width: cw - 14, useAdvancedWrap: true } }).setOrigin(0.5, 0);
        body.push(wt);
        bottom = wt.y + wt.height;
      }
      // 긴 완결 문장(칩셋 등)이 아래 줄과 겹치지 않게: 카드가 더 커질 수 없으면 설명 글자를 줄이고 그 아래 것들을 끌어올림
      const maxBottom = (opts.fixedH ? top + opts.fixedH : VIEW_H - foot) - 20 - 12;
      if (bottom > maxBottom) {
        const di = body.indexOf(desc);
        const after = body.slice(di + 1);
        for (let fs = 10.5; bottom > maxBottom && fs >= 7; fs -= 0.5) {
          const before = desc.y + desc.height;
          desc.setFontSize(`${fs}px`).setLineSpacing(fs < 9.5 ? 0 : 2);
          const d0 = before - (desc.y + desc.height);
          for (const o of after) (o as unknown as { y: number }).y -= d0;
          bottom -= d0;
        }
      }
      built.push({ x, tier, col, label: R.label, info, c, body, contentBottom: bottom });
    });
    const footH = 20;
    const ch = opts.fixedH ?? Math.min(VIEW_H - top - foot, Math.max(opts.minH ?? 248, Math.max(...built.map((b) => b.contentBottom)) - top + footH + 14));

    // 2차: 카드 틀·띠·후광·아래 줄·테두리·연출
    built.forEach((b, i) => {
      const { x, tier, col, info } = b;
      const rank = TIER_RANK[tier] ?? 0;
      const cx = x + cw / 2;
      const isMyth = tier === 'mythic';
      const isLeg = tier === 'legendary';
      const accent = isMyth ? 0xffb04a : col;

      // 바깥 빛 (영웅부터, 전설·신화는 더 넓게)
      const glow = add(s.add.graphics(), D - 1);
      const glowLayers = rank >= 4 ? 6 : rank >= 3 ? 5 : rank >= 2 ? 3 : 0;
      for (let k = glowLayers; k >= 1; k--) {
        glow.lineStyle(2, col, (rank >= 4 ? 0.22 : 0.16) * (1 - (k - 1) / glowLayers));
        glow.strokeRect(x - k * 2, top - k * 2, cw + k * 4, ch + k * 4);
      }
      if (rank >= 4) {
        this.tweens.push(s.tweens.add({ targets: glow, alpha: { from: 0.55, to: 1 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
      }

      // 배경: 위쪽은 등급 색으로 물들고 아래로 갈수록 어두움 (일반은 물들이지 않음)
      const bg = add(s.add.graphics(), D);
      const topCol = rank === 0 ? BASE : isMyth ? 0x5a0a1e : mix(BASE, col, 0.3);
      const midCol = isMyth ? 0x2a0616 : BASE;
      const half = Math.round(ch * 0.5);
      bg.fillGradientStyle(topCol, topCol, midCol, midCol, 0.97);
      bg.fillRect(x, top, cw, half);
      bg.fillGradientStyle(midCol, midCol, BASE, BASE, 0.97);
      bg.fillRect(x, top + half, cw, ch - half);

      // 등급 띠
      const band = add(s.add.graphics(), D + 1);
      const bh = 17;
      if (rank === 0) band.fillStyle(0x6a6a80).fillRect(x, top, cw, bh);
      else if (isLeg) {
        band.fillGradientStyle(0xffd21a, 0xfffbc0, 0xffd21a, 0xfffbc0, 1).fillRect(x, top, cw / 2, bh);
        band.fillGradientStyle(0xfffbc0, 0xffd21a, 0xfffbc0, 0xffd21a, 1).fillRect(x + cw / 2, top, cw / 2, bh);
      } else if (isMyth) {
        const seg = [0xff2bd6, 0xff2a3a, 0xff8a2a, 0xff2a3a];
        for (let k = 0; k < 3; k++) band.fillGradientStyle(seg[k], seg[k + 1], seg[k], seg[k + 1], 1).fillRect(x + (cw / 3) * k, top, cw / 3 + 1, bh);
      } else band.fillStyle(col).fillRect(x, top, cw, bh);
      const label = isMyth ? `◆ ${b.label} ◆` : isLeg ? `★ ${b.label} ★` : b.label;
      // 띠 글자: 번호(왼쪽)·꼬리표(오른쪽) 자리를 비우고, 넘치면 간격을 줄이고 크기를 맞춤
      const bl = txt(cx, top + bh / 2, label, 11, '#0a0614', { strokeThickness: 0, fontStyle: '900' }).setOrigin(0.5).setLetterSpacing(2);
      const room = cw - 2 * (b.info.rec || b.c.promote ? 46 : 18);
      if (bl.width > room) bl.setLetterSpacing(0);
      if (bl.width > room) bl.setScale(room / bl.width);
      txt(x + 6, top + bh / 2, String(i + 1), 10, '#0a0614', { strokeThickness: 0, fontStyle: '900' }).setOrigin(0, 0.5);

      // 후광 + 원판 + 아이콘
      const hy = top + bh + 6 + (compact ? 35 : 44);
      if (rank > 0) {
        const key = haloTex(s, isMyth ? 0xff2a3a : col, isMyth ? 12 : isLeg ? 8 : 0, isMyth ? 0xff8a2a : col);
        const halo = add(s.add.image(cx, hy, key).setScale(compact ? 0.4 : 0.5), D + 1);
        if (rank >= 3) this.tweens.push(s.tweens.add({ targets: halo, angle: 360, duration: isMyth ? 9000 : 14000, repeat: -1 }));
      }
      add(s.add.circle(cx, hy, compact ? 27 : 31, 0x0a0716, 1).setStrokeStyle(1, col, rank === 0 ? 0.5 : 0.6), D + 2);
      const art = b.c.art ?? b.c.id;
      const key = s.textures.exists(`card_${art}`) ? `card_${art}` : s.textures.exists(`icon_${art}`) ? `icon_${art}` : null;
      if (key) {
        const pic = add(s.add.image(Math.round(cx), Math.round(hy), key), D + 3);
        // 늘리면 픽셀 테두리가 들쭉날쭉해지므로 정수 배율만 (48px 그림은 그대로)
        pic.setScale(Math.max(1, Math.floor(48 / Math.max(pic.width, pic.height))));
      }

      // 장착 부위: 그림 원판 아래에 걸친 흰 띠 (검은 굵은 글씨)
      if (info.part && info.slot) {
        const py = hy + (compact ? 27 : 31) - 2;
        const pt = txt(cx, py, info.slot, 10, '#0a0614', { strokeThickness: 0, fontStyle: '900' }, D + 5).setOrigin(0.5);
        add(s.add.rectangle(cx, py, pt.width + 14, 14, 0xffffff, 1).setStrokeStyle(1.5, 0x0a0614, 1), D + 4);
      }

      // 아래 줄: ⇄ 교체 대상 · Lv
      if (info.foot) {
        const fy = top + ch - 6 - footH;
        add(s.add.rectangle(x + 6, fy, cw - 12, footH, 0x0a0618, 1).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.1), D + 2);
        const fl = txt(x + 12, fy + footH / 2, info.foot.left, 10, '#b8a8d8', { strokeThickness: 0 }).setOrigin(0, 0.5);
        const fr0 = info.foot.right ? txt(x + cw - 12, fy + footH / 2, info.foot.right, 10, '#39ff88', { strokeThickness: 0 }).setOrigin(1, 0.5) : null;
        const room = cw - 24 - (fr0 ? fr0.width + 8 : 0);
        if (fl.width > room) fl.setScale(room / fl.width);
      }

      // 추천 카드: 위에 '추천' 꼬리표 + 초록 빛이 맥박처럼
      if (info.rec && !info.warn) {
        const rc = info.rec.combo ? REC_COMBO : REC;
        const ring = add(s.add.graphics(), D);
        for (let k = 1; k <= 3; k++) ring.lineStyle(2, rc, 0.32 * (1 - (k - 1) / 3)).strokeRect(x - 2 - k * 3, top - 2 - k * 3, cw + 4 + k * 6, ch + 4 + k * 6);
        this.tweens.push(s.tweens.add({ targets: ring, alpha: { from: 0.35, to: 1 }, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
        // '추천' 꼬리표는 등급 띠 오른쪽 안에 (위 안내 문장과 겹치지 않게)
        const tagT = txt(x + cw - 9, top + 9, t('rec.badge'), 9, '#0a0614', { strokeThickness: 0, fontStyle: '900' }, D + 7).setOrigin(1, 0.5);
        add(s.add.rectangle(tagT.x + 4, top + 2, tagT.width + 8, 14, rc, 1).setOrigin(1, 0).setStrokeStyle(1, 0x0a0614, 0.8), D + 6);
      }

      // 등급 승급 카드: 띠 오른쪽에 '▲ 승급' (새 아이템과 구분), 아래 줄은 오를 등급 색
      if (b.c.promote) {
        const pt = txt(x + cw - 9, top + 9, t('item.promoteBadge'), 9, '#0a0614', { strokeThickness: 0, fontStyle: '900' }, D + 7).setOrigin(1, 0.5);
        add(s.add.rectangle(pt.x + 4, top + 2, pt.width + 8, 14, 0xffffff, 1).setOrigin(1, 0).setStrokeStyle(1, 0x0a0614, 0.8), D + 6);
        // 위로 오르는 화살 무늬 (후광 양옆)
        const ar = add(s.add.graphics(), D + 2);
        for (const dx of [-46, 46])
          for (let k = 0; k < 3; k++) {
            const ay = top + 70 - k * 12;
            ar.fillStyle(col, 0.35 + k * 0.2).fillTriangle(cx + dx - 6, ay + 5, cx + dx + 6, ay + 5, cx + dx, ay - 3);
          }
        this.tweens.push(s.tweens.add({ targets: ar, y: -6, alpha: { from: 1, to: 0.4 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
      }

      // 테두리: 일반 1px 회색, 희귀·영웅 2px, 전설·신화 3px + 안쪽 한 줄 + 모서리 꺾쇠
      const fr = add(s.add.graphics(), D + 4);
      if (rank === 0) fr.lineStyle(1, 0x8a8aa0, 1).strokeRect(x + 0.5, top + 0.5, cw - 1, ch - 1);
      else if (rank < 3) fr.lineStyle(2, col, 1).strokeRect(x + 1, top + 1, cw - 2, ch - 2);
      else {
        fr.lineStyle(3, col, 1).strokeRect(x + 1.5, top + 1.5, cw - 3, ch - 3);
        fr.lineStyle(1, col, 0.55).strokeRect(x + 4.5, top + 4.5, cw - 9, ch - 9);
        const L = isMyth ? 18 : 14;
        fr.lineStyle(3, accent, 1);
        const o = -3;
        const corners: [number, number, number, number][] = [
          [x + o, top + o, 1, 1],
          [x + cw - o, top + o, -1, 1],
          [x + o, top + ch - o, 1, -1],
          [x + cw - o, top + ch - o, -1, -1],
        ];
        for (const [px, py, dx, dy] of corners) {
          fr.beginPath();
          fr.moveTo(px + dx * L, py);
          fr.lineTo(px, py);
          fr.lineTo(px, py + dy * L);
          fr.strokePath();
        }
      }

      // 전설·신화: 사선 반짝임이 카드를 가로질러 지나감 (카드 안으로 잘라 그림)
      if (rank >= 3) {
        const shine = add(s.add.graphics(), D + 3);
        const st = { p: -0.4 };
        const slope = 0.47;
        const bw = 26;
        const draw = () => {
          shine.clear();
          const sx = x - ch * slope + (cw + ch * slope + bw) * st.p;
          for (let yy = 0; yy < ch; yy += 3) {
            const a = Math.max(x, sx + yy * slope);
            const z = Math.min(x + cw, sx + yy * slope + bw);
            if (z <= a) continue;
            shine.fillStyle(isMyth ? 0xffd0d0 : 0xffffff, 0.16).fillRect(a, top + ch - yy - 3, z - a, 3);
          }
        };
        this.tweens.push(s.tweens.add({ targets: st, p: 1.4, duration: 1400, delay: 300 + i * 150, repeatDelay: isMyth ? 1300 : 2200, repeat: -1, onUpdate: draw }));
      }
      // 신화: 불티가 떠오름
      if (isMyth) {
        for (let k = 0; k < 8; k++) {
          const e = add(s.add.rectangle(x + 8 + ((k * 53) % (cw - 16)), top + ch - 30, 2, 2, 0xffb04a, 1), D + 3);
          this.tweens.push(
            s.tweens.add({ targets: e, y: top + 30, alpha: { from: 1, to: 0 }, duration: 1800 + (k % 3) * 500, delay: k * 260, repeat: -1, onRepeat: () => e.setX(x + 8 + Math.random() * (cw - 16)) }),
          );
        }
      }

      // 칩이 모자란 카드 (상점): 어둡게 덮음
      if (opts.dimmed?.[i]) add(s.add.rectangle(x, top, cw, ch, 0x05030c, 0.5).setOrigin(0), D + 4);
      // 고르기: 카드 위에서 눌렀다 떼야 선택 (이동 중 손을 뗀 경우 무시)
      const hit = add(s.add.rectangle(x, top, cw, ch, 0xffffff, 0).setOrigin(0), D + 5);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => {
        hit.setFillStyle(0xffffff, 0.06);
        Sound.play('hover');
      });
      hit.on('pointerout', () => hit.setFillStyle(0xffffff, 0));
      hit.on('pointerdown', () => (armed = i));
      hit.on('pointerup', () => {
        if (armed === i) this.guard(i, () => onPick(i));
        armed = -1;
      });
    });

    // 교체 확인 (사용자 요청: 실수로 바꿔 끼우는 것 방지): 빠지는 장착품을 알려 주는 붉은 띠, 같은 카드를 한 번 더 누르면 고름
    let confirmIdx = -1;
    let confirmObjs: Phaser.GameObjects.GameObject[] = [];
    let confirmTw: Phaser.Tweens.Tween | null = null;
    const clearConfirm = () => {
      confirmTw?.remove();
      confirmTw = null;
      for (const o of confirmObjs) {
        o.destroy();
        this.objs = this.objs.filter((x) => x !== o);
      }
      confirmObjs = [];
      confirmIdx = -1;
    };
    const showConfirm = (i: number) => {
      const x = built[i].x;
      const name = choices[i].card?.replace ?? '';
      const en = I18n.lang === 'en';
      const last = name.charCodeAt(name.length - 1);
      const josa = last >= 0xac00 && last <= 0xd7a3 ? ((last - 0xac00) % 28 ? '을' : '를') : '을(를)';
      const by = top + Math.round(ch * 0.58);
      const ring = add(s.add.graphics(), D + 6);
      ring.lineStyle(3, 0xff2a3a, 1).strokeRect(x - 2, top - 2, cw + 4, ch + 4);
      const band = add(s.add.rectangle(x + 4, by, cw - 8, 40, 0x2a0610, 1).setOrigin(0).setStrokeStyle(1.5, 0xff2a3a, 1), D + 6);
      const l1 = txt(x + cw / 2, by + 6, t('rep.band', { name: en ? name : name + josa }), 10, '#ffffff', { strokeThickness: 2, fontStyle: '900', align: 'center', wordWrap: { width: cw - 16, useAdvancedWrap: true } }, D + 7).setOrigin(0.5, 0);
      const l2 = txt(x + cw / 2, by + 26, t('rep.again'), 9, '#ff8a9a', { strokeThickness: 2, align: 'center' }, D + 7).setOrigin(0.5, 0);
      if (l1.height > 18) {
        band.setSize(cw - 8, 22 + l1.height);
        l2.setY(by + 8 + l1.height);
      }
      confirmObjs = [ring, band, l1, l2];
      confirmTw = s.tweens.add({ targets: ring, alpha: { from: 1, to: 0.35 }, duration: 380, yoyo: true, repeat: -1 });
      confirmIdx = i;
    };
    this.guardFn = (i, act) => {
      if (!choices[i]?.card?.replace || opts.dimmed?.[i] || confirmIdx === i) {
        clearConfirm();
        act();
        return;
      }
      clearConfirm();
      showConfirm(i);
      Sound.play('hover');
    };

    // 아래 버튼 줄 (피클 제안·사용자 결정): 카드 전체 너비에 맞춰 왼쪽 [인벤토리 · 시너지], 오른쪽 [리롤 · 포기].
    // 색은 인벤토리 시안, 시너지 마젠타, 리롤 인디고, 포기 회색. 버튼마다 1px 테두리. 버튼 아래 끝이 화면 끝에서 24px 이상 위 (홈 제스처 영역)
    const by = Math.min(VIEW_H - pp(41, 36), top + ch + pp(25, 22));
    const rowL = built.length ? built[0].x : 16;
    const rowR = built.length ? built[built.length - 1].x + cw : VIEW_W - 16;
    const GAP = 6;
    const RGAP = pp(16, GAP); // 휴대폰은 리롤과 포기를 떼어 잘못 누르지 않게
    const frame = (b: Phaser.GameObjects.Text, line: number, depth: number) => {
      const r = b.getBounds();
      add(s.add.rectangle(r.x, r.y, r.width, r.height).setOrigin(0).setStrokeStyle(1, line, 0.75), depth);
    };
    const button = (label: string, color: string, hover: string, line: number, armId: number, act: () => void, depth = D + 6) => {
      const b = txt(0, by, label, 11, color, { backgroundColor: '#120a24', padding: pp({ x: 12, y: 10 }, { x: 9, y: 5 }), strokeThickness: 0 }, depth).setOrigin(0, 0.5);
      b.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-2, -6, b.width + 4, b.height + 12), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
      b.on('pointerdown', () => (armed = armId));
      b.on('pointerover', () => b.setColor(hover));
      b.on('pointerout', () => b.setColor(color));
      b.on('pointerup', () => {
        if (armed === armId) act();
        armed = -1;
      });
      return b;
    };
    // 오른쪽 그룹: 포기가 맨 오른쪽, 그 왼쪽에 리롤
    const right: Phaser.GameObjects.Text[] = [];
    if (rerolls > 0) right.push(button(t('lvl.reroll', { n: rerolls }), '#8c9cff', '#d8deff', 0x7a8cff, 99, onReroll));
    if (skip) right.push(button(PHONE ? skip.label : `${skip.label} [X]`, '#8a7aa8', '#e8f7ff', 0x5a4a78, 98, () => skip.onSkip()));
    // 왼쪽 그룹: 인벤토리(GameScene 것, 카드 고르기 화면에서만) → 시너지 (상점처럼 좁은 배치에는 시너지 없음)
    // 상점(tight)은 아래 버튼 줄이 따로 있어 StationUI가 그 줄에 놓는다
    let lx = (opts.tight ? null : this.placeInv?.(rowL, by)) ?? rowL;
    if (lx > rowL) lx += GAP;
    if (this.synergy && !opts.tight) {
      // 깊이는 시너지 보기(330~)보다 위: 열린 동안에도 막에 가리지 않고 다시 눌러 닫음
      const sb = button(t('syn.btn'), '#ff2bd6', '#ffb0f0', 0xff2bd6, 97, () => this.toggleSyn(), 340);
      sb.x = lx;
      lx += sb.width;
      frame(sb, 0xff2bd6, 340);
    }
    // 오른쪽 그룹을 카드 오른쪽 끝에 맞추되, 왼쪽 그룹과 12px 이상 띄움 (모자라면 오른쪽으로 밀림)
    const rw = right.reduce((w, b) => w + b.width, 0) + RGAP * Math.max(0, right.length - 1);
    let rx = Math.max(rowR - rw, lx + 12);
    for (const b of right) {
      b.x = rx;
      rx += b.width + RGAP;
      frame(b, b.style.color === '#8a7aa8' ? 0x5a4a78 : 0x7a8cff, D + 6);
    }

    this.keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && this.synergy && !opts.tight) {
        e.preventDefault();
        this.toggleSyn();
        return;
      }
      if (this.synObjs.length) {
        if (e.key === 'Escape') this.closeSyn();
        return; // 시너지 보기가 열린 동안 카드·리롤·포기 키는 막음
      }
      const k = Number(e.key);
      if (k >= 1 && k <= choices.length) this.guard(k - 1, () => onPick(k - 1));
      else if ((e.key === 'r' || e.key === 'R') && rerolls > 0) onReroll();
      else if ((e.key === 'x' || e.key === 'X') && skip) skip.onSkip();
    };
    s.input.keyboard!.on('keydown', this.keyHandler);
    return { xs: built.map((b) => b.x), cw, top, ch };
  }

  /** 잠깐 키 입력을 막음 (카드 위에 인벤토리를 띄운 동안) */
  suspendKeys(on: boolean): void {
    if (on) this.closeSyn();
    if (!this.keyHandler) return;
    const kb = this.scene.input.keyboard!;
    kb.off('keydown', this.keyHandler);
    if (!on) kb.on('keydown', this.keyHandler);
  }

  private toggleSyn(): void {
    if (this.synObjs.length) this.closeSyn();
    else this.openSyn();
    Sound.play('hover');
  }

  private closeSyn(): void {
    this.synOff?.();
    this.synOff = undefined;
    for (const o of this.synObjs) o.destroy();
    this.synObjs = [];
  }

  /**
   * 지금 시너지 보기: 발동 중(태그 단계·조합, 네온 색) → 진행 중(태그 n/다음, 하나만 빠진 조합, 흐린 색).
   * 바깥(어두운 막)을 누르거나 Tab·Esc로 닫힘. 막이 맨 위에서 입력을 받아 뒤 카드는 눌리지 않음.
   * 줄이 넘치면 끌기·휠로 스크롤 (줄 단위로 보이기/숨기기, 마스크 없이)
   */
  private openSyn(): void {
    const v = this.synergy?.();
    if (!v) return;
    this.closeSyn();
    const s = this.scene;
    const D = 330;
    const en = I18n.lang === 'en';
    const add = <T extends Phaser.GameObjects.GameObject>(o: T, depth = D + 2): T => {
      (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor(0);
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(depth);
      this.synObjs.push(o);
      return o;
    };
    const txt = (x: number, y: number, str: string, size: number, color: string, extra: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}) =>
      add(s.add.text(x, y, str, { ...BASE_TEXT, fontSize: `${fpx(size)}px`, color, strokeThickness: 0, ...extra }));

    // 바깥 막: 누르면 닫힘 (누른 채로 들어온 손가락은 무시)
    let armed = false;
    const veil = add(s.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.75).setOrigin(0), D);
    veil.setInteractive();
    veil.on('pointerdown', () => (armed = true));
    veil.on('pointerup', () => {
      if (armed) {
        this.closeSyn();
        Sound.play('hover');
      }
      armed = false;
    });

    const PW = Math.min(360, VIEW_W - 32);
    const PX = Math.round((VIEW_W - PW) / 2);
    const PY = 40;
    const PAD = 12;
    const colW = PW - PAD * 2 - 10; // 오른쪽 스크롤 막대 자리
    const headH = 26;
    const footH = 18;
    const maxH = VIEW_H - pp(62, 54) - PY; // 아래 버튼 줄(인벤토리·시너지·리롤·포기) 위에서 끝남: [시너지]를 다시 눌러 닫을 수 있게

    // 줄 만들기: 각 줄은 (위치 기준 y, 높이, 그 줄 물체들과 줄 안 y)
    type Row = { y: number; h: number; parts: { o: Phaser.GameObjects.Text | Phaser.GameObjects.Graphics; dy: number }[] };
    const rows: Row[] = [];
    let cy = 0;
    const row = (h: number, parts: Row['parts']) => {
      rows.push({ y: cy, h, parts });
      cy += h;
    };
    const section = (label: string) => {
      if (rows.length) cy += 6;
      const tt = txt(0, 0, label, 10, '#b8a8d8').setLetterSpacing(1);
      row(16, [{ o: tt, dy: 0 }]);
    };
    const chip = (tag: string, on: boolean) => {
      const tc = TAG_COLOR[tag] ?? 0xb8a8d8;
      const g = add(s.add.graphics());
      g.fillStyle(tc, on ? 0.22 : 0.06).fillRect(0, 0, 44, 13);
      g.lineStyle(1, tc, on ? 0.95 : 0.35).strokeRect(0.5, 0.5, 43, 12);
      const lt = txt(22, 1, tagName(tag), en ? 7.5 : 9, on ? hex(tc) : '#6a5a88').setOrigin(0.5, 0);
      return { g, lt };
    };
    /** 조합 배지: 태그 칩과 같은 자리·크기 (발동 중이면 주황, 아니면 흐리게) */
    const comboBadge = (on: boolean) => {
      const g = add(s.add.graphics());
      g.fillStyle(0xffb04a, on ? 0.22 : 0.06).fillRect(0, 0, 44, 13);
      g.lineStyle(1, 0xffb04a, on ? 0.95 : 0.35).strokeRect(0.5, 0.5, 43, 12);
      const lt = txt(22, 1, t('syn.comboTag'), en ? 7.5 : 9, on ? '#ffb04a' : '#6a5a88').setOrigin(0.5, 0);
      return { g, lt };
    };
    /** 머리줄(왼쪽 칩이나 이름 + 오른쪽 짧은 글) + 아래 효과 문장(10px 들여 줄바꿈). 물체 x는 판 안쪽 기준 */
    const entry = (head: Row['parts'], body: string, bodyColor: string, subs: string[] = []) => {
      const bt = txt(10, 0, body, 9.5, bodyColor, { wordWrap: { width: colW - 10, useAdvancedWrap: true }, lineSpacing: 1 });
      const parts: Row['parts'] = [...head, { o: bt, dy: 15 }];
      // 이미 켜진 하위 단계: 한 톤 낮고 작게, 본문 아래 한 줄씩 (줄 높이에 넣어 스크롤과 겹치지 않게)
      let h = 15 + bt.height + 2;
      for (const line of subs) {
        const st = txt(10, 0, line, 8.5, '#a8b8c8', { wordWrap: { width: colW - 10, useAdvancedWrap: true } });
        parts.push({ o: st, dy: h });
        h += st.height + 1;
      }
      row(h + 2, parts);
    };

    const tagRows = [...v.tagCount].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const top: Record<string, ActiveTier> = {};
    for (const tr of v.tiers) if (!top[tr.tag] || top[tr.tag].count < tr.count) top[tr.tag] = tr;
    const actTags = tagRows.filter(([tag]) => top[tag]);
    const near = nearCombos(v.have, v.combos.map((c) => c.id));
    const prog = tagRows
      .map(([tag, n]) => ({ tag, n, next: tagProgress(tag, n).next }))
      .filter((p): p is { tag: string; n: number; next: number } => p.next !== undefined)
      .sort((a, b) => a.next - a.n - (b.next - b.n) || b.n - a.n);

    if (actTags.length || v.combos.length) {
      section(t('syn.secOn'));
      for (const [tag] of actTags) {
        const a = top[tag];
        const { g, lt } = chip(tag, true);
        const lv = txt(52, 1, t('syn.tier', { n: a.count }), 10, hex(TAG_COLOR[tag] ?? 0xe8f7ff), { fontStyle: 'bold' });
        // 단계 효과는 겹쳐 쌓이므로(build.json: 단계마다 다른 hook) 아래 단계도 모두 켜져 있음: 높은 단계부터 내려가며 보여 줌
        const subs = v.tiers
          .filter((tr) => tr.tag === tag && tr.count < a.count)
          .sort((x, y) => y.count - x.count)
          .map((tr) => t('syn.subTier', { n: tr.count, text: tierShort(tag, tr.count, tr.text) }));
        entry([{ o: g, dy: 0 }, { o: lt, dy: 1 }, { o: lv, dy: 1 }], tierShort(tag, a.count, a.text), '#e8f7ff', subs);
      }
      for (const c of v.combos) {
        const { g, lt } = comboBadge(true);
        const nm = txt(52, 1, comboName(c.name), 10, '#ffb04a', { fontStyle: 'bold' });
        entry([{ o: g, dy: 0 }, { o: lt, dy: 1 }, { o: nm, dy: 1 }], comboShort(c.name, c.text), '#39ff88');
      }
    }
    if (prog.length || near.length) {
      section(t('syn.secProg'));
      for (const p of prog) {
        const { g, lt } = chip(p.tag, false);
        const pg = add(s.add.graphics()).setPosition(52, 0);
        const tc = TAG_COLOR[p.tag] ?? 0xb8a8d8;
        for (let i = 0; i < p.next; i++) pg.fillStyle(i < p.n ? tc : 0xffffff, i < p.n ? 0.55 : 0.1).fillRect(i * 9, 0, 7, 5);
        const ct = txt(52 + p.next * 9 + 4, 1, `${p.n}/${p.next}`, 10, '#8a7aa8', { fontStyle: 'bold' });
        entry([{ o: g, dy: 0 }, { o: lt, dy: 1 }, { o: pg, dy: 4 }, { o: ct, dy: 1 }], t('syn.next', { n: p.next, text: tierShort(p.tag, p.next, '') }), '#7a6a98');
      }
      for (const c of near) {
        const { g, lt } = comboBadge(false);
        const nm = txt(52, 1, c.name, 10, '#8a7aa8', { fontStyle: 'bold' });
        entry([{ o: g, dy: 0 }, { o: lt, dy: 1 }, { o: nm, dy: 1 }], t('syn.need', { name: c.missing }), '#c07a3a');
      }
    }
    if (!rows.length) row(16, [{ o: txt(0, 0, t('syn.none'), 9.5, '#8a7aa8'), dy: 0 }]);

    const viewH = Math.min(cy, maxH - headH - footH);
    const PH = headH + viewH + footH;
    // 판: 막보다 위, 판을 눌러도 닫히지 않음 (판 위 끌기 = 스크롤)
    const panel = add(s.add.rectangle(PX, PY, PW, PH, 0x0a0614, 0.97).setOrigin(0).setStrokeStyle(1, 0x00f0ff, 0.9), D + 1);
    panel.setInteractive();
    const deco = add(s.add.graphics(), D + 1);
    deco.fillStyle(0x00f0ff, 1).fillRect(PX, PY, 18, 2).fillRect(PX + PW - 18, PY + PH - 2, 18, 2);
    deco.lineStyle(1, 0x00f0ff, 0.25).lineBetween(PX + PAD, PY + headH - 4, PX + PW - PAD, PY + headH - 4);
    txt(PX + PAD, PY + 7, t('syn.panel'), 11, '#00f0ff', { fontStyle: 'bold' }).setLetterSpacing(1).setShadow(0, 0, '#00f0ff', 6, true, true);
    const x = txt(PX + PW - PAD, PY + 6, '×', 12, '#8a7aa8').setOrigin(1, 0);
    x.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-10, -8, x.width + 20, x.height + 16), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    x.on('pointerup', () => {
      this.closeSyn();
      Sound.play('hover');
    });
    txt(PX + PW / 2, PY + PH - footH + 3, t('syn.closeHint'), 8.5, '#5a4a78').setOrigin(0.5, 0);
    const bar = add(s.add.graphics(), D + 3);

    const X0 = PX + PAD;
    const Y0 = PY + headH;
    for (const r of rows) for (const p of r.parts) p.o.x += X0; // 판 안쪽 기준 x → 화면 x (한 번만)
    const maxOff = Math.max(0, cy - viewH);
    let off = 0;
    const layout = () => {
      for (const r of rows) {
        const ry = r.y - off;
        const show = ry >= -0.5 && ry + r.h <= viewH + 0.5;
        for (const p of r.parts) p.o.setY(Y0 + ry + p.dy).setVisible(show);
      }
      bar.clear();
      if (maxOff > 0) {
        const bx = PX + PW - 9; // 테두리에서 안쪽으로 6px 띄움
        bar.fillStyle(0xffffff, 0.08).fillRect(bx, Y0, 3, viewH);
        const th = Math.max(16, (viewH * viewH) / cy);
        bar.fillStyle(0x00f0ff, 0.8).fillRect(bx, Y0 + ((viewH - th) * off) / maxOff, 3, th);
      }
    };
    layout();

    if (maxOff > 0) {
      let dragY: number | null = null;
      let startOff = 0;
      panel.on('pointerdown', (p: Phaser.Input.Pointer) => {
        dragY = p.y;
        startOff = off;
      });
      const move = (p: Phaser.Input.Pointer) => {
        if (dragY === null || !p.isDown) return;
        off = Phaser.Math.Clamp(startOff - (p.y - dragY), 0, maxOff);
        layout();
      };
      const up = () => (dragY = null);
      const wheel = (_p: unknown, _o: unknown, _dx: number, dy: number) => {
        off = Phaser.Math.Clamp(off + dy * 0.3, 0, maxOff);
        layout();
      };
      s.input.on('pointermove', move);
      s.input.on('pointerup', up);
      s.input.on('wheel', wheel);
      this.synOff = () => {
        s.input.off('pointermove', move);
        s.input.off('pointerup', up);
        s.input.off('wheel', wheel);
      };
    }
  }

  hide(): void {
    this.closeSyn();
    for (const tw of this.tweens) tw.remove();
    this.tweens = [];
    for (const o of this.objs) o.destroy();
    this.objs = [];
    if (this.keyHandler) this.scene.input.keyboard!.off('keydown', this.keyHandler);
    this.keyHandler = undefined;
    this.guardFn = undefined;
  }
}
