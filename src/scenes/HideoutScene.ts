import { Leaderboard, type Entry } from '../systems/Leaderboard';
import { askName } from '../ui/NameInput';
import Phaser from 'phaser';
import { PHONE } from '../systems/phone';
import { BASE_TEXT, setupCamera } from '../ui/text';
import { Sound } from '../systems/Sound';
import { addMuteToggle, addFullscreenToggle, addLangToggle, padHit } from '../ui/MuteToggle';
import { notify, isTouch } from '../systems/Fullscreen';
import { VIEW_W, VIEW_H, COLORS } from '../config';
import meta from '../data/meta.json';
import weapons from '../data/weapons.json';
import { Save, type RunnerId, type StatKey, type ClinicId } from '../systems/Save';
import { OS_DEFS, OS_IDS, OS_GACHA, OsState } from '../systems/Os';
import { t as tr, I18n } from '../i18n';
import { Ads } from '../systems/Ads';
import { runnerArtKey, runnerPortrait } from '../systems/runnerArt';
import { drawOsTab, drawDock, PullReveal, type OsView } from '../ui/OsGachaUI';
import { drawArmory, type ArmoryWeapon } from '../ui/ArmoryUI';
import { shortText } from '../ui/cardInfo';
import build from '../data/build.json';

type Tab = 'clinic' | 'bar' | 'board' | 'os' | 'armory';
type Who = 'jin' | 'doc' | 'runner';
interface DLine {
  who: Who;
  text: string;
}
/** 개편 4단계: 블랙마켓 대신 OS 뽑기 */
const TABS: Tab[] = ['clinic', 'bar', 'board', 'os', 'armory'];
const T = (size: number, color = '#e8f7ff') => ({ ...BASE_TEXT, fontSize: `${size}px`, color });
const PX = 156;
const PY = 44;
const PW = VIEW_W - PX - 12;
const PH = 258;
const fmt = (n: number) => Math.floor(n).toLocaleString('ko-KR');
/** 기록 진행도 표시: 시간 기록은 분 단위 */
const progress = (stat: string, cur: number, goal: number) =>
  stat === 'totalTime' || stat === 'bestTime' ? tr('hideout.minutes', { a: Math.min(Math.floor(cur / 60), goal / 60), b: goal / 60 }) : `${fmt(Math.min(cur, goal))}/${fmt(goal)}`;

/** 아지트(로비): 런 사이에 크레딧으로 영구 강화·러너 선택·의뢰 보상 받기 */
/** 첫 판 뒤 이만큼 이상 벌어 왔으면 '넉넉한' 대사 (시뮬레이션 칩 600 + OS 뽑기 300 + 여유) */
const TUT_RICH = 2200;
/** 도크9에서 고를 수 있는 러너 (사용자 결정: 제로·여자 제로 두 명만) */
const PICKABLE: RunnerId[] = ['zero', 'zero_f'];
/** 지금 고른 러너 (예전 저장에 다른 러너가 있으면 제로) */
const curRunner = (): RunnerId => (PICKABLE.includes(Save.data.runner as RunnerId) ? (Save.data.runner as RunnerId) : 'zero');

export class HideoutScene extends Phaser.Scene {
  private tab: Tab = 'bar';
  /** UI: 무기고에서 고른 무기, 구매 확인 대기 중인 무기 (한 번 더 누르면 삼) */
  private armorySel = '';
  private armoryConfirm: string | null = null;
  /** UI: OS 뽑기 연출 */
  private reveal!: PullReveal;
  private panel!: Phaser.GameObjects.Container;
  private tabsG!: Phaser.GameObjects.Container;
  private credits!: Phaser.GameObjects.Text;
  private summary!: Phaser.GameObjects.Container;
  private hint!: Phaser.GameObjects.Text;
  /** 아지트 대화창 (튜토리얼 · 리퍼닥 제안 · 초기화 확인) */
  private board: Phaser.GameObjects.Container | null = null;
  private goBtn!: Phaser.GameObjects.Rectangle;
  private goHint: Phaser.GameObjects.Text | null = null;
  private dlg: { lines: DLine[]; i: number; box: Phaser.GameObjects.Container; choices?: [string, () => void][]; done: () => void } | null = null;

  constructor() {
    super('Hideout');
  }

  create(): void {
    setupCamera(this);
    this.add.image(0, 0, 'hideout').setOrigin(0).setDisplaySize(VIEW_W, VIEW_H);
    this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x07060f, 0.4).setOrigin(0);
    this.add.text(12, 10, tr('hideout.title'), T(18, '#ff2bd6')).setShadow(0, 0, '#ff2bd6', 8, true, true);
    this.add.text(I18n.lang === 'ko' ? 74 : 108, 16, tr('hideout.sub'), T(11, '#8a7aa8'));
    this.credits = this.add.text(VIEW_W - 12, 8, '', T(16, '#fff23a')).setOrigin(1, 0);
    addLangToggle(this, VIEW_W - 150, 13);
    this.add.rectangle(PX, PY, PW, PH, 0x0d0820, 0.88).setOrigin(0).setStrokeStyle(1, 0x3a2466);
    this.panel = this.add.container(0, 0);
    this.reveal = new PullReveal(this);
    this.tabsG = this.add.container(0, 0);
    this.summary = this.add.container(0, 0);
    this.hint = this.add.text(PX + 10, PY + PH - 16, '', T(11, '#8a7aa8'));

