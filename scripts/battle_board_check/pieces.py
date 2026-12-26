"""本物のアプリで盤面の駒を確かめて撮る（計画73 73-1・73-2）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from scripts.ui_room_night_proto.shots import CAVE, ROOT, emit, post

OUT = ROOT / "_local/battle_board_check"
HERO, HEROINE, WOLF, IMP = (f"/static/images/characters/{name}.png"
                            for name in ("男冒険者", "女冒険者", "人狼型シュラーカー", "小人型シュラーカー"))
FOREIGN = "https://picture.invalid/hero.png"   # 画素を読む許可がない絵の代わり


def states(**values):
    return [{"name": name, "value": value} for name, value in values.items()]


def actor(key, side, post, name, image, hp=40, **extra):
    return {"id": key, "name": name, "type": side, "post": post, "image": image, "hp": hp, "maxHp": 40,
            "mp": 12, "maxMp": 20, "states": states(FP=3), "params": [{"label": "速度", "value": 2}],
            "commands": "2d6 【Ps-01 斬撃】", "special_buffs": [], "flags": {}, "inventory": {}, **extra}


def cast():
    many = states(FP=12, 出血=5, 破裂=3, 亀裂=11, 戦慄=2, 荊棘=4)
    return [
        actor("plain", "ally", 0, "リオ", HERO),
        actor("long", "ally", 1, "とても長い名前の冒険者アレクサンドラ", HEROINE, hp=123, maxHp=130, states=many,
              special_buffs=[{"name": "凝魔", "count": 2, "variant": "blood_plasma"}]),
        actor("solid", "ally", 2, "背景つき", CAVE, hp=28),
        actor("none", "ally", 3, "画像なし", "", hp=10),
        actor("low", "enemy", 0, "晶牙の人狼", WOLF, hp=7, states=states(FP=1, 出血=2)),
        actor("still", "enemy", 1, "動けない小人", IMP,
              special_buffs=[{"buff_id": "Bu-04", "name": "行動不能", "delay": 0, "lasting": 2}]),
        actor("foreign", "enemy", 2, "外部の絵", FOREIGN),
        actor("broken", "enemy", 3, "<b>読めない絵</b>", "/static/images/missing.png"),
    ]


def open_room(page, base, people=None, shown=None, **state):
    tag = uuid4().hex[:8]
    room = f"駒の確認 {tag}"
    user = post(page, "/api/register", {"login_name": f"piece{tag}", "password": uuid4().hex, "display_name": "GM"})
    created = post(page, "/create_room", {"room_name": room, "gm_pin": "5219"})
    people = [char | {"owner": "GM", "owner_id": user["user_id"]} for char in people or cast()]
    post(page, "/save_room", {"room_name": room, "state": created["state"] | {
        "characters": people, "character_owners": {char["id"]: "GM" for char in people},
        "mode": "battle", "battle_mode": "pve", "battle_map_data": {"background_image": CAVE}, **state}})
    page.goto(base + "/#sessions")
    page.wait_for_function("window.socket?.connected")
    page.evaluate("name => joinRoom(name, null, {role: 'GM', gmPin: ''})", room)
    expect(page.locator(".map-token")).to_have_count(shown or len(people))
    page.locator(".app-loading").wait_for(state="hidden")
    return room


def change(page, key, stat, value):
    emit_change = "([id, stat, value]) => socket.emit('request_state_update', {room: currentRoomName, charId: id, statName: stat, newValue: value})"
    page.evaluate(emit_change, [key, stat, value])


def verify(page, base):
    # Playwright は許可のヘッダーを自動で足すので、画素を読む側の要求だけを落とす。
    page.route(FOREIGN, lambda route: route.abort() if "origin" in route.request.headers else route.fulfill(
        path=str(ROOT / HERO.lstrip("/")), content_type="image/png"))
    open_room(page, base)
    piece = lambda key: page.locator(f'.map-token[data-id="{key}"]')
    number = lambda key: piece(key).locator(".piece-hp .piece-number")
    kinds = {"plain": None, "long": None, "low": None, "still": None,
             "solid": "plate", "foreign": "plate", "none": "initial", "broken": "initial"}
    page.wait_for_function("[...document.querySelectorAll('.piece-portrait')].every(box => box.dataset.kind)")
    seen = {key: piece(key).locator(".piece-portrait").get_attribute("data-kind") for key in kinds}
    print("絵の見分け", seen)
    assert all(want is None or seen[key] == want for key, want in kinds.items()), seen
    # 絵そのものを切ると縮小が粗くなるので、はみ出しは縁の側で隠す。
    expect(piece("solid").locator(".piece-frame")).to_have_css("overflow", "hidden")
    expect(piece("solid").locator(".piece-frame img")).to_have_css("overflow", "visible")
    expect(piece("broken").locator(".piece-name")).to_have_text("<b>読めない絵</b>")

    boxes = page.evaluate("""() => [...document.querySelectorAll('.map-token')].map(el => {
        const info = el.querySelector('.piece-info'), portrait = el.querySelector('.piece-portrait');
        return [el.dataset.id, info.offsetWidth, info.offsetHeight, portrait.offsetHeight,
          info.querySelector('.piece-states').scrollWidth, portrait.firstElementChild.offsetHeight];
    })""")
    print("寸法", boxes)
    assert all(row[1] == 112 and row[2] == 46 and row[3] == row[5] and row[4] <= 112 for row in boxes), boxes

    for width, height in ((1536, 860), (1280, 720)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(200)
        page.screenshot(path=OUT / f"pieces-{width}.png")

    page.evaluate("""() => {
        window.pieceMoves = [];
        document.addEventListener('animationstart', e => e.target.closest?.('.map-token')
          && pieceMoves.push([e.target.closest('.map-token').dataset.id, e.animationName]));
    }""")
    change(page, "plain", "HP", 31)
    expect(number("plain")).to_have_text("31")
    page.wait_for_function("pieceMoves.some(([id, name]) => id === 'plain' && name === 'piece-shake')")
    expect(number("plain")).not_to_have_class("piece-number is-hit")
    page.evaluate("pieceMoves.length = 0")
    change(page, "plain", "HP", 36)
    expect(number("plain")).to_have_text("36")
    change(page, "plain", "出血", 4)
    expect(piece("plain").locator(".piece-state")).to_have_count(1)
    page.wait_for_timeout(900)
    moves = page.evaluate("pieceMoves")
    assert not any(name == "piece-shake" for _, name in moves), moves
    assert sum(name == "piece-shine" for _, name in moves) == 1, moves

    # 駒はドラッグでは動かない。ダブルクリックで詳細を開く。
    before = piece("plain").bounding_box()
    page.mouse.move(before["x"] + 30, before["y"] + 80)
    page.mouse.down()
    page.mouse.move(before["x"] + 90, before["y"] + 110, steps=5)
    page.mouse.up()
    page.wait_for_timeout(300)
    assert piece("plain").bounding_box() == before
    piece("plain").dblclick(position={"x": 50, "y": 90})
    expect(page.locator("#battle-detail")).to_be_visible()
    page.locator("#battle-detail [data-close]").click()

    # ラウンドを始めると、速度のスロットが立ち絵の頭の上に出る。
    emit(page, "request_combat_enter", {})
    emit(page, "request_new_round", {})
    expect(piece("plain").locator(".slot-badge").first).to_be_visible(timeout=15000)
    page.wait_for_timeout(300)
    page.wait_for_function("!document.querySelector('.battle-opening')")   # 始まりの演出が終わるまで
    gaps = page.evaluate("""() => [...document.querySelectorAll('.map-token')].filter(el => el.querySelector('.slot-badge'))
        .map(el => el.querySelector('.piece-portrait').getBoundingClientRect().top
          - el.querySelector('.slot-badge').getBoundingClientRect().bottom)""")
    print("速度と頭の間", gaps)
    assert gaps and all(0 <= gap < 8 for gap in gaps), gaps
    page.screenshot(path=OUT / "round.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=args.base, viewport={"width": 1536, "height": 860})
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            verify(page, args.base)
        finally:
            page.screenshot(path=OUT / "last.png")
            browser.close()
    assert not errors, errors
    print("合格", OUT)


if __name__ == "__main__":
    main()
