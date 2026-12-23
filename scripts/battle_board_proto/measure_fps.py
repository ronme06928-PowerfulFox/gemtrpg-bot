"""試遊サーバー起動後、Chromeの同じ画面で固定記録を等速比較する。"""
import argparse
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8773/"
PROBE = """async () => {
  const dialog = document.querySelector('#cinema')
  const intervals = []
  let last
  const complete = new Promise((resolve,reject) => {
    function sample(now) {
      if (document.hidden) return reject(Error('計測中に非表示になりました'))
      if (!dialog.open && last !== undefined) return resolve()
      if (dialog.open) {
        if (last !== undefined) intervals.push(now-last)
        last = now
      }
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  document.querySelector('#fill').click()
  document.querySelector('#resolve').click()
  await Promise.race([complete, new Promise((_,reject)=>setTimeout(()=>reject(Error('再生タイムアウト')),45000))])
  if (document.querySelector('#filmProgress').value < .95) throw Error('再生未完了')
  return intervals
}"""


def fixture(party):
    actors = [p['id'] for p in party['people']]
    steps = []
    for a, b, lead in [(2, 3, 2), (2, 1, 1)]:
        film = dict(pair=[actors[a], actors[b]], lead=actors[lead], winner=actors[lead],
                    kind=None, slots=[6, 4], skills=[['横振り', 6, 10], ['叩く', 5, 9]],
                    powers=[9, 7] if lead == a else [7, 9], damage=9)
        steps.append(dict(kind='clash', lines=['速度計測'], film=film))
    return dict(result='in_progress', steps=steps, changes=[], next=None)


def run(page, size, modes):
    party = page.request.post(URL+'new', data={'size': size}).json()
    page.route('**/new', lambda r: r.fulfill(json=party))
    page.route('**/resolve', lambda r: r.fulfill(json=fixture(party)))
    for mode in modes:
        page.goto(URL+'?v='+mode, timeout=20000)
        page.wait_for_selector('.unit .slot')
        spans = sorted(page.evaluate(PROBE))
        print(size, mode, 'FPS %.1f  p50 %.1f  p95 %.1f  max %.1f  >33.3ms %d/%d' % (
            len(spans)*1000/sum(spans), spans[len(spans)//2], spans[int(.95*len(spans))],
            max(spans), sum(x > 1000/30+.2 for x in spans), len(spans)), flush=True)
        rows = page.locator('#frameStats tbody tr')
        print(rows.evaluate_all("rows=>rows.map(r=>[...r.cells].map(x=>x.textContent).join(' ')).join(' / ')"), flush=True)
    page.unroute('**/new')
    page.unroute('**/resolve')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--sizes', nargs='+', type=int, choices=[2,6], default=[2,6])
    parser.add_argument('--modes', nargs='+', choices=['20','21','22','23','24','25'], default=['24','25'])
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
        print('Chrome', browser.version, '1280×720 DPR 1', flush=True)
        for size in args.sizes:
            run(page, size, args.modes)
        browser.close()