    // 아래쪽: 설정 버튼 · 지금 러너 · 출격. 판정(글자 높이 + 위아래 6px)이 겹치지 않게 줄 간격 26px
    // 왼쪽 줄: 소리 · 전체화면 / 오른쪽 줄: 리더보드 · 저장 코드 복사 · 불러오기
    // 데이터 초기화는 실수로 누르지 않게 붉은 글자로, 다른 버튼과 떨어진 왼쪽 맨 아래에 따로 둔다
    const c2 = I18n.lang === 'ko' ? 104 : 110;
    addMuteToggle(this, 12, 276, 0);
    addFullscreenToggle(this, 12, 302, 0);
    this.textButton(c2, 276, tr('lb.button'), () => this.openBoard());
    this.textButton(c2, 302, tr('hideout.export'), () => this.exportSave());
    this.textButton(c2, 328, tr('hideout.import'), () => this.importSave());
    this.textButton(12, 334, tr('hideout.reset'), () => this.askReset(), true);
    const go = (this.goBtn = this.add.rectangle(VIEW_W - 12, VIEW_H - 10, 132, 36, COLORS.magenta, 0.9)).setOrigin(1, 1).setStrokeStyle(2, 0xffffff);
    this.add.text(VIEW_W - 78, VIEW_H - (PHONE ? 28 : 33), tr('hideout.deploy'), T(16, '#ffffff')).setOrigin(0.5);
    if (!PHONE) this.add.text(VIEW_W - 78, VIEW_H - 17, 'ENTER', T(10, '#ffd6f6')).setOrigin(0.5);
    go.setInteractive({ useHandCursor: true }).on('pointerup', () => this.deploy());
    go.on('pointerover', () => go.setFillStyle(0xff5ae0, 1));
    go.on('pointerout', () => go.setFillStyle(COLORS.magenta, 0.9));
    // 임시: 클리어한 챕터 다음부터 바로 시작 (바실리를 잡았으면 2챕터, XM-4를 잡았으면 3챕터)
    const st = Save.data.stats;
    const from: [number, boolean][] = [
      [1, st.bossKills > 0],
      [2, st.hexKills > 0],
    ];
    let fx = VIEW_W - 12;
    for (const [z, ok] of from.reverse()) {
      if (!ok) continue;
      const label = I18n.lang === 'ko' ? `${z + 1}챕터부터` : `From Ch.${z + 1}`;
      const b = this.add.text(fx, VIEW_H - 52, label, { ...T(11, '#ffffff'), backgroundColor: '#5a1a6a', padding: { x: 6, y: 3 } }).setOrigin(1, 1);
      b.setInteractive({ useHandCursor: true }).on('pointerup', () => this.deploy(z));
      b.on('pointerover', () => b.setBackgroundColor('#8a2aa0'));
      b.on('pointerout', () => b.setBackgroundColor('#5a1a6a'));
      fx -= b.width + 6;
    }
    this.add.tileSprite(0, 0, VIEW_W, VIEW_H, 'scan').setOrigin(0).setDepth(300);

    const kb = this.input.keyboard!;
    kb.on('keydown-ENTER', () => (this.board || this.reveal.open ? undefined : this.dlg ? this.dlgNext() : this.deploy()));
    // 대화: ENTER·탭 = 다음 줄, 스페이스 = 건너뛰기
    kb.on('keydown-SPACE', () => this.dlg && this.dlgSkip());
    if (Ads.provider !== 'crazygames') kb.on('keydown-ESC', () => !this.dlg && this.scene.start('Title'));
    TABS.forEach((id, i) => kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'][i]}`, () => !this.dlg && !this.board && !this.reveal.open && this.setTab(id)));
    // 도크 9: ← → 로 들고 나갈 OS 바꾸기
    kb.on('keydown-LEFT', () => !this.dlg && !this.reveal.open && this.tab === 'bar' && this.osOptions().length > 1 && this.cycleOs(-1));
    kb.on('keydown-RIGHT', () => !this.dlg && !this.reveal.open && this.tab === 'bar' && this.osOptions().length > 1 && this.cycleOs(1));

    Sound.duck(1);
    Sound.music('title', 800);
    // 받을 보상이 있으면 의뢰 보드부터 보여준다
    this.tab = Save.claimable() > 0 ? 'board' : 'bar';
    this.dlg = null;
    this.refresh();
    this.goHint = null;
    this.board = null;
    this.showGoHint();
    this.time.delayedCall(300, () => this.tutorial());
  }

