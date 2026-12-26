"""本物のアプリにGMと2人のプレイヤーで入り、立ち絵の初期位置と、探索の判定依頼を通す（E02「探索の立ち絵の位置」「探索の判定」）。

先に `python app.py --db _local/agent_db/gemtrpg.db` でアプリを起動しておく。撮った絵は `_local/exploration_check/` に出る。
"""
import argparse
from pathlib import Path
import re
import sys
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.ui_room_night_proto.shots import CAVE, ROOT, post  # noqa: E402

OUT = ROOT / "_local/exploration_check"
IMAGE = "/static/images/characters/{}.png"
SECRET = 47


def person(key, index, name, owner, user, level, image, side="ally"):
    return {"id": key, "name": name, "type": side, "post": index, "owner": owner, "owner_id": user, "image": IMAGE.format(image),
            "hp": 30, "maxHp": 30, "mp": 10, "maxMp": 10, "states": [], "special_buffs": [], "flags": {}, "commands": "",
            "inventory": {}, "params": [{"label": "鑑定", "value": level}, {"label": "五感", "value": 1}]}


def enter(browser, base, tag, name, errors, width):
    page = browser.new_context(base_url=base, viewport={"width": width, "height": 760}).new_page()
    page.on("pageerror", lambda error: errors.append(f"{name}: {error}"))
    page.user = post(page, "/api/register", {"login_name": f"{name}{tag}", "password": uuid4().hex, "display_name": f"{name}{tag}"})["user_id"]
    page.name = f"{name}{tag}"
    return page


def listen(page):
    page.sent = []   # サーバーから届いた生の通信
    page.on("websocket", lambda ws: ws.on("framereceived", lambda data: page.sent.append(str(data))))
    page.on("response", lambda res: page.sent.append(res.text()) if "socket.io" in res.url and res.ok else None)


