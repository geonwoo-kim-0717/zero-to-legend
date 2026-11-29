"""효과음 7종 합성 (외부 음원 없이 직접 만듦, CC0). 사용자가 고른 ElevenLabs 시안의 길이·음역·흐름을 재서 비슷하게 만든다.
- start       : 출격 — 낮은 우르릉이 1초 가까이 차오르다 '쿵' 하고 풀림
- raidsiren   : 블랙 실드 습격 경보 — 440Hz 근처 각진 경보음이 0.55초씩 끊어 울림 (6초)
- trooperdash : 강하병 대시 — 중저음 바람 '훅' (0.35초)
- trooperland : 강하병 착지 — 낮은 '쿵' + 잦아드는 울림 + 끝에 서보 '지잉'
- levelup     : 레벨업 — 1.1kHz → 2.9kHz 로 올라가는 음 + 반짝이는 고음
- dash        : 플레이어 대시 — 넓은 바람 '쉭' (0.45초)
- shotgun     : 샷건 — 짧은 파열 + 길게 깔리는 아주 낮은 '쿵' (0.7초)
사용: python3 tools/audio/synth_batch1.py [출력 폴더] [--all]
  --all 이면 키마다 시안 3개(syn-<키>-1..3.mp3), 아니면 VARIANTS 의 시안을 <키>.mp3 로 쓴다 (기본 public/audio/sfx)."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from synth_blades import SR, svf_bp, lp1, env_swell, write_mp3


def tvec(dur):
    n = int(SR * dur)
    return n, np.arange(n) / SR


def sine_sweep(t, f_start, f_end, dur, curve='exp'):
    k = np.clip(t / dur, 0, 1)
    f = f_start * (f_end / f_start) ** k if curve == 'exp' else f_start + (f_end - f_start) * k
    return np.sin(2 * np.pi * np.cumsum(f) / SR), f


def start(v, rng):
    dur, peak = [(1.3, 0.68), (1.15, 0.58), (1.4, 0.78)][v]
    n, t = tvec(dur)
    noise = rng.uniform(-1, 1, n)
    rise = np.clip(t / peak, 0, 1)
    swell = env_swell(t, peak, 2.4, 0.22)
    # 차오르는 바람: 대역이 80Hz → 900Hz 로 올라감
    riser = svf_bp(noise, 80 + 820 * rise ** 1.7, 1.2) * swell * 1.4
    # 아주 낮은 우르릉: 30Hz → 55Hz
    sub, _ = sine_sweep(t, 30, 55, peak)
    sub = sub * swell * 1.0
    # 풀리는 순간 '쿵' + 짧은 밝은 터짐
    tt = np.clip(t - peak, 0, None); on = t >= peak
    boom = np.sin(2 * np.pi * np.cumsum(np.where(on, 60 - 15 * np.minimum(1, tt / 0.3), 0)) / SR) * np.exp(-tt / 0.25) * on * 1.1
    hit = (lp1(noise, 2500) - lp1(noise, 300)) * np.exp(-tt / 0.05) * on * [0.6, 0.8, 0.5][v]
    hiss = (noise - lp1(noise, 3000)) * swell * 0.12
    return riser + sub + boom + hit + hiss


def raidsiren(v, rng):
    dur, f0, on_len, period = [(6.0, 441, 0.55, 1.1), (6.0, 420, 0.5, 1.0), (6.0, 466, 0.6, 1.2)][v]
    n, t = tvec(dur)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 6 * t)
    ph = np.cumsum(f0 * vib) / SR
    # 각진 경보음: 사각파 계열 (홀수 배음) + 살짝 어긋난 두 번째 음으로 두께
    sq = np.tanh(np.sin(2 * np.pi * ph) * 12)
    sq2 = np.tanh(np.sin(2 * np.pi * ph * 1.006) * 12)
    raw = sq + 0.6 * sq2
    tone = raw - lp1(raw, 300)  # 300Hz 아래만 덜어내고 배음은 살림
    tone += (raw - lp1(raw, 2000)) * 0.8  # 고음 쪽을 조금 더 밝게
    # 끊어 울림: 빠르게 켜지고 빠르게 꺼짐
    pos = t % period
    gate = np.clip(pos / 0.012, 0, 1) * np.clip((on_len - pos) / 0.03, 0, 1)
    gate *= (t < dur - 0.05)
    x = tone * gate
    # 짧은 메아리 (꺼진 사이에 희미하게 남음)
    d = int(SR * 0.18)
    echo = np.zeros(n); echo[d:] = x[:-d] * 0.18
    echo = lp1(echo, 2500)
    return x + echo


def trooperdash(v, rng):
    dur, peak, fc = [(0.35, 0.10, 420), (0.30, 0.08, 520), (0.38, 0.12, 360)][v]
    n, t = tvec(dur)
    noise = rng.uniform(-1, 1, n)
    e = env_swell(t, peak, 1.5, 0.07)
    whoosh = svf_bp(noise, fc * (0.8 + 0.4 * np.clip(t / peak, 0, 1)), 1.3) * e * 2.0
    air = (noise - lp1(noise, 2000)) * e * 0.25
    low = svf_bp(noise, 250, 1.2) * e * 2.4
    return whoosh + air + low


def trooperland(v, rng):
    dur, f_hit, servo_t, servo_f = [(0.56, 175, 0.36, 430), (0.5, 155, 0.30, 380), (0.6, 195, 0.40, 480)][v]
    n, t = tvec(dur)
    noise = rng.uniform(-1, 1, n)
    # 착지 '쿵': 175Hz 에서 60Hz 로 빠르게 떨어지는 저음 + 짧은 충격 잡음
    f = 60 + (f_hit - 60) * np.exp(-t / 0.025)
    thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.07) * 0.6
    crack = (lp1(noise, 6000) - lp1(noise, 200)) * np.exp(-t / 0.03) * 2.2
    rumble = lp1(lp1(noise, 120), 120) * np.exp(-t / 0.15) * 1.2
    clank = sum(np.sin(2 * np.pi * fq * t + rng.uniform(0, 6.28)) * np.exp(-t / dk) for fq, dk in [(640, 0.06), (1130, 0.045), (1870, 0.03), (2950, 0.02)]) * 0.18
    # 끝에 서보 '지잉': 가는 모터 소리가 잠깐
    tt = np.clip(t - servo_t, 0, None); on = t >= servo_t
    se = np.clip(tt / 0.03, 0, 1) * np.exp(-tt / 0.08) * on
    servo = (np.sin(2 * np.pi * np.cumsum(np.where(on, servo_f * (1 + 0.15 * np.minimum(1, tt / 0.1)), 0)) / SR) * 0.10
             + svf_bp(noise, servo_f, 3.0) * 0.45) * se
    return thump + crack + rumble + clank + servo


def levelup(v, rng):
    dur, f_a, f_b = [(1.14, 1100, 2900), (1.0, 1000, 2600), (1.2, 1200, 3200)][v]
    n, t = tvec(dur)
    amp = np.clip(t / 0.04, 0, 1) * np.exp(-np.clip(t - 0.15, 0, None) / 0.28)
    tone, f = sine_sweep(t, f_a, f_b, dur * 0.9)
    tone5 = np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR)  # 완전5도 위를 살짝 섞어 밝게
    trem = 1 + 0.25 * np.sin(2 * np.pi * 14 * t)          # 반짝이는 떨림
    x = (tone * 0.55 + tone5 * 0.2) * amp * trem
    # 반짝임: 8~14kHz 짧은 방울 소리를 흩뿌림
    for _ in range(60):
        s = rng.uniform(0, dur * 0.8); fs = rng.uniform(8000, 14500)
        tt = t - s
        x += np.sin(2 * np.pi * fs * np.clip(tt, 0, None)) * np.exp(-np.clip(tt, 0, None) / 0.03) * (tt >= 0) * 0.35 * np.exp(-s / 0.6)
    noise = rng.uniform(-1, 1, n)
    x += (noise - lp1(noise, 9000)) * amp * 0.6
    return x


def dash(v, rng):
    dur, peak = [(0.45, 0.17), (0.40, 0.14), (0.48, 0.20)][v]
    n, t = tvec(dur)
    noise = rng.uniform(-1, 1, n)
    e = env_swell(t, peak, 1.8, 0.08)
    body = svf_bp(noise, 450 + 400 * np.clip(t / peak, 0, 1), 1.0) * e * 2.4
    hiss = svf_bp(noise, 3000, 0.9) * e * 0.3
    # 살짝 섞은 전기 '지직'
    zap = svf_bp(noise * (rng.uniform(0, 1, n) > 0.95), 2200, 2.0) * e * [0.45, 0.3, 0.6][v]
    return body + hiss + zap


def shotgun(v, rng):
    dur, f_lo = [(0.7, 50), (0.6, 58), (0.75, 44)][v]
    n, t = tvec(dur)
    noise = rng.uniform(-1, 1, n)
    crack = (lp1(noise, 4000) - lp1(noise, 150)) * np.exp(-t / 0.03) * 2.6
    mid = svf_bp(noise, 350, 0.8) * np.exp(-t / 0.15) * 2.0
    f = f_lo + 70 * np.exp(-t / 0.04)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.5) * 0.8
    rumble = lp1(lp1(noise, 300), 300) * np.exp(-t / 0.42) * 4.0
    attack = np.minimum(1, t / 0.0015)
    return (crack + mid + boom + rumble) * attack


SYNTHS = {'start': start, 'raidsiren': raidsiren, 'trooperdash': trooperdash, 'trooperland': trooperland,
          'levelup': levelup, 'dash': dash, 'shotgun': shotgun}
# 마지막 저역 통과 (Hz)
TOP = {'start': 9000, 'raidsiren': 9000, 'trooperdash': 7000, 'trooperland': 9000, 'levelup': 16000, 'dash': 9000, 'shotgun': 6000}
# 게임에 넣은 시안 (0부터): 사용자가 고른 것 — 대시 3, 레벨업 2, 습격 경보 1, 샷건 1, 강하병 대시 3 (출격·강하병 착지는 고르지 않아 기존 소리 유지)
VARIANTS = {k: 0 for k in SYNTHS}
VARIANTS.update({'dash': 2, 'levelup': 1, 'raidsiren': 0, 'shotgun': 0, 'trooperdash': 2})


def finish(x, top, drive=1.2):
    x = lp1(lp1(x, top), top)
    x = np.tanh(x * drive) / np.tanh(drive)
    fade = int(SR * 0.015)
    x[-fade:] *= np.linspace(1, 0, fade)
    return (x / np.max(np.abs(x)) * 0.95).astype(np.float32)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = args[0] if args else os.path.join(os.path.dirname(__file__), '../../public/audio/sfx')
    # 기본으로 쓰는 키 (출격·강하병 착지는 아직 고른 시안이 없어 public 파일을 덮어쓰지 않음)
    only = next((a[7:].split(',') for a in sys.argv[1:] if a.startswith('--only=')), ['dash', 'levelup', 'raidsiren', 'shotgun', 'trooperdash'])
    os.makedirs(out, exist_ok=True)
    for key in only:
        vs = range(3) if '--all' in sys.argv else [VARIANTS[key]]
        for v in vs:
            x = finish(SYNTHS[key](v, np.random.default_rng(200 + v)), TOP[key])
            name = f'syn-{key}-{v + 1}.mp3' if '--all' in sys.argv else f'{key}.mp3'
            write_mp3(x, os.path.join(out, name))
            print(name, f'{len(x) / SR:.2f}s')
