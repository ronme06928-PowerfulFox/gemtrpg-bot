"""Play one round with two browser sessions on the disposable app database."""

import argparse
import sys
from urllib.parse import urlencode
from uuid import uuid4

from playwright.sync_api import expect

from scripts.hollow_data_proto.check_app import ROOT, api, click, launch_and_verify, register
from scripts.hollow_run_check import choose, choose_map, command, create_owned, enter_room, library


def verify(browser):
    tag = uuid4().hex[:6]
    host, player = [register(browser, name + tag) for name in ("Rio", "Nagi")]
    errors, photos = [], {}
    room_name = "青晶坑・戦闘確認 " + tag
    code = api(host, "POST", "/api/hollow/rooms", room_name=room_name)["join_code"]
    api(player, "POST", "/api/join_room_by_code", room_name=room_name, join_code=code, play_mode="hollow")
    host_id = api(host, "GET", "/api/get_session_user")["user_id"]
    player_id = api(player, "GET", "/api/get_session_user")["user_id"]
    skill = api(host, "GET", "/api/get_skill_data")["Ps-01"]["チャットパレット"]
    author = register(browser, "BattleAuthor" + tag, author=True)
    for foe in library(author, tag):
        api(author, "PUT", f"/api/units/unit/{foe['entry_id']}",
            payload={**foe["payload"], "hp": 500}, base_revision=foe["revision"])
    owned = {key: create_owned(page, name, skill, hp=80, strength=3, portrait=portrait)
             for key, page, name, portrait in (("host", host, "岩牙", "男冒険者"),
                                                ("player", player, "晶殻", "女冒険者"),
                                                ("proxy", player, "夜風", "男冒険者"))}
    for page in (host, player):
        page.on("pageerror", lambda error: errors.append(str(error)))
        enter_room(page, room_name)
    command(host, "hollow_party_add_owned", owned_ids=[owned["host"]])
    command(player, "hollow_party_add_owned", owned_ids=[owned["player"], owned["proxy"]])
    def state():
        return api(host, "GET", "/load_room?" + urlencode({"name": room_name}))

    command(host, "hollow_run_start")
    choose_map(host, state, 1, 2)
    choose(host, state(), 1)
    characters = state()["characters"]
    ids = {key: next(char["id"] for char in characters if char.get("owned_character_id") == value)
           for key, value in owned.items()}
    ids["enemy"] = next(char["id"] for char in characters if char["type"] == "enemy")
    for page in (host, player):
        page.wait_for_function("window.BattleStore?.state?.round === 1 && window.currentUserId")
        expect(page.locator(".map-token")).to_have_count(4)
        for selector in ("#visual-round-start-btn", "#visual-round-end-btn", "#visual-room-preset-btn",
                         ".combat-session-action--enter", ".combat-session-action--conclude"):
            expect(page.locator(selector)).to_be_hidden()

    for page in (host, player):
        page.locator("#battle-chat-btn").click()   # 戦闘の画面では右の列を畳んでいる
    expect(host.locator("#visual-reset-btn")).to_be_visible()
    expect(player.locator("#visual-reset-btn")).to_be_hidden()
    expect(player.locator("#sr-resolve-confirm-btn")).to_be_hidden()
    player.evaluate("id => window.showCharacterDetail(id)", ids["host"])
    player.locator("#modal-settings-trigger").click()
    size_control = player.locator("#ctx-scale-slider")
    expect(size_control).to_be_disabled()
    host.evaluate("(id) => socket.emit('hollow_transfer_host', {user_id:id})", player_id)
    expect(player.locator("#visual-reset-btn")).to_be_visible()
    expect(player.locator("#sr-resolve-confirm-btn")).to_be_visible()
    expect(size_control).to_be_enabled()
    player.evaluate("(id) => socket.emit('hollow_transfer_host', {user_id:id})", host_id)
    expect(player.locator("#visual-reset-btn")).to_be_hidden()
    expect(player.locator("#sr-resolve-confirm-btn")).to_be_hidden()
    expect(size_control).to_be_disabled()
    player.locator("#char-modal-backdrop .modal-close-btn").click()

    def select_actor(page, source, target):
        page.evaluate("""([source, target]) => {
          const slots = Object.values(BattleStore.state.slots);
          const find = id => slots.find(slot => slot.actor_id === id && !slot.target_only).slot_id;
          BattleStore.setDeclare({sourceSlotId: find(source), targetSlotId: find(target),
            skillId: null, editing: true});
        }""", [ids[source], ids[target]])

    def declare(page, source, target, photo=None):
        select_actor(page, source, target)
        page.locator('#battle-hand .skill-card[data-skill-id="Ps-01"]').click()   # 対象があれば、そのまま確定する
        page.wait_for_function(
            "id => Object.values(BattleStore.state.slots).some(s => s.actor_id === id && BattleStore.state.intents[s.slot_id]?.committed)",
            arg=ids[source],
        )
        if photo:
            photos[photo] = page.screenshot(animations="disabled")

    press = lambda who: player.locator(f'.map-token[data-id="{ids[who]}"] .slot-badge').first.click()
    press("player")
    press("host")   # ほかの人の速度は選べない
    expect(player.locator("#battle-hand .hand-actor b")).to_have_text(player.evaluate(
        "id => battleState.characters.find(char => char.id === id).name", ids["player"]))
    declare(player, "player", "enemy", "1280-player-declare.png")
    declare(host, "proxy", "enemy", "1280-host-proxy.png")
    declare(host, "host", "enemy")
    expect(host.locator("#sr-resolve-confirm-btn")).to_be_enabled()
    click(host, "解決開始")
    next_button = host.locator('#battle-replay [name="next"]')
    expect(next_button).to_be_visible(timeout=25000)
    expect(next_button).to_be_enabled(timeout=25000)
    expect(player.locator("#battle-replay")).to_be_visible()
    expect(player.locator('#battle-replay [name="next"]')).to_be_hidden()
    photos["1280-host-resolve.png"] = host.screenshot(animations="disabled")
    photos["1280-player-resolve.png"] = player.screenshot(animations="disabled")
    steps = 0
    # 対決の件数は速度の出目で変わる（1件に数秒）。終わるまで押し続ける。
    for _ in range(60):
        if host.evaluate("BattleStore.state.round > 1"):
            break
        if next_button.is_visible() and next_button.is_enabled():
            next_button.click()
            steps += 1
        host.wait_for_timeout(900)
    print("解決の件数", steps)
    for page in (host, player):
        page.wait_for_function("BattleStore.state.round === 2 && BattleStore.state.phase === 'select'", timeout=25000)
        expect(page.locator("#visual-round-start-btn")).to_be_hidden()
    photos["1280-next-round.png"] = player.screenshot(animations="disabled")
    assert not errors, errors
    return photos


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app-python", default=sys.executable)
    photos = launch_and_verify(parser.parse_args().app_python, exercise=verify)
    output = ROOT / "_local/pr35_7_shots"
    output.mkdir(parents=True, exist_ok=True)
    for old in output.glob("1280-*.png"):
        if old.name not in photos:
            old.unlink()
    for name, data in photos.items():
        (output / name).write_bytes(data)
    print(f"Saved {len(photos)} screenshots in {output}")