def verify_checks(browser, base):
    errors, tag = [], uuid4().hex[:6]
    gm = enter(browser, base, tag, "gm", errors, 1440)
    mirei, kai = enter(browser, base, tag, "mirei", errors, 1280), enter(browser, base, tag, "kai", errors, 1024)
    listen(mirei)
    listen(kai)
    room = f"判定の確認 {tag}"
    created = post(gm, "/create_room", {"room_name": room, "gm_pin": "5219"})
    people = [person("m", 0, "ミレイ", mirei.name, mirei.user, 3, "女冒険者"), person("k", 1, "カイ", kai.name, kai.user, 1, "男冒険者"),
              person("n", 0, "遺跡の番兵", gm.name, gm.user, 2, "人狼型シュラーカー", "enemy")]
    post(gm, "/save_room", {"room_name": room, "state": created["state"] | {
        "mode": "exploration", "characters": people, "character_owners": {char["id"]: char["owner"] for char in people},
        "exploration": {"backgroundImage": CAVE, "tachie_locations": {
            char["id"]: {"x": 40 + i * 230, "y": 250, "scale": 1} for i, char in enumerate(people)}}}})
    pages = {"gm": gm, "mirei": mirei, "kai": kai}
    for key, page in pages.items():
        page.goto(base + "/#sessions")
        page.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
        page.evaluate("([name, role]) => joinRoom(name, null, {role, gmPin: ''})", [room, "GM" if key == "gm" else "Player"])
        expect(page.locator(".exploration-tachie")).to_have_count(3)
        page.locator(".app-loading").wait_for(state="hidden")

    board = lambda page: page.locator(".check-board")
    row = lambda page, key: board(page).locator(f'.check-row[data-char="{key}"]')
    button = lambda page, label: board(page).get_by_role("button", name=label, exact=True)
    shot = lambda page, name: page.screenshot(path=OUT / f"{name}.png")
    logs = lambda page: page.locator("#visual-log-area .dice_roll")

    def ask(*names, target="", hidden=False, submit="依頼する"):
        gm.locator("#dock-exploration-roll-icon").click()
        window = gm.locator("#exp-roll-modal")
        for chosen in window.locator('[data-person][aria-pressed="true"]').all_text_contents():
            window.get_by_role("button", name=chosen, exact=True).click()
        for name in names:
            window.get_by_role("button", name=name, exact=True).click()
        window.get_by_label("技能").select_option("鑑定")
        window.get_by_label("目標値（任意）").fill(str(target))
        window.get_by_label("目標値を非公開").set_checked(hidden)
        shot(gm, "window")
        window.get_by_role("button", name=submit, exact=True).click()
        expect(window).to_have_count(0)

    def inside(page):
        """掲示が、ドックと右の列に隠れていない。"""
        box, dock = board(page).first.bounding_box(), page.locator("#action-dock").bounding_box()
        side = page.locator("#visual-sidebar").bounding_box()
        assert box["x"] >= dock["x"] + dock["width"] and box["x"] + box["width"] <= side["x"], (box, dock, side)

    # 1人への依頼。本人だけに「振る」が出て、1回押すと全員に同じ出目が出る。必ず失敗する目標
    ask("ミレイ", target=60)
    for page in pages.values():
        expect(board(page)).to_have_count(1)
        expect(board(page)).to_contain_text("目標 60")
        inside(page)
    expect(button(kai, "振る")).to_have_count(0)
    expect(row(kai, "m")).to_contain_text("待っています")
    expect(button(mirei, "取り消す")).to_have_count(0)
    expect(kai.locator(".exploration-tachie.is-awaited")).to_have_count(1)
    shot(mirei, "ask")
    before = logs(mirei).count()
    button(mirei, "振る").click()
    expect(button(mirei, "結果へ")).to_be_visible()
    mirei.wait_for_timeout(1000)
    assert logs(mirei).count() == before, "成否より先にログが出た"
    shot(mirei, "throw")
    button(kai, "結果へ").click()   # カイの画面だけ先へ進む
    expect(row(kai, "m").locator(".check-verdict")).to_have_css("opacity", "1")
    expect(button(mirei, "結果へ")).to_be_visible()
    expect(logs(mirei)).to_have_count(before + 1)
    mirei.wait_for_timeout(350)
    shot(mirei, "failure")
    totals = {page.name: row(page, "m").locator(".check-total").text_content() for page in pages.values()}
    assert len(set(totals.values())) == 1, totals
    expect(row(mirei, "m")).to_contain_text("失敗")
    for page in pages.values():
        expect(board(page)).to_have_count(0, timeout=9000)
        assert page.evaluate("[...document.querySelectorAll('.exploration-tachie')].every(el => !el.style.translate && !el.style.rotate)")

    # 味方全員・非公開。それぞれが振り、目標と成否はGMにだけ届く
    for page in (mirei, kai):
        page.sent.clear()
    ask("味方全員", target=SECRET, hidden=True)
    button(mirei, "振る").click()
    button(kai, "振る").click()
    for page in (mirei, kai):
        expect(row(page, "k").locator(".check-verdict")).to_have_css("opacity", "1", timeout=6000)
        expect(board(page)).not_to_contain_text("失敗")
        expect(board(page)).to_contain_text("目標は非公開")
    shot(kai, "hidden-player")
    expect(board(gm)).to_contain_text(f"目標 {SECRET}（非公開）")
    expect(board(gm)).to_contain_text("0 / 2 人 成功")
    shot(gm, "hidden-gm")
    for page in (mirei, kai):
        got = "\n".join(page.sent)
        assert "exploration_check_rolled" in got, "通信を読めていない"
        checks = [part for part in got.splitlines() if "difficulty" in part and '"hidden":true' in part]
        assert not checks and f"目標:{SECRET}" not in got and f"\\u76ee\\u6a19:{SECRET}" not in got and "gm_message" not in got, "非公開の目標が届いた"
        page.reload()   # 入り直した履歴にも出ない
        page.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
        page.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
        expect(page.locator(".exploration-tachie")).to_have_count(3)
        history = page.evaluate("battleState.logs.map(log => log.message + ('gm_message' in log ? 'gm_message' : '')).join('\\n')")
        assert "目標は非公開" in history and not re.search(rf"目標[: ]{SECRET}", history) and "gm_message" not in history, history
        page.locator(".app-loading").wait_for(state="hidden")
    expect(logs(gm).last).to_contain_text(f"目標:{SECRET}")

    # 途中で入り直しても依頼が残り、成功する。取り消しは全員から消える
    ask("カイ", target=1)
    kai.reload()
    kai.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
    kai.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
    kai.locator(".app-loading").wait_for(state="hidden")
    button(kai, "振る").click()
    expect(row(kai, "k").locator(".check-verdict")).to_have_css("opacity", "1", timeout=6000)
    expect(row(kai, "k")).to_contain_text("成功")
    shot(kai, "success")
    ask("ミレイ", target=9)
    button(gm, "取り消す").click()
    for page in pages.values():
        expect(row(page, "m")).to_have_count(0)

    # 待っていた人物が削除されても、次を頼める
    ask("遺跡の番兵", target=9)
    gm.evaluate("socket.emit('request_delete_character', {room: currentRoomName, charId: 'n'})")
    expect(row(gm, "n")).to_have_count(0, timeout=9000)
    gm.locator("#dock-exploration-roll-icon").click()
    expect(gm.locator("#exp-roll-modal .check-note")).to_be_empty()
    gm.locator("#exp-roll-close").click()

    # 依頼なしの判定。プレイヤーは自分の人物だけ、GMは1人選んでその場で振る
    mirei.locator("#dock-exploration-roll-icon").click()
    window = mirei.locator("#exp-roll-modal")
    expect(window.locator("[data-person]")).to_have_text(["ミレイ"])
    shot(mirei, "window-player")
    window.get_by_role("button", name="振る", exact=True).click()
    expect(row(gm, "m")).to_have_count(1)
    ask("カイ", submit="この場で振る")
    expect(row(mirei, "k").last.locator(".check-total")).not_to_have_text("–", timeout=6000)
    # 続けて出た掲示は、縦に並んで重ならない
    boxes = [box.bounding_box() for box in board(gm).all()]
    assert len(boxes) > 1 and all(a["y"] + a["height"] <= b["y"] for a, b in zip(boxes, boxes[1:])), boxes

    # 軽めの演出では、最初から結果を出す
    kai.evaluate("localStorage.setItem('fx_level', 'light')")
    kai.emulate_media(reduced_motion="reduce")
    ask("カイ", target=1)
    button(kai, "振る").click()
    expect(row(kai, "k").last).to_contain_text("成功")
    expect(button(kai, "結果へ")).to_have_count(0)
    assert not errors, errors


