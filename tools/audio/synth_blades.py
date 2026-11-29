"""근접·전기 무기 효과음 합성 (외부 음원 없이 직접 만듦, CC0)
- slash    : 맨티스 블레이드 — 낮은 바람이 차오르다 '샥' 하고 끊기는 베기 + 짧은 금속 울림
- monowire : 모노와이어 — 가는 줄이 두 번 휘두르는 '쉭쉭' + 높은 줄 떨림
- arccoil  : 아크 코일 — '지직' 방전 + 짧은 전기 웅웅
사용: python3 tools/audio/synth_blades.py [출력 폴더]   (ffmpeg 필요)
  출력 폴더를 안 주면 public/audio/sfx 에 slash/monowire/arccoil.mp3 를 쓴다.
  VARIANTS 의 v 값을 바꿔 시안을 고른다 (시안 뽑을 땐 --all 로 전부 쓴다)."""
import os, subprocess, sys, tempfile, wave
import numpy as np

SR = 44100


def svf_bp(x, fc, q):
    """시간에 따라 중심 주파수가 바뀌는 대역 통과 (상태 변수 필터). fc는 배열 또는 수"""
    fc = np.broadcast_to(np.asarray(fc, dtype=np.float64), x.shape)
    low = band = 0.0
    y = np.empty_like(x)
    damp = 1.0 / q
    for i in range(len(x)):
        f = 2 * np.sin(np.pi * min(fc[i], SR * 0.22) / SR)
        high = x[i] - low - damp * band
        band += f * high
        low += f * band
        y[i] = band
    return y


