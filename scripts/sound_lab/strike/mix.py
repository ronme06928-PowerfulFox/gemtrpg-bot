"""録音の切り出し位置・長さ・音のずれはミリ秒。時刻の基準は試写室のコマ。"""
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy import signal

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[2] / '_local/sound_sources/strike'
HZ = 48000


def load_sources():
    bank = {}
    for meta in json.loads((HERE / 'sources.json').read_text(encoding='utf-8')):
        if not meta['use']:
            continue
        number = int(meta['page'].rstrip('/').split('/')[-1])
        path = CACHE / f'{number}.mp3'
        if sha256(path.read_bytes()).hexdigest() != meta['sha256']:
            raise ValueError(f'素材が一致しません {path}')
        raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(path),
                                       '-ac', '1', '-ar', str(HZ), '-f', 'f32le', '-'])
        bank[number] = np.frombuffer(raw, dtype='<f4')
    return bank


def band(data, low, high):
    sos = signal.butter(2, [low, high], btype='bandpass', fs=HZ, output='sos')
    return signal.sosfilt(sos, data)


def texture(bank, number, start, duration, rate, low, high):
    # 音の高さと長さを一緒に変える。端の無音は録音ごとに除く。
    first = start * 48
    data = bank[number][first:first + int(duration * 48 * rate)]
    data = signal.resample_poly(data, 1000, round(rate * 1000))
    return band(data, low, high)


def weight(t, base, decay):
    # 低音に短い倍音を含め、小型スピーカーでも輪郭を残す。
    phase = 2*np.pi*(base*t + 1.35*(1-np.exp(-t*86)) + .65*(1-np.exp(-t*15)))
    body = np.sin(phase) + .38*np.sin(phase*2.04) + .24*np.sin(phase*3.07)*np.exp(-t*23)
    return np.tanh(body*1.4) * (1-np.exp(-t*1400)) * np.exp(-t/decay)


class Layer:
    def __init__(self, ms):
        self.x = np.zeros((ms * 48, 2))
        self.t = np.arange(len(self.x)) / HZ

    def add(self, data, level, delay=0, pan=0, fade_in=.5, fade_out=18):
        start = round(delay * 48)
        x = data[:len(self.x)-start].copy()
        if not len(x) or np.max(np.abs(x)) < 1e-7:
            raise ValueError('切り出した音を確認してください')
        t = self.t[:len(x)]
        x *= np.clip(t * 1000 / fade_in, 0, 1) * np.clip(t[::-1] * 1000 / fade_out, 0, 1)
        x *= level / np.max(np.abs(x))
        self.x[start:start+len(x)] += x[:, None] * np.sqrt([1-pan, 1+pan])

    def finish(self, rng, room=0):
        x = np.tanh(self.x * 1.35)
        if room:
            mono = x.mean(axis=1)
            for ch in range(2):
                t = self.t
                ir = band(rng.normal(size=len(t)), 180, 5100) * np.exp(-t/room)
                ir[t < .015] = 0
                ir /= np.linalg.norm(ir)
                ir[int(HZ*(.019 + .006*ch))] += .65
                ir[int(HZ*(.043 - .009*ch))] -= .4
                x[:, ch] += .19 * signal.fftconvolve(mono, ir)[:len(t)]
        x[-720:] *= np.linspace(1, 0, 720)[:, None]
        return x


def measure(track, rate=1):
    # 区間別の基準では99〜137コマが等速。残心に入った後の着地だけ0.9倍を考慮。
    mix = np.zeros((HZ * 8, 2))
    for frame, samples in track:
        offset = frame - 99
        if frame > 137 and rate == 1:
            offset += (frame - 137) / 9
        start = int(round(offset * 800 / rate))
        mix[start:start+len(samples)] += samples
    # 48 kHz用のBS.1770のK特性。瞬間ラウドネスの最大値で試聴の初期音量を合わせる。
    weighted = signal.lfilter([1.53512486, -2.69169619, 1.19839281],
                              [1, -1.69065929, .73248077], mix, axis=0)
    weighted = signal.lfilter([1, -2, 1], [1, -1.99004745, .99007225], weighted, axis=0)
    energy = np.cumsum((weighted ** 2).sum(axis=1))
    length = int(.4 * HZ)
    loudness = -.691 + 10 * np.log10(np.max(energy[length:] - energy[:-length]) / length)
    return loudness, np.max(np.abs(mix))


