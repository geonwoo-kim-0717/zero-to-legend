"""보스 공격 영상에 맞춰 만든 긴 소리 두 개를 공격별로 자른다 (사용자가 만든 소리, 2026-12-23).
usage: boss_cut.py <첫 파일: 코박·바실리> <둘째 파일: 그레고르·XM-4> <public/audio/sfx>

첫 파일은 공격 영상 0초부터, 둘째 파일은 28.47초부터와 겹친다(둘째는 약 0.4초 늦음).
CUT: 이름 → (파일, 시작초, 끝초, 앞 페이드, 뒤 페이드, 목표 크기 dB). 목표 크기에 맞는 volume을 출력하니 audio.json에 적는다.
돌진·전자석처럼 예고부터 이어지는 조각은 audio.json peaks에 "출발 순간"을 적어, 그 순간이 게임의 출발과 겹치게 한다.
"""
import sys, subprocess, numpy as np
from scipy.signal import butter, sosfilt, lfilter

A, B, O = sys.argv[1:4]
SR = 44100
CUT = {
    'kvcharge': ('a', 0.0, 1.95, .01, .35, -18.5),
    'kvleap': ('a', 2.318, 3.24, .008, .12, -20),
    'kvslam': ('a', 3.372, 4.66, .003, .5, -14.5),
    'kvchain': ('a', 4.69, 5.36, .01, .05, -21),
    'kvhook': ('a', 5.418, 6.08, .003, .2, -17),
    'kvhookslam': ('a', 6.115, 7.2, .003, .4, -14.5),
    'kvslam2': ('a', 9.292, 10.05, .003, .25, -13.5),
    'bscharge': ('a', 11.678, 13.62, .006, .3, -18),
    'bsspin': ('a', 14.253, 14.54, .006, .05, -21),
    'bsgun': ('a', 14.55, 16.93, .003, .05, -19.5),
    'bsstompup': ('a', 17.5, 18.2, .04, .06, -21),
    'bsstomp': ('a', 18.25, 19.45, .003, .45, -14.5),
    'bsphase': ('a', 19.645, 22.88, .004, .06, -16),
    'bsburst': ('a', 22.875, 23.42, .004, .25, -14),
    'bsaim': ('a', 23.98, 24.85, .006, .25, -20),
    'ggcharge': ('b', .36, 2.6, .03, .5, -18.5),
    'ggmagnet': ('b', 2.98, 6.0, .05, .3, -19.5),
    'ggthrow': ('b', 6.775, 7.56, .006, .15, -18),
    'ggcrash': ('b', 7.645, 8.85, .003, .5, -15),
    'ggsweep': ('b', 10.09, 11.2, .006, .2, -18),
    'ggdrop': ('b', 12.58, 13.85, .003, .5, -14.5),
    'xmblast': ('b', 17.42, 18.15, .003, .35, -17),
    'xmstab': ('b', 19.46, 20.28, .003, .35, -15.5),
    'xmjump': ('b', 20.22, 22.75, .02, .3, -19),
    'xmland': ('b', 22.83, 24.2, .003, .6, -13.5),
    'xmwall': ('b', 24.43, 26.87, .01, .5, -20),
}
# 집중 사격(초당 14발)용 빠른 연사: 첫 파일의 빠른 연사 두 토막을 번갈아 잇는다
BURST = [(25.24, 25.872), (26.5, 27.3)] * 2


def load(f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(r, np.float32).astype(float)
    x = sosfilt(butter(2, 38, 'high', fs=SR, output='sos'), x)
    return x - .3 * sosfilt(butter(2, 100, 'low', fs=SR, output='sos'), x)  # 폰에서 안 들리는 아주 낮은 소리만 조금 줄임


def loud(x):
    """귀 기준 크기: 0.2초 창에서 가장 큰 값 (dB)"""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x)
    y = lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], y)
    w = int(.2 * SR)
    return 10 * np.log10(np.convolve(y ** 2, np.ones(w) / w).max() + 1e-12)


def save(name, x, fi, fo, target):
    n, m = max(1, int(fi * SR)), int(fo * SR)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    x = np.tanh(x / np.abs(x).max() * 1.5)
    x *= .86 / np.abs(x).max()
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', f'{O}/{name}.mp3'], input=x.astype(np.float32).tobytes(), check=True)
    k = int(.012 * SR)
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, 'same'))
    hit = np.argmax(e > e.max() * .6) / SR  # 크게 들리기 시작하는 시점
    v = 10 ** ((target - loud(x)) / 20) / .8  # audio.json sfxVolume 0.8
    ph = loud(sosfilt(butter(4, 450, 'high', fs=SR, output='sos'), x)) - loud(x)
    print(f'{name} volume {v:.2f} 길이 {len(x) / SR:.2f}초, 크게 들리기까지 {hit * 1000:.0f}ms, 폰 손실 {-ph:.1f}dB')


S = {'a': load(A), 'b': load(B)}
for name, (f, a, b, fi, fo, t) in CUT.items():
    save(name, S[f][int(a * SR):int(b * SR)], fi, fo, t)
c = int(.008 * SR)
g = np.zeros(0)
for a, b in BURST:
    y = S['a'][int(a * SR):int(b * SR)].copy()
    y *= .2 / np.sqrt((y ** 2).mean())
    if len(g):
        y[:c] *= np.linspace(0, 1, c)
        g[-c:] = g[-c:] * np.linspace(1, 0, c) + y[:c]
        y = y[c:]
    g = np.concatenate([g, y])
save('bsgun2', g[:int(2.5 * SR)], .003, .05, -19)
