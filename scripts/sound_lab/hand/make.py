"""手元の操作の音を、紙の札と小さな留め金で作る（計画55 §14.11）。

python scripts/sound_lab/hand/make.py    static/audio/ へ書き出す

録音は ../strike/restore.py が置いた CC0 の素材だけを使う。長さはミリ秒。
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench import Bench, Layer, fall, fit, load_sources, publish  # noqa: E402

TARGET = dict(pick=-30, aim=-30, commit=-29, cancel=-30, deny=-28)  # 聞こえる大きさの上限（LUFS-M）
PAPER, STONE, BUCKLE, PIN = 566199, 351518, 829198, 456772


def decided(bank):
    """決まった音。名前 → 波形。"""
    b, out = Bench(bank, 1601), {}
    # 技を選ぶ。札を指で弾いて起こす。
    x = Layer(130)
    x.add(b.cut(495390, 200, 60, 1.2, 400, 2600), .16, 0, 0, 24, 30)
    x.add(b.cut(PAPER, 238, 42, .92, 450, 5200), .5, 22, 0, .6, 30)
    out['pick'] = x.finish(b.rng)
    # 相手を決める。札を滑らせて止める。
    x = Layer(170)
    x.add(b.noise(x, 700, 3400)[:85 * 48], .2, 0, -.1, 70, 12)
    x.add(b.cut(PAPER, 386, 40, .8, 400, 4200), .42, 78, .1, .6, 28)
    x.add(b.cut(STONE, 2, 40, 1.25, 250, 2400), .2, 80, .1, .5, 30)
    out['aim'] = x.finish(b.rng)
    # 確定。小さな留め金が、カチッと掛かる。頭に札の紙を薄く残す。
    b.skip(260)
    x = Layer(130)
    x.add(b.cut(PAPER, 240, 20, 1.05, 900, 6000), .1, 0, 0, .5, 16)
    x.add(b.cut(PIN, 1459, 14, 1.1, 900, 5600), .34, 4, -.06, .2, 11)
    x.add(b.cut(PIN, 3471, 14, .95, 900, 5600), .5, 32, .04, .2, 11)
    x.add(b.cut(BUCKLE, 4159, 40, 1.45, 800, 5200), .44, 32, .04, .3, 30)
    out['commit'] = x.finish(b.rng)
    # 取り消し。札を引き戻す。だんだん細くなる。
    x = Layer(200)
    x.add(b.cut(PAPER, 386, 34, .85, 400, 3600), .28, 0, .1, .8, 24)
    x.add(fall(b.noise(x, 500, 2600)[:150 * 48], 1.2), .24, 10, -.1, 34, 90)
    out['cancel'] = x.finish(b.rng)
    # 使えない。鈍い音が小さく2つ。
    x = Layer(240)
    for at, level in ((0, .5), (78, .34)):
        x.add(b.cut(836521, 1253, 60, 1.3, 130, 1100), level, at, 0, .8, 44)
        x.add(b.cut(PAPER, 386, 40, .5, 200, 1500), level * .6, at, 0, .8, 30)
    out['deny'] = x.finish(b.rng)
    return out


def main():
    for name, pcm in decided(load_sources()).items():
        target, (pcm,) = fit(TARGET[name], [pcm])
        publish(name, pcm)
        print('%-7s %.1f LUFS-M' % (name, target))


if __name__ == '__main__':
    main()
