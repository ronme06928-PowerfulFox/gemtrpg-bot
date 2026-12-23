"""計画73の単体HTMLをネットワークなしで確認する。"""
from pathlib import Path

from playwright.sync_api import sync_playwright

PAGE = Path(__file__).resolve().parents[2] / "_local/battle_board_proto/index.html"


def check(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(PAGE.as_uri())
    page.wait_for_selector("body[data-ready]", timeout=8000)
    assert page.locator('[data-mode="C"]').get_attribute("aria-pressed") == "true"
    assert page.locator("#sequence").input_value() == "responses"
    for name in ("防御成功", "防御失敗", "回避成功", "回避失敗", "引き分け", "一方攻撃"):
        page.locator(f'[data-point="{name}"]').click()
        page.locator("#seek").evaluate("""e => {
            for (let i = 0; i < 155; i += 5) {
                e.value = Number(e.value) + 5
                e.dispatchEvent(new Event('input'))
            }
        }""")
    page.locator("#sequence").select_option("shatter")
    assert page.locator("#seek").input_value() == "0"
    for name in ("マッチ進行①", "破砕②", "破砕③", "命中④"):
        page.locator(f'[data-point="{name}"]').click()
        here = page.locator("canvas").screenshot()
        page.keyboard.press("ArrowLeft")
        page.keyboard.press("ArrowRight")
        assert here == page.locator("canvas").screenshot()
    page.locator('[data-point="破砕②"]').click()
    broken = page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("plain")
    assert broken != page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("early")
    page.locator('[data-point="追跡①"]').click()
    early = page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("quick")
    assert page.locator("#seek").get_attribute("max") == "1280"
    assert early != page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("dash")
    page.locator("#seek").evaluate("(e)=>{e.value=152;e.dispatchEvent(new Event('input'))}")
    rolling = page.locator("canvas").screenshot()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowLeft")
    assert rolling == page.locator("canvas").screenshot()
    page.locator('[data-point="対決②"]').click()
    duel = page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("pursuit")
    assert duel != page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("dash")
    assert duel == page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("early")
    page.locator("#sequence").select_option("shatter")
    page.locator('[data-point="全景"]').click()
    page.locator("#rate").select_option("1.5")
    page.locator("#play").click()
    page.wait_for_function('document.querySelector("#seek").value === "1360"')
    assert "第2ラウンド" in page.locator("#pair").text_content()
    for name in ("マッチ進行②", "マッチ進行③", "命中④", "戦闘後", "次の陣形"):
        page.locator(f'[data-point="{name}"]').click()
        here = page.locator("canvas").screenshot()
        page.keyboard.press("ArrowLeft")
        page.keyboard.press("ArrowRight")
        assert here == page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("linked")
    page.locator("#play").click()
    for i in range(1, 5):
        page.wait_for_function(f'document.querySelector("#pair").textContent.startsWith("第{i}戦")', timeout=7000)
    page.wait_for_function('document.querySelector("#play").ariaPressed === "false"', timeout=7000)
    assert page.locator("#seek").input_value() == "1244"
    assert page.locator("#pair").text_content() == "全4マッチ終了"
    for width, height in ((1024, 800), (1280, 720), (1920, 1080)):
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth
            && document.querySelector('#controls').getBoundingClientRect().bottom <= innerHeight+1""")
    page.locator('[data-point="再戦"]').click()
    compact = page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("reset")
    assert compact != page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("linked")
    assert compact == page.locator("canvas").screenshot()
    for name in ("相手交代", "総交代", "再戦", "命中④"):
        page.locator(f'[data-point="{name}"]').click()
        here = page.locator("canvas").screenshot()
        page.keyboard.press("ArrowLeft")
        page.keyboard.press("ArrowRight")
        assert here == page.locator("canvas").screenshot()
    page.locator("#sequence").select_option("single")
    for mode in "ABC":
        page.locator(f'[data-mode="{mode}"]').click()
        page.locator('[data-point="命中"]').click()
        original = page.locator("canvas").screenshot()
        page.keyboard.press("ArrowLeft")
        assert original != page.locator("canvas").screenshot()
        page.keyboard.press("ArrowRight")
        assert original == page.locator("canvas").screenshot()
        page.keyboard.press("Home")
        assert page.locator("#seek").input_value() == "0"
        page.keyboard.press("End")
        assert page.locator("#seek").input_value() == ("426" if mode == "C" else "348")
    for name in ("enemy", "swap", "triple", "short"):
        page.locator("#" + name).click()
    page.locator('[data-point="命中 3"]').click()
    assert page.locator("#seek").input_value() == "408"
    page.locator("#short").click()
    assert page.locator("#seek").input_value() == "486"
    page.locator("#swap").click()
    page.locator("#rate").select_option("1.5")
    page.locator("#play").click()
    page.wait_for_function("document.querySelector('#seek').value==='642'")
    assert page.locator("#play").get_attribute("aria-pressed") == "false"
    page.locator("#restart").click()
    page.wait_for_function("Number(document.querySelector('#seek').value)>10")
    page.keyboard.press("Space")
    assert page.locator("#play").get_attribute("aria-pressed") == "false"
    page.locator("#cinema").click()
    assert not page.locator("#controls").is_visible()
    page.keyboard.press("Escape")
    assert page.locator("#controls").is_visible()
    page.locator("#next").click()
    page.locator("#play").click()
    page.wait_for_function("Number(document.querySelector('#seek').value)>20")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        check(browser.new_page(offline=True))
        browser.close()
        print("計画73の画面・往復シーク・操作を確認しました")
