"""音の方向を決める3音を、3つの方向で書き出す（計画55 §14.7）。

python scripts/sound_lab/direction/render.py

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
from mix import HZ, Layer, band, load_sources, texture, weight  # noqa: E402

PLANS = ROOT / '_local/sound_lab/plans'
NAMES = {'A': 'A 石と鋼', 'B': 'B 宝石の響き', 'C': 'C 静から強へ'}
LOUDEST = {'set': -24, 'clash': -20, 'round': -18}  # 聞こえる大きさの上限（LUFS-M）
PEAK = .8
STRIKE = 300  # ROUND N の題字が見え切る時

BELL = 2468  # 結晶の鐘 614832 の高さ
BLADE = 2969  # 刃 788532 の高さ
BODY = 573  # 金属の胴鳴り 727551 の高さ
F3, F4, C5, F5, A5, C6, F6, C7, F7 = 174.6, 349.2, 523.3, 698.5, 880, 1046.5, 1396.9, 2093, 2793.8


def load_blessing():
    """本番の宝石の加護の音。texture に渡せる形で返す。"""
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(ROOT / 'static/audio/gem-blessing.mp3'),
                                   '-ac', '1', '-ar', str(HZ), '-f', 'f32le', '-'])
    return {0: np.frombuffer(raw, '<f4')}


def draw(bank):
    """方向 → 音の名前 → 波形。大きさは後で揃える。"""
    rng = np.random.default_rng(1455)
    out = {key: {} for key in NAMES}

    def cut(*args):
        return texture(bank, *args)

    blessing = load_blessing()

    def grain(start, length):
        return texture(blessing, 0, start, length, .75, 1500, 6500)

    # 高い倍音は音程を濁らせるので、結晶も刃も、芯のすぐ上で切る。
    def bell(x, hz, level, delay=0, pan=0, length=400, fade_in=.5, fade_out=None):
        x.add(cut(614832, 0, length, hz / BELL, hz * .7, hz * 2.2), level, delay, pan, fade_in, fade_out or length * .8)

    # 太鼓の皮。小さいスピーカーでも打ったと分かる高さだけを足す。
    def skin(x, level, rate=1.5):
        x.add(cut(345622, 3, 260, rate, 260, 2800), level, STRIKE, 0, .4, 190)
        x.add(cut(375255, 72, 420, 1.5, 240, 2600), level * .8, STRIKE, 0, .4, 330)

    def blade(x, hz, level, delay=0, pan=0, length=200, fade_out=None):
        x.add(cut(788532, 214, length, hz / BLADE, hz * .4, hz * 1.6), level, delay, pan, .6, fade_out or length * .7)

    # 目が決まる。A：石を石に置き、小さく座り直す。
    x = Layer(150)
    x.add(cut(364711, 1, 60, .82, 320, 5200), .5, 0, 0, .3, 30)
    x.add(cut(351518, 1, 60, 1, 180, 1600), .3, 0, 0, .5, 34)
    x.add(cut(364711, 201, 40, .86, 320, 4200), .11, 52, 0, .3, 24)
    out['A']['set'] = x.finish(rng, .03)
    # B：ビー玉の芯に、結晶の5度と加護の粒を短く重ねる。
    x = Layer(360)
    x.add(cut(628997, 3332, 60, .7, 700, 5200), .4, 0, 0, .3, 40)
    x.add(cut(364711, 1, 40, .9, 400, 4200), .3, 0, 0, .3, 26)
    bell(x, F6, .15, 2, -.15, 330)
    bell(x, C7, .1, 9, .2, 260)
    x.add(grain(560, 300), .16, 6, .1, 4, 240)
    out['B']['set'] = x.finish(rng, .1)
    # C：低い石が据わる。
    x = Layer(260)
    x.add(cut(431019, 40, 110, .52, 260, 2600), .62, 0, 0, .5, 70)
    x.add(cut(366065, 8119, 120, .8, 200, 1200), .5, 1, 0, 1, 80)
    x.add(weight(x.t, 82, .05), .26, 0)
    out['C']['set'] = x.finish(rng, .05)

    # 衝突（武器）。A：当たって、短く擦れて離れる。
    x = Layer(320)
    x.add(cut(431019, 40, 70, .95, 300, 5000), .5, 0, 0, .3, 40)
    blade(x, 2138, .5, 0, 0, 210, 170)
    x.add(cut(707339, 160, 60, .7, 900, 5200), .28, 0, 0, .5, 40)
    x.add(cut(581594, 470, 110, .62, 600, 4200), .1, 74, .12, 18, 70)
    x.add(weight(x.t, 124, .03), .34, 0)
    out['A']['clash'] = x.finish(rng, .05)
    # B：刃の余韻を F と C に合わせ、左右へ広げて残す。
    x = Layer(850)
    x.add(cut(707339, 160, 50, .7, 900, 5200), .24, 0, 0, .5, 36)
    x.add(cut(727551, 280, 380, F5 / BODY, 260, 2400), .46, 0, 0, .8, 280)
    blade(x, C7, .3, 0, -.35, 620, 560)
    blade(x, F7, .15, 4, .4, 420, 380)
    x.add(weight(x.t, 132, .03), .26, 0)
    out['B']['clash'] = x.finish(rng, .18)
    # C：低い打撃の上で、刃が噛み合って軋む。
    x = Layer(640)
    x.add(cut(431019, 40, 110, .6, 200, 3000), .4, 0, 0, .4, 70)
    x.add(cut(345622, 3, 420, 1.15, 45, 900), .62, 0, 0, .6, 300)
    x.add(cut(727551, 280, 520, F4 / BODY, 120, 1500), .42, 0, 0, 1, 380)
    blade(x, C6, .3, 0, 0, 420, 330)
    x.add(cut(581594, 400, 300, .3, 300, 2200), .15, 30, 0, 50, 200)
    x.add(weight(x.t, 64, .1), .62, 0)
    out['C']['clash'] = x.finish(rng, .11)

    # ROUND N。A：枠太鼓の前打ちから、大太鼓を1打。
    x = Layer(1300)
    x.add(cut(345622, 3, 260, 1.4, 60, 1800), .22, STRIKE - 170, -.12, .6, 170)
    x.add(cut(345622, 3, 700, 1.02, 40, 2200), .62, STRIKE, 0, .6, 500)
    x.add(cut(375255, 72, 900, 1.5, 40, 2600), .6, STRIKE, 0, .8, 700)
    skin(x, .5, 1.6)
    x.add(weight(x.t, 78, .09), .3, STRIKE)
    out['A']['round'] = x.finish(rng, .12)
    # B：加護のS3の粒を小さく敷き、録音の結晶を低くした鐘を1つ。
    x = Layer(1750)
    for level, delay, pan, fade_in, fade_out, start, length in ((.12, 0, -.3, 260, 60, 60, 330), (.09, STRIKE + 40, .3, 60, 700, 480, 900)):
        x.add(grain(start, length), level, delay, pan, fade_in, fade_out)
    for i, (hz, level) in enumerate(((F4, .5), (C5, .26), (F5, .3), (A5, .13), (C6, .12))):
        bell(x, hz, level, STRIKE + i * 2, (-1)**i * .12 * i, 1380 - i * 170, 2, 1100 - i * 150)
    x.add(weight(x.t, F3 / 2, .16), .36, STRIKE, 0, 3)
    out['B']['round'] = x.finish(rng, .3)
    # C：吸い込む唸りが途切れた所で、深く打つ。
    x = Layer(1900)
    x.add(cut(375255, 72, STRIKE - 20, 1.25, 45, 1400)[::-1], .4, 0, 0, 200, 6)
    air = band(rng.normal(size=(STRIKE - 14) * 48), 160, 1500)
    x.add(air * np.linspace(0, 1, len(air))**2.6, .2, 0, 0, 60, 6)
    x.add(cut(375255, 72, 1500, 1.12, 32, 1800), .7, STRIKE, 0, .8, 1200)
    x.add(cut(345622, 3, 1100, .8, 32, 1500), .55, STRIKE, 0, .6, 850)
    x.add(cut(727551, 280, 1300, F3 / BODY, 90, 900), .2, STRIKE + 6, 0, 8, 1000)
    skin(x, .42, 1.25)
    x.add(weight(x.t, 54, .2), .36, STRIKE)
    out['C']['round'] = x.finish(rng, .34)
    return out


def fit(loudest, waves):
    """同じ役割の音を、同じ聞こえる大きさに揃える。"""
    heard = [measure([(99, pcm)]) for pcm in waves]
    target = min(loudest, *(loud + 20 * np.log10(PEAK / peak) for loud, peak in heard))
    return target, [pcm * 10**((target - loud) / 20) for pcm, (loud, _) in zip(waves, heard)]


def save(plan, name, pcm):
    if not np.all(np.isfinite(pcm)) or np.max(np.abs(pcm)) >= 1:
        raise ValueError(plan + name)
    path = PLANS / plan / (name + '.wav')
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(HZ)
        f.writeframes(np.rint(pcm * 32767).astype('<i2').tobytes())


def build():
    sounds = draw(load_sources())
    for name, loudest in LOUDEST.items():
        target, waves = fit(loudest, [sounds[key][name] for key in NAMES])
        for key, pcm in zip(NAMES, waves):
            save(NAMES[key], name, pcm)
            print('%s %-6s %.1f LUFS-M  peak %.2f  %d ms' % (key, name, target, np.max(np.abs(pcm)), len(pcm) / 48))


if __name__ == '__main__':
    build()
