"""第16回の試遊サーバーを起動してから python scripts/battle_board_proto/check_play.py。"""
from socket import create_connection

from playwright.sync_api import sync_playwright

from check_hand import LAYOUT_OK


def exercise(page, width, height, size):
    page.set_viewport_size({"width": width, "height": height})
    # ブラウザの先行接続が未使用でも別の接続で試遊を開ける。
    with create_connection(("127.0.0.1", 8773), timeout=3):
        page.goto("http://127.0.0.1:8773/", timeout=10000)
    page.wait_for_selector(".unit .slot")
    if size != 2:
        page.select_option("#partySize", str(size))
    page.wait_for_function("n => document.querySelectorAll('.unit').length === n", arg=2 * size)
    locate = page.locator
    checks = page.evaluate(LAYOUT_OK)
    assert checks["reachable"] and checks["scroll"] and checks["clearOfHand"], checks
    cards = locate(".fan .mini")
    assert set(cards.evaluate_all("a => a.map(x => x.dataset.category)")) >= {"物理", "魔法", "防御", "回避"}
    assert cards.evaluate_all("a => a.every(x => x.offsetWidth === 136)")
    assert locate("#cardTone").count() == 1
    assert locate("#cardTone").input_value() == "ivory"
    for tone in ["night", "ivory"]:
        page.select_option("#cardTone", tone)
        assert locate("body").get_attribute("data-tone") == tone
        assert cards.first.locator("b").evaluate("b => getComputedStyle(b).color") == (
            "rgb(54, 35, 24)" if tone == "ivory" else "rgb(255, 240, 205)")
        assert page.evaluate("""() => {
            const nav = document.querySelector('.fan nav')
            const actor = document.querySelector('.actor')
            return nav.scrollWidth <= nav.clientWidth && actor.scrollWidth <= actor.clientWidth &&
                [...document.querySelectorAll('.fan .mini')].every(c => {
                    const box = c.getBoundingClientRect()
                    return c.offsetWidth === 136 && box.bottom <= innerHeight - 2 &&
                        [...c.querySelectorAll('.band, small')].every(el => el.scrollWidth <= el.clientWidth)
                })
        }""")
    while True:
        assert cards.evaluate_all("""cards => cards.every(card =>
            [...card.querySelectorAll('.band, b, small')].every(el =>
                el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1))""")
        if locate("#fanNext").is_disabled():
            break
        page.click("#fanNext")
    while not locate("#fanPrev").is_disabled():
        page.click("#fanPrev")
    cards.first.hover()
    page.wait_for_timeout(250)
    assert page.evaluate("""() => {
        const box = s => document.querySelector(s).getBoundingClientRect()
        const page = box('#zoom .page'), unit = box('.unit.chosen')
        return (page.right <= unit.left || page.left >= unit.right ||
            page.bottom <= unit.top || page.top >= unit.bottom) &&
            box('.fan .mini:hover').top >= box('.fan nav').bottom - 1
    }""")
    locate("#cardTone").hover()
    assert locate("#zoom").is_hidden()
    page.mouse.move(70, 90)
    page.fill("#fanKey", "Ms-06")
    cards.first.hover()
    assert "出血3につき" in locate("#zoom .page-lines").inner_text()
    page.wait_for_selector('#zoom .page-power strong[data-change="up"]')
    assert not locate('.power-note').count()
    assert cards.first.locator('strong').get_attribute('data-change') == 'up'
    assert locate("#zoom .page").evaluate("""el => el.scrollWidth <= el.clientWidth &&
        [...el.querySelectorAll('h3, .page-lines')].every(x => x.scrollWidth <= x.clientWidth)""")
    page.mouse.move(70, 90)
    page.fill("#fanKey", "")
    page.click('[data-foes="all"]')
    assert locate("#paths .foe").count() == 2 * size
    page.click('[data-foes="hover"]')
    assert not locate("#paths .foe").count()
    locate(".enemy .slot").first.hover()
    assert locate("#sideFoe .page").is_visible()
    page.click("#openLibrary")
    page.fill("#libKey", "Ps-01")
    assert locate("#library .mini").count() == 1
    page.click("#closeLibrary")
    page.click(".ally .stats")
    assert locate(".kit-card em").first.evaluate("tag => tag.offsetParent === tag.closest('.kit-card')")
    assert locate(".tab-body").evaluate("""box => {
      const tag = box.querySelector('.kit-card em')
      const y = tag.getBoundingClientRect().top
      box.scrollTop = 160
      return box.scrollTop > 0 && Math.abs(y - tag.getBoundingClientRect().top - box.scrollTop) < 1
    }""")
    page.click('[data-tab="passive"]')
    assert "氷断" in locate("#detail").inner_text()
    page.click("[data-states]")
    assert "鋭敏" in locate("#states").inner_text()
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    page.wait_for_timeout(650)
    # 一番速い味方が自由に指定できない場合も、固定した敵へドラッグすれば宣言可能。
    source = locate(".ally .slot.active")
    for slot in locate(".enemy .slot").all():
        source.drag_to(slot)
        if locate("#clear").is_visible():
            break
    assert locate("#clear").is_visible()
    page.click('.fan [data-skill="Ps-01"]')
    assert locate("#progress").inner_text().startswith("1 /")
    page.click("#undo")
    assert locate("#progress").inner_text().startswith("0 /")
    page.click("#fill")
    assert locate("#planGems .set").count() == 2 * size
    assert locate("#cardTone").input_value() == "ivory"
    assert locate("#paths .matched").count() > 0
    matched = locate(".ally .slot.done")
    for slot in matched.all():
        slot.hover()
        if locate("#pairReadout [data-kind='match']").count():
            break
    page.wait_for_selector("#pairReadout [data-grade]")
    assert locate("#pairReadout .pair-skill").count() == 2
    for i, side in enumerate(["#sideAlly", "#sideFoe"]):
        assert locate(side + " .page-top h3").inner_text() == locate("#pairReadout .pair-skill b").nth(i).inner_text()
        assert locate(side + " .page-power strong").text_content() == locate("#pairReadout .pair-skill strong").nth(i).text_content()
    assert locate("#paths .inspected.matched").count() == 1
    assert locate(".slot.inspected").count() == 2
    assert page.evaluate("""() => {
        const panel = document.querySelector('#pairReadout').getBoundingClientRect()
        const arrows = [...document.querySelectorAll('#paths .line')]
        return arrows.every(p => p.getBoundingClientRect().top >= panel.bottom)
    }""")
    slot.click()
    page.mouse.move(70, 90)
    # 確定札だけが先にキャッシュから戻る場合も、全候補が揃ってから最後の札を選ぶ。
    page.wait_for_selector(".fan[aria-busy=false] .odds")
    choice = locate(".fan .mini:has(.odds)").last
    choice.hover()
    page.wait_for_function("""name => document.querySelector('#pairReadout .pair-skill b')?.textContent === name &&
        document.querySelector('#pairReadout [data-grade]') && !document.querySelector('#zoom').hidden""",
        arg=choice.locator("b").inner_text())
    assert locate("#pairReadout [data-grade]").inner_text() == choice.locator(".odds").inner_text()
    power = choice.locator("strong").text_content()
    assert power == locate("#pairReadout .pair-skill strong").first.text_content()
    assert power == locate("#zoom .page-power strong").text_content()
    assert choice.locator('strong').get_attribute('data-change') == locate('#pairReadout .pair-skill strong').first.get_attribute('data-change')
    assert locate("#pairReadout .pair-skill b").first.inner_text() == choice.locator("b").inner_text()
    page.mouse.move(70, 90)
    page.evaluate("window.pawns = [...document.querySelectorAll('.portrait canvas')]")
    assert page.evaluate("""window.pawns.every(p => p.height === 640) &&
        document.querySelector('.face canvas').height === 120""")
    assert "宝飾" in locate('#replayVersion option[value="24"]').inner_text()
    page.evaluate("window.heights = window.pawns.map(p => p.parentElement.getBoundingClientRect().height)")
    page.click("#resolve")
    page.wait_for_selector("#cinema[open]")
    page.wait_for_function("document.querySelector('#liveFps').textContent.match(/^\\d+/)")
    page.click("#pauseFilm")
    assert page.evaluate("window.pawns.every(p => p.height === 640)")
    assert page.evaluate("""() => {
        const far = document.querySelector('#board > .far')?.getBoundingClientRect()
        const floor = document.querySelector('#floor')
        return far && far.left <= 0 && far.top <= 0 && far.right >= innerWidth &&
            far.bottom >= innerHeight && far.width < innerWidth*1.65 &&
            floor.width > floor.offsetWidth && floor.width*floor.height < 6100000
    }""")
    assert locate("#liveFps").inner_text()[0].isdigit()
    assert page.evaluate("""() => document.querySelector('#board #film') &&
        !document.querySelector('#cinema').matches(':modal') &&
        window.pawns.every((p,i) => p === document.querySelectorAll('.portrait canvas')[i]) &&
        document.querySelector('#scene').style.transform.includes('scale') &&
        getComputedStyle(document.querySelector('#tray')).opacity === '0'""")
    page.click("#pauseFilm")
    page.wait_for_timeout(1650)
    assert page.evaluate("""() => {
        const board = document.querySelector('#board')
        const box = board.getBoundingClientRect()
        const film = document.querySelector('#film')
        const figures = window.pawns.map(p => p.getBoundingClientRect().height)
        const zoom = new DOMMatrix(getComputedStyle(document.querySelector('#scene')).transform).a
        const sameScale = window.pawns.every((p,i) => {
            const m = new DOMMatrix(getComputedStyle(p.parentElement).transform)
            return Math.abs(Math.hypot(m.a,m.b)*p.height/window.heights[i] - zoom) < .01
        })
        const centered = window.pawns.every(p => {
            const unit = p.closest('.unit')
            const portrait = p.parentElement
            return Math.abs(portrait.offsetLeft + portrait.offsetWidth/2 - unit.offsetWidth/2) < 2
        })
        return Math.abs(box.width / board.clientWidth - box.height / board.clientHeight) < .001 &&
            centered && sameScale && Math.max(...figures) < innerHeight * .405 &&
            Math.abs(film.getBoundingClientRect().width / film.getBoundingClientRect().height - 16/9) < .005 &&
            film.width >= film.getBoundingClientRect().width * devicePixelRatio - 1
    }""")
    page.click("#skipFilm")
    page.wait_for_selector("#report[open]")
    assert "FPS" in locate("#frameStats summary").inner_text()
    assert locate("#frameStats tbody tr").count() >= 2
    assert "第25回" in locate("#frameStats summary").inner_text()
    assert locate("#scene > .far").count() == 1
    page.select_option("#replayVersion", "24")
    page.click("#replay")
    page.wait_for_timeout(700)
    assert page.evaluate("window.pawns.every(p => p.height === 640)")
    page.click("#skipFilm")
    assert "第24回" in locate("#frameStats summary").inner_text()
    assert page.evaluate("window.pawns.every(p => p.height === 640)")
    assert locate("#steps li").count() > 0 and locate("#changes tr").count() == 2 * size
    page.click("#continue")
    assert not locate("body.resolving").count()
    page.wait_for_function("document.querySelector('.round').textContent.includes(' 2 ')")
    assert locate("#progress").inner_text().startswith("0 /")
    page.click("#toggleChat")
    page.fill("#chat input", "試遊メモ")
    page.press("#chat input", "Enter")
    assert "試遊メモ" in locate("#log").inner_text()
    print(f"{width}×{height}　{size}対{size}　宣言・解決・次ラウンドを確認")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" and "Error:" in msg.text else None)
        for args in [(1280, 720, 2), (1024, 670, 6), (1600, 900, 3)]:
            exercise(page, *args)
        browser.close()
        assert not errors, errors
