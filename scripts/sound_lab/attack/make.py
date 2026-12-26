"""攻撃の音を「A 石と鋼」の方向で作る（計画55 §14.9）。

python scripts/sound_lab/attack/make.py    決まった音を static/audio/ へ書き出す

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。
"""
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import (  # noqa: E402
    BODY, Bench, C6, C7, F4, F6, HZ, Layer, fit, load_blessing, load_sources, fall, measure, publish, shimmer, soften, weight)
from edges import sweep  # noqa: E402
from magic import compose, refine  # noqa: E402
from mix import design  # noqa: E402

LOUD = -20  # 1つの攻撃を通した、聞こえる大きさの上限（LUFS-M）
SINGLE = dict(charge=-24, heavy=-21, fall=-20, run=-24, circle=-37.3, slashFly=-28.21, slashBolt=-21)
FRAME = 1000 / 60
STOP = 10  # 強力な攻撃が当たって止まるコマ数（pace.js の stopOf）
# 飛ぶ音は発射の9コマ前から鳴る。そこから命中までのコマ数。
FLY = {'blade': 27, 'hammer': 39, 'needle': 27, 'slash': 27, 'strike': 39, 'pierce': 27}


def at(frames):
    """コマ数をミリ秒にする。"""
    return round(frames * FRAME)


def join(cues):
    """［頭からのコマ数, 波形］を1本にまとめる。"""
    out = np.zeros((max(round(frame * 800) + len(pcm) for frame, pcm in cues), 2))
    for frame, pcm in cues:
        start = round(frame * 800)
        out[start:start + len(pcm)] += pcm
    return out


def level(track):
    """［命中の時刻に合わせたコマ数, 波形］の組を、同じ大きさにする倍率。"""
    first = track[0][0]
    loud, peak = measure([(99 + frame - first, pcm) for frame, pcm in track])
    return min(10**((LOUD - loud) / 20), .8 / peak)


def drift(b, x, low, high):
    """上がって落ちるまでの間を、薄い風でつなぐ。発射から命中の手前まで。"""
    x.add(b.noise(x, low, high)[:490 * 48], .07, 150, 0, 120, 60)


def strong(bank):
    """近接の強力な打撃。本人が採用した打撃B の、止まる長さだけを盤面に合わせる。通常より1だけ大きく感じる所に揃える。"""
    near, touch, hit, wave = design(bank, 'B', True)
    track = [near, touch, (114 + STOP, hit[1]), (114 + STOP + 4, wave[1])]
    loud, peak = measure(track)
    gain = min(10**((LOUD + 1 - loud) / 20), .82 / peak)
    return {'blowStrong': join([(frame - 114, pcm * gain) for frame, pcm in track[1:]])}


def circle(bank):
    """魔法陣。§13 の3回目の版のまま。"""
    return dict(refine(bank, 'blade', compose(bank, 'blade', True)))[75]


