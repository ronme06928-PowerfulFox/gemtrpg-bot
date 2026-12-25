"""本物のアプリで、画面の配分・視点・矢印・天幕・右の列の開閉を確かめる（計画73 73-4）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
import json
import re

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.formation import OVERLAPS, VIEWS, team
from scripts.battle_board_check.pieces import OUT, open_room
from scripts.ui_room_night_proto.shots import CAVE, ROOT, emit

SKILLS = json.loads((ROOT / "data/cache/skills_cache.json").read_text(encoding="utf-8"))
LONG, LONG2, SHORT = "Ms-06", "Ms-09", "E-00"   # 文が一番長い2つと、追加効果のない技
GRADE = re.compile("有利|不利|拮抗")
BOXES = "() => [...document.querySelectorAll('.map-token, .slot-badge')].map(el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width].map(Math.round); })"
ARROWS = "() => [...new Set([...document.querySelectorAll('#map-arrow-layer .arrow')].map(el => el.classList[1]))].sort()"


def verify(page, base):
    people = team("ally", 4) + team("enemy", 4)
    for char in people:
        char["mp"] = char["maxMp"] = 40
        char["commands"] = "\n".join(SKILLS[key]["チャットパレット"] for key in (LONG, LONG2, SHORT))
    room = open_room(page, base, people, battle_map_data={"background_image": ""},
                     battle_mode="pvp")   # 敵の自動の狙いを混ぜない
    expect(page.locator("#battle-round")).to_have_text("戦闘準備中")
    assert page.evaluate("document.documentElement.scrollHeight <= innerHeight"), "画面が縦にあふれる"
    # 背景を選ぶボタンはGMだけに出る。
    backdrop = page.locator("#battle-bg-settings-btn")
    backdrop.click()
    expect(page.locator('#image-picker-modal[data-pick-type="background"]')).to_be_visible()
    page.evaluate("document.getElementById('image-picker-modal').remove(); window.currentUserAttribute = 'Player'; renderVisualMap()")
    expect(backdrop).to_be_hidden()
    page.evaluate("window.currentUserAttribute = 'GM'; renderVisualMap()")
    expect(backdrop).to_be_visible()
    # 進行の操作は下の帯にあり、右の列は畳んである。
    expect(page.locator("#visual-sidebar")).to_be_hidden()
    page.locator("#battle-session-actions").get_by_role("button", name="戦闘突入").click()
    page.get_by_role("dialog").get_by_role("button", name="戦闘突入").click()
    page.wait_for_function("battleState.combat_phase === 'active'")
    expect(page.locator("#battle-round")).to_have_text("戦闘中")
    emit(page, "request_new_round", {})
    expect(page.locator(".slot-badge")).to_have_count(16, timeout=15000)
    expect(page.locator("#battle-round")).to_have_text("ROUND 1")
    page.wait_for_timeout(300)
    page.wait_for_function("!document.querySelector('.battle-opening')")   # 始まりの演出が終わるまで

    battle, slots = page.evaluate("[BattleStore.state.battle_id, Object.values(BattleStore.state.slots)]")
    badge = lambda key: page.locator(f'.slot-badge[data-slot-id="{key}"]')

    def commit(source, skill, target):
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": battle, "slot_id": source, "skill_id": skill,
                                            "target": {"type": "single_slot", "slot_id": target}})

    # 速い側から狙うと引き寄せでマッチになる。一方的な狙いは、同じか遅い側から向ける。
    allies = sorted((row for row in slots if row["team"] == "ally"), key=lambda row: row["initiative"])
    enemies = sorted((row for row in slots if row["team"] == "enemy"), key=lambda row: row["initiative"])
    c, y = allies[0]["slot_id"], enemies[0]["slot_id"]
    z, b = enemies[-1]["slot_id"], allies[-1]["slot_id"]
    a, x = allies[3]["slot_id"], enemies[1]["slot_id"]
    commit(x, LONG2, a)
    commit(y, SHORT, b)
    commit(a, LONG, x)    # マッチ
    commit(c, SHORT, z)   # 一方攻撃
    page.wait_for_function("Object.values(BattleStore.state.intents).filter(row => row.committed).length >= 4")
    canopy = page.locator("#battle-canopy")

    # 矢印：マッチと味方は常に出る。敵の狙いは触れた時だけ。
    page.mouse.move(700, 300)
    page.wait_for_function(f"({ARROWS})().join() === 'is-ally,is-match'")
    expect(canopy).to_be_hidden()
    badge(b).hover()
    page.wait_for_function(f"({ARROWS})().join() === 'is-ally,is-enemy,is-match'")
    expect(canopy).to_contain_text("敵の狙い")
    toggle = page.locator("#dock-arrow-toggle-icon")
    for label, want in (("全部", "is-ally,is-enemy,is-match"), ("出さない", "is-ally,is-match"), ("触れた時", "is-ally,is-match")):
        toggle.click()
        expect(toggle).to_have_attribute("title", f"敵の狙い：{label}")
        page.wait_for_function(f"want => ({ARROWS})().join() === want", arg=want)

    # 天幕：マッチの予測と威力、長い文は4行までで自動で送る。
    badge(x).hover()
    expect(canopy.locator(".canopy-center b")).to_have_text(GRADE, timeout=8000)
    page.wait_for_function("[...document.querySelectorAll('.canopy-skill strong')].every(el => /^[0-9]/.test(el.textContent))")
    for width, height in VIEWS:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(250)
        badge(x).hover()
        expect(canopy).to_be_visible()
        assert canopy.bounding_box()["height"] <= 78, canopy.bounding_box()
        assert not page.evaluate(OVERLAPS), page.evaluate(OVERLAPS)
        bar = page.evaluate("""() => { const all = [...document.querySelectorAll('#battle-bar button')].filter(el => el.getClientRects().length)
          .map(el => el.getBoundingClientRect()); return all.every((r, i) => r.right <= innerWidth && r.bottom <= innerHeight && (!i || r.left >= all[i - 1].right)); }""")
        assert bar, f"下の帯のボタンが重なるか切れている {width}"
        page.screenshot(path=OUT / f"view-canopy-{width}.png")
    page.wait_for_function("[...document.querySelectorAll('.canopy-fx')].some(el => el.scrollTop > 10)", timeout=9000)
    page.set_viewport_size({"width": VIEWS[0][0], "height": VIEWS[0][1]})
    badge(c).hover()
    expect(canopy.locator(".canopy-center")).to_contain_text("一方攻撃")

    # 視点：ホイールで拡大し、更新が届いても戻らない。⟲で全員が収まる。
    before = page.evaluate(BOXES)
    page.mouse.move(760, 420)
    page.mouse.wheel(0, -300)
    page.wait_for_function("document.querySelector('#map-viewport').classList.contains('is-zoomed')")
    page.wait_for_timeout(200)
    zoomed = page.evaluate(BOXES)
    page.screenshot(path=OUT / "view-zoom.png")
    commit(b, SHORT, y)
    page.wait_for_function("id => BattleStore.state.intents[id]?.committed", arg=b)
    page.wait_for_timeout(200)
    assert page.evaluate(BOXES) == zoomed, "更新で視点が動いた"
    empty = page.evaluate("""() => { const v = document.querySelector('#map-viewport').getBoundingClientRect();
      for (let y = v.top + 100; y < v.bottom - 20; y += 20) for (let x = v.left + 60; x < v.right - 60; x += 20)
        if (document.elementFromPoint(x, y)?.closest('#game-map') && !document.elementFromPoint(x, y).closest('.map-token')) return [x, y]; }""")
    page.mouse.move(*empty)
    page.mouse.down()
    page.mouse.move(empty[0] - 80, empty[1] - 30, steps=5)
    page.mouse.up()
    page.wait_for_timeout(100)
    assert page.evaluate(BOXES) != zoomed, "ドラッグで動かない"
    page.locator("#reset-view-btn").click()
    page.wait_for_function(f"want => JSON.stringify(({BOXES})()) === want", arg=json.dumps(before, separators=(",", ":")))

    # 右の列：畳んでいる間の会話に印が付き、開いても盤面は動かない。
    chat = page.locator("#battle-chat-btn")
    page.evaluate("socket.emit('request_log', {room: currentRoomName, message: 'こんにちは', type: 'chat', user: currentUsername})")
    expect(chat).to_have_attribute("data-unread", "")
    chat.click()
    expect(page.locator("#visual-sidebar")).to_be_visible()
    expect(page.locator("#visual-sidebar")).to_contain_text("こんにちは")
    assert chat.get_attribute("data-unread") is None and page.evaluate(BOXES) == before
    page.screenshot(path=OUT / "view-chat.png")
    chat.click()
    expect(page.locator("#visual-sidebar")).to_be_hidden()

    # 背景：ルームの絵に替えると柱が消える。
    emit(page, "request_update_battle_background", {"imageUrl": CAVE, "scale": 1.0, "offsetX": 0, "offsetY": 0})
    page.wait_for_function("!document.querySelector('#map-viewport').classList.contains('has-pillars')")
    page.wait_for_timeout(400)
    page.mouse.move(700, 300)
    page.screenshot(path=OUT / "view-background.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=args.base, viewport={"width": VIEWS[0][0], "height": VIEWS[0][1]})
        page.set_default_timeout(12000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            verify(page, args.base)
        finally:
            page.screenshot(path=OUT / "last.png")
            browser.close()
    assert not errors, errors
    print("配分・視点・矢印・天幕・右の列 合格", OUT)


if __name__ == "__main__":
    main()
