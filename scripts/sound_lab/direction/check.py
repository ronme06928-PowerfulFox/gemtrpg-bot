"""書き出した9音を測る（計画55 §14.7）。聞き心地は測らない。

python scripts/sound_lab/direction/check.py [図の出力先.png]
"""
import sys
import wave

import numpy as np
from scipy import signal

from render import HZ, LOUDEST, NAMES, PLANS, STRIKE, measure


def load(key, name):
    with wave.open(str(PLANS / NAMES[key] / (name + '.wav'))) as f:
        assert (f.getframerate(), f.getnchannels(), f.getsampwidth()) == (HZ, 2, 2)
        return np.frombuffer(f.readframes(f.getnframes()), '<i2').reshape(-1, 2) / 32768


def level(x, low, high, ms=5):
    """帯域ごとの大きさの動き（dB、1ミリ秒ごと）。"""
    y = signal.sosfiltfilt(signal.butter(3, [low, high], 'bandpass', fs=HZ, output='sos'), x.mean(axis=1))
    return 10 * np.log10(np.convolve(y**2, np.ones(ms * 48) / (ms * 48), 'same')[::48] + 1e-12)


def main():
    rows = []
    print('音      方向  大きさ  山   長さ   山の時刻  重心   声の帯域が続く  低音を除いた大きさ')
    for name in LOUDEST:
        for key in NAMES:
            x = load(key, name)
            loud, peak = measure([(99, x)])
            whole, voice = level(x, 30, 16000), level(x, 1000, 4000)
            power = np.abs(np.fft.rfft(x.mean(axis=1)))**2
            hz = np.fft.rfftfreq(len(x), 1 / HZ)
            small = signal.sosfilt(signal.butter(4, 200, 'highpass', fs=HZ, output='sos'), x, axis=0)
            top, talk = int(np.argmax(level(x, 200, 6000))), int(np.sum(voice > whole.max() - 25))
            print('%-6s  %s  %6.1f  %.2f  %4d  %6d  %6d  %8d ms  %10.1f' % (name, key, loud, peak, len(x) / 48, top,
                  (hz * power).sum() / power.sum(), talk, measure([(99, small)])[0]))
            assert peak < 1 and abs(x[-1]).max() < .001, '終わりが切れている'
            assert abs(top - (STRIKE if name == 'round' else 0)) < 40, '打つ時刻がずれている'
            assert name == 'round' or talk < 400, '声の帯域に長く残る'
            rows.append((name, key, x))
    if len(sys.argv) < 2:
        return
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(3, 3, figsize=(15, 10), constrained_layout=True)
    for ax, (name, key, x) in zip(axes.flat, rows):
        f, t, s = signal.spectrogram(x.mean(axis=1), HZ, nperseg=1024, noverlap=896)
        ax.pcolormesh(t * 1000, f, 10 * np.log10(s + 1e-12), vmin=-110, vmax=-45, cmap='magma')
        ax.set(yscale='log', ylim=(40, 16000), title=f'{name} {key}', xlabel='ms')
    fig.savefig(sys.argv[1], dpi=65)


if __name__ == '__main__':
    main()
