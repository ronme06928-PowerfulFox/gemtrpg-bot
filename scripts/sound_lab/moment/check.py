"""節目の音を測る（E01 §8.8）。聞き心地は測らない。

python scripts/sound_lab/moment/check.py [図の出力先.png]
"""
import subprocess
import sys

import numpy as np
from scipy import signal

from make import TARGET, TITLE
from bench import HZ, ROOT, measure

SPAN = {'enter': (TITLE - 30, TITLE + 600), 'round': (TITLE - 60, TITLE + 120), 'speed': (0, 60), 'speed-2': (0, 60), 'resolve': (0, 170),
        'ready': (0, 260), 'victory': (0, 900), 'defeat': (40, 900)}  # いちばん強くてよい時


def load(name):
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(ROOT / f'static/audio/{name}.mp3'), '-ac', '2', '-ar', str(HZ), '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)


def level(x, low, high):
    """帯域ごとの大きさの動き（dB、1ミリ秒ごと）。"""
    y = (signal.sosfiltfilt(signal.butter(3, [low, high], 'bandpass', fs=HZ, output='sos'), x, axis=0)**2).sum(axis=1)
    return 10 * np.log10(np.convolve(y, np.ones(960) / 960, 'same')[::48] + 1e-12)


def main():
    rows = []
    print('音            大きさ   山   長さ  いちばん大きい時  静まる時  重心  低音  高音  声の帯域  低音を除くと')
    for name, (first, last) in SPAN.items():
        x = load(name)
        (loud, peak), curve, voice = measure([(99, x)]), level(x, 40, 12000), level(x, 1000, 4000)
        power, hz = np.abs(np.fft.rfft(x.mean(axis=1)))**2, np.fft.rfftfreq(len(x), 1 / HZ)
        small = signal.sosfilt(signal.butter(4, 200, 'highpass', fs=HZ, output='sos'), x, axis=0)
        top, quiet = int(curve.argmax()), int(np.flatnonzero(curve > curve.max() - 30)[-1])
        print('%-8s %6.1f  %.2f  %4d  %6d  %6d  %5d  %3d%%  %3d%%  %4d ms  %+5.1f' % (name, loud, peak, len(x) / 48, top, quiet,
              (hz * power).sum() / power.sum(), 100 * power[hz < 250].sum() / power.sum(), 100 * power[hz > 3500].sum() / power.sum(),
              int(np.sum(voice > curve.max() - 25)), measure([(99, small)])[0] - loud))
        assert loud < TARGET[name] + .3 and peak < .9 and abs(x[-1]).max() < .002, '大きすぎるか、終わりが切れている'
        assert first <= top <= last, '絵の山と合わない'
        rows.append((name, x, curve))
    if len(sys.argv) > 1:
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(2, 4, figsize=(24, 8), constrained_layout=True)
        for ax, (title, x, curve) in zip(axes.flat, rows):
            f, t, s = signal.spectrogram(x.mean(axis=1), HZ, nperseg=2048, noverlap=1536)
            ax.pcolormesh(t * 1000, f, 10 * np.log10(s + 1e-12), vmin=-110, vmax=-45, cmap='magma')
            ax.set(yscale='log', ylim=(40, 16000), title=title)
            ax.twinx().plot(np.maximum(curve, -70), color='c', lw=1)
        fig.savefig(sys.argv[1], dpi=60)
    print('合格')


if __name__ == '__main__':
    main()
