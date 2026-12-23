"""計画73の宣言をローカルのChromeで実際に操作する。"""
from pathlib import Path

from playwright.sync_api import sync_playwright

PAGE = Path(__file__).resolve().parents[2] / "_local/battle_board_proto/declare.html"


def check(page):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(PAGE.as_uri())
    page.set_default_timeout(4000)

    def slot(n):
        return page.locator(f'[data-slot="{n}"]')

    assert page.input_value("#layout") == "D"
    assert page.locator("#bar").count() == 0
    for width, height in [(900, 720), (940, 700), (1024, 720), (1024, 800), (1280, 720), (1920, 1080)]:
        page.set_viewport_size(dict(width=width, height=height))
        for layout in "ABCD":
            page.select_option("#layout", layout)
            page.locator('[data-skill="S-002"]').hover()
            assert page.is_hidden("#leaf")
            assert page.evaluate("""() => {
              const r = document.querySelector('#cards').getBoundingClientRect()
              return r.left >= 60 && r.bottom <= innerHeight && r.top >= document.querySelector('#board').getBoundingClientRect().bottom
            }"""), (width,layout)
            if layout == "D":
                assert page.evaluate("""() => {
                  const units = [...document.querySelectorAll('.stats')].map(e => e.getBoundingClientRect())
                  const bottom = document.querySelector('#board').getBoundingClientRect().bottom
                  return units.every((r,i) => r.bottom <= bottom && r.left >= 0 && r.right <= innerWidth &&
                    units.every((b,j) => i === j || r.right <= b.left || r.left >= b.right))
                }""")
            assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
              [...document.querySelectorAll('[data-slot]')].every(b => {
                const r=b.getBoundingClientRect()
                return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
              })""")
    page.set_viewport_size(dict(width=1024, height=800))
    guard = page.locator(".unit").nth(1)
    slot(7).hover()
    assert page.is_visible("#leaf")
    assert "番兵" in page.inner_text("#leaf") and "リュカ" in page.inner_text("#leaf")
    page.keyboard.press("r")
    assert "月影斬り" in page.inner_text("#inspect")
    page.keyboard.press("Escape")
    slot("X").hover()
    assert page.is_hidden("#leaf")
    page.locator('[data-skill="S-002"]').first.hover()
    assert page.is_hidden("#leaf")
    assert "3→1" in page.inner_text(".chosen .name")
    text = page.locator('[data-text="S-002"]')
    assert len(text.inner_text()) > 300
    assert abs(text.bounding_box()["width"] - page.locator('[data-text="S-001"]').bounding_box()["width"]) < 1
    assert "物理" in page.inner_text('[data-skill="S-001"]')
    assert page.locator(".rail:visible").count() >= 1
    text.evaluate("e => e.scrollTop=e.scrollHeight")
    assert text.evaluate("e => e.scrollTop > 0 && e.scrollTop + e.clientHeight >= e.scrollHeight-1")
    text.click()
    assert page.locator(".pick").count() == 0
    if page.is_hidden("#chat"):
        page.click("#toggleChat")
    page.fill("#compose","作戦の相談")
    page.click("#phaseSwitch")
    page.wait_for_selector("#resolution canvas")
    assert page.is_hidden("#chat") and not page.is_visible("#cards")
    page.click("#toggleChat")
    assert page.input_value("#compose") == "作戦の相談"
    page.click("#phaseSwitch")
    assert page.is_visible("#chat") and page.is_visible("#cards")
    page.click("#toggleChat")
    assert guard.locator(".states img").count() == 5
    guard.locator(".stats").click()
    page.mouse.move(5, 5)
    assert "凝魔・血漿" in page.inner_text("#inspect")
    for tab in ("passive","buff"):
        page.click(f'[data-view="{tab}"]')
        assert page.locator("#effects article").count() >= 1
    assert "残り" in page.inner_text("#effects")
    assert page.is_hidden("#cards")
    page.keyboard.press("Escape")
    assert page.is_hidden("#inspect")
    page.locator('[data-skill="S-002"]').first.click()
    slot(7).click()
    assert page.locator(".saved.matched").count() == 1
    page.click("#advance")
    assert page.locator('[data-skill="S-002"]').first.is_disabled()
    slot(8).click()
    slot(3).click()
    assert page.is_enabled("#commit")
    page.click("#clear")
    assert "速度 7" in page.inner_text("#hint")
    page.click("#undo")
    assert page.locator('[data-skill="S-002"]').first.is_enabled()
    page.locator('[data-skill="S-001"]').first.hover()
    assert "23→21" in page.inner_text(".chosen .mp")
    page.locator("header").hover()
    assert "23/40" in page.inner_text(".chosen .mp")
    slot(8).hover()
    page.mouse.down()
    slot(7).hover()
    assert page.locator(".draft.matched").count() == 1
    page.mouse.up()
    assert "マッチ" in page.inner_text("#hint")
    assert "番兵" in page.inner_text("#hint")
    assert page.is_hidden("#commit")
    page.locator('[data-skill="S-001"]').first.click()
    assert page.is_hidden("#commit")
    assert page.locator(".saved").count() == 1
    assert page.locator(".saved.matched").count() == 1
    assert "23→21" in page.inner_text(".chosen .mp")
    page.click("#advance")
    assert slot(5).evaluate("e => e.classList.contains('active')")
    page.select_option("#layout", "A")
    slot(5).drag_to(slot(7))
    assert page.locator(".draft.matched").count() == 0
    assert "一方攻撃" in page.inner_text("#hint")
    slot(4).click()
    page.locator('[data-skill="S-001"]').first.click()
    slot("X").click()
    assert page.locator(".saved").count() == 2
    slot(4).hover()
    page.mouse.down()
    page.mouse.move(530, 260, steps=5)
    page.keyboard.press("Escape")
    page.mouse.up()
    assert "斥候" in page.inner_text("#hint")
    slot(8).click()
    page.click("#undo")
    assert page.locator(".saved").count() == 1
    slot(4).click()
    page.click("#undo")
    slot(8).drag_to(slot(4))
    page.locator('[data-skill="S-004"]').first.click()
    assert page.locator(".saved").count() == 1
    assert "ミレイ" in page.inner_text("#hint")
    slot(5).click()
    page.fill("#search", "紅蓮")
    page.locator('[data-skill="S-005"]').first.click()
    page.fill("#search", "")
    assert page.locator(".draft").count() == 2
    page.click("#commit")
    assert page.locator(".saved").count() == 3
    page.click("#expand")
    assert len(page.inner_text('[data-text="S-002"]')) > 300
    assert page.is_visible("#tray.open")
    page.click('[data-pin="S-002"]')
    page.select_option("#filter", "pin")
    assert page.locator(".card").count() == 1
    page.click("#expand")
    page.select_option("#count", "500")
    page.fill("#search", "S-500")
    page.locator('[data-skill="S-500"]').first.click()
    page.select_option("#layout","D")
    page.select_option("#count","1200")
    page.select_option("#category","回避")
    assert "回避" in page.inner_text(".card")
    page.select_option("#category","")
    for size in ("3","4"):
        page.select_option("#party", size)
        assert page.locator(".unit").count() == 2 * int(size)
        for width in (900,1280,1920):
            page.set_viewport_size(dict(width=width,height=720))
            for _ in range(2):
                page.click("#toggleChat")
                assert page.evaluate("""() => {
                  const b = document.querySelector('#board').getBoundingClientRect()
                  const nodes = [...document.querySelectorAll('.slot,.stats')]
                  return nodes.every(e => {
                    const r = e.getBoundingClientRect()
                    return r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom &&
                      e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
                  })
                }"""), (size,width)
    slot(16).drag_to(slot(15))
    page.locator('[data-skill="S-001"]').first.click()
    assert "速度 15" in page.inner_text("#hint")
    page.select_option("#party","2")
    assert page.locator(".unit").count() == 4
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        check(browser.new_page(offline=True))
        browser.close()
        print("宣言の操作と表示を確認しました")
