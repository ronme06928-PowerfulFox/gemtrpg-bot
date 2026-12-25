"""本物のアプリにGMとプレイヤー2人で入り、戦闘準備の画面を通しで確かめる（計画73 73-3b）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動し、同じ写しを GEMTRPG_DB で渡す。
GEMTRPG_DB=_local/agent_db/<写し>.db python -m scripts.battle_board_check.prep_screen
"""
import argparse
import json
import os
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.pieces import CAVE, HERO, HEROINE, IMP, OUT, WOLF, actor, open_room
from scripts.ui_room_night_proto.shots import post

SIZES = ((1024, 670), (1280, 720), (1536, 730), (1920, 1080))
LAYOUT = """() => {
  const box = el => el.getBoundingClientRect(), root = document.querySelector('.prep-screen'), field = box(root.querySelector('.prep-field'));
  const shown = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const infos = [...root.querySelectorAll('.piece-info')].filter(shown).map(box);
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const bad = [];
  for (const r of infos) if (r.left < field.left - 1 || r.right > field.right + 1 || r.bottom > field.bottom + 1) bad.push('駒の情報が陣形の外');
  infos.forEach((a, i) => infos.slice(i + 1).forEach(b => { if (hit(a, b)) bad.push('駒の情報が重なる'); }));
  for (const el of root.querySelectorAll('.prep-foot > *, .prep-top > *, .prep-secret')) {
    const r = box(el);
    if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push('はみ出し ' + el.className);
  }
  for (const part of root.querySelectorAll('.prep-panel, .prep-foot, .prep-top')) if (part.scrollWidth > part.clientWidth + 1) bad.push('横にあふれる ' + part.className);
  return bad;
}"""


def seed():
    """敵3種・編成・ステージを作る。アプリと同じ DB の写しだけに書く。"""
    if not os.environ.get("GEMTRPG_DB"):
        raise SystemExit("GEMTRPG_DB に、アプリと同じ DB の写しを指定してください。")
    os.environ["GEMTRPG_SKIP_IMPORT_STARTUP"] = "1"
    from app import create_app
    from manager.units import repository
    from manager.units.characters import skill_catalog

    loop = lambda skills, *moves: {"repeat": True, "steps": [{"actions": [skill]} for skill in skills], "transitions": [
        {"to_loop_id": to, "priority": 10, "when_all": [{"source": "self", "param": "HP割合", "operator": "LTE", "value": value}]}
        for to, value in moves]}
    chart = lambda **loops: {"enabled": True, "slot_generation_mode": "step_actions", "initial_loop_id": next(iter(loops)), "loops": loops}
    with create_app(run_startup=False, register_sockets=False).app_context():
        skills = sorted(key for key in skill_catalog() if key.startswith("E-"))[:4]
        owned = [{"id": key, "name": "", "hidden": False} for key in skills]
        save = lambda kind, **fields: repository.save(kind, None, {"domain": "session", **fields})[0].entry_id
        unit = lambda name, image, hp, patterns: save(
            "unit", name=name, image=image, hp=hp, mp=5, allow_ally=False, allow_enemy=True, skills=owned,
            params=[{"label": "筋力", "value": 8}, {"label": "敏捷", "value": 6}],
            patterns=[{"id": f"BP-{i + 1}", "name": label, "note": note, "profile": profile}
                      for i, (label, note, profile) in enumerate(patterns)], default_pattern_id="BP-1")
        tag = uuid4().hex[:4]
        king = unit(f"獣王{tag}", WOLF, 220, [("様子見", "半分から激昂", chart(様子見=loop(skills[:2], ("激昂", 50)), 激昂=loop(skills[2:])))])
        wolf = unit(f"人狼{tag}", WOLF, 40, [("慎重", "攻撃と守り", chart(慎重=loop(skills[:2]))), ("猛攻", "攻撃だけ", chart(猛攻=loop(skills[2:3])))])
        imp = unit(f"小人{tag}", IMP, 24, [("牽制", "", chart(牽制=loop(skills[:1])))])
        formation = save("formation", name=f"群れ{tag}", type="enemy", members=[{"unit_id": wolf, "count": 2}, {"unit_id": imp, "count": 1}])
        stage = save("stage", name=f"遺跡の広間{tag}", enemy_formation_id=formation, background_image=CAVE)
        return {"tag": tag, "king": king, "wolf": wolf, "imp": imp, "formation": formation, "stage": stage}


