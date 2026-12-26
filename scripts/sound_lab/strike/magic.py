"""魔法陣と三つの無属性魔法。時間はミリ秒、発音位置は60fps。"""
import numpy as np
from scipy import signal

from edges import sweep
from mix import Layer, band, texture, weight


def crystal(layer, hz, gain, delay, pan, decay, attack=4):
    # 同じ結晶の響きを詠唱・形成・霧散で異なる高さと長さにする。
    t = layer.t
    for i, (ratio, amount) in enumerate(((1, 1), (1.501, .48), (2.015, .24), (2.73, .12))):
        phase = 2 * np.pi * hz * ratio * t
        tone = np.sin(phase) + .46 * np.sin(phase * 1.004 + .23)
        tone *= np.exp(-t * (1 + i * .61) * 1000 / decay)
        layer.add(tone, gain * amount, delay + i, pan, attack, 37)


def circle(bank, rng):
    gate = Layer(460)
    gate.add(texture(bank, 614832, 0, 365, .56, 480, 3600), .087, 0, -.32, 11, 123)
    crystal(gate, 587, .078, 4, -.38, 98)
    crystal(gate, 880, .051, 68, -.18, 94)
    breath = band(rng.normal(size=len(gate.t)), 330, 1820)
    gate.add(breath, .083, 0, -.41, 168, 256)
    return gate.finish(rng, .085)


def gather(bank, ring):
    """魔法陣の本番の音。鈴の打ち始めを避け、響きが内側へ集まってから広がる形にする。"""
    gate = Layer(460)
    gate.add(texture(bank, 614832, 33, 260, .42, 440, 2500)[::-1],
             .074, 0, -.41, 178, 98)
    gate.add(texture(bank, 447808, 14115, 330, 1.31, 245, 1550),
             .083, 0, -.27, 139, 182)
    swell = np.interp(gate.t, [0, .06, .18, .31, .46], [.08, .24, .95, .64, 0])
    return ring * swell[:, None] + gate.x


def blade(bank, rng, revised):
    # 飛翔中は薄い弧が画面左から右へ流れる。
    flight = Layer(288)
    flight.add(texture(bank, 855840, 25413, 215, .91, 260, 3400), .3, 0, -.24, 21, 97)
    flight.add(sweep(flight, rng, 810, 2090, 1.62, 230), .22, 23, .14, 135, 46)
    crystal(flight, 880, .066, 2, -.16, 87)
    catch = Layer(109)
    catch.add(texture(bank, 727551, 312, 93, 1.22, 340, 1800), .42, 0, .17, 1, 72)
    catch.add(texture(bank, 707339, 178, 74, .56, 1150, 4950), .55, 0, .22, 1, 46)
    edge = Layer(510)
    edge.add(texture(bank, 581594, 418, 242, .5, 540, 4400), .73, 0, .25, 22, 113)
    edge.add(texture(bank, 683101, 176, 215, 1.08, 260, 3900), .59, 0, .38, 46, 79)
    edge.add(texture(bank, 614832, 0, 360, .71, 620, 4800), .15, 15, .4, 44, 172)
    crystal(edge, 880, .16, 11, .18, 138, 24)
    crystal(edge, 1320, .085, 86, .55, 116, 31)
    released = edge.finish(rng, .107)
    if revised:
        # 斜めの光が広がるところで高い擦れが鳴り続けないようにする。
        low = signal.butter(2, 2600, fs=48000, output='sos')
        released = .42 * released + .58 * signal.sosfiltfilt(low, released, axis=0)
        released *= np.interp(edge.t, [0, .058, .11, .19, .32],
                              [.78, 1.07, .99, .87, .92])[:, None]
    return [(99, flight.finish(rng)), (114, catch.finish(rng)), (116, released)]


def hammer(bank, rng, revised):
    lift = Layer(325)
    lift.add(texture(bank, 447808, 14115, 281, .91, 125, 1320), .39, 0, -.22, 44, 162)
    crystal(lift, 294, .132, 0, -.13, 133, 19)
    fall = Layer(276)
    rush = sweep(fall, rng, 390, 1290, 1.85, 247)
    fall.add(rush * (fall.t[:len(rush)] / .247)**2.4, .55, 0, .2, 22, 25)
    fall.add(texture(bank, 855840, 18886, 182, .87, 135, 1530), .37, 53, .19, 128, 22)
    blow = Layer(422)
    blow.add(texture(bank, 596477, 2343, 103, .84, 380, 5900), .87, 0, .09)
    blow.add(texture(bank, 727551, 309, 164, 1.09, 265, 2190), .51, 1, .04, 2, 108)
    blow.add(texture(bank, 816825, 1140, 142, .97, 62, 1120), .66, 3)
    blow.add(weight(blow.t, 84, .085), .5 if revised else .82, 2)
    if revised:
        # 打面に短い硬い成分を重ね、低音が出ない環境にも接触を残す。
        blow.add(texture(bank, 576107, 220, 67, 1.16, 790, 5200), .66, 0, .18, 1, 43)
        blow.add(texture(bank, 707339, 197, 48, .44, 1250, 4200), .49, 1, .14, 1, 38)
    crystal(blow, 440, .2, 7, .22, 101)
    shards = Layer(368)
    shards.add(texture(bank, 576107, 220, 244, .77, 430, 4510), .34, 2, .32, 14, 129)
    for i, freq in enumerate([1174, 880, 660, 440]):
        crystal(shards, freq, .086 / (1 + .35*i), 9 + i*39, (-1)**i * .48, 64)
    down = fall.finish(rng)
    if revised:
        down *= np.interp(fall.t, [0, .1, .21, .25], [.22, .54, .99, 1.08])[:, None]
    return [(99, lift.finish(rng, .04) * (.73 if revised else 1)), (115, down),
            (129, blow.finish(rng, .064)), (137, shards.finish(rng, .085))]


def needle(bank, rng, revised):
    thread = Layer(268)
    air = sweep(thread, rng, 680, 2530, 1.26, 251)
    if revised:
        thread.add(air, .18, 0, -.21, 21, 128)
        thread.add(air * (thread.t[:len(air)] / .251)**3, .36, 0, .19, 14, 12)
    else:
        thread.add(air, .31, 0, -.18, 16, 166)
    thread.add(texture(bank, 683101, 176, 160, 1.61, 530, 3860), .22, 93, .14, 92, 32)
    crystal(thread, 1320, .084, 0, -.31, 66)
    tip = Layer(311)
    tip.add(texture(bank, 788532, 236, 58, .47, 560, 4250), .61, 0, .09, 1, 32)
    tip.add(texture(bank, 727551, 310, 63, 1.25, 295, 1480), .65, 0, .12, 2, 36)
    tip.add(sweep(tip, rng, 3430, 790, 1.34, 61), .71, 0, .26, 2, 41)
    tip.add(texture(bank, 855840, 18886, 80, 1.14, 225, 1550), .41, 0, .23, 9, 54)
    crystal(tip, 1760, .16 if revised else .22, 3, .34, 62)
    crystal(tip, 1320, .116, 31, .6, 73)
    return [(99, thread.finish(rng)), (114, tip.finish(rng, .044))]
