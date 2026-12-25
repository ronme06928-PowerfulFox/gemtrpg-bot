"""本番に入れた音を測る（計画55 §14.8）。聞き心地は測らない。

python scripts/sound_lab/match/check.py [図の出力先.png]
"""
from pathlib import Path
import re
import subprocess
import sys

import numpy as np
from scipy import signal

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'direction'))
from render import HZ, ROOT, STRIKE, measure  # noqa: E402
from make import TARGET  # noqa: E402


def load(path):
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(path), '-ac', '2', '-ar', str(HZ), '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)


def files(name):
    """種類の名前 → ファイル。"""
    return {path.stem: path for path in sorted((ROOT / 'static/audio').glob(name + '*.mp3'), key=lambda path: path.stem)}


def level(x, low, high):
    """帯域ごとの大きさの動き（dB、1ミリ秒ごと）。"""
    y = signal.sosfiltfilt(signal.butter(3, [low, high], 'bandpass', fs=HZ, output='sos'), x.mean(axis=1))
    return 10 * np.log10(np.convolve(y**2, np.ones(240) / 240, 'same')[::48] + 1e-12)


def main():
    source = (ROOT / 'static/js/battle/duel/sounds.js').read_text(encoding='utf-8')
    gain = {name: float(value) for name, value in re.findall(r'(\w+): ([\d.]+)', re.search(r'LEVEL = \{(.*?)\}', source, re.S)[1])}
    rows = []
    print('音          大きさ  場面では  山   長さ  山の時刻  重心  声の帯域  低音を除くと')
    for name in TARGET:
        heard = []
        for label, path in files(name).items():
            x = load(path)
            loud, peak = measure([(99, x)])
            whole, voice = level(x, 30, 16000), level(x, 1000, 4000)
            power = np.abs(np.fft.rfft(x.mean(axis=1)))**2
            hz = np.fft.rfftfreq(len(x), 1 / HZ)
            small = signal.sosfilt(signal.butter(4, 200, 'highpass', fs=HZ, output='sos'), x, axis=0)
            top, talk = int(np.argmax(level(x, 200, 6000))), int(np.sum(voice > whole.max() - 25))
            print('%-8s %-9s %6.1f  %6.1f  %.2f  %4d  %6d  %6d  %5d ms  %+6.1f' % (name, label, loud, loud + 20 * np.log10(gain[name]),
                  peak, len(x) / 48, top, (hz * power).sum() / power.sum(), talk, measure([(99, small)])[0] - loud))
            heard.append(loud)
            assert peak < 1 and abs(x[-1]).max() < .002, '終わりが切れている'
            if name == 'round':
                assert STRIKE - 20 < top < STRIKE + 160, '題字が見え切る時に鳴らない'
            elif name != 'evade':
                assert top < 40, '頭が出来事の時刻に来ない'
            rows.append((f'{name} {len(heard)}', x))
        assert max(heard) - min(heard) < .3, '大きさが揃っていない'
    if len(sys.argv) > 1:
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(-(-len(rows) // 6), 6, figsize=(20, 14), constrained_layout=True)
        for ax, (title, x) in zip(axes.flat, rows):
            f, t, s = signal.spectrogram(x.mean(axis=1), HZ, nperseg=1024, noverlap=896)
            ax.pcolormesh(t * 1000, f, 10 * np.log10(s + 1e-12), vmin=-110, vmax=-45, cmap='magma')
            ax.set(yscale='log', ylim=(40, 16000), title=title)
        fig.savefig(sys.argv[1], dpi=60)
    print('合格')


if __name__ == '__main__':
    main()
