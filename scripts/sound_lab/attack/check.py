"""攻撃の音を、鳴る時刻に並べて測る（計画55 §14.9）。聞き心地は測らない。

python scripts/sound_lab/attack/check.py [図の出力先.png]
"""
import re
import subprocess
import sys

import numpy as np
from scipy import signal

from make import FLY, FRAME, HZ, LOUD, measure
from render import ROOT

NEAR = {'cutStrong': ('rise', 10), 'blowStrong': ('swing', 15), 'thrustStrong': ('rush', 6)}  # sounds.js の MELEE


def load(path):
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(path), '-ac', '2', '-ar', str(HZ), '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)


def place(cues):
    """［命中に合わせたコマ数, 波形］を、頭に0.1秒の間を置いて並べる。命中の位置（ミリ秒）も返す。"""
    first = min(frame for frame, _ in cues)
    out, hit = np.zeros((HZ * 2, 2)), round(100 - first * FRAME)
    for frame, pcm in cues:
        start = round((hit + frame * FRAME) * 48)
        out[start:start + len(pcm)] += pcm
    return out, hit


def loudness(x, ms=10):
    """大きさの動き（dB、1ミリ秒ごと）。"""
    y = (signal.sosfiltfilt(signal.butter(2, [60, 12000], 'bandpass', fs=HZ, output='sos'), x, axis=0)**2).sum(axis=1)
    return 10 * np.log10(np.convolve(y, np.ones(ms * 48) / (ms * 48), 'same')[::48] + 1e-12)


def main():
    rows = []
    source = (ROOT / 'static/js/battle/duel/sounds.js').read_text(encoding='utf-8')
    gain = {name: float(value) for name, value in re.findall(r'(\w+): ([\d.]+)', re.search(r'LEVEL = \{(.*?)\}', source, re.S)[1])}

    def wave(name):
        return load(ROOT / f'static/audio/{name}.mp3') * gain[name]
    for name, (near, lead) in NEAR.items():
        rows.append((name, place([(-lead, wave(near)), (0, wave(name))])))
    for name, lead in FLY.items():
        cues = [(-lead, wave(name + 'Fly')), (0, wave(name + 'Bolt'))]
        if name in ('blade', 'hammer', 'needle'):
            cues.insert(0, (-lead - 15, wave('circle')))
        rows.append((name, place(cues)))
    for name in ('charge', 'heavy', 'fall', 'run'):
        rows.append((name, (place([(0, wave(name))])[0], 100)))
    print('音              大きさ   山   飛ぶ→命中  いちばん大きい時  重心  低音  高音  声の帯域  低音を除くと')
    for title, (x, hit) in rows:
        loud, peak = measure([(99, x)])
        curve, power = loudness(x), np.abs(np.fft.rfft(x[hit * 48:hit * 48 + 28800].mean(axis=1)))**2
        hz = np.fft.rfftfreq(28800, 1 / HZ)
        voice = signal.sosfilt(signal.butter(3, [1000, 4000], 'bandpass', fs=HZ, output='sos'), x, axis=0)
        talk = int(np.sum(loudness(voice) > curve.max() - 25))
        small = signal.sosfilt(signal.butter(4, 200, 'highpass', fs=HZ, output='sos'), x, axis=0)
        before, top = curve[:hit - 8].max() - curve[hit:].max(), int(curve.argmax()) - hit
        print('%-14s %6.1f  %.2f  %+6.1f dB  %+5d ms  %5d  %3d%%  %3d%%  %4d ms  %+5.1f' % (title, loud, peak, before, top, (hz * power).sum() / power.sum(),
              100 * power[hz < 250].sum() / power.sum(), 100 * power[hz > 3500].sum() / power.sum(), talk, measure([(99, small)])[0] - loud))
        assert peak < .95 and loud < LOUD + 3, '音が大きすぎる'
        if title in FLY:
            assert -30 < before < -1, '飛ぶ音が、命中より大きいか、聞こえない'
            assert -40 < top < 150, '命中の時に、いちばん強くならない'
    if len(sys.argv) > 1:
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(-(-len(rows) // 5), 5, figsize=(22, 10), constrained_layout=True)
        for ax, (title, (x, hit)) in zip(axes.flat, rows):
            f, t, s = signal.spectrogram(x[:HZ * 7 // 4].mean(axis=1), HZ, nperseg=1024, noverlap=768)
            ax.pcolormesh(t * 1000 - hit, f, 10 * np.log10(s + 1e-12), vmin=-110, vmax=-45, cmap='magma')
            ax.axvline(0, color='w', lw=.6)
            ax.set(yscale='log', ylim=(40, 16000), title=title)
            curve = loudness(x)[:1750]
            ax.twinx().plot(np.arange(len(curve)) - hit, np.maximum(curve, -70), color='c', lw=1)
        fig.savefig(sys.argv[1], dpi=60)
    print('合格')


if __name__ == '__main__':
    main()
