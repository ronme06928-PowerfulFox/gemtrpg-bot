"""試遊サーバー起動後、見本や編成（6・swarm など）を実際の画面に近い条件で等速再生し、試遊内の計測を読む。"""
import argparse

from playwright.sync_api import sync_playwright

from board_url import URL


def run(browser, sample, seconds):
    page = browser.new_page(viewport=dict(width=1536, height=730), device_scale_factor=1.25)
    page.goto(URL + '?review=1&party=' + sample)
    if sample not in ('dice', 'arts', 'range'):
        page.wait_for_selector('.unit .slot')
        page.keyboard.press('Shift')
        page.click('#fill')
        page.click('#resolve')
    page.wait_for_selector('body.resolving')
    page.wait_for_timeout(seconds*1000)
    assert not page.evaluate('document.hidden'), '計測中に非表示になりました'
    if page.locator('body.resolving').count():
        page.click('#skipFilm')
    page.wait_for_selector('#report[open]')
    rows = page.locator('#frameStats tbody tr')
    total = rows.first.locator('td').all_text_contents()
    print(sample, rows.evaluate_all("rows => rows.map(r => [...r.cells].map(x => x.textContent).join(' ')).join(' ｜ ')"), flush=True)
    page.close()
    return float(total[1])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('samples', nargs='*', default=['dice', 'arts', 'range'])
    parser.add_argument('--seconds', type=int, default=15, help='1つの見本を流す秒数')
    parser.add_argument('--no-gpu', action='store_true', help='グラフィック アクセラレーションがオフの環境')
    parser.add_argument('--least', type=float, default=50, help='許す平均FPSの下限')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=False, args=[
            '--window-position=0,0', '--window-size=1536,820', *(['--disable-gpu'] if args.no_gpu else [])])
        print('Chrome', browser.version, '1536×730 125%', 'GPUなし' if args.no_gpu else 'GPUあり')
        print('区間 平均FPS 中央値ms 95%点ms 最長ms 33ms超/コマ数', flush=True)
        speeds = [run(browser, s, args.seconds) for s in args.samples]
        browser.close()
    assert min(speeds) >= args.least, speeds
