"""支援・広域・登場・退場の音を、風と石で作る（計画55 §14.12）。

python scripts/sound_lab/rest/make.py    static/audio/ へ書き出す

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。
"""
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import Bench, Layer, fall, fit, load_sources, publish, weight  # noqa: E402
from edges import sweep  # noqa: E402

TARGET = dict(aid=-24, wide=-22, appear=-24, vanish=-25)  # 聞こえる大きさの上限（LUFS-M）
REACH, HIT = 400, 900  # 支援の光が届く時、広域が最初に当たる時


def rise(data, power=1.6):
    """だんだん大きくする。"""
    return data * np.linspace(0, 1, len(data))**power


def decided(bank):
    """名前 → 波形。"""
    b, out = Bench(bank, 1711), {}
    # 支援。息のような風がふくらみ、石が1つ据わる。
    x = Layer(950)
    x.add(rise(sweep(x, b.rng, 420, 900, 1.8, REACH + 60)), .36, 0, -.1, 120, 70)
    x.add(b.cut(351518, 2, 120, .8, 180, 2200), .42, REACH, 0, .8, 90)
    x.add(b.cut(431019, 40, 140, .7, 100, 1400), .2, REACH, 0, .8, 100)
    x.add(fall(b.noise(x, 260, 1100)[:480 * 48], 1.5), .1, REACH, .1, 30, 260)
    out['aid'] = x.finish(b.rng, .16)
    # 広域。大きな風が低く起こり、当たる所で抜ける。
    x = Layer(HIT + 380)
    x.add(rise(sweep(x, b.rng, 130, 620, 2, HIT + 40), 1.5), .62, 0, -.15, 180, 60)
    x.add(rise(sweep(x, b.rng, 300, 1150, 1.7, 420), 2), .26, HIT - 400, .3, 120, 40)
    x.add(b.cut(375255, 72, 420, 1.15, 38, 1500), .34, HIT, 0, .8, 340)
    x.add(weight(x.t, 58, .1), .18, HIT)
    out['wide'] = x.finish(b.rng, .16)
    # 登場。風が寄って、石に足が着く。
    x = Layer(620)
    x.add(rise(sweep(x, b.rng, 350, 1100, 1.8, 290)), .4, 0, -.2, 70, 30)
    x.add(b.cut(836521, 1250, 200, 1.1, 70, 1300), .42, 270, 0, .8, 150)
    x.add(b.cut(431019, 40, 110, .8, 160, 2400), .26, 270, .1, .6, 80)
    x.add(b.cut(345622, 3, 200, 1.1, 300, 2600), .1, 290, .2, 1, 150)
    out['appear'] = x.finish(b.rng, .12)
    # 退場。砂がこぼれて消える。
    x = Layer(850)
    x.add(b.cut(345622, 3, 260, .9, 180, 1800), .24, 0, -.1, 2, 200)
    x.add(fall(b.cut(576107, 669, 700, .72, 320, 2600), 1.4), .3, 40, .1, 60, 460)
    x.add(fall(sweep(x, b.rng, 700, 260, 1.8, 560), 1.3), .2, 60, 0, 60, 300)
    out['vanish'] = x.finish(b.rng, .16)
    return out


def main():
    for name, pcm in decided(load_sources()).items():
        target, (pcm,) = fit(TARGET[name], [pcm])
        publish(name, pcm)
        print('%-7s %.1f LUFS-M  %d ms' % (name, target, len(pcm) / 48))


if __name__ == '__main__':
    main()
