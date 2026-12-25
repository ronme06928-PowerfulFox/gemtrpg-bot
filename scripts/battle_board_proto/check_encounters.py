"""第36回。試遊サーバーを起動して編成・全速度・実際の再生と復帰を検査する。"""
import sys

from playwright.sync_api import sync_playwright

from board_url import URL as BASE

URL = BASE + "?party="
CHECK = """() => {
  const rect = e => e.getBoundingClientRect()
  const problems = []
  const nodes = [...document.querySelectorAll('.unit .slot,.unit .stats')]
  const bottom = rect(document.querySelector('.fan nav')).top
  const panel = rect(document.querySelector('#pairReadout'))
  const top = rect(document.querySelector('#board')).top + 84
  if (panel.top < 0 || panel.bottom > top || panel.left < 60 || panel.right > innerWidth)
    problems.push('天幕の枠外')
  const bodies = [...document.querySelectorAll('.unit .portrait')].map(el => {
    const r = rect(el), cx = r.left + r.width/2
    return {unit:el.closest('.unit'),left:cx-r.height*.42,right:cx+r.height*.42,top:r.top,bottom:r.bottom}
  })
  for (const [i,el] of nodes.entries()) {
    const r = rect(el)
    const id = el.ariaLabel
    if (r.top < top || r.bottom > bottom || r.left < 60 || r.right > innerWidth)
      problems.push('枠外 '+id+' '+[r.top-top,bottom-r.bottom,r.left-60,innerWidth-r.right].map(Math.round))
    if (!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) problems.push('操作不可 '+id)
    for (const b of bodies) {
      if (!b.unit.contains(el) && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom)
        problems.push('立ち絵 '+id+' / '+b.unit.querySelector('.slot').ariaLabel)
    }
    for (const other of nodes.slice(i+1)) {
      const b = rect(other)
      if (r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom)
        problems.push('重なり '+id+' / '+other.ariaLabel)
    }
  }
  // 矢印は上に凸で、頂点が48pxの天幕に隠れない。
  for (const path of document.querySelectorAll('#paths .line')) {
    const [,sy,,cy,,cy2,,ey] = path.getAttribute('d').match(/-?[\d.]+(?:e-?\d+)?/g).map(Number)
    const box = path.getBBox()
    if (cy !== cy2 || cy >= Math.min(sy,ey) || box.y < 52) problems.push('矢印 '+[sy,cy,ey,box.y].map(Math.round))
  }
  const nav = document.querySelector('.fan nav')
  if (nav.scrollWidth > nav.clientWidth) problems.push('手札の見出し')
  for (const el of document.querySelectorAll('#camera button, #context button:not([hidden]), .fan nav button, #foeArrows button')) {
    const r = rect(el)
    if (r.width && !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) problems.push('操作不可 '+(el.ariaLabel || el.textContent))
  }
  if (document.querySelector('header').scrollWidth > innerWidth) problems.push('ヘッダー')
  return problems
}"""


def check_canopy(page):
    # 通信の返事だけを長文に差し替える。解決データと技の原本には触れない。
    def long_text(route):
        data = route.fetch().json()
        for plan in data['forecasts'].values():
            plan['skill']['sections'] = [['効果', '長い説明を最後まで読む。' * 19 + '末尾']]
        route.fulfill(json=data)

    loc = page.locator
    page.route('**/new', long_text)
    page.goto(URL + '2')
    page.wait_for_selector('.ally .slot')
    page.keyboard.press('Shift')  # 始まりの演出を飛ばす
    page.unroute('**/new', long_text)

    def detail(slot, declared):
        slot.hover()
        name = loc('#pairReadout .pair-skill:' + ('first' if slot.evaluate(
            "el=>!!el.closest('.ally')") else 'last') + '-child b').inner_text()
        slot.click(button='right')
        assert loc('#detail').is_visible()
        assert loc('#skillPop').is_visible() == declared
        if declared:
            assert loc('#skillPop h3').inner_text() == name
            assert loc('.kit-card').filter(has_text=name).locator('.declared-speed').count()
            page.click('#skillPop .close')
        page.click('#detail .close')
        page.wait_for_timeout(500)

    detail(loc('.ally .slot').first, False)
    detail(loc('.enemy .slot').first, True)
    page.click('#fill')
    source = loc('.ally .slot.done').first
    detail(source, True)
    source.click()
    text = loc('#pairReadout .pair-skill:last-child .fx')
    text.wait_for()
    assert text.evaluate('e=>e.clientHeight===72 && e.scrollHeight>72')
    page.wait_for_function("document.querySelector('#pairReadout .pair-skill:last-child .fx').scrollTop > 8")
    assert page.evaluate("""() => document.querySelector('#pairReadout').getBoundingClientRect().bottom <=
      Math.min(...[...document.querySelectorAll('.slot')].map(e => e.getBoundingClientRect().top))""")
    before = text.evaluate('e=>e.scrollTop')
    for card in loc('.fan .mini').all()[:3]:
        card.hover()
        assert text.evaluate('e=>e.scrollTop') >= before
    page.wait_for_function("""() => {
      const el = document.querySelector('#pairReadout .pair-skill:last-child .fx')
      return el.scrollTop + el.clientHeight >= el.scrollHeight - 1
    }""", timeout=16000)
    page.wait_for_function("document.querySelector('#pairReadout .pair-skill:last-child .fx').scrollTop === 0")
    print('長文の末尾・折り返し・手札の切替・右クリックOK', flush=True)


