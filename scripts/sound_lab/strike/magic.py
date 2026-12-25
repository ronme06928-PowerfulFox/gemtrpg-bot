"""計画55 §13。魔法陣と三つの無属性魔法。時間はミリ秒、発音位置は60fps。"""
import base64
import json
import wave

import numpy as np
from scipy import signal

from build import HERE, LAB, measure
from edges import sweep
from mix import Layer, band, load_sources, texture, weight

CONTACT = {'blade': 114, 'hammer': 129, 'needle': 114}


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


def form(bank, rng, name):
    focus = Layer(204)
    height = {'blade': 660, 'hammer': 294, 'needle': 988}[name]
    crystal(focus, height, .092, 0, -.31, 90, 39)
    focus.add(texture(bank, 683101, 184, 181, .99, 270, 3000)[::-1],
              .24, 0, -.29, 126, 46)
    return focus.finish(rng, .042)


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


def compose(bank, name, revised=False):
    rng = np.random.default_rng(7213)
    cues = [(75, circle(bank, rng)), (90, form(bank, rng, name))]
    if revised and name == 'needle':
        cues = [(frame, samples * .72) for frame, samples in cues]
    return cues + {'blade': blade, 'needle': needle, 'hammer': hammer}[name](bank, rng, revised)


def refine(bank, name, cues):
    """前回版の各音を編集。盤面と比較用の音には手を加えない。"""
    parts = dict(cues)
    gate = Layer(460)
    # 鈴の打ち始めを避け、響きが内側へ集まってから広がる形にする。
    gate.add(texture(bank, 614832, 33, 260, .42, 440, 2500)[::-1],
             .074, 0, -.41, 178, 98)
    gate.add(texture(bank, 447808, 14115, 330, 1.31, 245, 1550),
             .083, 0, -.27, 139, 182)
    swell = np.interp(gate.t, [0, .06, .18, .31, .46], [.08, .24, .95, .64, 0])
    parts[75] = parts[75] * swell[:, None] + gate.x * (.72 if name == 'needle' else 1)

    if name == 'blade':
        # 斜めに広がる光に、擦れの後の柔らかい響きだけを残す。
        trail = Layer(510)
        trail.add(texture(bank, 614832, 47, 360, .36, 490, 2200),
                  .119, 113, .62, 138, 166)
        trail.add(texture(bank, 581594, 672, 314, .49, 630, 2350),
                  .091, 151, -.36, 105, 158)
        parts[116] = parts[116] + trail.x
    elif name == 'hammer':
        # 129コマの接触はそのまま。137コマの小石をガラスの短い反射に置き換える。
        shards = Layer(368)
        for rate, gain, delay, pan in [(.57, .14, 0, .28), (.76, .089, 37, -.45),
                                      (.49, .081, 84, .57)]:
            shards.add(texture(bank, 614832, 0, 268, rate, 800, 5000),
                       gain, delay, pan, 5, 147)
        shards.add(texture(bank, 707339, 174, 140, .58, 1200, 4600), .11, 0, .18, 9, 93)
        shards.add(texture(bank, 614832, 56, 252, .37, 560, 2190), .037, 104, .07, 32, 138)
        parts[137] = shards.x
    else:
        # 針の速さは上昇音よりも、風が左から右へ寄って強まる動きで示す。
        flight = Layer(268)
        flight.add(texture(bank, 683101, 168, 167, 1.08, 490, 3600),
                   .18, 0, -.53, 16, 89)
        flight.add(texture(bank, 855840, 25413, 177, 1.18, 450, 2870),
                   .19, 49, -.14, 69, 55)
        flight.add(texture(bank, 855840, 18886, 145, 1.35, 380, 2200)[::-1],
                   .25, 103, .14, 92, 16)
        flight.add(texture(bank, 707339, 152, 125, .59, 920, 4180),
                   .31, 130, .34, 88, 19)
        # 飛翔の中盤で二つの風の谷が重なる箇所を補い、命中までつなげる。
        bridge = np.interp(flight.t, [0, .115, .16, .195, .227], [1, 1, 1.82, 1.82, 1])
        parts[99] = flight.x * bridge[:, None] + parts[99] * .07
    return list(parts.items())