def design(bank, key, strong, omit='full'):
    rng = np.random.default_rng(8430 + ord(key) + strong)
    a, b, c = key == 'A', key == 'B', key == 'C'

    def clip(*args):
        return texture(bank, *args)

    # 99〜114。衣擦れの一番太い部分を踏み込みの後半へ。
    rush = Layer(248)
    rush.add(clip(495390, 128, 215, .81, 135, 5200), .15 if b else .21,
             27, -.16, fade_in=65, fade_out=40)
    air = band(rng.normal(size=len(rush.t)), 190 if b else 85, 1800 if b else 820)
    rush.add(air * np.sin(np.pi * rush.t / .248)**3, .12 if b else .19, 35, .12)
    if b or c:
        rush.add(clip(447808, 14122, 195, 1.25 if b else .74, 105, 3300),
                 .20 if b else .14, 52 if b else 24, .15, fade_in=22, fade_out=37)
    cues = [(99, rush.finish(rng))]

    # 強力は詰まった接触だけ先に鳴らす。最後の数コマは静かにする。
    if strong:
        contact = Layer(211)
        contact.add(clip(829198, 10077, 95, .81, 190, 5300), .48)
        contact.add(clip(483996, 68, 135, 1.21, 78, 2600), .52, 2)
        contact.add(weight(contact.t, 117, .029), .29, 3)
        if a and omit not in ('twigs', 'both'):
            contact.add(clip(824111, 3429, 87, .38, 230, 3900), .18, 53, .18)
            contact.add(clip(824111, 9106, 55, .29, 280, 3200), .1, 127, -.18)
        if b:
            contact.add(clip(596477, 2343, 65, 1.1, 370, 7600), .5)
        if c:
            inward = clip(495390, 1510, 162, .82, 300, 3200)[::-1]
            contact.add(inward, .19, 36, fade_in=70, fade_out=26)
        cues.append((114, contact.finish(rng) * (.67 if b else .72)))

    # 主音。通常は接触時、強力は停止解除時。
    hit = Layer((720 if strong else 510) if not b else (390 if strong else 300))
    if a:
        hit.add(clip(836521, 1250, 360, .85 if strong else 1.02, 50, 4200), .86, 1)
        hit.add(clip(457531, 120, 410, .74 if strong else .94, 72, 4500), .69, 2)
        hit.add(clip(507131, 116, 180, .87, 105, 6100), .64)
        if omit not in ('twigs', 'both'):
            hit.add(clip(824111, 11706, 113, .32, 300, 4800), .34, 14, -.19)
        hit.add(clip(829198, 5618, 171, .64, 145, 2100), .31, 34, .17)
        hit.add(weight(hit.t, 63 if strong else 83, .084), .39)
    elif b:
        hit.add(clip(596477, 2343, 120, .74, 460, 8200), .9)
        hit.add(clip(517744, 462, 158, .85 if strong else 1.04, 98, 6100), .83, 2)
        hit.add(clip(507131, 116, 173, 1.14, 120, 5600), .8, 6)
        hit.add(clip(816825, 1140, 116, 1.05, 53, 1150), .49, 3)
        hit.add(weight(hit.t, 82 if strong else 104, .057), .71)
    else:
        hit.add(clip(596477, 667, 160, .49, 250, 5200), .53)
        hit.add(clip(457531, 3051, 356, .82, 86, 4100), .73)
        hit.add(clip(836521, 1251, 242, 1.23, 72, 3100), .51, 4)
        hit.add(weight(hit.t, 66 if strong else 88, .105), .63)
        # ガラスの中心周波数を自作の倍音に寄せて白金の光に合わせる。
        hit.add(clip(614832, 0, 482, .47 if strong else .59, 330, 5200),
                .11 if strong else .07, 19, -.35, fade_in=14, fade_out=122)
        for i, ratio in enumerate([1, 1.496, 2.76, 4.09, 5.4]):
            t = hit.t
            phase = 2*np.pi*(417 if strong else 526)*ratio*t
            bell = (np.sin(phase) + .65*np.sin(phase*1.003)) * np.exp(-t*(6+2*i))
            hit.add(bell, .095/(1+i*.44), 9+4*i, (-1)**i*.46, fade_in=8)
    cues.append((129 if strong else 114, hit.finish(rng, .091 if a else .037 if b else .145)))

    if strong:
        # 第二波は角を丸め、もう一度命中したように聞こえる立ち上がりを避ける。
        wave = Layer(300 if b else 540)
        for side in [-1, 1]:
            t = wave.t
            wind = band(rng.normal(size=len(t)), 62, 1300 if b else 720)
            wave.add(wind * np.exp(-t*(20 if b else 9)), .31, 0, .7*side, fade_in=24)
        wave.add(weight(wave.t, 52 if not b else 77, .066 if b else .135),
                 .32 if b else .44, 0, fade_in=22)
        if not b and omit not in ('stones', 'both'):
            wave.add(clip(576107, 220, 330, .42, 430, 5200), .095, 56, .36)
        cues.append((133, wave.finish(rng, .09)))
        if a:
            land = Layer(283)
            land.add(clip(753427, 3930, 228, .88, 65, 2600), .27, 0, .26)
            if omit not in ('stones', 'both'):
                land.add(clip(576107, 669, 199, .65, 250, 3500), .065, 13, .48)
            cues.append((158, land.finish(rng, .06)))
    return cues
