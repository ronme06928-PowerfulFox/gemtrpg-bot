"""第39回。仮の音が絵の時刻に合い、切・停止・結果へで残らないことを検査する。聞き心地は測らない。"""
from playwright.sync_api import sync_playwright

from board_url import URL

# 予約した時刻を、その時点の絵のコマと一緒に控える。
SPY = """(() => {
  window.notes = []
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function(at) {
    notes.push({wait:at-this.context.currentTime,now:performance.now(),length:this.buffer.duration})
    window.board = this.context
    return start.call(this,at)
  }
})()"""


def begin(page, sound='.8', rate='1'):
    page.select_option('#filmSound', sound)
    page.select_option('#filmRate', rate)
    page.evaluate('notes.length = 0')


def run(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.set_default_timeout(8000)
    page.add_init_script(SPY)
    page.goto(URL)
    page.wait_for_selector('.unit .slot')
    page.select_option('#partySize', 'dice')
    page.wait_for_selector('body.resolving')
    # 一度押すまで音は出ない。押した後は続きから鳴る。
    page.click('#pauseFilm')
    page.click('#pauseFilm')
    page.wait_for_function('notes.length > 0')
    page.click('#skipFilm')
    page.wait_for_selector('#report[open]')

    page.click('#replay')
    begin(page)
    page.wait_for_timeout(5200)
    notes = page.evaluate('notes')
    assert len(notes) >= 14, len(notes)
    assert all(0 <= n['wait'] <= .11 for n in notes), notes
    print('等速5秒で', len(notes), '音', flush=True)

    # 停止中は時計ごと止まり、再開すると続く。
    page.click('#pauseFilm')
    page.wait_for_function("board.state === 'suspended'")
    count = page.evaluate('notes.length')
    page.wait_for_timeout(700)
    assert page.evaluate('notes.length') == count
    page.click('#pauseFilm')
    page.wait_for_function("board.state === 'running' && notes.length > " + str(count))

    # 切は鳴らさず、戻すと続きから鳴る。
    begin(page, '0')
    page.wait_for_timeout(1500)
    assert page.evaluate('notes.length') == 0
    begin(page, '.8', '3')
    page.wait_for_function('notes.length > 6')
    page.click('#skipFilm')
    page.wait_for_selector('#report[open]')
    count = page.evaluate('notes.length')
    page.wait_for_timeout(500)
    assert page.evaluate('notes.length') == count
    print('停止・再開・切・3倍速・結果へOK', flush=True)

    for width, height in [(1024, 670), (1280, 720), (1920, 1080)]:
        page.set_viewport_size(dict(width=width, height=height))
        page.click('#replay')
        page.wait_for_selector('body.resolving')
        page.wait_for_timeout(500)
        assert page.evaluate("""() => {
          const box = document.querySelector('#cinema > div').getBoundingClientRect()
          const items = [...document.querySelectorAll('#cinema > div > *')].map(e => e.getBoundingClientRect())
          return items.every((r,i) => r.width > 20 && r.left >= box.left-1 && r.right <= box.right+1 &&
            (!i || r.left >= items[i-1].right-1)) && new Set(items.map(r => Math.round((r.top+r.bottom)/8))).size <= 2
        }"""), width
        page.click('#skipFilm')
    page.goto(URL+'?party=special')
    page.wait_for_selector('.unit .slot')
    assert not errors, errors
    print('操作欄の配置OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        run(browser.new_page(viewport=dict(width=1280, height=720)))
        browser.close()
