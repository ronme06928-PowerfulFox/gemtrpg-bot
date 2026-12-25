"""弧に沿う斬撃と、一点を抜ける貫通。時間の単位はミリ秒。"""
import numpy as np
from scipy.ndimage import gaussian_filter1d

from mix import Layer, band, texture


def sweep(layer, rng, start_hz, end_hz, width, ms):
    # 帯域を絞った風を読む速度を変えて、軌跡の加速と通過を表す。
    t = layer.t[:48 * ms]
    speed = np.geomspace(start_hz / 1000, end_hz / 1000, len(t))
    pos = np.cumsum(speed)
    noise = rng.normal(size=int(pos[-1]) + 3)
    grain = band(noise, 1000 / width, 1000 * width)
    return np.interp(pos, np.arange(len(grain)), grain)


def glint(bank, kind, key, strong):
    """同じ金属の録音から、余韻だけを独立して加減できるようにする。"""
    piercing = kind == 'pierce'
    tail = Layer(215 if piercing else 315)
    if piercing:
        rate = {'A': .43, 'B': .52, 'C': .56}[key]
        ring = texture(bank, 788532, 278, 194, rate, 580, 3900)
    else:
        rate = {'A': .39, 'B': .48, 'C': .54}[key]
        ring = texture(bank, 581594, 628, 272, rate, 680, 3650)
    decay = (.048 if piercing else .081) * (1.22 if key == 'C' else 1)
    tail.add(ring * np.exp(-tail.t[:len(ring)] / decay), .31, 8 if piercing else 19,
             .23, 5 if piercing else 12, 43)
    return tail.finish(np.random.default_rng(93 + strong), .046)


def swell(track):
    """斬撃C。音程と発音位置を保ったまま、溜めの長さに合わせて強弱を付ける。"""
    (approach, arc), (contact, cut), (release, follow) = track
    duration = (release - contact) * 800
    # 1 msごとのエネルギーを前後に平滑化し、録音の細かい起伏は残す。
    energy = np.mean(cut.reshape(-1, 48, 2)**2, axis=(1, 2))
    rms = np.sqrt(gaussian_filter1d(energy, 18, mode='nearest'))
    samples = np.arange(len(cut))
    progress = np.minimum(samples / duration, 1)
    peak = np.sqrt(np.mean(follow[1600:4000]**2))
    target = peak * 10 ** ((-18 + 13 * progress**1.3) / 20)
    level = np.interp(np.minimum(samples, duration - 480) / 48, np.arange(len(rms)), rms)
    gain = np.minimum(target / np.maximum(level, 1e-6), 3.5)

    # 溜めの末尾に重ねて立ち上げ、振り抜いた直後に一度だけ山を作る。
    ms = np.arange(len(follow)) / 48
    accent = np.interp(ms, [0, 28, 54, 94, 155], [.73, 1, 1.13, 1, .86])
    return [(approach, arc * .62), (contact, cut * gain[:, None]),
            (release, follow * accent[:, None])]


def slash(bank, key, strong, stop=15):
    rng = np.random.default_rng(251 + ord(key) + strong)
    rate = {'A': .37, 'B': .48, 'C': .54}[key]

    arc = Layer(206)
    arc.add(texture(bank, 855840, 25413, 155, .85, 230, 2900), .31, 47, -.44, 52, 48)
    arc.add(texture(bank, 683101, 159, 119, .93, 310, 4600), .28, 88, -.19, 63, 33)

    # 停止中は同じ金属の擦れが途切れず、振り抜きで録音の最も鋭い部分へ移る。
    duration = round(stop * 50 / 3) + 23 if strong else 159
    cut = Layer(duration + (10 if strong else 7))
    cut.add(texture(bank, 581594, 379, duration, .16 if strong else .27, 490, 4300),
            .36, 0, -.09, 3, 33)
    cut.add(texture(bank, 727551, 312, duration, 1.19, 295, 1700),
            .23, 0, 0, 3, 67)
    cut.add(texture(bank, 447808, 14115, duration, 1.17, 345, 1460), .14, 0, .02, 35, 42)

    follow = Layer(390 if key == 'C' else 330)
    follow.add(texture(bank, 581594, 418, 238, rate, 520, 4750), .83, 0, .11, 5, 108)
    follow.add(texture(bank, 707339, 179, 135, .61, 1300, 5400), .34, 1, .31, 6, 83)
    follow.add(texture(bank, 727551, 315, 129, 1.16, 320, 1650),
               .44 if key == 'A' else .31, 0, .05, 4, 96)
    follow.add(texture(bank, 683101, 176, 192, 1.06, 310, 4500), .53, 6, .39, 15, 95)
    follow.add(texture(bank, 447808, 14115, 217, 1.15, 345, 1500), .17, 7, .51, 51, 111)
    return [(104, arc.finish(rng)), (114, cut.finish(rng, .026) * (.68 if strong else .8)),
            (114 + stop if strong else 122, follow.finish(rng, .086 if key == 'C' else .043))]


def exit_sound(bank, rng, key, strong):
    # 一点に重ねた短い金属音と中低域の共鳴を、風と一緒に右へ抜く。
    out = Layer(180 if key == 'C' else 141)
    rate = {'A': .43, 'B': .52, 'C': .56}[key]
    out.add(texture(bank, 788532, 236, 56, rate, 540, 4400), .5, 0, .04, 1, 36)
    out.add(texture(bank, 707339, 195, 48, .66, 1300, 5650), .57, 0, .18, 1, 33)
    out.add(texture(bank, 727551, 310, 60, 1.24, 295, 1520),
            .61 if key == 'A' else .47, 0, .1, 2, 38)
    streak = sweep(out, rng, 3580, 740, 1.32, 54)
    out.add(streak, .51 if key == 'C' else .41, 0, .12, 3, 43)
    out.add(texture(bank, 683101, 195, 77, 1.79, 505, 4350), .39, 1, .28, 6, 45)
    jet = sweep(out, rng, 1640, 455, 1.77, 64)
    out.add(jet, .46 if strong else .36, 10, .58, 7, 54)
    out.add(texture(bank, 855840, 18886, 83, 1.14, 225, 1550), .39, 0, .18, 9, 54)
    return out.finish(rng, .036 if key == 'C' else .018)


def pierce(bank, key, strong, stop=15):
    rng = np.random.default_rng(507 + ord(key) + strong)

    # 細い風が一点に集まる。強力の停止中は接触を小さく、出口だけを際立たせる。
    rush = Layer(112)
    ramp = sweep(rush, rng, 570, 2630, 1.31, 101)
    rush.add(ramp * (rush.t[:len(ramp)] / .101)**4, .29 if strong else .44, 1, -.12, 9, 11)
    cues = [(108, rush.finish(rng))]
    if strong:
        hold = stop * 50 / 3
        squeeze, length = Layer(round(hold) + 4), round(hold * .764)
        squeeze.add(texture(bank, 727551, 312, 135, 1.29, 330, 1850), .18, 0, 0, 4, 99)
        squeeze.add(texture(bank, 788532, 202, 75, .43, 710, 4110), .13, 0, 0, 3, 60)
        inward = sweep(squeeze, rng, 760, 2490, 1.26, length)
        squeeze.add(inward * (squeeze.t[:len(inward)] / (length / 1000))**3, .18, round(hold * .228), 0, 13, 14)
        cues.append((114, squeeze.finish(rng)))

    out = exit_sound(bank, rng, key, strong)
    cues.append((114 + stop if strong else 114, out))
    return cues
