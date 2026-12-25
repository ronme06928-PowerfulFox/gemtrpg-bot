"""遠隔魔法の音の変化と、生成した比較ページ上の予約を検査する。"""
import base64
import json
import wave

import numpy as np
from playwright.sync_api import sync_playwright

from build import LAB
from check import seek

FRAMES = {
    'blade': [75, 90, 99, 114, 116],
    'hammer': [75, 90, 99, 115, 129, 137],
    'needle': [75, 90, 99, 114],
}


def check_changes(name, old, new):
    def rms(samples):
        return np.sqrt(np.mean(samples**2))

    def onset(gate):
        return rms(gate[:2400]) / rms(gate[4800:10800])

    if name != 'needle':
        assert onset(new[75]) < .55 * onset(old[75])
    if name == 'blade':
        def trail(edge):
            return rms(edge[12000:19200]) / rms(edge[:7200])
        assert trail(new[116]) > trail(old[116]) * 1.6
    elif name == 'hammer':
        # 打面の音を保ったまま、停止解除で鳴る破片だけを変える。
        assert np.corrcoef(old[129].ravel(), new[129].ravel())[0, 1] > .999
        assert np.corrcoef(old[137].ravel(), new[137].ravel())[0, 1] < .8
    else:
        # 命中の頭だけが飛び出さず、接触後も風が右へ抜ける。
        out = new[114]
        assert rms(out[:480]) < rms(out[480:1920])
        assert rms(out[1920:3840]) > .35 * rms(out[480:1920])
        assert rms(out[1920:3840, 1]) > 1.2 * rms(out[1920:3840, 0])
        flight = [rms(x) for x in np.split(new[99][:12000], 5)]
        assert flight[-1] > flight[0]
        assert np.min(np.diff(20 * np.log10(flight))) > -3, flight


def inspect_audio():
    page = (LAB / 'magic.html').read_text(encoding='utf-8')
    sounds = json.loads(page.split('const spells = ')[1].splitlines()[0])
    with wave.open(str(LAB / 'magic.wav')) as preview:
        assert (preview.getframerate(), preview.getnchannels(), preview.getsampwidth()) == (48000, 2, 2)
        samples = np.frombuffer(preview.readframes(preview.getnframes()), '<i2').reshape(-1, 2)
    assert len(samples) == 3 * 96000
    for name, frames in FRAMES.items():
        impact = 129 if name == 'hammer' else 114
        versions = {}
        for version in ('draft', 'revised', 'current'):
            cues = sounds[name][version]
            assert [c['frame'] for c in cues] == frames
            track = []
            for cue in cues:
                pcm = np.frombuffer(base64.b64decode(cue['pcm']), '<i2').reshape(-1, 2) / 32768
                assert np.max(np.abs(pcm)) < .98
                track.append((cue['frame'], pcm))
            versions[version] = dict(track)
            if version == 'current':
                expected = np.zeros((96000, 2))
                for frame, pcm in track:
                    at = 4800 + round((min(frame, 99) - 75) * 48000 / 54 + max(0, frame - 99) * 800)
                    expected[at:at+len(pcm)] += pcm
                start = list(FRAMES).index(name) * 96000
                assert np.array_equal(samples[start:start+96000], expected * 32768)
            for speed in (.25, .9, 1, 1.25, 1.5, 2):
                mix = np.zeros((48000 * 6, 2))
                for frame, pcm in track:
                    at = round((frame - 75) * 800 / speed)
                    mix[at:at+len(pcm)] += pcm
                assert np.max(np.abs(mix)) < .98
                if speed == 1:
                    start = (impact - 75) * 800
                    body = mix[start:start+28800]
                    spectrum = np.abs(np.fft.rfft(body, n=48000, axis=0))**2
                    energy = np.cumsum(np.sum(body**2, axis=1))
                    tail = np.searchsorted(energy, .9 * energy[-1]) / 48
                    bass = spectrum[:250].sum() / spectrum.sum()
                    high = spectrum[3500:].sum() / spectrum.sum()
                    print(name, version, f'90%到達 {tail:.1f} ms  低域 {bass:.1%}  高域 {high:.1%}')
                    if version in ('revised', 'current'):
                        assert np.sum(body.mean(axis=1)**2) / np.sum(body**2) > .22
                        if name == 'hammer':
                            assert bass > .24 and tail > 90
                        elif name == 'blade':
                            assert 105 < tail < 360
                        else:
                            assert tail < 90 and high < .22
        assert sounds[name]['draft'] != sounds[name]['revised']
        check_changes(name, versions['revised'], versions['current'])


