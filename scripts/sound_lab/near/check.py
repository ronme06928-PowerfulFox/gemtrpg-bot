"""近接の斬撃と貫通を、鳴る時刻に並べて測る（計画55 §14.13）。聞き心地は測らない。

python scripts/sound_lab/near/check.py
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import signal

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import HZ, ROOT, measure  # noqa: E402

# 名前 → 鳴らすコマ。踏み込みは、強力でも通常と同じ音。
SCENES = {'斬撃': dict(rise=104, cut=114, sweep=122), '強力な斬撃': dict(rise=104, cutStrong=114),
          '貫通': dict(rush=108, thrust=114), '強力な貫通': dict(rush=108, thrustStrong=114)}
EXIT = {'斬撃': 122, '強力な斬撃': 124, '貫通': 114, '強力な貫通': 124}


def load(path):
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(path), '-ac', '2', '-ar', str(HZ), '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)


def passed(x, low, high):
    return signal.sosfilt(signal.butter(4, [low, high], 'bandpass', fs=HZ, output='sos'), x, axis=0)


def look(track, leave):
    """大きさ・山・耳に刺さる高さの強さ・こもり（250〜800Hzが1.2kHz以上より何dB強いか）・重心・いちばん強い高さ・低音・振り抜きの長さ・溜めの上がり方。"""
    x = np.zeros((HZ, 2))
    first = min(track)
    for frame, pcm in track.items():
        x[(frame - first) * 800:][:len(pcm)] += pcm
    loud, peak = measure([(99, x)])
    hz, power = signal.welch(x[:, 0] + x[:, 1], HZ, nperseg=4096)
    share = power / power.sum()
    ear = passed(x, 2000, 6000)**2
    harsh = 10 * np.log10(np.convolve(ear.sum(axis=1), np.ones(2400) / 2400, 'same').max())
    tail = np.cumsum((x[(leave - first) * 800:]**2).sum(axis=1))
    return dict(loud=loud, peak=peak, harsh=harsh, center=(hz * share).sum(), top=hz[share.argmax()], tone=share.max() * 100,
                dull=10 * np.log10(share[(hz >= 250) & (hz < 800)].sum() / share[hz >= 1200].sum()),
                low=share[hz < 200].sum() * 100, high=share[(hz >= 2000)].sum() * 100, ms=np.searchsorted(tail, tail[-1] * .9) / 48)


def main():
    bad = []
    print('             大きさ   山   2〜6kHz  こもり  重心   一番の高さ(割合)  低音  2kHz〜  抜ける長さ')
    for scene, cues in SCENES.items():
        row = look({frame: load(ROOT / f'static/audio/{name}.mp3') for name, frame in cues.items()}, EXIT[scene])
        print('%-6s %6.1f  %.2f  %6.1f  %+5.1f  %5d  %5d (%4.1f%%)  %4.1f%%  %3d%%  %3d ms' % (
            scene, *(row[key] for key in ('loud', 'peak', 'harsh', 'dull', 'center', 'top', 'tone', 'low', 'high', 'ms'))))
        tests = {'大きさが揃わない': -21 < row['loud'] < -18 and row['peak'] < .95, '耳に刺さる': row['harsh'] < -21, 'こもる': row['dull'] < 3.5,
                 '打撃のような低音がある': row['low'] < 12, '1つの高さだけが強く鳴る': row['tone'] < 9, '抜けが遅い': row['ms'] < 160}
        bad += [f'{scene} {text}' for text, good in tests.items() if not good]
    assert not bad, bad
    print('合格')


if __name__ == '__main__':
    main()
