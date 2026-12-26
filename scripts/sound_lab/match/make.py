"""ダイスとマッチの音を「A 石と鋼」の方向で作る（計画55 §14.8）。

python scripts/sound_lab/match/make.py    static/audio/ へ書き出す

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。
"""
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import (  # noqa: E402
    BLADE, Bench, C6, C7, F5, F6, Layer, directions, fall, fit, load_blessing, load_sources, publish, shimmer, weight)

# 聞こえる大きさの上限（LUFS-M）。場面の中では、これに sounds.js の LEVEL が掛かる。
TARGET = dict(clash=-20, flash=-20, guard=-20, chip=-22.6, shatter=-20, evade=-21, soak=-20, round=-28)


def decided(bank):
    """決まった音。名前 → 種類ごとの波形。"""
    blessing = load_blessing()
    out = {'clash': [directions(bank)['A']['clash']]}
    b = Bench(bank, 1458, 300)
    # 衝突（武器）。刃の高さは、同じ音階の A と D。
    for stone, hz, late, side in ((.89, 1760, 62, -.12), (1.02, 2349, 86, .05)):
        x = Layer(320)
        x.add(b.cut(431019, 40, 70, stone, 300, 5000), .5, 0, 0, .3, 40)
        x.add(b.cut(788532, 214, 210, hz / BLADE, hz * .4, hz * 1.6), .5, 0, 0, .6, 170)
        x.add(b.cut(707339, 160, 60, .7, 900, 5200), .28, 0, 0, .5, 40)
        x.add(b.cut(581594, 470, 110, .62, 600, 4200), .1, late, side, 18, 70)
        x.add(weight(x.t, 124, .03), .34, 0)
        out['clash'].append(x.finish(b.rng, .05))
    # 防御。鋼の盾で受け、余韻をすぐ止める。
    b.skip(6070)
    x = Layer(320)
    x.add(b.cut(431019, 40, 90, .8, 180, 3800), .5, 0, 0, .3, 54)
    x.add(b.cut(727551, 309, 190, .92, 200, 2200), .5, 0, 0, .6, 150)
    x.add(b.cut(707339, 160, 60, .5, 600, 3400), .18, 0, 0, .5, 40)
    x.add(weight(x.t, 98, .05), .42, 0)
    out['guard'] = [x.finish(b.rng, .05)]
    # ダイスが欠ける。硬い宝石にひびが入る。
    b.skip(640)
    x = Layer(220)
    x.add(b.cut(628997, 3332, 46, 1.1, 500, 5200), .44, 0, 0, .3, 32)
    x.add(fall(b.cut(576107, 359, 110, 1.5, 900, 6000)), .34, 5, 0, .4, 60)
    b.bell(x, F6, .1, 2, 120)
    out['chip'] = [x.finish(b.rng, .04)]
    # ダイスが砕ける。宝石が砕けて、粒が転がる。
    b.skip(560)
    x = Layer(600)
    x.add(b.cut(628997, 15580, 170, .75, 450, 5000), .46, 0, .1, .3, 120)
    x.add(b.cut(431019, 40, 70, 1.05, 260, 4600), .4, 0, 0, .3, 44)
    x.add(fall(b.cut(576107, 820, 380, 1.4, 900, 6500)), .34, 6, -.2, .5, 120)
    x.add(b.cut(593486, 8090, 200, 1.5, 600, 6000), .16, 190, .3, .4, 80)
    x.add(b.cut(593486, 10350, 160, 1.6, 600, 6000), .08, 360, -.3, .4, 80)
    out['shatter'] = [x.finish(b.rng, .06)]
    # 回避。衣が翻る。
    x = Layer(330)
    x.add(b.cut(495390, 128, 230, .85, 160, 3000), .5, 10, -.1, 50, 100)
    x.add(b.cut(683101, 159, 215, .82, 220, 2400), .34, 40, .1, 40, 110)
    out['evade'] = [x.finish(b.rng)]
    # 全て吸収。石の壁に止められ、受け止めた重さだけを残す。
    x = Layer(260)
    x.add(b.cut(431019, 40, 130, .5, 70, 1300), .6, 0, 0, .8, 80)
    x.add(b.cut(366065, 8119, 100, .7, 120, 900), .4, 0, 0, 1, 70)
    x.add(weight(x.t, 78, .045), .4, 0)
    out['soak'] = [x.finish(b.rng, .03)]

    # 衝突（魔法）。硝子が当たり、加護の粒が弾けて左右へ散る。
    b, x = Bench(bank, 1459), Layer(680)
    x.add(b.cut(628997, 3332, 50, .75, 500, 4600), .55, 0, 0, .3, 34)
    x.add(b.cut(628997, 22897, 160, .62, 400, 3400), .4, 0, 0, .4, 120)
    x.add(weight(x.t, 104, .035), .26, 0)
    x.add(b.cut(836521, 1250, 160, .9, 60, 700), .22, 0, 0, .5, 110)
    shimmer(x, blessing, 285, 520, .68, 1200, 5200, .19, 2, -.3, 1, 380, 1.6)
    shimmer(x, blessing, 480, 480, .56, 1200, 5200, .11, 46, .4, 6, 380, 1.2)
    for i, (hz, level) in enumerate(((F5, .11), (C6, .1), (F6, .09), (C7, .06))):
        b.bell(x, hz, level, 3 + i * 9, 520 - i * 70, (-1)**i * .3)
    out['flash'] = [x.finish(b.rng, .1)]
    # ROUND N。厚めの紙を、右から左へめくる（§14.16）。紙の張りを残すため、強弱も高い所もならさない。
    b, x = Bench(bank, 1801), Layer(1000)
    leaf = b.cut(449607, 12900, 860, 1, 200, 11000)
    leaf = np.tanh(leaf / np.max(np.abs(leaf)))
    side = np.clip(np.linspace(-.3, 1.3, len(leaf)), 0, 1)
    for part, pan in ((leaf * (1 - side), .3), (leaf * side, -.3)):
        x.add(part, .5 * np.max(np.abs(part)) / np.max(np.abs(leaf)), 0, pan, 15, 200)
    out['round'] = [x.finish(b.rng, .03)]
    return out


def main():
    for name, waves in decided(load_sources()).items():
        target, waves = fit(TARGET[name], waves)
        for n, pcm in enumerate(waves, 1):
            publish(name if n == 1 else f'{name}-{n}', pcm)
        print('%-8s %.1f LUFS-M' % (name, target))


if __name__ == '__main__':
    main()