def pass_through(bank, cues):
    """針の風を命中の前後で重ね、打点を作らず背後へ抜く。"""
    parts = dict(cues)
    flight = Layer(284)
    flight.x[:len(parts[99])] = parts[99]
    flight.add(texture(bank, 683101, 168, 104, 1.62, 480, 4300)[::-1],
               .33, 180, .05, 56, 33)
    parts[99] = flight.x

    out = Layer(311)
    out.add(texture(bank, 683101, 188, 125, 1.58, 520, 4650),
            .63, 0, .28, 13, 73)
    out.add(texture(bank, 581594, 427, 106, .82, 1400, 4900),
            .30, 0, .38, 9, 71)
    out.add(texture(bank, 855840, 25413, 121, 1.39, 430, 2880),
            .31, 11, .73, 19, 85)
    out.add(texture(bank, 683101, 176, 151, 1.24, 570, 3650),
            .24, 40, .76, 31, 106)
    # 前回の短い金属の余韻を残し、冒頭の硬い共鳴を抑える。
    tail = np.interp(out.t, [0, .015, .048, .094], [0, .09, .31, .48])
    parts[114] = out.x + parts[114] * tail[:, None]
    return list(parts.items())


def render(cues, speed=None):
    out = np.zeros((240000, 2))
    for frame, pcm in cues:
        offset = (frame - 75) / speed if speed else (frame - 75) + (min(frame, 99) - 75) / 9
        start = round(offset * 800)
        out[start:start+len(pcm)] += pcm
    return out


def encode(cues):
    loud, peak = measure([(99, render(cues))])
    peak = max(peak, *(np.max(np.abs(render(cues, rate))) for rate in (.25, 1, 1.5, 2)))
    gain = min(10**((-20 - loud)/20), .81 / peak)
    print('LUFS-M %.1f  peak %.2f' % (loud + 20*np.log10(gain), peak*gain))
    result = []
    for frame, pcm in cues:
        samples = pcm * gain
        if not np.isfinite(samples).all() or np.max(np.abs(samples)) >= 1:
            raise ValueError(frame)
        data = np.rint(samples * 32767).astype('<i2').tobytes()
        result.append(dict(frame=frame, pcm=base64.b64encode(data).decode('ascii')))
    return result


def write_preview(sounds):
    with wave.open(str(LAB / 'magic.wav'), 'wb') as preview:
        preview.setparams((2, 2, 48000, 0, 'NONE', 'NONE'))
        for name in ('blade', 'hammer', 'needle'):
            cues = [(cue['frame'], np.frombuffer(base64.b64decode(cue['pcm']), '<i2').reshape(-1, 2))
                    for cue in sounds[name]['current']]
            mix = render(cues)
            if np.any(mix[91200:]) or np.max(np.abs(mix)) >= 32768:
                raise ValueError(name)
            preview.writeframes(np.pad(mix[:91200], ((4800, 0), (0, 0))).astype('<i2').tobytes())


def build():
    page = (LAB / 'index.html').read_text(encoding='utf-8')
    panel = (HERE / 'magic_panel.html').read_text(encoding='utf-8')
    script = (HERE / 'magic_listen.js').read_text(encoding='utf-8')
    start, end = page.index('function sync(){'), page.index('function stop(n=f)')
    page = page[:start] + script + '\n' + page[end:]
    for old, new in [
        ('ジェムリア　一方攻撃の演出', '遠隔魔法の音を聴き比べる｜ジェムリア'),
        ('試写室　／　一方攻撃', '試写室　／　遠隔魔法'),
        ('</header>', '</header>\n' + panel),
        (' installPanel()\n}', ' installPanel()\n installMagic()\n}'),
        ('const before=index;f=advance', 'f=advance'),
        ('if(index!==before)sync();else if(sound&&Math.abs(audio.playbackRate-rate())>.001)audio.playbackRate=rate();', ''),
    ]:
        if page.count(old) != 1:
            raise ValueError('試写室の変更箇所を確認してください ' + old)
        page = page.replace(old, new)
    bank = load_sources()
    sounds = {}
    for name in CONTACT:
        previous = compose(bank, name, True)
        current = refine(bank, name, previous)
        if name == 'needle':
            previous, current = current, pass_through(bank, current)
        sounds[name] = dict(draft=encode(compose(bank, name)), revised=encode(previous),
                            current=encode(current))
    page = page.replace('__SPELL_AUDIO__', json.dumps(sounds, separators=(',', ':')))
    write_preview(sounds)
    (LAB / 'magic.html').write_text(page, encoding='utf-8', newline='\n')


if __name__ == '__main__':
    build()