def check_sample(page, name, count):
    """固定の見本を3倍速で最後まで流し、もう一度見られるか。"""
    page.goto(URL + name)
    page.wait_for_selector('body.resolving')
    page.select_option('#filmRate', '3')
    page.wait_for_selector('#report[open]', timeout=60000)
    assert page.locator('#steps li').count() == count
    page.click('#replay')
    page.wait_for_selector('body.resolving')
    page.click('#skipFilm')
    page.wait_for_selector('#report[open]')


def run(page, only=()):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.set_default_timeout(8000)
    modes = {'6': 12, 'pieces': 8, 'boss': 5, 'escort': 7, 'swarm': 14, '4': 8,
             'outnumbered': 10, '1': 2, '2': 4, '3': 6, 'special': 6, 'pvp': 6, 'shift': 4, 'prep': 7}
    for mode, count in modes.items():
        if only and mode not in only:
            continue
        with page.expect_response('**/new') as initial:
            page.goto(URL + mode + "&review=1")
        if mode == 'prep':
            page.click('#enter')
        page.wait_for_selector('.unit .slot')
        page.keyboard.press('Shift')
        assert set(page.locator('#partySize option').evaluate_all('els=>els.map(e=>e.value)')) == {*modes, 'dice', 'arts', 'range'}
        assert page.locator('.unit').count() == count
        if mode == 'pieces':
            data = initial.value.json()
            inactive = next(p for p in data['people'] if ['行動不能', 1] in p['states'])
            assert not set(inactive['slots']).intersection(data['forecasts'])
            for side in ('ally', 'enemy'):
                assert page.locator('.'+side+' .portrait .plate').count() == 3
                assert page.locator('.'+side+' .portrait .initial').count() == 1
            assert page.locator('.unit.low').count() == 1
            assert page.locator('.unit.disabled .states [title^="行動不能"]').count() == 1
            assert page.locator('.stats .gauge span').evaluate_all("els=>els.every(e=>!e.textContent.includes('/'))")
        for w, h in [(1024, 670), (1280, 720), (1920, 1080)]:
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(160)
            if mode != 'pvp':
                page.click('[data-foes="all"]')
            slots = '.fan .mini' if mode == 'pvp' else '.enemy .slot'
            for slot in page.locator(slots).all():
                slot.hover()
                if page.locator('#pairReadout').is_visible():
                    break
            page.wait_for_selector('#pairReadout')
            # 案内文が長く、操作のボタンが全部出た時も押せる。
            page.evaluate("""() => {
              document.querySelector('#hint').textContent = '長い名前の人物　速度 6（2枠目） → 長い名前の技 → 遺跡の獣王　速度 6'
              for (const id of ['clear','undo','commit']) document.getElementById(id).hidden = false
              document.querySelector('#commit').textContent = '変更を確定'
            }""")
            issues = page.evaluate(CHECK)
            if issues:
                errors.append((mode, w, issues))
        print(mode, [e for e in errors if e[0] == mode] or '配置OK', flush=True)
        page.set_viewport_size(dict(width=1280, height=720))
        if mode not in ('6','pieces','boss','escort','swarm','4','outnumbered'):
            continue
        page.click('#fill')
        page.evaluate("window.original = [...document.querySelectorAll('.portrait img')]")
        with page.expect_response('**/resolve') as result:
            page.click('#resolve')
        films = [s['film'] for s in result.value.json()['steps'] if s.get('film')]
        assert films
        page.wait_for_selector('body.resolving')
        page.wait_for_function("document.querySelector('#filmProgress').value > 0.01")
        page.click('#pauseFilm')
        assert page.evaluate("""window.original.every((e,i) =>
          e === document.querySelectorAll('.portrait img')[i] && e.getBoundingClientRect().height > 0)""")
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
    for name, count in dict(dice=6, arts=12, range=6).items():
        if not only or name in only:
            check_sample(page, name, count)
            print(name, '再生・再視聴OK', flush=True)
    if not only or 'canopy' in only:
        check_canopy(page)
    assert not errors, errors


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        run(browser.new_page(), sys.argv[1:])
        browser.close()
