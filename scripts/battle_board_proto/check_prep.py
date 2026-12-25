"""第32・37回の準備、GMとプレイヤーの入れ替え、探索往復、解決後の配置を検査する。"""
from playwright.sync_api import sync_playwright

from board_url import URL


def exercise(page, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    page.set_default_timeout(4500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?party=prep")
    page.wait_for_selector("#prep[open]")
    if width == 1024:
        page.screenshot(path="_local/battle_board_proto/prep32.png")
    a = page.locator(".piece.ally")
    enemy = page.locator(".piece.enemy")
    def x(button):
        return round(button.bounding_box()["x"])

    first, second = a.nth(0), a.nth(1)
    home = x(first)
    seats = [x(a.nth(i)) for i in range(4)]
    page.select_option("#viewer", index=2)
    if width == 1024:
        page.screenshot(path="_local/battle_board_proto/prep37.png")
    for gm_only in ("#roam", "#resetSeats", "#crown", "#enter"):
        assert page.locator(gm_only).is_hidden(), gm_only
    first.drag_to(a.nth(2))
    first.click()
    assert "自分の駒" in page.locator("#prep [role=status]").inner_text()
    second.click()
    enemy.first.click()
    assert [x(a.nth(i)) for i in range(4)] == seats
    page.keyboard.press("Escape")
    assert page.locator("#prep[open]").is_visible()
    first.click()
    assert "⇄" in page.locator("#prep [role=status]").inner_text()
    assert [x(first), x(second)] == [seats[1], seats[0]]
    page.select_option("#viewer", index=3)
    a.nth(2).drag_to(second)
    assert [x(a.nth(2)), x(second)] == [seats[0], seats[2]]
    page.select_option("#viewer", "gm")
    page.click("#resetSeats")
    assert [x(a.nth(i)) for i in range(4)] == seats
    page.click("#roam")
    initial = x(first)
    page.click("#enter")
    first.drag_to(second)
    assert x(second) == home
    page.click("#resetSeats")
    assert x(first) == home
    first.click()
    enemy.first.click()
    assert x(first) == home
    second.click()
    assert x(second) == home
    enemy.nth(1).click()
    page.click("#crown")
    boss = enemy.nth(1).inner_text().strip("♛ ")
    assert page.locator(".piece.large").inner_text().endswith(boss)
    page.click("#roam")
    assert x(first) == initial
    first.drag_to(page.locator(".ground"), target_position=dict(x=200, y=150))
    moved = x(first)
    assert moved < 230
    page.click("#enter")
    assert x(second) == home
    page.click("#enter")
    page.wait_for_selector(".boss .slot")
    assert boss in page.locator(".boss .name").inner_text()
    assert x(page.locator(".ally.unit").nth(1)) > x(page.locator(".ally.unit").first)
    page.click("#fill")
    page.click("#explore")
    assert x(first) == moved
    page.click("#enter")
    assert page.locator("#resolve").is_enabled()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("#resolve")
    page.wait_for_selector("body.resolving")
    page.wait_for_timeout(750)
    page.click("#skipFilm")
    page.wait_for_function("document.querySelector('.round').textContent.includes(' 2 ')")
    assert boss in page.locator(".boss .name").inner_text()
    assert not errors, errors
    print(width, "OK", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for size in [(1024, 670), (1280, 720), (1920, 1080)]:
            page = browser.new_page()
            exercise(page, *size)
            page.close()
        browser.close()
