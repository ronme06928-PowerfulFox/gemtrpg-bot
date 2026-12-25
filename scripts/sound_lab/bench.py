"""決まった音と試聴待ちの音を組み立てる道具。段階2（match）・段階3（attack）・段階4（moment）で使う。長さはミリ秒。"""
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy import signal

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE / 'direction'), str(HERE / 'strike')]
from build import measure  # noqa: E402, F401
from mix import HZ, Layer, band, load_sources, texture, weight  # noqa: E402, F401
from render import (  # noqa: E402, F401
    BELL, BLADE, BODY, C5, C6, C7, F4, F5, F6, ROOT, STRIKE, draw as directions, fit, load_blessing, save)


class Bench:
    """録音と、よく使う組み立て。響きは乱数で作るので、始まりが同じなら同じ音になる。"""

    def __init__(self, bank, seed, skip=0):
        self.bank, self.rng = bank, np.random.default_rng(seed)
        self.skip(skip)

    def skip(self, ms):
        """選ばれなかった音の響きの分を飛ばす。残った音を、試聴した時と同じ響きに保つ。"""
        self.rng.normal(size=ms * 96)

    def cut(self, *args):
        return texture(self.bank, *args)

    def noise(self, x, low, high):
        return band(self.rng.normal(size=len(x.t)), low, high)

    def bell(self, x, hz, level, delay, length, pan=0, fade_in=.5):
        x.add(self.cut(614832, 0, length, hz / BELL, hz * .7, hz * 2.2), level, delay, pan, fade_in, length * .8)


def fall(data, power=1.5):
    """だんだん小さくする。"""
    return data * np.linspace(1, 0, len(data))**power


def shimmer(x, blessing, start, length, rate, low, high, level, delay, pan, fade_in, fade_out, power=0):
    """本番の宝石の加護の粒を、低くして使う。power を上げると、早く消える。"""
    x.add(fall(texture(blessing, 0, start, length, rate, low, high), power), level, delay, pan, fade_in, fade_out)


def soften(pcm):
    """金属の音の仕上げ。こもって聞こえる500Hz前後を6dB引き、3.2kHzから上をなだらかに丸める。"""
    root, turn = 10**(-6 / 40), 2 * np.pi * 500 / HZ
    wide, mid = np.sin(turn) / 1.4, -2 * np.cos(turn)
    bell = np.array([1 + wide * root, mid, 1 - wide * root, 1 + wide / root, mid, 1 - wide / root])
    return signal.sosfilt(np.vstack([bell / bell[3], signal.butter(1, 3200, fs=HZ, output='sos')]), pcm, axis=0)


def publish(name, pcm):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(HZ), '-ac', '2', '-i', '-',
                    '-c:a', 'libmp3lame', '-b:a', '160k', str(ROOT / 'static/audio' / (name + '.mp3'))],
                   input=np.rint(pcm * 32767).astype('<i2').tobytes(), check=True)
