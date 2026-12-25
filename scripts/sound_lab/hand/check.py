"""手元の操作の音を測る（計画55 §14.11）。聞き心地は測らない。

python scripts/sound_lab/hand/check.py [図の出力先.png]
"""
import re
import subprocess
import sys

import numpy as np
from scipy import signal

from make import TARGET
from bench import HZ, ROOT, measure

LIVE = dict(roll='dice-roll', clash='clash', ready='ready')  # 比べる相手


def load(name):
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(ROOT / f'static/audio/{name}.mp3'), '-ac', '2', '-ar', str(HZ), '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)


def curve(x, low, high):
    """帯域の大きさの動き（dB、1ミリ秒ごと）。"""
    y = (signal.sosfiltfilt(signal.butter(3, [low, high], 'bandpass', fs=HZ, output='sos'), x, axis=0)**2).sum(axis=1)
    return 10 * np.log10(np.convolve(y, np.ones(480) / 480, 'same')[::48] + 1e-12)


def main():
    text = (ROOT / 'static/js/battle/duel/sounds.js').read_text(encoding='utf-8')
    level = {name: float(gain) for name, gain in re.findall(r"(\w+): ([\d.]+)", text)}
    in_scene = lambda name, x: measure([(99, x)])[0] + 20 * np.log10(level[name])
    live = {name: in_scene(name, load(file)) for name, file in LIVE.items()}
    print('場面の中の大きさ  ' + '  '.join('%s %.1f' % row for row in live.items()))
    rows = []
    print('音       場面の中   山   強い時  静まる時  重心  低音  高音  声の帯域  低音を除くと')
    for name in TARGET:
        x = load(name)
        (loud, peak), all_, voice = measure([(99, x)]), curve(x, 40, 12000), curve(x, 1000, 4000)
        power, hz = np.abs(np.fft.rfft(x.mean(axis=1)))**2, np.fft.rfftfreq(len(x), 1 / HZ)
        small = signal.sosfilt(signal.butter(4, 200, 'highpass', fs=HZ, output='sos'), x, axis=0)
        quiet, talk = int(np.flatnonzero(all_ > all_.max() - 30)[-1]), int(np.sum(voice > all_.max() - 25))
        print('%-7s %6.1f  %.2f  %4d  %6d  %5d  %3d%%  %3d%%  %4d ms  %+5.1f' % (name, in_scene(name, x), peak, all_.argmax(), quiet,
              (hz * power).sum() / power.sum(), 100 * power[hz < 250].sum() / power.sum(), 100 * power[hz > 3500].sum() / power.sum(),
              talk, measure([(99, small)])[0] - loud))
        assert loud < TARGET[name] + .3 and peak < .9 and abs(x[-1]).max() < .002, '大きすぎるか、終わりが切れている'
        assert in_scene(name, x) < live['ready'] - 2 and quiet <= 250 and talk <= 200, '節目より小さく、短くする'
        rows.append((name, x, all_))
    if len(sys.argv) > 1:
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(2, 3, figsize=(18, 9), constrained_layout=True)
        for ax, (title, x, all_) in zip(axes.flat, rows):
            f, t, s = signal.spectrogram(x.mean(axis=1), HZ, nperseg=512, noverlap=448)
            d = 10 * np.log10(s + 1e-14)
            ax.pcolormesh(t * 1000, f, d, vmin=d.max() - 55, vmax=d.max(), cmap='magma')
            ax.set(yscale='log', ylim=(60, 16000), title=title)
            ax.twinx().plot(np.maximum(all_, all_.max() - 50), color='c', lw=1)
        fig.savefig(sys.argv[1], dpi=55)
    print('合格')


if __name__ == '__main__':
    main()
