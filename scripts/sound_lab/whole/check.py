"""1ラウンドの音を1本に混ぜ、音ごとの大きさと、無音の間を測る（計画55 §14.12）。聞き心地は測らない。

python scripts/sound_lab/whole/check.py
"""
from collections import defaultdict
from pathlib import Path
import re
import subprocess
import sys
import threading
from http.server import ThreadingHTTPServer

import numpy as np
from playwright.sync_api import sync_playwright

sys.path[:0] = [str(Path(__file__).resolve().parents[1] / name) for name in ('', 'listen')]
from bench import HZ, ROOT, measure  # noqa: E402
from serve import Handler  # noqa: E402

QUIET, LONG = -50, .5  # 無音とみなす大きさ（dBFS）と、数える長さ（秒）
READ = """() => { const { reel } = ResolveFlow; return {
  rows: [...reel.cues].map(([step, list]) => [step, list.map(({ name, at, gain, take }) => ({ name, at, gain, url: urls(name, take) }))]),
  ranges: [...reel.ranges], kinds: ResolveFlow.steps.map(s => [s.index, s.row.kind]) };
  function urls(name, take) { const list = SoundFx.effectSources[name] ?? []; return list[take % list.length] ?? null; } }"""


def rounds():
    """ラウンドの題名 → 合図・段の範囲・段の種類。"""
    ThreadingHTTPServer.request_queue_size = 128
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', args=['--mute-audio'])
        page = browser.new_page(viewport={'width': 1536, 'height': 800})
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.wait_for_selector('body[data-ready]')
        for title in page.eval_on_selector_all('#listen-round option', 'list => list.map(o => o.text)'):
            if '対' not in title.split('　')[0]:
                continue
            page.select_option('#listen-round', label=title)
            page.wait_for_function('ResolveFlow.reel')
            yield title, page.evaluate(READ)
            page.evaluate('ResolveFlow.finish(true)')
        browser.close()


def load(url, cache={}):
    if url not in cache:
        raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(ROOT / url[1:]), '-ac', '2', '-ar', str(HZ), '-f', 'f32le', '-'])
        cache[url] = np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)
    return cache[url]


def main():
    heard = defaultdict(list)
    for title, data in rounds():
        kinds, ranges = dict(map(tuple, data['kinds'])), dict(map(tuple, data['ranges']))
        end = max(b for _, b in ranges.values()) / 60
        mix, cues = np.zeros((int((end + 3) * HZ), 2)), []
        for step, rows in data['rows']:
            for cue in rows:
                cues.append((cue['at'] / 60, cue['name'], step))
                if cue['url']:
                    x, at = load(cue['url']) * cue['gain'], int(cue['at'] / 60 * HZ)
                    mix[at:at + len(x)] += x[:len(mix) - at]
                    heard[cue['name']].append(cue['gain'])
        cues.sort()
        loud = 20 * np.log10(np.sqrt((mix**2).sum(axis=1).reshape(-1)[:len(mix) // 480 * 480].reshape(-1, 480).mean(axis=1)) + 1e-9)
        silent, gaps, start = loud < QUIET, [], None
        for i, quiet in enumerate([*silent[:int(end * 100)], False]):
            if quiet and start is None:
                start = i
            if not quiet and start is not None:
                if (i - start) / 100 > LONG:
                    gaps.append((start / 100, i / 100))
                start = None
        print(f'\n{title}　{end:.1f}秒　{len(cues)}音　山 {abs(mix).max():.2f}　無音の合計 {sum(b - a for a, b in gaps):.1f}秒')
        for a, b in gaps:
            before = next((n for t, n, _ in reversed(cues) if t <= a + .01), '始め')
            after = next((n for t, n, _ in cues if t >= b - .05), '終わり')
            step = next((s for s, (x, y) in ranges.items() if x / 60 <= (a + b) / 2 < y / 60), None)
            print(f'  {a:5.1f}〜{b:5.1f}  {b - a:.2f}秒  {before} → {after}  （{step} {kinds.get(step)}）')
    text = (ROOT / 'static/js/battle/duel/sounds.js').read_text(encoding='utf-8')
    print('\n場面の中の大きさ（LUFS-M）')
    source = (ROOT / 'static/js/sound_fx.js').read_text(encoding='utf-8')
    rows = []
    for name, level in re.findall(r"'?([\w-]+)'?: ([\d.]+)", re.search(r'LEVEL = \{(.*?)\n\};', text, re.S)[1]):
        url = re.search(rf"'?{name}'?: \['([^']+)'", source)
        if url:
            rows.append((measure([(99, load(url[1]))])[0] + 20 * np.log10(float(level)), name, level, len(heard[name])))
    for value, name, level, count in sorted(rows, reverse=True):
        print(f'  {value:6.1f}  {name:<13} ×{level:<5} {count:3d}回')


if __name__ == '__main__':
    main()
