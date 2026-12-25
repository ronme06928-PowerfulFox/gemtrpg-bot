"""試聴ページと盤面の試遊に当てる「仮の音」を書き出す（計画73 第39回・第40回）。

python scripts/sound_lab/board/build.py

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。
"""
from pathlib import Path
import subprocess
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'scripts/sound_lab/strike'))
from build import measure  # noqa: E402
from edges import glint, pierce, slash, swell, sweep  # noqa: E402
from magic import blade, circle, crystal, hammer, needle  # noqa: E402
from mix import HZ, Layer, design, load_sources, texture, weight  # noqa: E402

OUT = ROOT / '_local/sound_lab/plans/仮の音'
TARGET = -20


def dice(length):
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(ROOT / 'static/audio/dice-roll.mp3'),
                                   '-ac', '1', '-ar', str(HZ), '-f', 'f32le', '-'])
    out = Layer(length)
    # 頭の無音30ミリ秒を除く。
    out.add(np.frombuffer(raw, '<f4')[30*48:(30+length)*48], .8, fade_in=.5, fade_out=min(120, length/3))
    return out.x


def draw(bank):
    """名前ごとの波形。大きさは後で揃え、鳴らす時の強弱は sounds.mjs の LEVEL で決める。"""
    rng = np.random.default_rng(7339)

    def cut(*args):
        return texture(bank, *args)

    sounds = dict(roll=dice(880), reroll=dice(290))

    # 目が決まる。宝石を木の台に置く。
    x = sounds['set'] = Layer(190)
    x.add(cut(829198, 10077, 52, 1.12, 300, 3800), .34, 0, 0, 1, 34)
    crystal(x, 698, .15, 2, 0, 62)
    # 出目を威力へ足す。録音の結晶を主にし、合成は芯だけに使う。
    x = sounds['gather'] = Layer(360)
    x.add(cut(614832, 0, 330, .62, 420, 4200), .34, 0, 0, 6, 150)
    crystal(x, 523, .13, 4, 0, 108, 9)
    # 最後の打の溜め。命中の直前で切れ、27コマ（450ミリ秒）に収める。
    x = sounds['charge'] = Layer(450)
    wind = sweep(x, rng, 260, 1350, 1.7, 440)
    x.add(wind * (x.t[:len(wind)] / .44)**2.2, .62, 0, 0, 40, 16)
    x.add(cut(495390, 1510, 300, .82, 260, 2600)[::-1], .26, 140, 0, 120, 14)

    # 全て吸収。金属は鳴らさず、厚いガラスに止められた音にする。
    x = sounds['soak'] = Layer(330)
    x.add(cut(727551, 312, 130, .92, 240, 1800), .62, 0, 0, 1, 90)
    x.add(cut(614832, 0, 280, .46, 260, 2600), .3, 3, 0, 4, 150)
    # 最後の打の重さ。輪郭を丸め、殴る音にはしない。
    x = sounds['heavy'] = Layer(420)
    x.add(weight(x.t, 58, .13), .8, 0, 0, 9, 160)
    x.add(cut(836521, 1250, 240, .8, 50, 620), .4, 2, 0, 8, 150)
    x = sounds['evade'] = Layer(340)
    x.add(cut(683101, 159, 215, .82, 220, 2900), .62, 20, 0, 34, 100)
    x.add(cut(495390, 128, 190, .9, 160, 3000), .3, 60, 0, 40, 80)

    # 刃どうしの衝突。短い接触の後に、低めの余韻を少し残す。
    x = sounds['clash'] = Layer(460)
    x.add(cut(788532, 214, 110, .5, 480, 4300), .7, 0, 0, .8, 60)
    x.add(cut(707339, 160, 90, .6, 900, 4600), .42, 0, 0, .8, 50)
    x.add(cut(727551, 280, 330, 1.18, 280, 1900), .5, 0, 0, 1, 220)
    x.add(weight(x.t, 112, .035), .3, 1)
    # 魔法の光がぶつかる。金属は鳴らさず、結晶の芯を短く弾けさせる。
    x = sounds['flash'] = Layer(480)
    x.add(cut(614832, 0, 380, .74, 420, 4300), .4, 0, 0, 1, 230)
    x.add(cut(727551, 310, 110, 1.1, 280, 1800), .5, 0, 0, 1, 70)
    crystal(x, 659, .2, 1, -.2, 90)
    crystal(x, 988, .12, 16, .25, 80)
    x.add(weight(x.t, 104, .04), .26, 1)
    # 決着の前の押し合い。離れる15コマ後に向けて締まる。
    x = sounds['press'] = Layer(330)
    grind = cut(581594, 379, 300, .2, 420, 3300)
    x.add(grind * np.interp(np.arange(len(grind)) / 48, [0, 60, 245, 300], [.3, .55, 1, 0]), .55, 0, 0, 20, 30)

    x = sounds['chip'] = Layer(230)
    x.add(cut(576107, 220, 120, 1.05, 500, 4400), .5, 0, 0, 1, 70)
    crystal(x, 880, .16, 6, 0, 55)
    x = sounds['shatter'] = Layer(640)
    x.add(cut(576107, 220, 260, .82, 380, 4600), .62, 0, 0, 1, 130)
    x.add(cut(614832, 0, 430, .55, 420, 4300), .3, 8, 0, 2, 200)
    for i, hz in enumerate((988, 784, 659, 494)):
        crystal(x, hz, .1/(1+.3*i), 14+i*52, (-1)**i*.45, 80)
    # 障壁。低い結晶の厚みで受ける。
    x = sounds['guard'] = Layer(560)
    x.add(cut(727551, 309, 260, .84, 180, 1700), .62, 0, 0, 1, 170)
    x.add(weight(x.t, 92, .06), .42, 0)
    crystal(x, 330, .26, 2, 0, 150)
    crystal(x, 495, .14, 5, 0, 130)

    x = sounds['fall'] = Layer(480)
    x.add(cut(457531, 3051, 356, .84, 60, 2600), .62, 0, 0, 3, 150)
    x.add(cut(836521, 1251, 230, .92, 60, 2200), .5, 2, 0, 1, 110)
    x = sounds['total'] = Layer(760)
    x.add(cut(614832, 0, 600, .5, 300, 3400), .22, 0, 0, 14, 320)
    for i, hz in enumerate((392, 587, 784)):
        crystal(x, hz, .2, i*34, (i-1)*.3, 210, 12)
    x = sounds['run'] = Layer(420)
    x.add(cut(447808, 14115, 300, .84, 120, 1500), .5, 0, 0, 80, 150)
    x.add(cut(447808, 14115, 230, 1.1, 150, 2000), .3, 180, 0, 60, 90)

    room = dict(set=.04, gather=.09, soak=.05, heavy=.05, clash=.08, chip=.04, shatter=.09, guard=.09, fall=.05, total=.14)
    return {name: x.finish(rng, room.get(name, 0)) if isinstance(x, Layer) else x for name, x in sounds.items()}


