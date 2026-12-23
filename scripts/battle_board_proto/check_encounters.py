"""第30回。試遊サーバーを起動して編成・全速度・実際の再生と復帰を検査する。"""
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8773/?party="
CHECK = """() => {
  const rect = e => e.getBoundingClientRect()
  const problems = []
  const nodes = [...document.querySelectorAll('.unit .slot,.unit .stats')]
  const bottom = rect(document.querySelector('.fan nav')).top
  const top = rect(document.querySelector('#pairReadout')).bottom
  for (const [i,el] of nodes.entries()) {
    const r = rect(el)
    const id = el.ariaLabel
    if (r.top < top || r.bottom > bottom || r.left < 60 || r.right > innerWidth)
      problems.push('枠外 '+id+' '+[r.top-top,bottom-r.bottom,r.left-60,innerWidth-r.right].map(Math.round))
    if (!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) problems.push('操作不可 '+id)
    for (const other of nodes.slice(i+1)) {
      const b = rect(other)
      if (r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom)
        problems.push('重なり '+id+' / '+other.ariaLabel)
    }
  }
  if (document.querySelector('header').scrollWidth > innerWidth) problems.push('ヘッダー')
  return problems
}"""


def run(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.set_default_timeout(8000)
    for mode, count in [('boss', 5), ('escort', 7), ('swarm', 14), ('4', 8), ('outnumbered', 10)]:
        page.goto(URL + mode)
        page.wait_for_selector('.unit .slot')
        assert page.locator('.unit').count() == count
        for w, h in [(1024, 670), (1280, 720), (1920, 1080)]:
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(160)
            for slot in page.locator('.enemy .slot').all():
                slot.hover()
                if page.locator('#pairReadout').is_visible():
                    break
            page.wait_for_selector('#pairReadout')
            issues = page.evaluate(CHECK)
            if issues:
                errors.append((mode, w, issues))
        print(mode, [e for e in errors if e[0] == mode] or '配置OK', flush=True)
        page.set_viewport_size(dict(width=1280, height=720))
        page.click('#fill')
        page.evaluate("window.original = [...document.querySelectorAll('.portrait canvas')]")
        with page.expect_response('**/resolve') as result:
            page.click('#resolve')
        films = [s['film'] for s in result.value.json()['steps'] if s.get('film')]
        assert films
        page.wait_for_selector('body.resolving')
        page.wait_for_function("document.querySelector('#filmProgress').value > 0.01")
        page.click('#pauseFilm')
        assert page.evaluate("""window.original.every((e,i) =>
          e === document.querySelectorAll('.portrait canvas')[i] && e.getBoundingClientRect().height > 0)""")
        page.click('#skipFilm')
        page.click('#replay')
        page.wait_for_selector('body.resolving')
        page.wait_for_timeout(420)
        assert page.evaluate("""() => {
          const r = document.querySelector('#film').getBoundingClientRect()
          return r.top >= 0 && r.bottom <= innerHeight && Math.abs(r.width/r.height - 16/9) < .001
        }""")
        page.click('#skipFilm')
        page.click('#continue')
        page.wait_for_function("document.querySelector('.round').textContent.includes(' 2 ')")
        assert not page.locator('body.resolving').count()
    assert not errors, errors


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        run(browser.new_page())
        browser.close()
