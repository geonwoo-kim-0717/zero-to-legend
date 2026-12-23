"""보스 총소리·불길 소리 (CC0 실제 녹음을 잘라 씀). usage: real_guns_fire.py <AK-47 wav 폴더> <장작 wav> <public/audio/sfx>

총: The Free Firearm Sound Library (CC0) https://opengameart.org/content/the-free-firearm-sound-library 의 AK-47 C_28P·C_31P
불: Fireplace Sound loop (StarNinjas, CC0) https://opengameart.org/content/fireplace-sound-loop
"""
import sys, subprocess, numpy as np
from scipy.signal import butter, sosfilt

G, FIRE, O = sys.argv[1:4]
SR = 44100
rng = np.random.default_rng(7)


def load(f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).astype(float)


def flt(x, f, k, n=2):
    return sosfilt(butter(n, f, k, fs=SR, output='sos'), x)


def save(name, x, drive=1.3, fade=.06):
    m = int(fade * SR)
    x = x.copy()
    x[-m:] *= np.linspace(1, 0, m) ** 2
    x = np.tanh(x / np.abs(x).max() * drive)
    x *= .86 / np.abs(x).max()
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', f'{O}/{name}.mp3'], input=x.astype(np.float32).tobytes(), check=True)
    print(name, f'{len(x) / SR:.2f}초')


def shot(f, near, pitch, dur, tail, low, crack, squash):
    """near초 근처의 한 발을 잘라 pitch배 느리게(낮게) 하고, 뒤끝을 tail초로 줄인다. low·crack은 저음·파열음 크기, squash는 뒷울림을 키우는 정도"""
    x = load(f'{G}/{f}.wav')
    a = x[int((near - .1) * SR):int((near + .25) * SR)]
    on = int((near - .1) * SR) + int(np.argmax(np.abs(a) > .25 * np.abs(a).max())) - int(.001 * SR)
    y = x[on:on + int((dur / pitch + .02) * SR)]
    y = np.interp(np.arange(int(dur * SR)) * pitch, np.arange(len(y)), y)
    y = flt(y, 45, 'high')
    y = y + flt(y, 160, 'low') * low + flt(y, 1800, 'high') * crack
    # 녹음은 첫 파열이 너무 커서 그대로 줄이면 "틱"으로 들린다. 뒷울림을 끌어올려 "탕"으로 만든다
    w = int(.006 * SR)
    e = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same')) + 1e-5
    y = y * (e / e.max()) ** -squash
    t = np.arange(len(y)) / SR
    return y * np.where(t < .035, 1, np.exp(-(t - .035) / tail))


# 바실리 개틀링: 묵직한 실총. 두 발을 번갈아 써서 기계음처럼 들리지 않게 한다
save('basiligun', shot('AK-47_C_28P', 3.26, .84, .32, .075, .8, .5, .6), 1.8)
save('basiligun2', shot('AK-47_C_28P', 9.15, .84, .32, .075, .8, .5, .6), 1.8)
# XM-4 기관총: 더 짧고 날카롭게
save('xmgun', shot('AK-47_C_31P', .35, 1.02, .28, .065, .3, .8, .68), 1.7)
save('xmgun2', shot('AK-47_C_31P', 4.42, 1.02, .28, .065, .3, .8, .68), 1.7)

# 자글자글 타는 불: 장작 소리에서 웅웅거리는 저음을 빼고, 탁탁 튀는 소리를 여러 겹 겹친다
src = load(FIRE)
f = flt(flt(src, 700, 'high', 4), 9500, 'low')
w = int(.003 * SR)
e = np.sqrt(np.convolve(f ** 2, np.ones(w) / w, 'same'))
base = np.median(e)
pops = f * np.clip((e / base - 2) / 6, 0, 1)  # 튀는 순간만 남긴다
n = int(1.45 * SR)
x = np.zeros(n)
for i in range(16):
    a = rng.integers(0, len(f) - n)
    s = pops[a:a + n]
    x += s / np.sqrt((s ** 2).mean()) * rng.uniform(.5, 1)
x = np.sign(x) * np.abs(x / np.abs(x).max()) ** .65
a = rng.integers(0, len(f) - n)
hiss = f[a:a + n] / np.abs(f[a:a + n]).max()
hiss = np.sign(hiss) * np.abs(hiss) ** .6
roar = flt(flt(src, 180, 'high'), 600, 'low')[a:a + n]
x = x + hiss * .25 + roar / np.abs(roar).max() * .3
t = np.arange(n) / SR
save('firecrackle', x * np.interp(t, [0, .05, .95, 1.45], [0, 1, 1, .15]), 1.4, .2)
