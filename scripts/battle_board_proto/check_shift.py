"""第31回。試遊サーバーで解決した記録を、画面の時計だけを進めて再検査する。"""
import datetime as dt

from playwright.sync_api import sync_playwright

from board_url import URL as BASE

URL = BASE + "?party=shift&review=1"


def exercise(page, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    page.set_default_timeout(6000)
    errors, calls = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: calls.append(r.status) if r.url.endswith("/resolve") else None)
    page.clock.install(time=dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc))
    page.goto(URL)
    loc = page.locator
    page.wait_for_selector(".boss .slot")
    page.keyboard.press("Shift")  # 始まりの演出を飛ばす
    page.wait_for_timeout(350)
    home = loc('.ally .portrait').nth(2).bounding_box()
    for n in (1, 2):
        page.click("#fill")
        page.click("#resolve")
        page.wait_for_selector("body.resolving")
        page.click("#skipFilm")
        page.wait_for_selector("#report[open]")
        assert not loc(".field-changes").count()
        page.wait_for_timeout(580)
        page.clock.pause_at(dt.datetime(2026, 1, 1, 0, n, tzinfo=dt.timezone.utc))
        page.evaluate("document.querySelector('#replayChanges').click()")
        assert not loc('.change-mark.down').count()
        seen = set()
        for i in range(92):
            page.clock.fast_forward(100)
            if not loc("body.resolving").count():
                break
            marks = page.evaluate("""() => {
              const shown = [...document.querySelectorAll('.change-mark:not([hidden])')]
              return {
                caption: !!document.querySelector('.change-title'),
                kinds: shown.map(m => m.classList[1]),
                red: getComputedStyle(document.querySelector('.boss .portrait img')).filter.includes('sepia'),
              }
            }""")
            assert not marks['caption']
            kinds = marks['kinds']
            assert ('reinforce' in kinds) == ('summon' in kinds)
            if 'summon' in kinds:
                assert marks['red'] and 'down' not in kinds
            seen.update(kinds)
        page.clock.resume()
        expected = {"phase", "summon", "reserve", "reinforce"} if n == 1 else {"vanish"}
        assert expected <= seen, seen
        page.wait_for_selector("#report[open]")
        page.click("#continue")
        page.wait_for_function("n => document.querySelector('.round').textContent.includes(' '+n+' ')", arg=n+1)
        page.wait_for_timeout(400)
        assert calls == [200] * n and not errors, (calls, errors)
        assert loc(".unit .portrait img.spirit").count() == (1 if n == 1 else 0)
        assert loc(".unit .portrait img.awakened").count() == 1
        after = loc('.ally .portrait').nth(2).bounding_box()
        assert abs(after['x'] - home['x']) < 1 and abs(after['y'] - home['y']) < 1
        assert "ユナ" in loc('.ally .name').nth(2).inner_text()
        print(width, n, sorted(seen), flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for size in [(1024, 670), (1280, 720), (1920, 1080)]:
            page = browser.new_page()
            exercise(page, *size)
            page.close()
        browser.close()