def inspect_page(browser):
    original, page = browser.new_page(), browser.new_page()
    errors = []
    page.add_init_script("""
      window.calls = []
      const p = AudioBufferSourceNode.prototype, start = p.start, stop = p.stop
      p.start = function(when, ...rest) {
        const call = { when, node: this }
        calls.push(call)
        this.addEventListener('ended', () => { call.done = true })
        return start.call(this, when, ...rest)
      }
      p.stop = function(...args) {
        calls.find(c => c.node === this).done = true
        return stop.apply(this, args)
      }
    """)
    for tab, file in [(original, 'index.html'), (page, 'magic.html')]:
        tab.set_default_timeout(7000)
        tab.on('pageerror', lambda e: errors.append(str(e)))
        tab.goto((LAB / file).as_uri())
        tab.wait_for_selector('#m8')
    assert page.evaluate('calls.length') == 0
    assert page.get_attribute('#current', 'aria-pressed') == 'true'
    assert page.input_value('#attack') == 'blade'
    assert page.input_value('#power') == '12'
    assert page.is_disabled('#power')
    assert page.locator('#attack option').count() == 3
    for name, frames in FRAMES.items():
        contact = 129 if name == 'hammer' else 114
        for tab in (original, page):
            tab.select_option('#attack', name)
        original.select_option('#power', '12')
        assert page.input_value('#power') == '12'
        page.click('#single')
        for frame in (82, 99, contact, contact + 9):
            assert seek(original, frame) == seek(page, frame)
        for version in ('draft', 'revised', 'current'):
            page.click('#' + version)
            before = page.evaluate('calls.length')
            page.click('#triple')
            times = page.evaluate('n => calls.slice(n).map(c => c.when)', before)
            n = len(frames)
            assert len(times) == n * 3
            flight = (contact - 99) / 60
            delta = 24 / 54 + flight + 16 / 60 + 74 / 54
            for i in range(3):
                expected = i * delta + 24 / 54 + flight
                assert abs(times[i*n + frames.index(contact)] - times[0] - expected) < .003
            page.click('#play')
            assert page.evaluate('calls.every(c => c.done)')
        page.click('#single')
        before = page.evaluate('calls.length')
        page.click('#impactOnly')
        assert page.evaluate('calls.length') - before == sum(f >= contact for f in frames)
        page.click('#impactOnly')
        seek(page, contact - 2)
        before = page.evaluate('calls.length')
        page.click('#play')
        assert page.evaluate('calls.length') - before == sum(f >= contact for f in frames)
        page.click('#sound')
        assert page.evaluate('calls.every(c => c.done)')
    for key, version in [('2', 'revised'), ('3', 'current')]:
        page.keyboard.press(key)
        assert page.get_attribute('#' + version, 'aria-pressed') == 'true'
    page.select_option('#rate', '1.5')
    page.click('#earTest')
    page.click('#reveal')
    assert page.inner_text('#answer') in ['魔力の刃', '魔力の槌', '魔力の針']
    before = page.evaluate('calls.length')
    page.click('#again')
    times = page.evaluate('n => calls.slice(n).map(c => c.when)', before)
    assert abs(times[2] - times[0] - 24/54) < .003
    page.click('#leave')
    page.wait_for_function('calls.every(c => c.done)')
    assert not errors, errors


if __name__ == '__main__':
    inspect_audio()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        try:
            inspect_page(browser)
        finally:
            browser.close()
    print('OK')
