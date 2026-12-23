"""ローカルの戦闘試写室から、近接攻撃の試聴用HTMLを生成する。"""
import base64
import json
from pathlib import Path
import re
import subprocess

import numpy as np
from scipy import signal

from edges import glint, pierce, slash, swell
from mix import HZ, design, load_sources

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
LAB = ROOT / '_local/battle_lab'


def originals(page):
    # 試写室のサンプル関数をそのまま実行し、比較用の仮音を取り出す。
    js = """
const { sin, PI } = Math, tau = PI * 2, sat = v => Math.min(1, Math.max(0, v))
const pulse = v => sin(PI * sat(v)), matches = {6: {contact:114}}, powerStop = 15
let seed
function rand() { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296 }
const Audio = function(url) {this.url = url}
"""
    for file in ['strike.js', 'power_strike.js', 'pierce.js']:
        js += (ROOT / 'scripts/battle_lab' / file).read_text(encoding='utf-8') + '\n'
    js += """
for (const fn of [strikeSample, powerStrikeSample, pierceSample]) {
  const audio = makeHitAudio(fn)
  const blob = (await import('node:buffer')).resolveObjectURL(audio.url)
  process.stdout.write(new Uint8Array(await blob.arrayBuffer(), 44))
}
"""
    result = subprocess.check_output(['node', '--input-type=module', '-'],
                                     input=js.encode('utf-8'))
    rows = []
    for row in np.frombuffer(result, '<i2').reshape(3, -1):
        data = signal.resample_poly(row.astype(float) / 32768, 2, 1)
        rows.append(np.column_stack([data, data]))
    # 原本の斬撃には対峙・判定も含まれる。比較には接近以降だけを使用する。
    encoded = re.search(r"slashAudio=new Audio\('data:audio/mp4;base64,([^']+)", page)[1]
    pcm = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', 'pipe:0', '-ac', '2',
                                   '-ar', str(HZ), '-f', 'f32le', '-'], input=base64.b64decode(encoded))
    original_slash = np.frombuffer(pcm, dtype='<f4').reshape(-1, 2).copy()
    original_slash[99*800:99*800+240] *= np.linspace(0, 1, 240)[:, None]
    original_slash[195*800-960:195*800] *= np.linspace(1, 0, 960)[:, None]

    def split(data, frames):
        return [(a, data[a*800:b*800]) for a, b in zip(frames, frames[1:])]

    return {
        'strike': [split(rows[0], [99, 114, 195]), split(rows[1], [99, 114, 129, 195])],
        'pierce': [split(rows[2], [99, 114, 150])] * 2,
        'slash': [split(original_slash, [99, 114, 195])] * 2,
    }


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


def bank(kind, render, sources, old):
    tracks = {'O': old}
    for key in ('ABCP' if kind == 'slash' else 'ABC'):
        tone = 'C' if key == 'P' else key
        tracks[key] = [render(sources, tone, strong) for strong in [False, True]]
        if kind == 'slash' and key == 'C':
            tracks[key] = [swell(track) for track in tracks[key]]
        if kind != 'strike':
            # 独立した金属音を最後の動きに合わせる。主音との音量差を案ごとに揃える。
            for strong, track in enumerate(tracks[key]):
                frame = track[-1][0]
                ring = glint(sources, kind, tone, strong)
                relative = measure(track)[0] - measure([(frame, ring)])[0]
                level = {'A': -14, 'B': -11, 'C': -9}[tone]
                track.append((frame, ring * 10 ** ((relative + level) / 20)))
    if kind == 'strike':
        for omit in ['twigs', 'stones', 'both']:
            tracks[omit] = [design(sources, 'A', strong, omit) for strong in [False, True]]
    output = {key: [] for key in tracks}
    for strong in [0, 1]:
        fits = {}
        for key, versions in tracks.items():
            track = versions[strong]
            loudness, peak = measure(track)
            peak = max(peak, measure(track, 2)[1])
            fits[key] = (loudness, peak)
        target = min(-20 + strong, *(loud - 20*np.log10(peak/.82) for loud, peak in fits.values()))
        for key, (loud, peak) in fits.items():
            # 切り分け中は元のAの利得を固定する。
            gain = 10 ** ((target - (loud if len(key) == 1 else fits['A'][0])) / 20)
            print(kind, key, 17 + strong, 'LUFS-M %.1f  peak %.2f' %
                  (loud + 20*np.log10(gain), peak * gain))
            cues = []
            track = tracks[key][strong]
            for i, (frame, samples) in enumerate(track):
                pcm = samples * gain
                if not np.all(np.isfinite(pcm)) or np.max(np.abs(pcm)) >= 1:
                    raise ValueError((key, frame))
                data = np.rint(pcm * 32767).astype('<i2').tobytes()
                cues.append(dict(frame=frame, pcm=base64.b64encode(data).decode('ascii')))
                if kind != 'strike' and key != 'O' and i == len(track) - 1:
                    cues[-1]['ring'] = True
            output[key].append(cues)
    return output


def build():
    page = (LAB / 'index.html').read_text(encoding='utf-8')
    old_tracks = originals(page)
    panel = (HERE / 'panel.html').read_text(encoding='utf-8')
    script = (HERE / 'listen.js').read_text(encoding='utf-8')
    start, end = page.index('function sync(){'), page.index('function stop(n=f)')
    page = page[:start] + script + '\n' + page[end:]
    for old, new in [
        ('ジェムリア　一方攻撃の演出', '近接攻撃の音を聴き比べる｜ジェムリア'),
        ('試写室　／　一方攻撃', '試写室　／　近接攻撃'),
        ('カイ　／　近接', '音の比較'),
        ("$('attack').value = 'pierce'", "$('attack').value = 'slash'"),
        ('</header>', '</header>\n' + panel),
        (' installPanel()\n}', ' installPanel()\n listenPanel()\n}'),
        ('const before=index;f=advance', 'f=advance'),
        ('if(index!==before)sync();else if(sound&&Math.abs(audio.playbackRate-rate())>.001)audio.playbackRate=rate();', ''),
    ]:
        if page.count(old) != 1:
            raise ValueError('試写室の変更箇所を確認してください ' + old)
        page = page.replace(old, new)
    sources = load_sources()
    sounds = {kind: bank(kind, render, sources, old_tracks[kind])
              for kind, render in [('slash', slash), ('pierce', pierce), ('strike', design)]}
    page = page.replace('__MELEE_BANK__', json.dumps(sounds, separators=(',', ':')))
    (LAB / 'melee.html').write_text(page, encoding='utf-8', newline='\n')


if __name__ == '__main__':
    build()
