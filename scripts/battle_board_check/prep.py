"""本物のアプリにGMとプレイヤーで入り、戦闘準備の入れ替え・整列・ボスを確かめる（計画73 73-3）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
import re
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.formation import team
from scripts.battle_board_check.pieces import OUT, open_room
from scripts.ui_room_night_proto.shots import emit, post

SPOTS = """() => Object.fromEntries([...document.querySelectorAll('.map-token')]
  .map(el => [el.dataset.id, [el.style.left, el.style.top, el.style.width]]))"""


def verify(browser, base):
    errors = []

    def window():
        page = browser.new_context(base_url=base, viewport={"width": 1536, "height": 730}).new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        return page

    gm, player = window(), window()
    tag = uuid4().hex[:8]
    name = f"ミレイ{tag}"
    user = post(player, "/api/register", {"login_name": f"prep{tag}", "password": uuid4().hex, "display_name": name})
    people = team("ally", 4) + team("enemy", 3)
    owners = {char["id"]: "GM" for char in people}
    owners["ally1"] = name
    room = open_room(gm, base, people)
    state = gm.evaluate("battleState")
    for char in state["characters"]:
        if char["id"] == "ally1":
            char.update(owner=name, owner_id=user["user_id"])
    post(gm, "/save_room", {"room_name": room, "state": state | {"character_owners": owners}})
    gm.reload()
    gm.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
    gm.evaluate("name => joinRoom(name, null, {role: 'GM', gmPin: ''})", room)
    player.goto(base + "/#sessions")
    player.wait_for_function("window.socket?.connected")
    player.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
    for page in (gm, player):
        expect(page.locator(".map-token")).to_have_count(7)
        page.locator(".app-loading").wait_for(state="hidden")

    piece = lambda page, key: page.locator(f'.map-token[data-id="{key}"]')
    bar = lambda page, label: page.locator(".prep-bar").get_by_role("button", name=label)
    body = {"x": 50, "y": 100}

    def order(want, side="ally"):
        """両方の画面で、並びの番号と場所が同じになるのを待つ。"""
        for page in (gm, player):
            page.wait_for_function("""([side, want]) => battleState.characters.filter(c => c.type === side)
              .sort((a, b) => a.post - b.post).map(c => c.id.slice(-1)).join('') === want""", arg=[side, want])
        gm.wait_for_timeout(100)
        assert gm.evaluate(SPOTS) == player.evaluate(SPOTS), "GMとプレイヤーで場所が違う"

    order("0123")
    expect(bar(player, "整列")).to_be_hidden()
    expect(bar(gm, "♛ ボスに指定")).to_be_disabled()

    # プレイヤー：自分の駒をドラッグ、他人の駒は動かない、押して選ぶ
    piece(player, "ally1").drag_to(piece(player, "ally3"), source_position=body, target_position=body)
    order("0321")
    expect(gm.locator(".app-notice").last).to_contain_text("味方2 ⇄ 味方4")
    piece(player, "ally0").drag_to(piece(player, "ally3"), source_position=body, target_position=body)
    piece(player, "ally0").click(position=body)
    expect(player.locator(".is-picked")).to_have_count(0)
    piece(player, "ally1").click(position=body)
    expect(piece(player, "ally1")).to_have_class(re.compile("is-picked"))
    piece(player, "enemy0").click(position=body)
    piece(player, "ally0").click(position=body)
    order("1320")

    # 断られる操作：別の陣営へのドラッグ
    piece(player, "ally1").drag_to(piece(player, "enemy0"), source_position=body, target_position=body)
    expect(player.locator(".app-notice").last).to_contain_text("同じ陣営")
    order("1320")

    # 拡大した盤面でも、手元の駒はポインターに付いてくる
    gm.mouse.move(600, 400)
    gm.mouse.wheel(0, -270)
    gm.wait_for_function("document.querySelector('#map-viewport').classList.contains('is-zoomed')")
    box = piece(gm, "ally3").bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    gm.mouse.move(x, y)
    gm.mouse.down()
    gm.mouse.move(x + 60, y + 30, steps=4)
    moved = piece(gm, "ally3").bounding_box()
    assert abs(moved["x"] - box["x"] - 60) < 2 and abs(moved["y"] - box["y"] - 30) < 2, (box, moved)
    gm.mouse.up()
    gm.locator("#reset-view-btn").click()
    order("1320")

    # GM：ボスの指定、ほかの敵との入れ替え、整列、解除
    piece(gm, "enemy2").click(position=body)
    gm.screenshot(path=OUT / "prep-gm.png")
    bar(gm, "♛ ボスに指定").click()
    order("210", "enemy")
    for page in (gm, player):
        expect(page.locator(".is-boss")).to_have_attribute("data-id", "enemy2")
    player.screenshot(path=OUT / "prep-boss-player.png")
    piece(gm, "enemy1").drag_to(piece(gm, "enemy2"), source_position=body, target_position=body)
    order("120", "enemy")
    expect(player.locator(".is-boss")).to_have_attribute("data-id", "enemy1")
    bar(gm, "整列").click()
    order("102", "enemy")
    order("0123")

    # ダブルクリックは詳細を開き、選んだままにしない
    piece(gm, "ally2").dblclick(position=body)
    expect(gm.locator("#battle-detail")).to_be_visible()
    gm.keyboard.press("Escape")
    expect(gm.locator("#battle-detail")).to_be_hidden()
    expect(gm.locator(".is-picked")).to_have_count(0)

    # 探索へ行って戻る・入り直す
    emit(gm, "request_change_mode", {"mode": "exploration"})
    expect(gm.locator("#exploration-viewport")).to_be_visible()
    emit(gm, "request_change_mode", {"mode": "battle"})
    expect(gm.locator("#map-viewport")).to_be_visible()
    player.reload()
    player.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
    player.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
    player.locator(".app-loading").wait_for(state="hidden")
    expect(player.locator(".is-boss")).to_have_attribute("data-id", "enemy1")
    order("102", "enemy")

    # 戦闘に入ると帯が消え、場所が決まる。終わると戻る
    emit(gm, "request_combat_enter", {})
    for page in (gm, player):
        expect(page.locator(".prep-bar")).to_be_hidden()
        expect(page.locator(".is-movable")).to_have_count(0)
    piece(player, "ally1").drag_to(piece(player, "ally3"), source_position=body, target_position=body)
    emit(player, "request_swap_posts", {"character_id": "ally1", "other_id": "ally3"})
    expect(player.locator(".app-notice").last).to_contain_text("戦闘準備の間だけ")
    order("0123")
    emit(gm, "request_state_update", {"charId": "enemy1", "statName": "HP", "newValue": 0})
    expect(gm.locator(".is-boss")).to_have_count(0)
    gm.wait_for_timeout(300)
    before = gm.evaluate(SPOTS)
    emit(gm, "request_combat_conclude", {"outcome": "VICTORY"})
    expect(gm.locator(".prep-bar")).to_be_visible(timeout=15000)
    assert before["enemy0"], before
    assert not errors, errors
    print("入れ替え・整列・ボス・往復・再入室・戦闘中の拒否 合格", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--disable-gpu"])
        verify(browser, args.base)
        browser.close()


if __name__ == "__main__":
    main()