def spells(bank, blessing):
    """遠隔の魔法。魔法の衝突と同じ、硝子と加護の粒で作る。名前 → 飛ぶ音, 命中。"""
    b, out = Bench(bank, 1471, 520), {}
    # 刃。薄い硝子が鳴りながら飛ぶ。
    x = Layer(at(FLY['blade']) + 20)
    b.bell(x, C6, .1, 0, 300, -.35, 60)
    air = sweep(x, b.rng, 700, 1900, 1.7, 320)
    x.add(air * np.linspace(.2, 1, len(air))**1.6, .3, 130, .05, 60, 26)
    x.add(b.cut(855840, 25413, 215, .9, 260, 2800), .22, 170, -.15, 60, 60)
    shimmer(x, blessing, 200, 260, .7, 1400, 5000, .12, 200, .2, 90, 40)
    fly = x.finish(b.rng, .04)
    x = Layer(620)
    x.add(b.cut(628997, 3332, 50, .8, 500, 4200), .52, 0, .1, .3, 34)
    x.add(b.cut(683101, 176, 215, 1.02, 240, 2600), .5, 8, .3, 26, 110)
    x.add(b.cut(727551, 312, 80, 1.1, 280, 1500), .24, 0, .1, 1, 60)
    shimmer(x, blessing, 285, 420, .66, 1100, 4000, .2, 24, -.35, 12, 320, 1.8)
    shimmer(x, blessing, 480, 400, .56, 1100, 3800, .11, 70, .5, 30, 320, 1.6)
    for i, (hz, gain) in enumerate(((C6, .1), (F6, .08), (C7, .045))):
        b.bell(x, hz, gain, 10 + i * 26, 420 - i * 70, (-1)**i * .35, 6)
    out['blade'] = (fly, x.finish(b.rng, .1))

    # 槌。低く唸って上がり、一瞬静まってから落ちる。
    x = Layer(at(FLY['hammer']) + 16)
    b.bell(x, F4, .16, 0, 380, -.3, 60)
    x.add(b.cut(447808, 14115, 260, .8, 110, 1100), .3, 130, -.2, 60, 150)
    air = sweep(x, b.rng, 300, 950, 1.9, 236)
    x.add(air * np.linspace(0, 1, len(air))**2, .5, 418, .15, 20, 14)
    drift(b, x, 180, 900)
    x.add(b.cut(855840, 18886, 190, .8, 120, 1300), .3, 455, .15, 120, 18)
    fly = x.finish(b.rng, .04)
    x = Layer(700)
    x.add(b.cut(431019, 40, 150, .6, 80, 2200), .56, 0, .05, .4, 90)
    x.add(b.cut(628997, 15580, 190, .6, 350, 3800), .5, 0, .1, .3, 130)
    x.add(b.cut(836521, 1250, 260, .85, 50, 700), .42, 1, 0, .6, 170)
    x.add(weight(x.t, 76, .08), .42, 1)
    x.add(b.cut(593486, 8090, 210, 1.3, 500, 4600), .17, 150, .35, .4, 90)
    x.add(b.cut(593486, 10350, 170, 1.45, 500, 4600), .09, 330, -.35, .4, 90)
    shimmer(x, blessing, 285, 480, .6, 1100, 4400, .15, 133, -.2, 20, 340, 1.3)
    out['hammer'] = (fly, x.finish(b.rng, .1))

    # 針。澄んだ細い響きが寄ってきて、粒を引いて抜ける。
    x = Layer(at(FLY['needle']) + 24)
    b.bell(x, F6, .07, 0, 260, -.4, 70)
    thin = b.cut(614832, 60, 300, .5, 700, 2600)[::-1]
    x.add(thin, .11, 150, .05, 220, 12)
    air = sweep(x, b.rng, 1100, 2300, 1.3, 310)
    x.add(air * np.linspace(.15, 1, len(air))**2, .34, 150, .1, 40, 16)
    x.add(b.cut(683101, 168, 130, 1.4, 480, 3600)[::-1], .3, 326, .1, 80, 14)
    fly = x.finish(b.rng, .03)
    x = Layer(380)
    x.add(b.cut(628997, 3332, 40, 1.15, 900, 5200), .32, 0, .15, .3, 28)
    x.add(b.cut(683101, 188, 130, 1.5, 480, 4000), .56, 0, .35, 8, 90)
    x.add(b.cut(727551, 310, 60, 1.2, 295, 1500), .3, 0, .15, 1, 44)
    shimmer(x, blessing, 285, 280, .8, 1500, 5000, .17, 20, .6, 10, 190, 1.6)
    b.bell(x, F6, .09, 2, 260, .4, 3)
    out['needle'] = (fly, x.finish(b.rng, .05))
    return out


def tear(bank):
    """遠隔の斬撃の命中。近接（../near/）と同じく、風と鞘走りを主役にする。"""
    b, x = Bench(bank, 1761), Layer(400)
    x.add(b.cut(431019, 40, 60, 1, 260, 2600), .3, 0, 0, .3, 34)
    x.add(weight(x.t, 118, .03), .22, 0)
    x.add(fall(sweep(x, b.rng, 1725, 644, 1.7, 220), 1.2), .52, 22, .2, 10, 120)
    x.add(b.cut(683101, 176, 200, .86, 260, 2185), .5, 26, .35, 12, 110)
    x.add(b.cut(447808, 14115, 217, 1.15, 260, 1725), .3, 30, .45, 40, 111)
    x.add(b.cut(581594, 418, 190, .24, 300, 1955), .3, 24, .2, 8, 110)
    x.add(b.cut(707339, 179, 60, .3, 450, 1725), .13, 24, .25, 3, 46)
    return soften(x.finish(b.rng, .05))


