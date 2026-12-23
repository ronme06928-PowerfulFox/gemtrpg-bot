"""近接攻撃の試聴ページの波形と再生を検査する（生成後に実行）。"""
import base64
import json
from pathlib import Path
from unittest.mock import patch

import numpy as np
from playwright.sync_api import sync_playwright

import edges
from mix import Layer, load_sources, texture

ROOT = Path(__file__).resolve().parents[3] / '_local' / 'battle_lab'


def check_materials():
    # 第4回の主音は風と金属だけで再生成でき、通過時にも金属が聞こえる配合にする。
    sources = load_sources()
    air = (855840, 683101, 447808)
    metal = (581594, 707339, 727551, 788532)
    bank = {n: sources[n] for n in air + metal}
    original = Layer.add

    def skip_muted(self, data, *args, **kwargs):
        if data is not None:
            original(self, data, *args, **kwargs)

    def wind(bank, n, *args):
        return texture(bank, n, *args) if n in air else None

    for render in [edges.slash, edges.pierce]:
        for key in 'ABC':
            for strong in [False, True]:
                combined = render(bank, key, strong)[-1][1]
                # 金属の層を消して、音量を合わせる前の主音との差を測る。
                with patch.object(edges, 'texture', wind), patch.object(Layer, 'add', skip_muted):
                    bare = render(bank, key, strong)[-1][1]
                ratio = np.sum((combined - bare)**2) / np.sum(combined**2)
                assert ratio > .3, (render.__name__, key, strong, ratio)


def check_swell(main, release):
    # 動きの長さに沿って溜めを三分割。終わりから次の1コマへの急な段差も調べる。
    end = (release - 99) * 800
    start = (114 - 99) * 800

    def db(samples):
        return 10 * np.log10(np.mean(samples**2))

    early, mid, late = [db(block) for block in np.array_split(main[start:end], 3)]
    peak = db(main[end+1600:end+4000])
    assert early + 2 < mid and mid + 2 < late and late + 2 < peak, (early, mid, late, peak)
    assert abs(db(main[end:end+800]) - db(main[end-800:end])) < 5
    assert db(main[end+8000:end+10400]) < peak - 4


def check_mix():
    page = (ROOT / 'melee.html').read_text(encoding='utf-8')
    bank = json.loads(page.split('const bank = ', 1)[1].splitlines()[0])
    assert bank['slash']['P'] != bank['slash']['C']
    assert 'P' not in bank['pierce']
    for kind in ['slash', 'pierce']:
        for key in 'ABC':
            for strong, cues in enumerate(bank[kind][key]):
                main = np.zeros((48000, 2))
                ring = np.zeros_like(main)
                release = 129 if strong else 122 if kind == 'slash' else 114
                for cue in cues:
                    frame = cue['frame']
                    if cue.get('ring'):
                        assert frame == release
                    data = np.frombuffer(base64.b64decode(cue['pcm']), '<i2').reshape(-1, 2) / 32768
                    start = (frame - 99) * 800
                    target = ring if cue.get('ring') else main
                    target[start:start+len(data)] += data
                # 短い響きを単独で加減しても飽和しない。主音の低い打音を抑える。
                assert 0 < np.sum(ring**2) < .25 * np.sum(main**2), (kind, key, strong)
                assert np.max(np.abs(main) + 1.4 * np.abs(ring)) < 1
                spectrum = np.abs(np.fft.rfft(main, axis=0))**2
                assert spectrum[:250].sum() < .15 * spectrum.sum(), (kind, key, strong)
                tail = main[(release - 99)*800:]
                energy = np.cumsum((tail**2).sum(axis=1))
                decay_ms = np.searchsorted(energy, .9 * energy[-1]) / 48
                if kind == 'pierce':
                    assert decay_ms < 65, (key, strong, decay_ms)
                    if key == 'B':
                        # 前回の通過時間を保ちつつ、抜ける瞬間の中低域を増やす。
                        body = np.abs(np.fft.rfft(tail[:48 * 65], n=48000, axis=0))**2
                        assert body[250:1000].sum() > .32 * body.sum()
                        assert 37 < decay_ms < 51, (strong, decay_ms)
                else:
                    assert decay_ms > 80, (key, strong, decay_ms)
                    if key == 'C':
                        check_swell(main, release)
                    if key == 'B':
                        # 停止中に途切れて別の音が始まる箇所を検出する。
                        start = (114 - 99) * 800
                        end = (release - 99) * 800
                        blocks = main[start:end].reshape(-1, 800, 2)
                        rms = np.sqrt(np.mean(blocks**2, axis=(1, 2)))
                        assert rms.min() > .04 * rms.max()


def seek(page, frame):
    return page.evaluate("""n => {
      const slider = document.querySelector('#seek')
      slider.value = n
      slider.dispatchEvent(new Event('input'))
      return document.querySelector('#field').toDataURL()
    }""", frame)