COUNT = """() => { window.placed = []; window.updates = 0; const send = socket.emit;
  socket.emit = function (event, data) { if (/tachie/.test(event)) placed.push(event); return send.apply(this, arguments); };
  socket.on('state_updated', () => updates++); }"""
LOCATIONS = "() => JSON.stringify(battleState.exploration.tachie_locations)"


def verify_entry(browser, base):
    """位置のない8人を連れて探索へ切り替える。GMと持ち主が同時に開いていても、位置は1回の配信でそろう。"""
    errors, tag = [], uuid4().hex[:6]
    gm, mirei = enter(browser, base, tag, "gm", errors, 1440), enter(browser, base, tag, "mirei", errors, 1280)
    room = f"入場の確認 {tag}"
    created = post(gm, "/create_room", {"room_name": room, "gm_pin": "5219"})
    people = [person(f"p{i}", i, f"仲間{i}", (mirei if i < 4 else gm).name, (mirei if i < 4 else gm).user, 1, "女冒険者") for i in range(8)]
    late = person("late", None, "後から来た人", mirei.name, mirei.user, 1, "男冒険者")
    post(gm, "/save_room", {"room_name": room, "state": created["state"] | {
        "mode": "battle", "characters": [*people, late], "character_owners": {char["id"]: char["owner"] for char in [*people, late]}}})
    for page, role in ((gm, "GM"), (mirei, "Player")):
        page.goto(base + "/#sessions")
        page.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
        page.evaluate("([name, role]) => joinRoom(name, null, {role, gmPin: ''})", [room, role])
        expect(page.locator(".map-token")).to_have_count(8)
        page.locator(".app-loading").wait_for(state="hidden")
    gm.wait_for_timeout(1000)   # 入室の配信を数えない
    for page in (gm, mirei):
        page.evaluate(COUNT)

    def settle(what, count):
        """全員に位置が付いて2つの画面でそろい、そのための配信が1回だけ。"""
        for page in (gm, mirei):
            expect(page.locator(".exploration-tachie")).to_have_count(count)
            page.wait_for_function("count => Object.keys(battleState.exploration.tachie_locations).length === count", arg=count)
        gm.wait_for_timeout(1500)
        assert gm.evaluate(LOCATIONS) == mirei.evaluate(LOCATIONS)
        sent, updates = [len(page.evaluate("placed.splice(0)")) for page in (gm, mirei)], gm.evaluate("[updates, updates = 0][0]")
        print(f"{what}：位置の送信 GM {sent[0]}・持ち主 {sent[1]}、状態の配信 {updates}", flush=True)
        assert updates == 2, "操作の1回と、位置の1回だけ"

    gm.evaluate("socket.emit('request_change_mode', {room: currentRoomName, mode: 'exploration'})")
    settle("切り替え", 8)
    mirei.evaluate("socket.emit('request_deploy_character', {room: currentRoomName, character_id: 'late', deployed: true})")
    settle("後から配置", 9)
    gm.evaluate("socket.emit('request_update_tachie_location', {room: currentRoomName, char_id: 'p7', remove: true})")
    settle("位置の削除", 9)

    # GMが動かした位置は、入り直しても変わらない
    box = gm.locator('.exploration-tachie[data-char-id="late"]').bounding_box()
    gm.mouse.move(box["x"] + 20, box["y"] + 20)
    gm.mouse.down()
    gm.mouse.move(box["x"] + 140, box["y"] + 60, steps=4)
    gm.mouse.up()
    mirei.wait_for_function("battleState.exploration.tachie_locations.late.last_move_ts > 0")
    moved = gm.evaluate(LOCATIONS)
    with mirei.expect_navigation():
        mirei.evaluate("() => { socket.disconnect(); socket.connect(); }")   # アプリがページを作り直し、同じ部屋へ戻る
    expect(mirei.locator(".exploration-tachie")).to_have_count(9)
    mirei.wait_for_timeout(1000)
    assert gm.evaluate(LOCATIONS) == mirei.evaluate(LOCATIONS) == moved
    assert not errors, errors


PARTS = {"entry": verify_entry, "checks": verify_checks}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--part", choices=PARTS, help="片方だけを確かめる（entry：初期位置、checks：判定依頼）")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        chrome = p.chromium.launch(channel="chrome")
        for name in [args.part] if args.part else PARTS:
            PARTS[name](chrome, args.base)
            print(f"{name}：成功", flush=True)
        chrome.close()
