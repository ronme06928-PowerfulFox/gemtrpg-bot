"""第33回の対象指定、即時消費、再生、非公開表示。"""
import sys

from playwright.sync_api import sync_playwright

from board_url import URL as BASE

URL = BASE + "?party="


def exercise(page, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    page.set_default_timeout(4000)
    errors, calls = [], []
    page.on("pageerror", lambda e: (errors.append(str(e)), print(str(e), flush=True)))
    page.on("request", lambda r: calls.append(r.url.split("/")[-1]))
    page.goto(URL+"special")
    page.wait_for_selector(".ally .slot")
    page.wait_for_timeout(450)
    loc = page.locator
    if "--shots" in sys.argv and width == 1024:
        page.screenshot(path="_local/battle_board_proto/special33.png")
    for name in ["rain", "sum", "rest", "light", "heal"]:
        button = loc(f'.cards [data-skill="{name}"]')
        if not button.count():
            page.click("#fanNext")
        button.hover()
        assert loc("#pairReadout .pair-skill").count() == 1
        assert loc("#pairReadout .pair-skill:first-child b").inner_text() == button.locator("b").inner_text()
        button.click()
        if name in ("rain", "sum"):
            assert loc("#paths .matched").count() == 2
        if name == "heal":
            assert loc(".ally .slot.valid").count()
            loc(".enemy .slot").first.click()
            assert not loc(".slot.done").count()
            loc(".ally .slot.valid:not(.active)").first.click()
        assert loc(".ally .slot.done").count() == 1, name
        if name != "heal":
            page.click("#undo")
        if not loc("#fanPrev").is_disabled():
            page.click("#fanPrev")
    loc("#dock button").first.click()
    page.click('[data-supply="1"]')
    assert "月影の祈り" in loc(".quick-row section").inner_text()
    loc("#dock button").nth(1).click()
    assert "青晶の小瓶" in loc(".quick-row section").inner_text()
    page.keyboard.press("Escape")
    assert loc(".fan").count()
    for index in (0, 1):
        dock = loc("#dock button").nth(index)
        dock.click()
        assert not loc("#quickUse").count()
        assert loc(".supply").count() == 2 and not loc(".fan").count()
        if "--shots" in sys.argv and width == 1024 and index == 0:
            page.screenshot(path="_local/battle_board_proto/quick33.png")
        page.click("#useNow")
        assert loc("#useNow").is_disabled()
        page.click("#backHand")
        assert loc(".fan").count()
        assert loc(".ally .slot.done").count() == 1
    page.click("#undo")
    page.click("#fill")
    assert loc("#paths .matched").count() == 5
    assert loc(".slot.done").count() == 6
    page.click("#resolve")
    page.wait_for_selector("body.resolving")
    page.wait_for_timeout(1350)
    page.click("#pauseFilm")
    if "--shots" in sys.argv and width == 1024:
        page.screenshot(path="_local/battle_board_proto/field33.png")
    page.click("#skipFilm")
    before = loc("#steps").inner_text()
    assert "追加" not in before and "能力補正" not in before and "第1打　HP −10" in before and "第2打　HP −13" in before, before
    assert "マッチ" in before and "一方攻撃" in before and "阻止" in before and "引き分け" in before and before.count("蒼天の槍") == 3
    page.click("#replay")
    page.select_option("#filmRate", "3")
    page.wait_for_selector("#report[open]", timeout=24000)
    assert before == loc("#steps").inner_text()
    assert not errors and "resolve" not in calls and "odds" not in calls, (errors, calls)
    page.goto(URL+"pvp")
    page.wait_for_selector(".enemy .slot")
    loc(".enemy .slot").first.hover()
    page.click("#fill")
    page.wait_for_timeout(350)
    assert not loc(".odds, #paths .matched, #paths .foe").count()
    loc(".ally .slot.done").first.hover()
    assert loc("#pairReadout .pair-skill:first-child").is_visible()
    assert not loc("#pairReadout .pair-skill:last-child").count()
    loc(".enemy .slot").first.click(button="right")
    assert loc("#detail").is_visible() and "非公開" in loc("#detail .kit").inner_text()
    assert loc("#skillPop").is_hidden() and not loc(".declared-speed").count()
    page.click("#detail .close")
    page.wait_for_timeout(450)
    assert "odds" not in calls
    page.click("#resolve")
    page.click("#skipFilm")
    page.wait_for_function("document.querySelector('.round').textContent.includes(' 2 ')")
    assert not errors and calls.count("resolve") == 1, (errors, calls)
    print(width, "OK", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for size in [(1024, 670), (1280, 720), (1920, 1080)]:
            page = browser.new_page()
            exercise(page, *size)
            page.close()
        browser.close()
