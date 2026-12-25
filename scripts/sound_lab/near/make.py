"""近接の斬撃と貫通を、耳に刺さらない高さで作り直す（計画55 §14.13）。

python scripts/sound_lab/near/make.py    static/audio/ へ書き出す

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。時刻は試写室のコマ（接触が114）。
"""
from pathlib import Path
import sys

import numpy as np
from scipy import signal

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import HZ, Bench, Layer, fall, load_sources, measure, publish  # noqa: E402
from edges import swell, sweep  # noqa: E402

STOP = 10  # 強力な攻撃が当たって止まるコマ数（pace.js の stopOf）
BLADE, EDGE, SHEEN, BODY = 581594, 707339, 683101, 727551  # 刃の滑り・鋭い擦れ・鞘走り・中低域の共鳴
WHOOSH, CAPE, STEEL = 855840, 447808, 788532


def finishing():
    """仕上げ。こもって聞こえる500Hz前後を6dB引き、3.2kHzから上をなだらかに丸める。"""
    root, turn = 10**(-6 / 40), 2 * np.pi * 500 / HZ
    wide, mid = np.sin(turn) / 1.4, -2 * np.cos(turn)
    bell = np.array([1 + wide * root, mid, 1 - wide * root, 1 + wide / root, mid, 1 - wide / root])
    return np.vstack([bell / bell[3], signal.butter(1, 3200, fs=HZ, output='sos')])


def slash(b, strong):
    """弧を描いて近づき、触れて溜まり、振り抜く。風と鞘走りが主役で、刃の音は薄い。"""
    x = Layer(206)
    x.add(b.cut(WHOOSH, 25413, 155, .85, 200, 2300), .31, 47, -.44, 52, 48)
    x.add(b.cut(SHEEN, 159, 119, .8, 260, 2990), .24, 88, -.19, 63, 33)
    rise = x.finish(b.rng)

    ms = round(STOP * 50 / 3) + 23 if strong else 159
    x = Layer(ms + 10)
    x.add(b.cut(BLADE, 379, ms, .1 if strong else .15, 260, 2185), .16, 0, -.09, 3, 33)
    x.add(b.cut(SHEEN, 172, ms, .5, 260, 2530), .34, 0, 0, 6, 40)
    x.add(b.cut(BODY, 312, ms, 1.05, 240, 1300), .2, 0, 0, 3, 67)
    x.add(b.cut(CAPE, 14115, ms, 1.17, 250, 1679), .16, 0, .02, 35, 42)
    cut = x.finish(b.rng, .026) * (.68 if strong else .8)

    x = Layer(390)
    x.add(fall(sweep(x, b.rng, 1725, 644, 1.7, 230), 1.2), .5, 0, .2, 8, 120)
    x.add(b.cut(SHEEN, 176, 210, .86, 260, 2185), .72, 0, .3, 6, 110)
    x.add(b.cut(BLADE, 418, 200, .24, 300, 1955), .26, 0, .1, 5, 110)
    x.add(b.cut(EDGE, 179, 60, .3, 450, 1725), .13, 0, .25, 3, 46)
    x.add(b.cut(CAPE, 14115, 217, 1.15, 260, 1725), .3, 7, .51, 40, 111)
    follow = x.finish(b.rng, .06)
    return swell([(104, rise), (114, cut), (114 + STOP if strong else 122, follow)])


def pierce(b, strong):
    """細い風が一点に集まり、短く突き抜ける。金属は薄く残す。"""
    x = Layer(112)
    ramp = sweep(x, b.rng, 420, 1700, 1.4, 101)
    x.add(ramp * (x.t[:len(ramp)] / .101)**4, .29 if strong else .44, 1, -.12, 9, 11)
    track = [(108, x.finish(b.rng))]
    if strong:
        hold = STOP * 50 / 3
        x, length = Layer(round(hold) + 4), round(hold * .764)
        x.add(b.cut(BODY, 312, 135, 1.1, 260, 1400), .18, 0, 0, 4, 99)
        x.add(b.cut(SHEEN, 172, 75, .6, 300, 2200), .13, 0, 0, 3, 60)
        inward = sweep(x, b.rng, 520, 1700, 1.35, length)
        x.add(inward * (x.t[:len(inward)] / (length / 1000))**3, .18, round(hold * .228), 0, 13, 14)
        track.append((114, x.finish(b.rng)))

    x = Layer(190)
    x.add(b.cut(EDGE, 195, 48, .3, 450, 1900), .24, 0, .18, 1, 33)
    x.add(b.cut(BODY, 310, 70, 1.05, 220, 1300), .36, 0, .1, 2, 46)
    x.add(b.cut(STEEL, 236, 90, .29, 320, 2000), .16, 0, .04, 1, 60)
    x.add(b.cut(SHEEN, 195, 77, 1.3, 330, 1700), .42, 1, .28, 6, 45)
    x.add(sweep(x, b.rng, 1400, 440, 1.5, 70), .62, 0, .2, 3, 50)
    x.add(sweep(x, b.rng, 1200, 360, 1.8, 84), .5, 10, .58, 7, 64)
    x.add(b.cut(WHOOSH, 18886, 100, 1, 190, 1300), .4, 0, .18, 9, 60)
    return track + [(114 + STOP if strong else 114, x.finish(b.rng, .02))]


def join(track):
    """［コマ, 波形］を1本にまとめる。"""
    first = track[0][0]
    out = np.zeros((max((frame - first) * 800 + len(pcm) for frame, pcm in track), 2))
    for frame, pcm in track:
        out[(frame - first) * 800:][:len(pcm)] += pcm
    return out


def decided(bank):
    """名前 → 波形。1打を通して、通常は −20、強力は −19 LUFS-M に揃える。"""
    finish, out = finishing(), {}
    for seed, render, parts, heavy in ((1701, slash, dict(rise=104, cut=114, sweep=122), 'cutStrong'),
                                       (1741, pierce, dict(rush=108, thrust=114), 'thrustStrong')):
        for strong in (False, True):
            track = [(frame, signal.sosfilt(finish, pcm, axis=0)) for frame, pcm in render(Bench(bank, seed + strong), strong)]
            loud, peak = measure(track)
            gain = min(10**((-20 + strong - loud) / 20), .82 / peak)
            # 強力な版は、命中から抜けるまでを1本にする。踏み込みは通常と同じ音。
            waves = {heavy: join(track[1:])} if strong else {name: join([cue for cue in track if cue[0] == at]) for name, at in parts.items()}
            out |= {name: pcm * gain for name, pcm in waves.items()}
    return out


def main():
    for name, pcm in decided(load_sources()).items():
        publish(name, pcm)
        print(name, '%d ms' % (len(pcm) / 48))


if __name__ == '__main__':
    main()
