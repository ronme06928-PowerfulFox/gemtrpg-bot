"""節目の音を作る（E01 §8.8）。

python scripts/sound_lab/moment/make.py    static/audio/ へ書き出す

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。
"""
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import (  # noqa: E402
    BODY, Bench, C5, C6, F4, F5, HZ, Layer, band, fall, fit, load_blessing, load_sources, publish, shimmer, weight)

TARGET = {'enter': -21, 'round': -28, 'speed': -33, 'speed-2': -28, 'resolve': -21, 'ready': -25, 'victory': -20, 'defeat': -22}  # 聞こえる大きさの上限（LUFS-M）
F3, A4 = 174.6, 440
TITLE = 430  # 戦闘突入と ROUND N の題字が見え切る時


def drum(b, x, level, at, rate=1.25, high=1600, length=1100):
    """大太鼓。皮の当たりを薄く重ね、小さいスピーカーでも打ったと分かるようにする。"""
    x.add(b.cut(375255, 72, length, rate, 38, high), level, at, 0, .8, length * .8)
    x.add(b.cut(375255, 72, 360, rate * 1.2, 220, high * 1.4), level * .4, at, 0, .6, 280)


def wind(x, b, level, at, length):
    """計算を待つ間に残る、低い風。すぐに立ち上がり、長く引いて消える。"""
    t = np.arange(length * 48) / HZ
    for side in (-1, 1):
        air = band(b.rng.normal(size=len(t)), 70, 420) * (1 + .25 * np.sin(2 * np.pi * (.7 + .2 * side) * t + side))
        x.add(fall(air, 1.1), level, at, .5 * side, 260, length * .4)


def decided(bank, blessing):
    """名前 → 波形。"""
    b, out = Bench(bank, 1511, 3450), {}
    # 全員の宣言が揃う。鐘が小さく2つ上がる。
    x = Layer(620)
    b.bell(x, F5, .3, 0, 480, -.12, 3)
    b.bell(x, C6, .26, 95, 500, .14, 3)
    shimmer(x, blessing, 285, 260, .72, 1500, 5000, .05, 100, .2, 10, 200, 1.4)
    out['ready'] = x.finish(b.rng, .12)
    # 勝利。鐘が昇り、宝石の粒が立ちのぼる。
    x = Layer(2500)
    for i, (hz, level) in enumerate(((F4, .3), (A4, .22), (C5, .24), (F5, .26), (C6, .12))):
        b.bell(x, hz, level, 20 + i * 130, 1800 - i * 120, (-1)**i * .22, 5)
    b.bell(x, F3, .16, 20, 1700, 0, 10)
    for start, delay, pan, level in ((285, 180, -.4, .08), (480, 620, .4, .07), (285, 1050, -.2, .045)):
        shimmer(x, blessing, start, 620, .66, 1500, 5600, level, delay, pan, 60, 520, 1.1)
    out['victory'] = x.finish(b.rng, .34)

    b = Bench(bank, 1521)
    # 戦闘突入。遠い太鼓が2つ、題字で深く1打。
    x = Layer(1900)
    drum(b, x, .16, 40, 1.4, 900, 420)
    drum(b, x, .24, 235, 1.4, 1100, 420)
    drum(b, x, .62, TITLE, 1.15, 2400, 1300)
    x.add(b.cut(431019, 40, 160, .5, 90, 1500), .26, TITLE, 0, .6, 110)
    x.add(b.cut(727551, 280, 1200, F3 / BODY, 90, 1100), .14, TITLE + 6, .1, 10, 950)
    x.add(weight(x.t, 58, .14), .26, TITLE)
    out['enter'] = x.finish(b.rng, .26)
    b.skip(2620)
    # 敗北。遠い太鼓が1打、砂がこぼれて消える。
    x = Layer(2000)
    drum(b, x, .42, 60, 1.05, 1300, 1400)
    x.add(b.cut(345622, 3, 420, .8, 180, 1500), .24, 60, 0, .8, 330)
    x.add(weight(x.t, 56, .16), .16, 60, 0, 4)
    x.add(b.cut(727551, 280, 1300, F3 / BODY, 110, 900), .2, 90, 0, 60, 1050)
    x.add(fall(b.cut(576107, 669, 1100, .72, 320, 2600), 1.6), .2, 420, -.2, 160, 700)
    out['defeat'] = x.finish(b.rng, .3)

    b = Bench(bank, 1903)
    # ROUND N。風が両側から寄り、題字で衣と一緒に抜ける。
    x = Layer(1100)
    for side, low, high in ((-.35, 150, 900), (.35, 320, 1500)):
        air = band(b.rng.normal(size=TITLE * 48), low, high) * np.linspace(0, 1, TITLE * 48)**2
        x.add(air, .3, 0, side, 60, 40)
    x.add(b.cut(495390, 128, 330, .7, 140, 2200), .42, TITLE - 140, -.1, 110, 160)
    x.add(b.cut(683101, 159, 260, .62, 160, 1500), .26, TITLE, .3, 50, 160)
    b.bell(x, F5, .1, TITLE, 520, 0, 14)
    out['round'] = x.finish(b.rng, .12)

    b = Bench(bank, 1902, 1000)
    # 速度の円。石の駒を置く。最後の1つは強く置く。
    x = Layer(120)
    x.add(b.cut(351518, 1, 60, 1.05, 200, 2800), .42, 0, 0, .4, 44)
    x.add(b.cut(364711, 1, 50, 1.1, 500, 4200), .2, 0, 0, .3, 26)
    out['speed'] = x.finish(b.rng, .02)
    x = Layer(260)
    x.add(b.cut(351518, 1, 60, .8, 140, 2400), .5, 0, 0, .4, 46)
    x.add(b.cut(364711, 1, 70, .78, 260, 4400), .4, 0, 0, .3, 40)
    x.add(weight(x.t, 104, .03), .22, 0)
    out['speed-2'] = x.finish(b.rng, .05)
    # 解決の始まり。大太鼓を1打し、低い風が引いていく。
    x = Layer(2900)
    drum(b, x, .66, 0, 1.15, 2400, 1500)
    x.add(b.cut(345622, 3, 260, 1.3, 260, 2600), .3, 0, 0, .4, 190)
    x.add(b.cut(431019, 40, 160, .5, 90, 1500), .28, 0, 0, .6, 110)
    x.add(weight(x.t, 56, .16), .26, 0)
    wind(x, b, .14, 120, 2750)
    out['resolve'] = x.finish(b.rng, .28)
    return out


def main():
    for name, pcm in decided(load_sources(), load_blessing()).items():
        target, (pcm,) = fit(TARGET[name], [pcm])
        publish(name, pcm)
        print('%-8s %.1f LUFS-M  %d ms' % (name, target, len(pcm) / 48))


if __name__ == '__main__':
    main()