def lp1(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return y


def env_swell(t, peak, rise_pow=2.0, fall=0.05):
    """peak 까지 차오르고(곡선) 그 뒤 지수로 줄어듦"""
    up = np.clip(t / peak, 0, 1) ** rise_pow
    down = np.where(t > peak, np.exp(-(t - peak) / fall), 1.0)
    return up * down


def ring(t, t0, freqs, decay, amp, rng):
    """t0 에서 시작하는 비정수배 금속 울림"""
    tt = np.clip(t - t0, 0, None)
    on = (t >= t0).astype(np.float64)
    x = np.zeros_like(t)
    for k, f in enumerate(freqs):
        x += np.sin(2 * np.pi * f * tt + rng.uniform(0, 6.28)) * np.exp(-tt / (decay / (1 + 0.4 * k))) / (1 + k)
    return x * on * amp * np.minimum(1, tt / 0.002)


def slash(v, rng, f=1.0):
    dur, peak = [(0.30, 0.13), (0.26, 0.10), (0.34, 0.15)][v]
    n = int(SR * dur); t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    # 바람: 대역이 150Hz → 1kHz 로 올라가며 차오름 (낮고 묵직하게)
    fc = (150 + 850 * np.clip(t / peak, 0, 1) ** 1.5) * f
    whoosh = svf_bp(noise, fc, 1.6) * env_swell(t, peak, 2.2, 0.05) * 2.0
    # 몸통: 낮은 바람 (무게감)
    body = lp1(lp1(noise, 220 * f), 220 * f) * env_swell(t, peak * 0.9, 1.6, 0.07) * 9.0
    # 끊는 순간의 '샥': 밝은 잡음 짧게
    cut = (lp1(noise, 2200 * f) - lp1(noise, 500 * f)) * np.exp(-np.clip(t - peak, 0, None) / 0.03) * (t >= peak) * 1.6
    # 금속 울림 (칼날)
    shing = ring(t, peak, [k * f for k in [[1250, 1990, 3050], [1500, 2370, 3600], [1100, 1760, 2700]][v]], 0.08, 0.07, rng)
    x = whoosh + body + cut + shing
    return x


def monowire(v, rng, f=1.0):
    dur, gap = [(0.34, 0.11), (0.30, 0.09), (0.38, 0.13)][v]
    n = int(SR * dur); t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    x = np.zeros(n)
    for j, (t0, g) in enumerate([(0.0, 0.75), (gap, 1.0)]):
        tt = t - t0
        e = env_swell(np.clip(tt, 0, None), 0.055, 1.8, 0.03) * (tt >= 0)
        fc = (400 + 1400 * np.clip(tt / 0.06, 0, 1)) * f
        x += svf_bp(noise, fc, 2.2) * e * g * 2.2  # 가는 줄 '쉭'
    # 줄 떨림: 높은 음이 살짝 흔들리며 사라짐
    f0 = [3700, 4200, 3300][v] * f
    tt = np.clip(t - gap, 0, None)
    vib = 1 + 0.012 * np.sin(2 * np.pi * 38 * tt)
    whine = np.sin(2 * np.pi * np.cumsum(f0 * vib) / SR) * np.exp(-tt / 0.09) * (t >= gap) * 0.05
    whine += np.sin(2 * np.pi * np.cumsum(f0 * 1.51 * vib) / SR) * np.exp(-tt / 0.05) * (t >= gap) * 0.015
    low = sum(lp1(lp1(noise, 260 * f), 260 * f) * env_swell(np.clip(t - t0, 0, None), 0.045, 1.5, 0.05) * (t >= t0) * g * 8.0
              for t0, g in [(0.0, 0.7), (gap, 1.0)])
    return x + whine + low


def arccoil(v, rng, f=1.0):
    dur, buzz_f, n_sparks = [(0.22, 110, 9), (0.18, 150, 7), (0.26, 90, 12)][v]
    n = int(SR * dur); t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    # 방전 불꽃: 아주 짧은 밝은 잡음 터짐이 불규칙하게
    sparks = np.zeros(n)
    times = np.sort(np.concatenate([[0.0], rng.uniform(0, dur * 0.7, n_sparks - 1)]))
    hp = noise - lp1(noise, 2500 * f)
    for k, s in enumerate(times):
        tt = t - s
        sparks += hp * np.exp(-np.clip(tt, 0, None) / rng.uniform(0.003, 0.008)) * (tt >= 0) * rng.uniform(0.5, 1.0) * (1.0 if k == 0 else 0.8)
    # 전기 웅웅: 각진 파형 + 불규칙하게 떨리는 크기
    ph = np.cumsum(buzz_f * f * (1 + 0.03 * rng.standard_normal(n).cumsum() / np.sqrt(np.arange(1, n + 1)))) / SR
    saw = 2 * (ph % 1) - 1
    jitter = lp1(np.abs(rng.standard_normal(n)), 60)
    jitter /= jitter.max()
    buzz = np.tanh(saw * 3) * (0.4 + 0.6 * jitter) * np.exp(-t / (dur * 0.45)) * np.minimum(1, t / 0.004) * 0.45
    buzz = svf_bp(buzz, 900 * f, 0.7) * 1.6
    # 지직 소리의 몸통: 거친 중음 잡음
    crackle = svf_bp(noise * (rng.uniform(0, 1, n) > 0.92), 3200 * f, 1.2) * np.exp(-t / (dur * 0.35)) * 3.0
    return sparks + buzz + crackle


SYNTHS = {'slash': slash, 'monowire': monowire, 'arccoil': arccoil}
# 마지막 저역 통과 (Hz): 칼·줄 소리는 어둡게, 방전은 밝게 두되 귀를 찌르는 초고역만 깎는다
TOP = {'slash': 5000, 'monowire': 6500, 'arccoil': 8000}
# 음역 배율: 모든 주파수(바람 대역·금속 울림·줄 떨림·전기 웅웅·마지막 저역 통과)에 곱한다. 1 = 2차 시안, 낮출수록 굵고 낮게
TONE = {'slash': 0.55, 'monowire': 0.55, 'arccoil': 1.0}
# 마무리 포화 세기: 클수록 배음이 늘어 밝게 들린다
DRIVE = {'slash': 1.0, 'monowire': 1.0, 'arccoil': 1.4}
# 게임에 넣은 시안 (0부터): 사용자가 고른 것 — 맨티스 블레이드 낮춤 3, 모노와이어 낮춤 3, 아크 코일 3
VARIANTS = {'slash': 2, 'monowire': 2, 'arccoil': 2}


def finish(x, top, drive):
    x = lp1(lp1(x, top), top)
    x = np.tanh(x * drive) / np.tanh(drive)
    fade = int(SR * 0.012)
    x[-fade:] *= np.linspace(1, 0, fade)
    return (x / np.max(np.abs(x)) * 0.95).astype(np.float32)


def write_mp3(x, path):
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        tmp = f.name
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
                    '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', path], check=True)
    os.remove(tmp)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = args[0] if args else os.path.join(os.path.dirname(__file__), '../../public/audio/sfx')
    for a in sys.argv[1:]:
        if a.startswith('--tone='):
            TONE = {k: float(a[7:]) for k in TONE}
        if a.startswith('--drive='):
            DRIVE = {k: float(a[8:]) for k in DRIVE}
    tag = next((a[6:] for a in sys.argv[1:] if a.startswith('--tag=')), '')
    os.makedirs(out, exist_ok=True)
    for key, fn in SYNTHS.items():
        vs = range(3) if '--all' in sys.argv else [VARIANTS[key]]
        for v in vs:
            x = finish(fn(v, np.random.default_rng(100 + v), TONE[key]), TOP[key] * TONE[key], DRIVE[key])
            name = f'syn{tag}-{key}-{v + 1}.mp3' if '--all' in sys.argv else f'{key}.mp3'
            write_mp3(x, os.path.join(out, name))
            print(name, f'{len(x) / SR:.2f}s')