def verify(browser, base, data, *, size):
    errors, tag, width = [], data["tag"], size[0]

    def window():
        page = browser.new_context(base_url=base, viewport={"width": size[0], "height": size[1]}).new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        return page

    gm, rio, mina = window(), window(), window()
    names, key = ("リオ", "ミナ"), uuid4().hex[:6]
    users = [post(page, "/api/register", {"login_name": f"{login}{key}", "password": uuid4().hex, "display_name": f"{name}{key}"})
             for page, login, name in ((rio, "rio", "リオ"), (mina, "mina", "ミナ"))]
    commands = "10+1d8 【Ps-00 初撃】\n4+2d6 【Ms-01 光弾】"
    allies = [actor("a0", "ally", 0, "リオ", HERO, commands=commands), actor("a1", "ally", 1, "ミナ", HEROINE, commands=commands),
              actor("a2", "ally", 2, "案内人", HERO)]
    room = open_room(gm, base, allies)
    state = gm.evaluate("battleState")
    for char, user, name in zip(state["characters"], users, names):
        char.update(owner=f"{name}{key}", owner_id=user["user_id"])
    post(gm, "/save_room", {"room_name": room, "state": state | {"character_owners": {c["id"]: c["owner"] for c in state["characters"]}}})
    gm.reload()
    for page, role in ((gm, "GM"), (rio, "Player"), (mina, "Player")):
        if page is not gm:
            page.goto(base + "/#sessions")
        page.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
        page.evaluate("([name, role]) => joinRoom(name, null, {role, gmPin: ''})", [room, role])
        expect(page.locator("#map-token-layer .map-token")).to_have_count(3)
        page.locator(".app-loading").wait_for(state="hidden")

    act = lambda page, name, item="": page.locator(f'.prep-screen [data-act="{name}"][data-key="{item}"]')
    side = lambda page, name: page.locator(f'.prep-stage .map-token[data-side="{name}"]')
    panel = lambda page: page.locator(".prep-panel")
    entry = lambda: gm.evaluate("""() => new Promise(done => { socket.once('encounter_queue', data => done(data.entries));
        socket.emit('request_encounter_queue', {room: currentRoomName}); })""")
    foes = lambda: [name.inner_text() for name in side(gm, "enemy").locator(".piece-name").all()]

    def shot(page, name):
        page.wait_for_timeout(250)
        bad = page.evaluate(LAYOUT)
        assert not bad, (width, name, bad)
        page.screenshot(path=OUT / f"prep-screen-{name}-{width}.png")

    # 遭遇が無い時 → 待機列の画面で2つ作る
    gm.locator(".combat-session-prepare").click()
    expect(gm.locator(".prep-empty")).to_contain_text("待機列に遭遇を作る")
    expect(rio.locator(".combat-session-prepare")).to_have_count(0)
    for name, deployment in (("広間の群れ", {"stage": {"record_id": data["stage"]}}),
                             ("獣王の間", {"characters": [{"record_id": data["king"], "side": "enemy", "count": 1}]})):
        gm.evaluate("([name, deployment]) => socket.emit('request_encounter_save', {room: currentRoomName, name, memo: name + 'のメモ', deployment})", [name, deployment])
        expect(gm.locator(".prep-queue li")).to_have_count(1 if name == "広間の群れ" else 2)
    source = entry()

    # GM が裏で敵を整える
    expect(side(gm, "enemy")).to_have_count(3)
    expect(panel(gm)).to_contain_text(f"群れ{tag}")
    act(gm, "more", data["wolf"]).click()
    act(gm, "more", data["wolf"]).click()
    act(gm, "less", data["imp"]).click()
    expect(side(gm, "enemy")).to_have_count(4)
    expect(panel(gm).locator("mark")).to_have_text("この遭遇だけ変更")
    gm.locator('.prep-screen [data-change="unit"]').fill(f"獣王{tag}　{data['king']}")
    gm.locator('.prep-screen [data-change="unit"]').press("Tab")
    expect(side(gm, "enemy")).to_have_count(5)
    shot(gm, "encounter")
    side(gm, "enemy").last.click(position={"x": 40, "y": 90})
    expect(panel(gm)).to_contain_text("HP 50%以下 → 激昂")
    act(gm, "boss").click()
    expect(gm.locator(".prep-stage .is-boss .piece-name")).to_have_text(f"獣王{tag}")
    act(gm, "back").click()
    wolf = side(gm, "enemy").filter(has_text=f"人狼{tag}").first
    wolf.click(position={"x": 40, "y": 90})
    act(gm, "pattern", "BP-2").click()
    expect(act(gm, "pattern", "BP-2")).to_have_attribute("aria-pressed", "true")
    act(gm, "edit").click()
    gm.locator("#behavior-flow-editor-backdrop").wait_for()
    gm.locator("#behavior-save-btn").click()
    expect(panel(gm).locator("mark")).to_have_text("この遭遇だけ変更")
    expect(gm.locator(".prep-stage .is-shade")).to_have_count(0)
    shot(gm, "enemy")
    act(gm, "spread").click()
    act(gm, "back").click()
    expect(panel(gm)).to_contain_text("個別")
    memo = gm.locator('.prep-screen [data-change="memo"]')
    memo.fill("柱の影から増援")
    memo.press("Tab")
    gm.wait_for_timeout(300)
    row = entry()[0]
    assert row["enemies"][0]["unit_id"] == data["king"] and row["deployment"]["enemy_boss"] and row["memo"] == "柱の影から増援"
    wolves = [foe["profile"] for foe in row["enemies"] if foe["unit_id"] == data["wolf"]]
    assert len(wolves) == 4 and all(profile and profile == wolves[0] for profile in wolves), wolves
    assert rio.locator(".prep-screen").count() == 0
    assert "encounter_queue" not in json.dumps(rio.evaluate("BattleStore.state")), "待機列がプレイヤーへ漏れている"

    # 待機列の編集で敵の元を変えると、準備画面で直した並びは消える
    second = entry()[1]["id"]
    act(gm, "open", second).click()
    act(gm, "more", data["king"]).click()
    expect(side(gm, "enemy")).to_have_count(2)
    act(gm, "queue").click()
    dialog = gm.locator(".rq-dialog")
    dialog.locator(f'[data-action="edit"][data-id="{second}"]').click()
    expect(dialog).to_contain_text("戦闘準備で直した敵の並び · 2体")
    dialog.locator('[data-key="count"]').fill("3")
    dialog.locator('[data-action="check"]').click()
    dialog.locator('[data-action="save"]').click()
    expect(dialog.locator(".rq-status")).to_contain_text("保存しました")
    dialog.locator('[data-action="close"]').click()
    expect(side(gm, "enemy")).to_have_count(3)
    expect(panel(gm).locator("mark")).to_have_count(0)
    act(gm, "open", row["id"]).click()

    # 準備開始。伏せている間は、敵の数も名前も場所も出ない
    act(gm, "begin").click()
    for page in (rio, mina):
        expect(page.locator(".prep-screen.is-player")).to_be_visible()
        expect(page.locator(".prep-unknown")).to_contain_text("敵影")
        expect(side(page, "enemy")).to_have_count(0)
    sent = json.dumps(rio.evaluate("BattleStore.state"), ensure_ascii=False)
    assert not any(word in sent for word in (f"獣王{tag}", f"人狼{tag}", "柱の影", f"遺跡の広間{tag}")), "伏せた敵が配信に入っている"
    expect(panel(rio)).to_contain_text("リオ")
    expect(panel(rio)).to_contain_text("10+1d8")
    shot(rio, "player")
    act(rio, "tab", "items").click()
    expect(panel(rio)).to_contain_text("持ち物はありません")
    act(rio, "tab", "skills").click()
    side(rio, "ally").filter(has_text="ミナ").click(position={"x": 60, "y": 100})
    expect(panel(rio).locator("h2")).to_have_text("ミナ")
    act(rio, "detail", "a1").click()
    expect(rio.locator("#char-modal-backdrop")).to_be_visible()
    rio.locator("#char-modal-backdrop .modal-close-btn").first.click()

    # 入れ替え：自分の駒だけ
    piece = lambda page, char: page.locator(f'.prep-stage .map-token[data-id="{char}"]')
    body = {"x": 60, "y": 100}
    piece(rio, "a1").drag_to(piece(rio, "a2"), source_position=body, target_position=body)
    piece(rio, "a0").drag_to(piece(rio, "a2"), source_position=body, target_position=body)
    for page in (gm, rio, mina):
        page.wait_for_function("battleState.characters.filter(c => c.type === 'ally').sort((a, b) => a.post - b.post).map(c => c.id).join() === 'a2,a1,a0'")

    # 準備完了・取り消し・見せ方・ルームとの往復
    act(rio, "ready").click()
    expect(gm.locator(".prep-party li.is-ready")).to_have_count(1)
    expect(piece(mina, "a0").locator(".prep-gem.is-ready")).to_have_count(1)
    expect(piece(mina, "a2").locator(".prep-gem")).to_have_count(0)
    act(rio, "close").click()
    expect(rio.locator(".prep-screen")).to_have_count(0)
    act(gm, "reveal", "shade").click()
    expect(side(mina, "enemy")).to_have_count(5)
    assert f"獣王{tag}" not in json.dumps(mina.evaluate("BattleStore.state"), ensure_ascii=False)
    shot(mina, "shade")
    expect(rio.locator(".prep-screen")).to_have_count(0)
    rio.locator(".combat-session-prepare").click()
    expect(act(rio, "ready")).to_have_attribute("aria-pressed", "true")
    act(gm, "reveal", "open").click()
    expect(mina.locator(".prep-stage .is-boss .piece-name")).to_have_text(f"獣王{tag}")
    expect(mina.locator(".prep-top")).to_contain_text(f"遺跡の広間{tag}")
    expect(mina.locator(".prep-stage .is-healed")).to_have_count(0)
    shot(mina, "open")
    act(gm, "reveal", "hidden").click()
    expect(side(mina, "enemy")).to_have_count(0)

    # ほかの遭遇を覗いても、準備中の遭遇は変わらない
    act(gm, "open", second).click()
    expect(act(gm, "enter")).to_have_count(0)
    expect(act(gm, "begin")).to_have_text("この遭遇に切り替え")
    act(gm, "open", row["id"]).click()

    # プレイヤーは敵の操作も突入もできない。再接続しても準備画面へ戻る
    for name in ("request_battle_prep", "request_battle_prep_enter"):
        rio.evaluate("([name, id]) => socket.emit(name, {room: currentRoomName, encounter_id: id, reveal: 'open', operation_id: 'x'})", [name, row["id"]])
    mina.reload()
    mina.wait_for_function("window.socket?.connected && typeof joinRoom === 'function'")
    mina.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
    expect(mina.locator(".prep-screen.is-player")).to_be_visible()
    assert mina.evaluate("BattleStore.state.battle_prep.reveal") == "hidden"
    act(mina, "ready").click()
    expect(gm.locator(".prep-party li.is-ready")).to_have_count(2)
    shot(gm, "ready")

    # 戦闘突入
    act(gm, "enter").click()
    for page in (gm, rio, mina):
        expect(page.locator(".prep-screen")).to_have_count(0)
        expect(page.locator('#map-token-layer .map-token[data-side="enemy"]')).to_have_count(5)
        assert page.evaluate("battleState.combat_phase") == "active" and page.evaluate("battleState.battle_prep") is None
    expect(gm.locator("#map-token-layer .is-boss .piece-name")).to_contain_text(f"獣王{tag}")
    done = entry()
    assert done[0]["done"] and not done[1]["done"]
    assert source[0]["enemies"] == [{"unit_id": data[k], "pattern_id": None, "profile": None} for k in ("wolf", "wolf", "imp")]
    expect(gm.locator(".combat-session-prepare")).to_have_count(0)
    gm.screenshot(path=OUT / f"prep-screen-battle-{width}.png")
    assert not errors, errors
    for page in (gm, rio, mina):
        page.context.close()
    print(f"幅{width}　準備・見せ方・準備完了・再接続・突入 合格", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--width", type=int, choices=[size[0] for size in SIZES])
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    data = seed()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--disable-gpu"])
        for size in SIZES:
            if args.width in (None, size[0]):
                verify(browser, args.base, data, size=size)
        browser.close()


if __name__ == "__main__":
    main()
