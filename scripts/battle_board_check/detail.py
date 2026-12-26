"""本物のアプリで、人物へ寄るキャラ詳細を確かめて撮る（計画73 73-6）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
import json

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.formation import VIEWS, team
from scripts.battle_board_check.hand import join
from scripts.battle_board_check.pieces import OUT, change, open_room, states
from scripts.ui_room_night_proto.shots import ROOT, emit

SKILLS = json.loads((ROOT / "data/cache/skills_cache.json").read_text(encoding="utf-8"))
KIT = ("Ms-06", "Ps-01", "Pp-03", "E-00")
SECRET, SECRET_PASSIVE = SKILLS["Pp-03"]["デフォルト名称"], "Pa-01"
# 寄った人物の、速度から足元の情報までのまとまり。盤面からのはみ出し・中央からのずれと、立ち絵の高さ・情報の倍率。
FOCUS = """() => {
  const frame = document.querySelector('#map-viewport').getBoundingClientRect(), side = document.querySelector('#battle-detail').getBoundingClientRect();
  const piece = document.querySelector('.map-token.is-focus'), portrait = piece.querySelector('.piece-portrait');
  const art = portrait.getBoundingClientRect(), info = piece.querySelector('.piece-info').getBoundingClientRect();
  const top = piece.getBoundingClientRect().top - frame.top, foot = frame.bottom - info.bottom;
  return { kind: portrait.dataset.kind, top, foot, height: art.height / (frame.height - 44 - info.height - 16), zoom: info.width / piece.querySelector('.piece-info').offsetWidth,
    dx: (art.left + art.right) / 2 - (frame.left + side.left) / 2, dy: (top - foot) / 2, dim: getComputedStyle(portrait).filter,
    hand: getComputedStyle(document.querySelector('#battle-hand')).visibility };
}"""
BOXES = "() => [...document.querySelectorAll('.map-token')].map(el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width].map(Math.round); })"
INSIDE = """() => { const out = [];
  const frame = document.querySelector('#map-viewport').getBoundingClientRect();
  for (const id of ['battle-detail', 'battle-states', 'battle-skill']) {
    const box = document.getElementById(id); if (box.hidden) continue;
    const r = box.getBoundingClientRect();
    if (r.left < frame.left || r.right > frame.right + 1 || r.top < frame.top || r.bottom > frame.bottom + 1) out.push(id + ' はみ出し ' + [r.left, r.right, r.top, r.bottom, frame.left, frame.right, frame.top, frame.bottom].map(Math.round));
    for (const el of box.querySelectorAll('*')) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible' && el.clientWidth) out.push(id + ' 横にあふれる ' + el.className);
  }
  return out; }"""


def preparing(page, base):
    """準備中：1回押すと選ぶだけ。右クリックで開く。"""
    held = []
    page.route("**/static/images/characters/*", lambda route: held.append(route))
    open_room(page, base, team("ally", 3) + team("enemy", 3), battle_map_data={"background_image": ""}, battle_mode="pvp")
    box, body, who = page.locator("#battle-detail"), {"x": 50, "y": 90}, page.locator('.map-token[data-id="ally1"]')
    # 絵が届く前でも開ける。
    who.click(position=body, button="right")
    expect(box).to_contain_text("味方2")
    page.keyboard.press("Escape")
    for route in held:
        route.continue_()
    page.unroute("**/static/images/characters/*")
    expect(page.locator('.piece-portrait[data-kind="cutout"]')).to_have_count(5)
    page.wait_for_timeout(450)
    who.click(position=body)
    page.wait_for_timeout(600)   # 続けて押すとダブルクリックになる
    expect(box).to_be_hidden()
    who.click(position=body)
    who.click(position=body, button="right")
    expect(box).to_contain_text("味方2")
    page.wait_for_timeout(450)
    page.screenshot(path=OUT / "detail-prep.png")
    page.keyboard.press("Escape")
    expect(box).to_be_hidden()


def fits(focus):
    """寄った人物が、手札をたたんだ盤面に収まり、枠の有無で背がそろう。"""
    assert abs(focus["dx"]) < 3 and abs(focus["dy"]) < 6 and min(focus["top"], focus["foot"]) > 4, focus
    assert abs(focus["height"] - (.85 if focus["kind"] == "cutout" else 1)) < .03 and abs(focus["zoom"] - 1.5) < .01, focus
    assert focus["dim"] == "none" and focus["hand"] == "hidden", focus


def verify(browser, page, base, errors):
    # 狙いの印が脈打つので、速度は静止を待たずに押す（force）。
    people = team("ally", 3) + team("enemy", 3)
    for char in people:
        char.update(mp=30, maxMp=40, commands="\n".join(SKILLS[key]["チャットパレット"] for key in KIT))
        char["params"] += [{"label": "筋力", "value": 7}, {"label": "五感", "value": 3}]
    people[0].update(tag_ids=["人間", "剣士"], SPassive=["Pa-00"], hidden_skills=["Pp-03"],
                     granted_skills=[{"skill_id": "E-00", "mode": "uses", "remaining_uses": 2}],
                     states=states(FP=5, 出血=3, 亀裂=3),
                     special_buffs=[{"name": "亀裂_R1", "buff_id": "Bu-Fissure", "lasting": 1, "count": 2},
                                    {"name": "剛力", "lasting": 3, "count": 2, "description": "威力が上がる。"}])
    people[3].update(hidden_skills=["Pp-03"], hidden_passives=[{"passive_id": SECRET_PASSIVE}])
    box, tab = "#battle-detail", lambda who, name: who.locator(f"#battle-detail [data-tab={name}]").click()
    piece = lambda who, key: who.locator(f'.map-token[data-id="{key}"]')
    settle = lambda who: who.wait_for_timeout(450)
    # 状態と付与は戦闘突入で消えるので、突入した後のルームから始める。
    room = open_room(page, base, people, combat_phase="active", battle_map_data={"background_image": ""}, battle_mode="pvp")
    emit(page, "request_new_round", {})
    expect(page.locator(".slot-badge").first).to_be_visible(timeout=15000)
    page.wait_for_timeout(300)
    page.wait_for_function("!document.querySelector('.battle-opening')")   # 始まりの演出が終わるまで
    guest = join(browser, base, room, page, "ally0")
    guest.on("pageerror", lambda error: errors.append(error.stack))
    guest.set_default_timeout(8000)
    slots = page.evaluate("Object.values(BattleStore.state.slots)")
    slot = lambda key: next(row["slot_id"] for row in slots if row["actor_id"] == key)

    def commit(source, skill, target):
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": page.evaluate("BattleStore.state.battle_id"),
                                            "slot_id": source, "skill_id": skill, "target": {"type": "single_slot", "slot_id": target}})
        for who in (page, guest):
            who.wait_for_function("id => BattleStore.state.intents[id]?.committed", arg=source)
    commit(slot("enemy0"), "Pp-03", slot("ally0"))
    commit(slot("enemy1"), "Ms-06", slot("ally1"))
    # 宣言すると伏せが外れるので、GMがもう一度伏せた形にする。
    change(page, "enemy0", "hidden_skills", ["Pp-03"])
    guest.wait_for_function("BattleStore.state.characters.find(c => c.id === 'enemy0').hidden_skills.includes('Pp-03')")

    # 戦闘中：押すと寄る。中身は、本人でも伏せた技を出さない。
    before = guest.evaluate(BOXES)
    piece(guest, "ally0").locator(".piece-info").click()
    settle(guest)
    focus = guest.evaluate(FOCUS)
    print("寄り", focus)
    fits(focus)
    for text in ("味方1", "人間", "剣士", "◆ FP 5", SKILLS["Ps-01"]["デフォルト名称"], "付与　残り2回"):
        expect(guest.locator(box)).to_contain_text(text)
    expect(guest.locator(box)).not_to_contain_text(SECRET)
    expect(guest.locator(f"{box} [data-public]")).to_have_count(0)
    guest.screenshot(path=OUT / "detail-skill.png")
    tab(guest, "status")
    for text in ("筋力", "速度範囲", "速度と宣言", "未宣言"):
        expect(guest.locator(box)).to_contain_text(text)
    guest.screenshot(path=OUT / "detail-status.png")
    tab(guest, "passive")
    expect(guest.locator(f"{box} .character-passive")).to_have_count(1)
    guest.screenshot(path=OUT / "detail-passive.png")

    # 画面の外の速度へフォーカスが移っても、盤面の枠の中身はずれない。
    assert guest.evaluate("""() => { const frame = document.querySelector('#map-viewport');
      document.querySelectorAll('.slot-badge').forEach(el => el.scrollIntoView()); return [frame.scrollLeft, frame.scrollTop]; }""") == [0, 0]

    # 足元をもう一度押すと状態の一覧。外を押すと閉じる。
    listed = guest.locator("#battle-states")
    piece(guest, "ally0").locator(".piece-info").click()
    for text in ("出血", "残りラウンド", "期限なし", "剛力", "残り3R", "残2回"):
        expect(listed).to_contain_text(text)
    guest.screenshot(path=OUT / "detail-states.png")
    # 開いている間に届いた数値は、その場で変わる。
    change(page, "ally0", "HP", 11)
    expect(guest.locator(".detail-gauge.is-hp")).to_contain_text("11")
    guest.locator(f"{box} h2").click()
    expect(listed).to_be_hidden()

    # 手で動かした視点は、ほかの更新で戻らない。
    guest.mouse.move(300, 300)
    guest.mouse.wheel(0, 400)
    guest.wait_for_timeout(200)
    moved = guest.evaluate(BOXES)
    change(page, "ally2", "HP", 20)
    guest.wait_for_function("BattleStore.state.characters.find(c => c.id === 'ally2').hp === 20")
    guest.wait_for_timeout(500)
    assert guest.evaluate(BOXES) == moved

    # 札と状態の一覧は片方だけが開く。Escはそれを閉じてから詳細を閉じ、元の視点へ戻る。
    tab(guest, "skill")
    guest.locator(f"{box} [data-states]").click()
    guest.locator(f'{box} [data-skill="Ms-06"]').click()
    expect(guest.locator("#battle-skill")).to_contain_text("図鑑で見る")
    guest.screenshot(path=OUT / "detail-page.png")
    expect(listed).to_be_hidden()
    guest.locator(f"{box} [data-states]").click()
    expect(guest.locator("#battle-skill")).to_be_hidden()
    guest.keyboard.press("Escape")
    expect(listed).to_be_hidden()
    expect(guest.locator(box)).to_be_visible()
    guest.keyboard.press("Escape")
    expect(guest.locator(box)).to_be_hidden()
    settle(guest)
    assert guest.evaluate(BOXES) == before
    expect(guest.locator("#battle-hand")).to_be_visible()

    # 枠なしと立て札、前列と後列で寄り方がそろう。速度を押すと、詳細を閉じて手札へ戻る。
    for char in people:
        piece(guest, char["id"]).locator(".piece-info").click(force=True)
        settle(guest)
        fits(guest.evaluate(FOCUS))
        guest.screenshot(path=OUT / f"detail-focus-{char['id']}.png")
        guest.keyboard.press("Escape")
        settle(guest)
    piece(guest, "ally0").locator(".piece-info").click()
    settle(guest)
    guest.locator(f'.slot-badge[data-slot-id="{slot("ally0")}"]').click(force=True)
    expect(guest.locator(box)).to_be_hidden()
    expect(guest.locator("#battle-hand")).to_be_visible()
    settle(guest)

    # 相手：伏せた技とパッシブの中身は、プレイヤーの画面に出ない。GMには出る。
    badge = lambda who, key: who.locator(f'.slot-badge[data-slot-id="{slot(key)}"]')
    badge(guest, "enemy0").click(button="right", force=True)
    expect(guest.locator(box)).to_contain_text("敵1")
    expect(guest.locator("#battle-skill")).to_be_hidden()
    settle(guest)
    for name in ("skill", "status", "passive"):
        tab(guest, name)
        expect(guest.locator(box)).not_to_contain_text(SECRET)
        expect(guest.locator(box)).not_to_contain_text("神速")
    expect(guest.locator(box)).to_contain_text("？？？")
    tab(guest, "status")
    expect(guest.locator(".detail-speeds")).to_contain_text("非公開")
    # 別の人の速度を右クリックすると寄り直し、宣言中の技の全文が出る。
    guest.locator(f"{box} [data-close]").click()
    settle(guest)
    badge(guest, "enemy1").click(button="right", force=True)
    settle(guest)
    expect(guest.locator("#battle-skill")).to_contain_text(SKILLS["Ms-06"]["デフォルト名称"])
    expect(guest.locator("#battle-skill")).to_contain_text("→ 味方2")
    assert abs(guest.evaluate(FOCUS)["dx"]) < 3
    guest.screenshot(path=OUT / "detail-read.png")

    # GM：公開の切り替えと設定。
    badge(page, "enemy0").click(button="right", force=True)
    expect(page.locator("#battle-skill")).to_contain_text(SECRET)
    page.locator("#battle-skill .skill-close").click()
    toggle = page.locator(f'{box} [data-public="Pp-03"]')
    expect(toggle).not_to_be_checked()
    toggle.check()
    page.wait_for_function("BattleStore.state.characters.find(c => c.id === 'enemy0').hidden_skills.length === 0")
    page.locator(f"{box} [data-settings]").click()
    menu = page.locator("#char-settings-context-menu")
    expect(menu).to_contain_text("探索の立ち絵の大きさ")
    settle(page)
    edge = menu.bounding_box()
    page.screenshot(path=OUT / "detail-settings.png")
    assert edge["x"] >= 0 and edge["x"] + edge["width"] <= VIEWS[0][0] and edge["y"] + edge["height"] <= VIEWS[0][1], edge
    page.keyboard.press("Escape")
    expect(menu).to_have_count(0)
    expect(page.locator(box)).to_be_visible()

    # 画面の幅を変えても、寄り直して枠に収まる。
    page.locator(f"{box} [data-states]").click()
    for width, height in VIEWS:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(500)
        for name in ("skill", "status", "passive"):
            tab(page, name)
            assert not page.evaluate(INSIDE), (width, name, page.evaluate(INSIDE))
        focus = page.evaluate(FOCUS)
        fits(focus)
        tab(page, "skill")
        page.screenshot(path=OUT / f"detail-{width}.png")

    # 「アイテム」を押すと、詳細を閉じて一覧を出す。
    page.evaluate("BattleHand.toggle('items')")
    expect(page.locator(box)).to_be_hidden()
    expect(page.locator("#battle-hand .hand-supplies")).to_be_visible()
    page.evaluate("BattleHand.toggle('items')")
    settle(page)
    piece(page, "enemy0").locator(".piece-info").click()

    # 人物が盤面からいなくなったら閉じる。
    change(page, "enemy0", "HP", 0)
    expect(page.locator(box)).to_be_hidden()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")

        def fresh():
            page = browser.new_context(base_url=args.base, viewport={"width": VIEWS[0][0], "height": VIEWS[0][1]}).new_page()
            page.set_default_timeout(12000)
            page.on("pageerror", lambda error: errors.append(error.stack))
            return page
        preparing(fresh(), args.base)
        verify(browser, fresh(), args.base, errors)
        browser.close()
    assert not errors, errors
    print("合格", OUT)


if __name__ == "__main__":
    main()