def merge(cues):
    """60コマの時刻付きの音を、最初の音を頭にした1本へまとめる。"""
    start = cues[0][0]
    out = np.zeros((max(round((at-start)*HZ/60) + len(pcm) for at, pcm in cues), 2))
    for at, pcm in cues:
        i = round((at-start)*HZ/60)
        out[i:i+len(pcm)] += pcm
    return out


def attacks(bank):
    """攻撃の種類ごとの組。組の中の大きさの差は、試聴した時のまま変えない。"""
    rng = np.random.default_rng(7213)
    # 計画55 §12 の打撃B・貫通A（どちらも通常）。
    (_, swing), (_, blow) = design(bank, 'B', False)
    (_, rush), (at, out) = pierce(bank, 'A', False)
    ring = glint(bank, 'pierce', 'A', False)
    relative = measure([(108, rush), (at, out)])[0] - measure([(at, ring)])[0]
    groups = [dict(swing=swing, blow=blow), dict(rush=rush, thrust=merge([(at, out), (at, ring * 10**((relative-14)/20))]))]
    # §13 の遠隔魔法（修正版）。槌だけ飛ぶ音が二つに分かれている。
    for name, render, split in [('slash', blade, 1), ('strike', hammer, 2), ('pierce', needle, 1)]:
        cues = render(bank, rng, True)
        groups.append({name + 'Fly': merge(cues[:split]), name + 'Bolt': merge(cues[split:])})
    return groups + [dict(circle=circle(bank, rng))]


def fit(track):
    loud, peak = measure(track)
    # 短い音は平均が小さく出るので、山の高さも抑える。
    gain = min(10**((TARGET-loud)/20), .7/peak)
    return gain, loud + 20*np.log10(gain), peak*gain


def build():
    bank = load_sources()
    # 計画55 §12 の斬撃C（通常）。3つに分け、互いの大きさは変えない。
    track = swell(slash(bank, 'C', False))
    ring = glint(bank, 'slash', 'C', False)
    relative = measure(track)[0] - measure([(122, ring)])[0]
    track.append((122, ring * 10**((relative-9)/20)))
    gain, loud, peak = fit(track)
    print('%-8s %.1f LUFS-M  peak %.2f' % ('slash', loud, peak))
    (_, rise), (_, contact), (_, release), _ = track
    tail = np.zeros((max(len(release), len(track[3][1])), 2))
    tail[:len(release)] += release
    tail[:len(track[3][1])] += track[3][1]
    waves = dict(rise=rise*gain, cut=contact*gain, sweep=tail*gain)
    for name, pcm in draw(bank).items():
        gain, loud, peak = fit([(99, pcm)])
        waves[name] = pcm*gain
        print('%-8s %.1f LUFS-M  peak %.2f  %d ms' % (name, loud, peak, len(pcm)/48))
    for group in attacks(bank):
        # 1打を通した大きさで揃える。
        frames = np.cumsum([99] + [len(pcm)*60/HZ for pcm in group.values()])
        gain, loud, peak = fit(list(zip(frames, group.values())))
        waves.update({name: pcm*gain for name, pcm in group.items()})
        print('%-22s %.1f LUFS-M  peak %.2f' % ('+'.join(group), loud, peak))
    OUT.mkdir(parents=True, exist_ok=True)
    for name, pcm in waves.items():
        if not np.all(np.isfinite(pcm)) or np.max(np.abs(pcm)) >= 1:
            raise ValueError(name)
        with wave.open(str(OUT / (name + '.wav')), 'wb') as f:
            f.setnchannels(2)
            f.setsampwidth(2)
            f.setframerate(HZ)
            f.writeframes(np.rint(pcm*32767).astype('<i2').tobytes())


if __name__ == '__main__':
    build()
