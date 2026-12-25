"""連撃の試写を再生し、同じ時計で打と衝突の切替位置を検査する。"""
import datetime as dt
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright

from board_url import URL as BASE

URL = BASE + "?party=special"
OUT = Path("_local/battle_board_proto")


def exercise(page, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.clock.install(time=dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc))
    page.goto(URL+"&sample=guard_lose")
    page.wait_for_selector("body.resolving")
    assert page.locator("#sample").input_value() == "guard_lose"
    page.click("#skipFilm")
    page.wait_for_selector("body.resolving", state="detached")
    page.wait_for_selector(".ally .slot")
    page.wait_for_timeout(450)
    assert page.locator("#watchDice").is_visible()
    assert page.locator("#resolve").bounding_box()["x"] < width
    for i, (name, frames) in enumerate([("single_clash",198), ("clash_longest",518),
                                         ("triple_free",294), ("guard_lose",350), ("mass_summation",470)]):
        page.select_option("#sample", name)
        page.clock.pause_at(dt.datetime(2026, 1, 1, 0, i+1, tzinfo=dt.timezone.utc))
        page.evaluate("document.querySelector('#watchDice').click()")
        for j in range(1, 95):
            page.clock.fast_forward(100)
            assert not errors, errors
            if not page.locator("body.resolving").count():
                break
            if "--shots" in sys.argv and width == 1024 and (name,j) in [
                ("mass_summation",57), ("guard_lose",53), ("triple_free",43), ("clash_longest",10)]:
                page.screenshot(path=OUT/(name+".png"))
        assert abs((j-1)*6-frames) <= 6, (name,j)
        page.clock.resume()
        page.wait_for_timeout(350)
    print(width, "OK", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for size in [(1024, 670), (1280, 720), (1920, 1080)]:
            page = browser.new_page()
            exercise(page, *size)
            page.close()
        browser.close()
