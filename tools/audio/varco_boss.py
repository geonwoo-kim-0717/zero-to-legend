"""보스 효과음 (VARCO Sound 생성물을 잘라 씀). usage: varco_boss.py <VARCO wav 폴더> <public/audio/sfx>

원본은 코어 보스 때 만든 gravity_implosion_1~4, emp_burst_1~4, laser_slice_1~4 가운데 게임에 안 쓰던 것.
가장 큰 순간(초)은 audio.json peaks와 같아야 한다: 자르는 자리를 바꾸면 출력된 값으로 peaks도 고친다.
"""
import sys, subprocess, numpy as np

I, O = sys.argv[1:3]
SR = 44100


def load(f, a, b):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(b - a), '-i', f'{I}/{f}.wav', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(r, np.float32).astype(float)
    return x / np.abs(x).max()


def env(x, pts):
    """(초, 크기) 점을 이은 선으로 크기를 다듬는다"""
    return x * np.interp(np.arange(len(x)) / SR, [p[0] for p in pts], [p[1] for p in pts])


def save(name, x, a=.006, b=.1):
    n, m = int(a * SR), int(b * SR)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m) ** 2
    x = np.tanh(x / np.abs(x).max() * 1.3) * .86
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', f'{O}/{name}.mp3'], input=x.astype(np.float32).tobytes(), check=True)
    w = int(.05 * SR)
    e = np.convolve(x ** 2, np.ones(w) / w, 'same')
    print(name, f'{len(x) / SR:.2f}초, 가장 큰 순간 {e.argmax() / SR:.2f}초')


# 돌진·점프 힘 모으기: 바람처럼 차오르다가 0.6초에 쿵 하고 터진다
x = load('gravity_implosion_2', 1.16, 2.1)
save('bosswind', env(x, [(0, .15), (.45, .8), (.59, 1), (.6, 1.25), (.7, 1), (.94, .5)]), b=.25)
# 화면을 덮는 섬광: 0.2초 차오르고 번쩍
save('whiteflash', env(load('emp_burst_2', .45, 1.27), [(0, .3), (.2, 1), (.82, 1)]), b=.3)