  // ───────────────────────────── 대화창 · 튜토리얼 ─────────────────────────────
  /** 아래쪽 대화창. 탭·ENTER로 넘기고, 마지막 줄에 선택지가 있으면 버튼으로 고른다 */
  private talk(lines: DLine[], done: () => void = () => undefined, choices?: [string, () => void][]): void {
    const box = this.add.container(0, 0).setDepth(250);
    const dim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.45).setOrigin(0).setInteractive();
    dim.on('pointerup', () => this.dlgNext());
    box.add(dim);
    this.dlg = { lines, i: -1, box, choices, done };
    this.dlgNext();
  }

  private dlgNext(): void {
    const d = this.dlg;
    if (!d) return;
    const last = d.i === d.lines.length - 1;
    if (last && d.choices) return; // 선택지는 버튼으로만
    d.i++;
    d.box.list.slice(1).forEach((o) => o.destroy());
    if (d.i >= d.lines.length) {
      d.box.destroy();
      this.dlg = null;
      d.done();
      return;
    }
    const line = d.lines[d.i];
    const jin = line.who === 'jin';
    const me = line.who === 'runner';
    const col = me ? COLORS.cyan : jin ? COLORS.magenta : COLORS.green;
    const y = VIEW_H - 112;
    d.box.add(this.add.rectangle(24, y, VIEW_W - 48, 92, 0x0d0820, 0.96).setOrigin(0).setStrokeStyle(2, col));
    d.box.add(this.add.rectangle(34, y + 10, 72, 72, 0x140c2a).setOrigin(0).setStrokeStyle(1, col));
    const art = me ? runnerPortrait(this, Save.runner().texture) : null;
    const tex = art ? art.key : jin ? 'client' : this.textures.exists('ripperdoc') ? 'ripperdoc' : 'client';
    const img = this.add.image(70, y + 46, tex);
    // 제로 리모델: 어깨 아래까지 오린 도트를 2배로, 칸 아래에 붙여서
    if (art?.bust) img.setOrigin(0.5, 1).setPosition(70, y + 81).setScale(2);
    else img.setScale(Math.min(64 / img.width, 64 / img.height, 2));
    if (!jin && !me && tex === 'client') img.setTint(0x66ff99);
    d.box.add(img);
    d.box.add(this.add.text(118, y + 8, me ? Save.runner().name : jin ? tr('npc.jin') : tr('npc.doc'), T(13, me ? '#00f0ff' : jin ? '#ff2bd6' : '#39ff88')));
    d.box.add(this.add.text(118, y + 28, line.text, { ...T(12), wordWrap: { width: VIEW_W - 170, useAdvancedWrap: true }, lineSpacing: 3 }));
    Sound.play('select');
    if (d.i === d.lines.length - 1 && d.choices) {
      d.choices.forEach(([label, fn], k) => {
        const bx = VIEW_W - 40 - k * 104;
        const bg = this.add.rectangle(bx, y + 66, 96, 20, k === 0 ? COLORS.yellow : 0x2a2040, 1).setOrigin(1, 0).setInteractive({ useHandCursor: true });
        const tx = this.add.text(bx - 48, y + 76, label, T(11, k === 0 ? '#07060f' : '#e8f7ff')).setOrigin(0.5).setStroke('#000000', 0);
        bg.on('pointerup', () => {
          d.box.destroy();
          this.dlg = null;
          fn();
        });
        d.box.add([bg, tx]);
      });
    } else {
      d.box.add(this.add.text(VIEW_W - 34, y + 74, `${d.i + 1}/${d.lines.length}  ▶`, T(10, '#8a7aa8')).setOrigin(1, 0));
      // 건너뛰기: 남은 줄을 넘긴다 (선택지가 있으면 선택지 줄까지)
      const sk = this.add
        .text(VIEW_W - 26, y - 22, isTouch() ? tr('dialog.skip.touch') : tr('dialog.skip'), { ...T(11, '#e8f7ff'), backgroundColor: '#1a1030', padding: { x: 8, y: 3 } })
        .setOrigin(1, 0)
        .setInteractive({ useHandCursor: true });
      sk.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        this.dlgSkip();
      });
      d.box.add(sk);
    }
  }

  /** 대화 건너뛰기: 선택지가 있으면 선택지 줄로, 없으면 대화를 끝낸다 */
  private dlgSkip(): void {
    const d = this.dlg;
    if (!d || this.skipQueued) return;
    // 입력 처리 도중에 버튼(대화창)을 지우지 않도록 다음 프레임에 넘긴다 (모바일 연타 대비)
    this.skipQueued = true;
    this.time.delayedCall(0, () => {
      this.skipQueued = false;
      if (this.dlg !== d) return;
      if (d.choices) {
        if (d.i >= d.lines.length - 1) return;
        d.i = d.lines.length - 2;
      } else d.i = d.lines.length - 1;
      this.dlgNext();
    });
  }
  private skipQueued = false;

  /** 아지트 안내: 첫 방문엔 리퍼닥이 손상된 OS 복구를, 첫 귀환엔 진이 OS 뽑기·시뮬레이션 칩을 알려 준다 */
  private tutorial(): void {
    const d = Save.data;
    if (this.dlg) return;
    if (d.tut >= 4) return; // 안내 끝
    const runner = Save.runner().name;
    const L = (who: Who, key: Parameters<typeof tr>[0]): DLine => ({ who, text: tr(key, { runner }) });
    // 처음 아지트에 왔을 때: 리퍼닥이 신경망 OS가 잠긴 걸 알아보고 복구법을 알려 준다
    if (!d.introDone) {
      if (d.stats.runs > 0) {
        d.introDone = true;
        Save.write();
      } else {
        this.talk(
          (['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9'] as const).map((k) => L(k === 'i2' || k === 'i6' ? 'runner' : 'doc', `intro.${k}`)),
          () => {
            d.introDone = true;
            Save.write();
          },
        );
        return;
      }
    }
    if (d.stats.runs < 1) return;
    if (d.tut === 0) {
      // 시뮬레이션 칩 값이 모자라면 진이 채워 준다 (한 번)
      const price = meta.clinic.find((c) => c.id === 'startPick')!.costs[0];
      const topup = d.credits < price && !d.tutTopup;
      // 첫 판에서 크레딧을 넉넉히 벌어 왔으면 (시뮬레이션 칩 + 광전사 칩 + 여유) 진·리퍼닥이 알아챈다
      const rich = d.credits >= TUT_RICH;
      d.tutRich = rich;
      // 첫 판에 엔딩까지 봤으면 쓰러진 걸 수거한 게 아니다
      const lines = d.lastWin
        ? [L('jin', 'tut.a1w'), L('jin', 'tut.a2w'), L('jin', 'tut.a3w')]
        : rich
          ? [L('jin', 'tut.a1'), L('jin', 'tut.a2r'), L('jin', 'tut.a3r')]
          : [L('jin', 'tut.a1'), L('jin', 'tut.a2'), L('jin', 'tut.a3')];
      // 블랙마켓을 보여 주며 밀수 무기 안내 (구매는 강요하지 않음) → 리퍼닥 시뮬레이션 칩
      this.talk(lines, () => {
        this.tab = 'os';
        this.refresh();
        this.talk([L('jin', 'tut.a5'), ...(topup ? [L('jin', 'tut.a4')] : [])], () => {
          if (topup) {
            d.credits = price;
            d.tutTopup = true;
          }
          d.tut = 1;
          Save.write();
          this.tutorialB();
        });
      });
      return;
    }
    if (d.tut === 1) {
      // 예전 저장(모노와이어 구매 대기)도 바로 다음 단계로
      this.tutorialB();
      return;
    }
    if (d.tut === 2) {
      // 시뮬레이션 칩 구매 대기 (못 사면 건너뛴다) → 다음은 OS 칩 복구
      const simCost = meta.clinic.find((c) => c.id === 'startPick')!.costs[0];
      if (Save.clinicLevel('startPick' as ClinicId) === 0) {
        // 두 번째 판까지 갔는데도 안 샀으면 안내를 접고 OS 쪽으로 넘어간다 (튜토리얼이 영원히 막히지 않게)
        if (d.credits < simCost || d.stats.runs > 1) {
          d.tut = 3;
          Save.write();
          this.tutorialOs();
        }
        return;
      }
      d.tut = 3;
      Save.write();
      this.tutorialOs();
      return;
    }
    if (d.tut === 3) this.tutorialOs();
  }

  /** 이미 OS 칩을 하나라도 되살렸는지 (기본 OS 제외) */
  private osRecovered(): boolean {
    return OS_IDS.some((id) => !OS_DEFS[id].basic && Save.osLevel(id) > 0);
  }

  /** 시뮬레이션 칩 다음: OS 단말기에서 잠긴 OS 칩을 뽑아 복구하게 안내 (값은 첫 귀환에 진이 한 번 채워 준다) */
  private tutorialOs(): void {
    const d = Save.data;
    const runner = Save.runner().name;
    const L = (who: Who, key: Parameters<typeof tr>[0]): DLine => ({ who, text: tr(key, { runner }) });
    if (this.osRecovered()) {
      d.tut = 4;
      Save.write();
      this.tab = 'bar';
      this.refresh();
      this.talk([L('doc', 'tut.e1')], () => this.sendOff());
      return;
    }
    if (d.tutOs) return; // 안내는 이미 봤다 (뽑기만 기다림)
    const price = OS_GACHA.price;
    if (d.stats.runs === 1 && !d.tutOsTopup && d.credits < price) {
      d.credits = price;
      d.tutOsTopup = true;
    }
    if (d.credits < price) {
      // 뽑을 돈이 없으면 안내를 접고 다음 출격으로
      d.tut = 4;
      Save.write();
      this.sendOff();
      return;
    }
    d.tutOs = true;
    Save.write();
    this.tab = 'os';
    this.refresh();
    this.talk([L('jin', 'tut.c1'), L('doc', 'tut.c2'), L('jin', 'tut.d1'), L('doc', 'tut.d2')], () => undefined);
  }

  /** OS 탭 안내 뒤: 진이 리퍼닥으로 보내고, 리퍼닥이 시뮬레이션 칩 팁 */
  private tutorialB(): void {
    const runner = Save.runner().name;
    this.talk([{ who: 'jin', text: tr('tut.b1', { runner }) }], () => {
      this.tab = 'clinic';
      this.refresh();
      this.talk(
        [
          { who: 'doc', text: tr('tut.b2', { runner }) },
          // 시뮬레이션 칩을 살 돈이 있으면 지금 사라고, 없으면 모아 오라고
          { who: 'doc', text: tr(Save.data.credits >= meta.clinic.find((c) => c.id === 'startPick')!.costs[0] ? 'tut.b3s' : 'tut.b3', { runner }) },
        ],
        () => {
          Save.data.tut = 2;
          Save.write();
          this.refresh();
          this.tutorial();
        },
      );
    });
  }

  /** 첫 귀환 튜토리얼 마무리: 진이 두 번째 임무로 등을 떠민다 (한 번만). 출격 버튼이 깜빡인다 */
  private sendOff(): void {
    const d = Save.data;
    if (d.tutGo || d.stats.runs !== 1) return; // 첫 귀환 때만
    const runner = Save.runner().name;
    this.talk(
      [
        { who: 'jin', text: tr('tut.g1', { runner }) },
        { who: 'jin', text: tr('tut.g2', { runner }) },
      ],
      () => {
        d.tutGo = true;
        Save.write();
        this.showGoHint();
      },
    );
  }

  /** 두 번째 판 전까지 출격 버튼 강조 */
  private showGoHint(): void {
    const d = Save.data;
    if (!d.tutGo || d.stats.runs !== 1 || this.goHint) return;
    this.goHint = this.add.text(VIEW_W - 78, VIEW_H - 58, tr('tut.hint.go'), T(11, '#ff2bd6')).setOrigin(0.5).setDepth(5);
    this.tweens.add({ targets: [this.goHint, this.goBtn], alpha: 0.45, duration: 500, yoyo: true, repeat: -1 });
  }

  // ───────────────────────────── 리더보드 ─────────────────────────────
  private openBoard(): void {
    if (this.dlg || this.board) return;
    Sound.play('hover');
    const W = 420;
    const H = 300;
    const x = (VIEW_W - W) / 2;
    const y = (VIEW_H - H) / 2;
    const box = (this.board = this.add.container(0, 0).setDepth(260));
    const dim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x07060f, 0.8).setOrigin(0).setInteractive();
    box.add(dim);
    box.add(this.add.rectangle(x, y, W, H, 0x0d0820, 0.98).setOrigin(0).setStrokeStyle(2, COLORS.magenta));
    box.add(this.add.text(x + 16, y + 10, tr('lb.title'), T(18, '#ff2bd6')));
    const close = () => {
      box.destroy();
      this.board = null;
    };
    const btn = (bx: number, label: string, fn: () => void, color = '#8a7aa8') => {
      const b = this.add.text(bx, y + H - 24, label, T(12, color)).setInteractive({ useHandCursor: true });
      b.on('pointerup', fn);
      box.add(b);
      return b;
    };
    const closeBtn = btn(x + W - 16, tr('lb.close'), close, '#e8f7ff');
    closeBtn.setOrigin(1, 0);
    btn(x + 16, Leaderboard.name ? `${tr('lb.rename')} (${Leaderboard.name})` : tr('lb.setname'), async () => {
      const v = await askName(Leaderboard.name);
      if (!v || !Leaderboard.setName(v)) return;
      await Leaderboard.push();
      if (this.board !== box) return;
      close();
      this.openBoard();
    }, Leaderboard.name ? '#8a7aa8' : '#fff23a');
    const status = this.add.text(x + W / 2, y + 150, tr('lb.loading'), T(12, '#8a7aa8')).setOrigin(0.5);
    box.add(status);
    const cols = [x + 16, x + 52, x + 300, x + 330, x + W - 16];
    const head = [tr('lb.col.rank'), tr('lb.col.name'), tr('lb.col.score'), tr('lb.col.zone'), tr('lb.col.time')];
    const rowAt = (i: number, cells: string[], color: string) => {
      const ry = y + 40 + i * 19;
      cells.forEach((c, k) => {
        const tx = this.add.text(cols[k], ry, c, T(k === 1 ? 12 : 11, color));
        if (k === 2 || k === 4) tx.setOrigin(1, 0);
        if (k === 2) tx.setX(cols[2] - 8);
        box.add(tx);
      });
    };
    rowAt(0, head, '#6a5a88');
    const line = (e: Entry, rank: number | string): string[] => [
      String(rank),
      e.name,
      e.score.toLocaleString('en-US'),
      e.cleared ? tr('lb.clear') : tr('lb.zone', { n: e.zone }),
      `${Math.floor(e.time / 60)}:${String(Math.floor(e.time % 60)).padStart(2, '0')}`,
    ];
    void Leaderboard.top(10).then(({ list, myRank, offline }) => {
      if (this.board !== box) return;
      status.setText('');
      if (!list.length) status.setText(Leaderboard.name || !Leaderboard.best ? tr('lb.empty') : tr('lb.noname'));
      list.forEach((e, i) => {
        if (e.me) box.add(this.add.rectangle(x + 8, y + 38 + (i + 1) * 19, W - 16, 18, 0x2a1050, 1).setOrigin(0));
        rowAt(i + 1, line(e, i + 1), e.me ? '#fff23a' : i < 3 ? '#00f0ff' : '#e8f7ff');
      });
      const foot: string[] = [];
      const mine = Leaderboard.best;
      if (offline) foot.push(tr(Leaderboard.online ? 'lb.offline' : 'lb.local'));
      else if (myRank) foot.push(tr('lb.myrank', { n: myRank }));
      if (mine) foot.push(tr('lb.mybest', { n: mine.score.toLocaleString('en-US') }));
      box.add(this.add.text(x + W / 2, y + H - 46, foot.join('   ·   '), T(11, offline ? '#ff8a1f' : '#39ff88')).setOrigin(0.5));
    });
  }

  private askReset(): void {
    if (this.dlg) return;
    this.talk([{ who: 'jin', text: tr('reset.ask') }], () => undefined, [
      [
        tr('reset.yes'),
        () => {
          Save.reset();
          Sound.play('select');
          this.scene.start('Title');
        },
      ],
      [tr('reset.no'), () => undefined],
    ]);
  }

  // ───────────────────────────── 공통 ─────────────────────────────
  private refresh(): void {
    this.credits.setText(`₵ ${fmt(Save.data.credits)}`);
    this.drawTabs();
    this.panel.removeAll(true);
    this.hint.setText('');
    if (this.tab === 'clinic') this.drawClinic();
    else if (this.tab === 'bar') this.drawBar();
    else if (this.tab === 'board') this.drawBoard();
    else if (this.tab === 'armory') this.drawArmoryTab();
    else this.drawOs();
    this.drawSummary();
  }

  private setTab(t: Tab): void {
    if (this.tab === t) return;
    this.tab = t;
    this.armoryConfirm = null;
    Sound.play('hover');
    this.refresh();
  }

  private drawTabs(): void {
    this.tabsG.removeAll(true);
    TABS.forEach((id, i) => {
      const y = PY + i * 46;
      const on = this.tab === id;
      const bg = this.add.rectangle(12, y, 136, 40, on ? 0x2a1050 : 0x0d0820, on ? 1 : 0.8).setOrigin(0).setStrokeStyle(on ? 2 : 1, on ? COLORS.magenta : 0x3a2466);
      bg.setInteractive({ useHandCursor: true }).on('pointerup', () => this.setTab(id));
      const name = this.add.text(22, y + 5, `${i + 1}  ${tr(`hideout.tab.${id}`)}`, T(13, on ? '#ffffff' : '#c8b8e8'));
      const sub = this.add.text(38, y + 22, tr(`hideout.tab.${id}.sub`), T(11, on ? '#00f0ff' : '#6a5a88'));
      this.tabsG.add([bg, name, sub]);
      const n = id === 'board' ? Save.claimable() : 0;
      if (n > 0) {
        const badge = this.add.text(140, y + 6, `${n}`, { ...T(11, '#07060f'), backgroundColor: '#fff23a', padding: { x: 5, y: 1 }, strokeThickness: 0 }).setOrigin(1, 0);
        this.tabsG.add(badge);
      }
    });
  }

  private drawSummary(): void {
    this.summary.removeAll(true);
    const r = Save.runner(curRunner());
    const os = new OsState(Save.data.os, Save.osLevel(Save.data.os));
    const x = 250;
    const art = runnerArtKey(this, r.texture);
    this.summary.add(art.remodel ? this.add.image(x, 351, art.key).setOrigin(0.5, 1).setScale(0.5) : this.add.image(x, 330, r.texture).setScale(1.2));
    this.summary.add(this.add.text(x + 24, 316, r.name, T(13)));
    const wn = (id: string) => weapons[id as keyof typeof weapons]?.name ?? id;
    const line = this.add.text(x + 24, 333, `${wn(Save.data.startPrimary)} · ${wn(Save.data.startSecondary)} · ${os.name} Lv${os.level}`, T(11, os.def.color));
    // 출격 버튼(왼쪽 끝 약 494) 앞에서 끝나게 줄임
    const room = 490 - line.x;
    if (line.width > room) line.setScale(room / line.width);
    this.summary.add(line);
  }

  /** 패널 안에 들어가는 버튼. enabled가 false면 흐리게만 그린다 */
  private button(x: number, y: number, w: number, label: string, enabled: boolean, onClick: () => void, color = COLORS.yellow): void {
    const bg = this.add.rectangle(x, y, w, 18, enabled ? color : 0x2a2040, enabled ? 0.95 : 0.8).setOrigin(1, 0);
    const t = this.add.text(x - w / 2, y + 9, label, T(11, enabled ? '#07060f' : '#6a5a88')).setOrigin(0.5).setStroke('#000000', 0);
    this.panel.add([bg, t]);
    if (!enabled) return;
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setAlpha(0.75));
    bg.on('pointerout', () => bg.setAlpha(0.95));
    bg.on('pointerup', onClick);
  }

  /** danger: 되돌릴 수 없는 버튼(데이터 초기화)은 붉은 글자 */
  private textButton(x: number, y: number, label: string, onClick: () => void, danger = false): void {
    const base = danger ? '#ff5a6a' : '#8a7aa8';
    const t = padHit(this.add.text(x, y, label, T(11, base)));
    t.on('pointerover', () => t.setColor(danger ? '#ffb0b8' : '#e8f7ff'));
    t.on('pointerout', () => t.setColor(base));
    t.on('pointerup', onClick);
  }

  private title(text: string, sub: string): void {
    this.panel.add(this.add.text(PX + 10, PY + 8, text, T(14, '#ffffff')));
    this.panel.add(this.add.text(PX + PW - 10, PY + 11, sub, T(11, '#8a7aa8')).setOrigin(1, 0));
  }

  // ───────────────────────────── 리퍼닥 ─────────────────────────────
  /** 글자 폭을 재서 이름 칸 너비를 정한다 (언어마다 이름 길이가 달라서) */
  private measure(texts: string[], size: number): number {
    const probe = this.add.text(0, 0, '', T(size)).setVisible(false);
    const w = Math.max(...texts.map((s) => probe.setText(s).width));
    probe.destroy();
    return w;
  }

  private clinicPipX(): number {
    return PX + 10 + Math.max(80, this.measure(meta.clinic.map((c) => c.name), 12) + 8);
  }

  private boardDescX(): number {
    return PX + 10 + Math.max(90, this.measure(meta.contracts.map((c) => c.name), 11) + 8);
  }

  private drawClinic(): void {
    this.title(tr('clinic.title'), tr('clinic.sub'));
    meta.clinic.forEach((c, i) => {
      const y = PY + 30 + i * 22;
      const pipX = this.clinicPipX();
      const lv = Save.clinicLevel(c.id as ClinicId);
      const max = c.costs.length;
      const v = (n: number) => String(Math.round(n * c.per * 10) / 10);
      const guide = Save.data.tut === 2 && c.id === 'startPick' && lv === 0;
      this.panel.add(this.add.text(PX + 10, y, c.name, T(12, guide ? '#ff2bd6' : '#e8f7ff')));
      if (guide) this.hint.setText(tr('tut.hint.clinic'));
      for (let k = 0; k < max; k++) {
        this.panel.add(this.add.rectangle(pipX + k * 13, y + 4, 10, 9, k < lv ? COLORS.cyan : 0x2a2040).setOrigin(0).setStrokeStyle(1, 0x3a2466));
      }
      const now = lv > 0 ? (c.id === 'revive' ? tr('clinic.owned') : c.desc.replace('{v}', v(lv))) : tr('clinic.none');
      const next = lv < max ? (c.id === 'revive' ? c.desc : c.desc.replace('{v}', v(lv + 1))) : '';
      this.panel.add(this.add.text(pipX + 72, y + 1, lv < max ? `${now}  →  ${next}` : `${now}  ${tr('clinic.max')}`, T(11, lv > 0 ? '#00f0ff' : '#8a7aa8')));
      if (lv >= max) this.button(PX + PW - 10, y, 70, 'MAX', false, () => undefined);
      else {
        const cost = c.costs[lv];
        this.button(PX + PW - 10, y, 70, `₵ ${fmt(cost)}`, Save.data.credits >= cost, () => {
          if (!Save.spend(cost)) return;
          Save.data.clinic[c.id as ClinicId] = lv + 1;
          Save.write();
          Sound.play('levelup');
          this.refresh();
          this.tutorial();
        });
      }
    });
  }

  // ───────────────────────────── 레인독 (러너 선택) ─────────────────────────────
  private drawBar(): void {
    // UI: 도크 9 · 출격 준비 (src/ui/OsGachaUI.ts drawDock)
    let topRight = PX + PW;
    if (Save.data.heatMax > 0) {
      this.drawHeat();
      topRight = PX + PW - 130;
    }
    const r = Save.runner(curRunner());
    drawDock(
      this,
      this.panel,
      { x: PX, y: PY, w: PW, h: PH },
      {
        runner: { name: r.name, texture: r.texture, weapons: [Save.data.startPrimary, Save.data.startSecondary].map((id) => ({ id, name: weapons[id as keyof typeof weapons]?.name ?? id })) },
        list: this.osViews(OS_IDS),
        topRight,
      },
      { equip: (id) => this.equipOs(id), runner: { prev: () => this.cycleRunner(-1), next: () => this.cycleRunner(1) } },
    );
  }

  /** 뽑기 탭·도크 9에 넘길 OS 상태 */
  private osViews(ids: readonly string[]): OsView[] {
    return ids.map((id) => {
      const lv = Save.osLevel(id);
      const st = new OsState(id, Math.max(1, lv));
      return { id, name: st.name, color: st.def.color, level: lv, next: Save.osNext(id), equipped: Save.data.os === id, tags: st.def.tags, lines: lv > 0 ? st.lines() : st.lines().map((l) => ({ ...l, on: false })) };
    });
  }

  private equipOs(id: string): void {
    if (!Save.equipOs(id)) return;
    Sound.play('select');
    this.refresh();
  }

  /** 낄 수 있는 OS (해금한 것) */
  private osOptions(): string[] {
    return OS_IDS.filter((id) => Save.osLevel(id) > 0);
  }

  private cycleOs(dir: number): void {
    const opts = this.osOptions();
    const i = (opts.indexOf(Save.data.os) + dir + opts.length) % opts.length;
    Save.equipOs(opts[i]);
    Sound.play('hover');
    this.refresh();
  }

  /** 히트 레벨 고르기 (최종 클리어 뒤 열림): 적이 강해지는 대신 크레딧이 늘어난다 */
  private drawHeat(): void {
    const h = Math.min(Save.data.heat, Save.data.heatMax);
    const x = PX + PW - 10;
    const y = PY + 6;
    this.button(x, y, 20, '▶', h < Save.data.heatMax, () => this.setHeat(h + 1), COLORS.orange);
    this.panel.add(this.add.text(x - 26, y + 1, tr('bar.heat', { n: h }), T(12, h ? '#ff8a1f' : '#c8b8e8')).setOrigin(1, 0));
    this.button(x - 80, y, 20, '◀', h > 0, () => this.setHeat(h - 1), COLORS.orange);
    const label = this.add.text(x - 106, y + 2, '?', T(11, '#8a7aa8')).setOrigin(1, 0).setInteractive();
    label.on('pointerover', () => this.hint.setText(tr('bar.heatHint', { desc: meta.heat.desc })));
    label.on('pointerout', () => this.hint.setText(''));
    this.panel.add(label);
  }

  private setHeat(v: number): void {
    Save.data.heat = Phaser.Math.Clamp(v, 0, Save.data.heatMax);
    Save.write();
    Sound.play('hover');
    this.refresh();
  }

  private pickRunner(id: RunnerId): void {
    const r = Save.runner(id);
    if (!Save.isUnlocked(r)) {
      Sound.play('block');
      notify(this, tr('bar.lockedMsg', { desc: r.unlock?.desc ?? '' }));
      return;
    }
    if (Save.data.runner === id) return;
    Save.data.runner = id;
    Save.write();
    Sound.play('select');
    this.refresh();
  }

  /** 도크9 < > 버튼: 고를 수 있는 러너(PICKABLE)만 돈다 */
  private cycleRunner(dir: number): void {
    const open = PICKABLE.filter((id) => Save.isUnlocked(Save.runner(id)));
    if (open.length < 2) return;
    const i = Math.max(0, open.indexOf(curRunner()));
    this.pickRunner(open[(i + dir + open.length) % open.length]);
  }

  // ───────────────────────────── 의뢰 보드 ─────────────────────────────
  private drawBoard(): void {
    this.title(tr('board.title'), tr('board.sub', { a: meta.contracts.filter((c) => Save.data.claimed.includes(c.id)).length, b: meta.contracts.length }));
    meta.contracts.forEach((c, i) => {
      const y = PY + 28 + i * 19;
      const descX = this.boardDescX();
      const cur = Save.data.stats[c.stat as StatKey];
      const done = cur >= c.goal;
      const claimed = Save.data.claimed.includes(c.id);
      this.panel.add(this.add.text(PX + 10, y, c.name, T(11, claimed ? '#6a5a88' : '#ffffff')));
      this.panel.add(this.add.text(descX, y + 1, c.desc, T(10, claimed ? '#5a4a78' : '#c8b8e8')));
      const show = progress(c.stat, cur, c.goal);
      this.panel.add(this.add.text(PX + PW - 88, y + 1, show, T(10, done ? '#39ff88' : '#8a7aa8')).setOrigin(1, 0));
      if (claimed) this.button(PX + PW - 10, y, 74, tr('board.done'), false, () => undefined);
      else
        this.button(PX + PW - 10, y, 74, done ? tr('board.claim', { n: fmt(c.reward) }) : `₵ ${fmt(c.reward)}`, done, () => {
          if (Save.claim(c.id)) {
            Sound.play('levelup');
            this.refresh();
            this.tutorial();
          }
        });
    });
  }

  // ───────────────────────────── OS 뽑기 (개편 4단계) ─────────────────────────────
  /** 마지막 뽑기 결과 (탭을 다시 그려도 보이게) */

  // ───────────────────────────── 무기고 (UI: src/ui/ArmoryUI.ts) ─────────────────────────────
  private drawArmoryTab(): void {
    const W = weapons as unknown as Record<string, { name: string; slot?: string }>;
    const tags = (build as unknown as { weaponTags: Record<string, string[]> }).weaponTags;
    const ids = Object.keys(W).filter((id) => W[id].slot === 'primary' || W[id].slot === 'secondary');
    const list: ArmoryWeapon[] = ids.map((id) => ({
      id,
      name: W[id].name,
      slot: W[id].slot as 'primary' | 'secondary',
      tags: tags[id] ?? [],
      short: shortText(id, 1, 'common') ?? '',
      owned: Save.weaponOwned(id),
      equipped: Save.data.startPrimary === id || Save.data.startSecondary === id,
    }));
    if (!list.some((w) => w.id === this.armorySel)) this.armorySel = Save.data.startPrimary;
    drawArmory(
      this,
      this.panel,
      { x: PX, y: PY, w: PW, h: PH },
      { list, credits: Save.data.credits, price: Save.weaponPrice(), sel: this.armorySel, confirm: this.armoryConfirm },
      {
        select: (id) => {
          if (this.armorySel === id) return;
          this.armorySel = id;
          this.armoryConfirm = null;
          Sound.play('hover');
          this.refresh();
        },
        buy: (id) => {
          // 첫 번째 누름은 확인 대기, 두 번째에 삼
          if (this.armoryConfirm !== id) {
            this.armoryConfirm = id;
            Sound.play('hover');
            this.refresh();
            return;
          }
          this.armoryConfirm = null;
          if (Save.buyWeapon(id)) Sound.play('levelup');
          this.refresh();
        },
        equip: (id) => {
          if (Save.setStartWeapon(id)) Sound.play('select');
          this.refresh();
        },
      },
    );
  }

  private drawOs(): void {
    // UI: OS 뽑기 탭 (src/ui/OsGachaUI.ts drawOsTab)
    if (Save.data.tut === 3) this.hint.setText(tr('tut.hint.os'));
    const G = OS_GACHA;
    const w = G.weights as Record<string, number>;
    const pool = Object.keys(w).filter((id) => OS_DEFS[id]?.enabled !== false);
    const total = pool.reduce((a, id) => a + w[id], 0);
    // 확률은 모두 같을 때 한 값으로 (다르면 가장 흔한 값)
    const odds = Math.round((1000 * w[pool[0]]) / total) / 10;
    drawOsTab(
      this,
      this.panel,
      { x: PX, y: PY, w: PW, h: PH },
      { list: this.osViews(pool), credits: Save.data.credits, price: G.price, tenPrice: G.tenPrice, odds, refund: G.refund },
      { pull: (n) => this.pull(n), equip: (id) => this.equipOs(id) },
    );
  }

  private pull(n: 1 | 10): void {
    // 뽑기 전 개수 (결과 카드에 '+1 (2/4)'를 쓰려고)
    const before: Record<string, number> = { ...Save.data.osCopies };
    const res = Save.pullOs(n);
    if (!res) {
      Sound.play('block');
      notify(this, tr('clinic.poor'));
      return;
    }
    Sound.play('select');
    this.refresh();
    const cps = OS_GACHA.copies;
    const views = res.map((r) => {
      const st = new OsState(r.id, Math.max(1, r.after));
      if (!r.refund) before[r.id] = (before[r.id] ?? 0) + 1;
      const have = before[r.id] ?? 0;
      // 이 장을 받은 뒤 레벨의 다음 단계까지 필요한 누적 개수
      let need = 0;
      let lv = 0;
      for (const c of cps) {
        need += c;
        if (have >= need) lv++;
        else break;
      }
      const copies = r.refund || lv >= cps.length ? null : { have, need };
      return { id: r.id, name: st.name, color: st.def.color, before: r.before, after: r.after, refund: r.refund, copies };
    });
    this.reveal.show(views, () => {
      this.refresh();
      // OS 칩을 되살렸으면 튜토리얼이 이어서 마무리 인사를 한다
      this.tutorial();
    });
  }

  // ───────────────────────────── 저장 코드 · 출격 ─────────────────────────────
  private exportSave(): void {
    const code = Save.exportCode();
    const fallback = () => {
      try {
        window.prompt(tr('save.promptExport'), code);
      } catch {
        notify(this, tr('save.copyBlocked'));
      }
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(() => notify(this, tr('save.copied')), fallback);
    else fallback();
  }

  private importSave(): void {
    let code: string | null = null;
    try {
      code = window.prompt(tr('save.promptImport'));
    } catch {
      notify(this, tr('save.importBlocked'));
      return;
    }
    if (!code) return;
    if (Save.importCode(code)) {
      notify(this, tr('save.imported'));
      this.refresh();
    } else notify(this, tr('save.bad'));
  }

  /** 출격. startZone: 임시 'N챕터부터' 버튼 (0 = 처음부터). 장면 데이터는 다음 시작에도 남으므로 늘 넘긴다 */
  private deploy(startZone = 0): void {
    // 개편판: 도크9에서 고른 러너로 출격 (고를 수 없는 러너가 저장돼 있으면 제로)
    Save.data.runner = curRunner();
    Sound.play('start');
    this.scene.start('Game', { startZone });
  }
}