def lance(bank):
    """遠隔の貫通。近接（../near/）と同じく風を主役にし、直前に鋭く迫って刺さる。飛ぶ音, 命中。"""
    b = Bench(bank, 1801)
    x = Layer(at(FLY['pierce']) + 14)
    air = sweep(x, b.rng, 420, 1700, 1.4, 270)
    x.add(air * np.linspace(0, 1, len(air))**3, .5, 184, .05, 30, 10)
    x.add(b.cut(683101, 168, 120, .95, 260, 2185)[::-1], .34, 336, .1, 80, 12)
    fly = x.finish(b.rng)
    x = Layer(300)
    x.add(b.cut(707339, 195, 48, .3, 450, 1900), .26, 0, .1, .4, 33)
    x.add(b.cut(727551, 310, 80, 1.05, 220, 1300), .38, 0, .05, 1, 56)
    x.add(b.cut(788532, 236, 130, .29, 320, 2000), .16, 0, .04, .5, 100)
    x.add(b.cut(495390, 160, 90, .7, 120, 1100), .3, 6, .05, 2, 60)
    x.add(b.cut(683101, 195, 90, 1.3, 330, 1900), .42, 2, .35, 6, 60)
    x.add(sweep(x, b.rng, 1400, 440, 1.5, 80), .6, 0, .2, 3, 56)
    x.add(sweep(x, b.rng, 1200, 360, 1.8, 100), .48, 10, .55, 7, 76)
    x.add(weight(x.t, 132, .024), .22, 0)
    return soften(fly), soften(x.finish(b.rng, .03))


def shots(bank):
    """遠隔の物理。飛んでくる鉄の動きを、そのまま聞かせる。名前 → 飛ぶ音, 命中。"""
    b, out = Bench(bank, 1491), {}
    # 斬撃。回る刃の唸りが、近づくほど速く、大きくなる。
    x = Layer(at(FLY['slash']) + 16)
    air = b.noise(x, 260, 2100)[:300 * 48]
    t = np.arange(len(air)) / HZ
    spin = .22 + .78 * (.5 - .5 * np.cos(2 * np.pi * (13 * t + 16 * t**2)))**1.5
    x.add(air * spin * np.linspace(.35, 1, len(air)), .42, 150, .05, 20, 12)
    sheen = b.cut(581594, 640, 300, .42, 500, 2800)
    x.add(sheen[:len(spin)] * spin[:len(sheen)], .16, 150, .1, 40, 12)
    x.add(b.cut(495390, 128, 150, 1, 160, 2400), .18, 10, -.25, 60, 60)
    fly = x.finish(b.rng, .02)
    b.skip(400)
    out['slash'] = (fly, tear(bank))
    # 打撃。鉄の塊が落ちて、低く響く。
    x = Layer(at(FLY['strike']) + 16)
    x.add(b.cut(447808, 14115, 300, .7, 90, 1000), .36, 120, -.15, 80, 170)
    air = sweep(x, b.rng, 260, 820, 1.9, 250)
    x.add(air * np.linspace(.1, 1, len(air))**1.8, .56, 408, .1, 30, 12)
    drift(b, x, 140, 800)
    x.add(b.cut(855840, 18886, 230, .66, 100, 1100), .32, 420, .1, 140, 16)
    fly = x.finish(b.rng, .02)
    x = Layer(560)
    x.add(b.cut(431019, 40, 160, .55, 70, 1900), .6, 0, 0, .4, 100)
    x.add(b.cut(345622, 3, 320, 1.1, 50, 900), .44, 0, 0, .5, 230)
    x.add(b.cut(727551, 309, 420, F4 / BODY, 130, 1400), .4, 0, .05, 1, 320)
    x.add(b.cut(707339, 160, 50, .5, 700, 3400), .22, 0, 0, .4, 36)
    x.add(weight(x.t, 70, .07), .44, 0)
    x.add(b.cut(576107, 669, 220, .8, 260, 2600), .1, 150, .25, 8, 150)
    out['strike'] = (fly, x.finish(b.rng, .06))
    out['pierce'] = lance(bank)
    return out