def check(browser):
    pages = [browser.new_page() for _ in range(2)]
    original, page = pages
    errors = []
    page.add_init_script("""
      window.calls = []
      const proto = AudioBufferSourceNode.prototype
      const start = proto.start, stop = proto.stop
      proto.start = function(when, ...args) {
        const call = { when, channels: this.buffer.numberOfChannels, hz: this.buffer.sampleRate, source: this }
        calls.push(call)
        this.addEventListener('ended', () => { call.ended = true })
        return start.call(this, when, ...args)
      }
      proto.stop = function(...args) {
        calls.find(x => x.source === this).cancelled = true
        return stop.apply(this, args)
      }
    """)
    for tab, name in zip(pages, ['index.html', 'melee.html']):
        tab.on('pageerror', lambda e: errors.append(str(e)))
        tab.set_default_timeout(8000)
        tab.goto((ROOT / name).as_uri())
        tab.wait_for_selector('#m8')
    assert page.input_value('#attack') == 'slash'
    assert page.get_attribute('#takeC', 'aria-pressed') == 'true'
    assert not page.evaluate('calls.length')
    for kind in ['slash', 'pierce', 'strike']:
        for tab in pages:
            tab.select_option('#attack', kind)
        selected = {'slash': 'C', 'pierce': 'A', 'strike': 'B'}[kind]
        assert page.get_attribute('#take' + selected, 'aria-pressed') == 'true'
        assert page.is_visible('#takeP') == (kind == 'slash')
        compare(original, page, kind)
        if kind == 'strike':
            assert page.is_hidden('#ringControl')
            assert page.is_hidden('#takeP')
            continue
        if kind == 'slash':
            page.keyboard.press('4')
            assert page.get_attribute('#takeP', 'aria-pressed') == 'true'
        assert page.is_visible('#ringControl')
        page.click('#single')
        page.click('#takeB')
        assert page.get_attribute('#ringNormal', 'aria-pressed') == 'true'
        for label, expected in [('Off', 3), ('Soft', 4), ('Bright', 4)]:
            previous = page.evaluate('calls.length')
            page.click('#ring' + label)
            assert page.evaluate('calls.length') == previous + expected
        page.click('#takeO')
        assert page.is_hidden('#ringControl')
        page.click('#takeB')
        assert page.get_attribute('#ringBright', 'aria-pressed') == 'true'
        page.click('#play')
    page.click('#takeA')
    assert page.is_visible('#isolate')
    page.select_option('#attack', 'slash')
    assert page.get_attribute('#takeB', 'aria-pressed') == 'true'
    page.select_option('#attack', 'strike')
    assert page.get_attribute('#takeA', 'aria-pressed') == 'true'
    for name in ['twigs', 'stones', 'both', 'full']:
        previous = page.evaluate('calls.length')
        page.select_option('#isolate', name)
        assert page.evaluate('calls.length') == previous + 5
        assert page.evaluate('calls.slice(0, -5).every(c => c.cancelled || c.ended)')
    page.click('#blind')
    assert page.is_visible('#quiz')
    page.click('#replay')
    page.click('#reveal')
    assert page.inner_text('#answer') in ['斬撃', '貫通', '打撃']
    page.click('#closeQuiz')
    page.wait_for_function('calls.every(c => c.cancelled || c.ended)')
    assert not errors, errors


def compare(original, page, kind):
    page.click('#single')
    for power in ['17', '18']:
        for tab in (original, page):
            tab.select_option('#power', power)
        for frame in [114, 129, 133, 158]:
            assert seek(original, frame) == seek(page, frame)
        for key in ('OPABC' if kind == 'slash' else 'OABC'):
            previous = page.evaluate('calls.length')
            page.click('#take' + key)
            events = page.evaluate('n => calls.slice(n).map(c => [c.when,c.channels,c.hz])', previous)
            assert len(events) >= 2
            if key != 'O':
                assert all(ch == 2 and hz == 48000 for _, ch, hz in events)
            if power == '18' and (key != 'O' or kind == 'strike'):
                assert abs(events[2][0] - events[1][0] - .25) < .001
            page.click('#play')
            assert page.evaluate('calls.every(c => c.cancelled || c.ended)')
    previous = page.evaluate('calls.length')
    page.click('#triple')
    times = page.evaluate('n => calls.slice(n).map(c => c.when)', previous)
    assert len(times) % 3 == 0
    assert abs(times[len(times)//3] - times[0] - (38 + 92/.9)/60) < .001
    seek(page, 125)
    assert page.evaluate('calls.every(c => c.cancelled || c.ended)')
    previous = page.evaluate('calls.length')
    page.click('#play')
    assert page.evaluate('calls.length') - previous == len(times) - 2
    page.click('#sound')
    assert page.evaluate('calls.every(c => c.cancelled || c.ended)')
    page.click('#sound')
    page.click('#takeB')
    page.click('#play')
    assert page.evaluate('calls.every(c => c.cancelled || c.ended)')
    if kind == 'strike':
        page.click('#single')


if __name__ == '__main__':
    check_materials()
    check_mix()
    with sync_playwright() as runtime:
        chrome = runtime.chromium.launch(channel='chrome', args=['--mute-audio'])
        try:
            check(chrome)
            print('OK')
        finally:
            chrome.close()