def moves(bank):
    """最後の打の溜めと重さ・倒れる・走り寄り。"""
    b, out = Bench(bank, 1501), {}
    # 溜め。命中の直前で切れ、27コマに収める。
    x = Layer(at(27))
    sweep(x, b.rng, 260, 1300, 1.7, 430)
    x = Layer(at(27))
    x.add(b.cut(375255, 72, 430, 1.2, 45, 1200)[::-1], .5, 0, 0, 160, 10)
    x.add(b.cut(345622, 3, 300, .9, 60, 1500)[::-1], .3, 140, 0, 160, 10)
    air = b.noise(x, 200, 1500)[:430 * 48]
    x.add(air * np.linspace(0, 1, len(air))**3, .3, 8, 0, 60, 10)
    out['charge'] = x.finish(b.rng)
    # 重さ。命中の輪郭は攻撃の音に任せ、低い所だけを足す。
    b.skip(560)
    x = Layer(480)
    x.add(b.cut(431019, 40, 200, .36, 50, 700), .62, 0, 0, 3, 130)
    x.add(b.cut(836521, 1250, 300, .7, 45, 520), .5, 6, 0, 6, 200)
    x.add(b.cut(576107, 669, 300, .45, 90, 800), .16, 60, 0, 30, 200)
    x.add(weight(x.t, 54, .09), .3, 0, 0, 5, 160)
    out['heavy'] = x.finish(b.rng, .04)
    # 倒れる。床に着いてから、13コマ後に小さく弾む。
    bounce = at(13)
    x = Layer(640)
    x.add(b.cut(457531, 3051, 330, .86, 60, 2200), .6, 0, 0, 2, 170)
    x.add(b.cut(836521, 1251, 230, .9, 60, 1700), .46, 0, 0, 1, 120)
    x.add(b.cut(495390, 128, 200, .8, 140, 2200), .2, 20, 0, 20, 120)
    x.add(b.cut(836521, 1251, 160, 1.15, 90, 1500), .15, bounce, .1, 2, 100)
    x.add(b.cut(495390, 200, 160, .95, 160, 2200), .1, bounce + 10, .1, 20, 90)
    out['fall'] = x.finish(b.rng, .05)
    # 走り寄り。次の構えと重ならないよう、前の方に集める。
    x = Layer(430)
    x.add(b.cut(447808, 14115, 300, .84, 120, 1500), .42, 0, -.1, 70, 170)
    x.add(b.cut(495390, 128, 210, .9, 150, 2000), .26, 130, .1, 60, 100)
    out['run'] = x.finish(b.rng)
    return out


def decided(bank):
    """名前 → 大きさを揃えた波形。"""
    out = strong(bank)
    pairs = spells(bank, load_blessing()) | shots(bank)
    # 遠隔の斬撃は、命中だけを後から作り直した（§14.14）。飛ぶ音の大きさが動かないよう、別々に揃える。
    single = dict(zip(('slashFly', 'slashBolt'), pairs.pop('slash')))
    for name, (fly, bolt) in pairs.items():
        gain = level([(-FLY[name], fly), (0, bolt)])
        out |= {name + 'Fly': fly * gain, name + 'Bolt': bolt * gain}
    for name, pcm in (moves(bank) | single | {'circle': circle(bank)}).items():
        out[name] = fit(SINGLE[name], [pcm])[1][0]
    return out


def main():
    for name, pcm in decided(load_sources()).items():
        publish(name, pcm)
        print(name, '%d ms' % (len(pcm) / 48))


if __name__ == '__main__':
    main()
