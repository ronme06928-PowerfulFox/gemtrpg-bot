"""本物のアプリで、手札からの宣言・即時発動・アイテム・解決の開始を確かめて撮る（計画73 73-5）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
import json
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.formation import OVERLAPS, VIEWS, team
from scripts.battle_board_check.pieces import OUT, open_room
from scripts.ui_room_night_proto.shots import ROOT, emit, post

SKILLS = json.loads((ROOT / "data/cache/skills_cache.json").read_text(encoding="utf-8"))
PALETTE = [SKILLS[key]["チャットパレット"] for key in SKILLS if SKILLS[key].get("チャットパレット")]
FIRST = [SKILLS[key]["チャットパレット"] for key in ("Ps-01", "E-00", "Pp-03", "Ms-09", "E-12", "B-01")]
CARD = '#battle-hand .skill-card[data-skill-id="{}"]'
# 帯の道具・札・右端の操作が、互いに重ならず枠の中にある。
TIDY = """() => {
  const frame = document.querySelector('#map-viewport').getBoundingClientRect();
  const all = [...document.querySelectorAll('#battle-hand .hand-head > *, #battle-hand .hand-round button')].filter(el => el.getClientRects().length)
    .map(el => [el, el.getBoundingClientRect()]);
  const bad = [];
  for (const [el, r] of all) {
    if (r.left < frame.left || r.right > frame.right || r.bottom > frame.bottom) bad.push('はみ出し ' + el.textContent.trim());
    for (const [other, o] of all) if (el !== other && r.left < o.right - 1 && o.left < r.right - 1 && r.top < o.bottom - 1 && o.top < r.bottom - 1)
      bad.push(el.textContent.trim() + ' と ' + other.textContent.trim());
  }
  return bad;
}"""
# 札を押してから、次の描画が終わるまで（ms）。
SPEED = """async () => {
  const times = [];
  for (const act of ['[data-page="1"]', '[data-category-tab="物理"]', '[data-category-tab=""]', '.skill-card:not(.is-off)', '.skill-card:not(.is-off):nth-of-type(3)']) {
    const el = document.querySelector('#battle-hand ' + act);
    if (!el || el.disabled) continue;
    const start = performance.now();
    el.click();
    await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
    times.push(Math.round(performance.now() - start));
    await new Promise(done => setTimeout(done, 150));
  }
  return times;
}"""


def start(page):
    emit(page, "request_combat_enter", {})
    emit(page, "request_new_round", {})
    expect(page.locator(".slot-badge").first).to_be_visible(timeout=15000)
    page.wait_for_timeout(300)
    page.wait_for_function("!document.querySelector('.battle-opening')")   # 始まりの演出が終わるまで


def join(browser, base, room, page, char):
    """プレイヤーを入れて、char を渡す。"""
    context = browser.new_context(base_url=base, viewport={"width": 1280, "height": 720})
    guest = context.new_page()
    user = post(guest, "/api/register", {"login_name": f"hand{uuid4().hex[:8]}", "password": uuid4().hex, "display_name": "リオ"})
    emit(page, "request_transfer_character_ownership", {"character_id": char, "new_owner_id": user["user_id"]})
    guest.goto(base + "/#sessions")
    guest.wait_for_function("window.socket?.connected")
    guest.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
    guest.wait_for_function("window.BattleStore?.state?.battle_id")
    guest.locator(".app-loading").wait_for(state="hidden")
    return guest


def declaring(browser, page, base, errors):
    """プレイヤーとGMの2台で、宣言から解決の開始まで。"""
    people = team("ally", 2) + team("enemy", 2)
    items = list(page.request.get(f"{base}/api/get_item_data").json())[:2]
    for char in people:
        char.update(mp=6, maxMp=6, commands="\n".join(FIRST + PALETTE[::6]), inventory={key: 2 for key in items})
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    # 準備中のアイテム：盤面が上へ詰まり、駒の情報が隠れない。
    page.locator("#dock-item-icon").click()
    expect(page.locator(".supply-card").first).to_be_visible()
    assert not page.evaluate("""() => { const top = document.querySelector('.supply-head').getBoundingClientRect().top;
      return [...document.querySelectorAll('.piece-info')].some(el => el.getBoundingClientRect().bottom > top); }"""), "準備中の一覧が駒に重なる"
    page.screenshot(path=OUT / "hand-prep-items.png")
    page.locator("#dock-item-icon").click()
    expect(page.locator("#battle-hand")).to_be_hidden()
    start(page)
    guest = join(browser, base, room, page, "ally0")
    guest.on("pageerror", lambda error: errors.append(error.stack))

    def badge(who, key, number=0):
        return who.locator(f'.map-token[data-id="{key}"] .slot-badge').nth(number)

    def intent(who, slot):
        return who.evaluate("id => BattleStore.state.intents[id] || {}", slot)

    note, act = guest.locator(".hand-note"), lambda name: guest.locator(f"#battle-hand [data-act={name}]")
    slots = guest.evaluate("Object.values(BattleStore.state.slots)")
    mine = sorted((s for s in slots if s["actor_id"] == "ally0"), key=lambda s: (-s["initiative"], s.get("index_in_actor", 0)))
    # 一番速い自分の枠が選ばれている。GMは選ばない。
    expect(guest.locator(".hand-actor b")).to_have_text("味方1")
    assert guest.evaluate("BattleStore.state.declare.sourceSlotId") in [s["slot_id"] for s in mine if s["initiative"] == mine[0]["initiative"]]
    expect(page.locator(".hand-actor")).to_be_hidden()
    expect(guest.locator("#visual-round-start-btn")).to_be_hidden()
    source = guest.evaluate("BattleStore.state.declare.sourceSlotId")

    # 札に触れると大きな札が出る。大きな札は、下の速度を押す邪魔をしない。使えない札は押しても変わらない。
    guest.locator(CARD.format("Ms-09")).hover()
    expect(guest.locator("#battle-page")).to_be_visible()
    assert guest.locator("#battle-page").evaluate("el => getComputedStyle(el).pointerEvents") == "none"
    guest.screenshot(path=OUT / "hand-page.png")

    # 技→相手の速度の順。両方そろうと確定する。
    guest.locator(CARD.format("Ps-01")).click()
    expect(guest.locator(".slot-badge.is-target-candidate")).to_have_count(4)
    assert not intent(guest, source).get("committed")
    badge(guest, "enemy0").click(force=True)   # 候補の印が脈打つので、静止を待たずに押す
    guest.wait_for_function("id => BattleStore.state.intents[id]?.committed", arg=source)
    page.wait_for_function("id => BattleStore.state.intents[id]?.committed", arg=source)
    expect(note).to_contain_text("確定")
    # 確定した内容は、変更を確定するまで変わらない。
    guest.locator(CARD.format("E-00")).click()
    expect(act("commit")).to_have_text("変更を確定")
    assert intent(guest, source)["skill_id"] == "Ps-01"
    act("cancel").click()
    expect(act("uncommit")).to_be_visible()
    guest.locator(CARD.format("E-00")).click()
    act("commit").click()
    guest.wait_for_function("id => BattleStore.state.intents[id]?.skill_id === 'E-00'", arg=source)
    act("uncommit").click()
    guest.wait_for_function("id => !BattleStore.state.intents[id]?.committed", arg=source)
    act("cancel").click()

    # ドラッグ：Escで中止、相手の上で離すと対象になる。途中でほかの人が宣言しても切れない。
    battle = page.evaluate("BattleStore.state.battle_id")
    other = [s["slot_id"] for s in slots if s["actor_id"] == "ally1"]
    target = {"type": "single_slot", "slot_id": badge(page, "enemy0").get_attribute("data-slot-id")}
    own = guest.locator(f'.slot-badge[data-slot-id="{source}"]')
    middle = lambda el: (lambda b: (b["x"] + b["width"] / 2, b["y"] + b["height"] / 2))(el.bounding_box())
    foe = badge(guest, "enemy1")
    for stop in (True, False):
        guest.mouse.move(*middle(own))
        guest.mouse.down()
        guest.mouse.move(*middle(foe), steps=5)
        rival = other[0 if stop else 1]
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": battle, "slot_id": rival, "skill_id": "E-00", "target": target})
        guest.wait_for_function("id => BattleStore.state.intents[id]?.committed", arg=rival)
        expect(guest.locator('#map-arrow-layer [data-arrow-id="aim"]')).to_have_count(1)
        if stop:
            guest.screenshot(path=OUT / "hand-drag.png")
            guest.keyboard.press("Escape")
            expect(guest.locator('#map-arrow-layer [data-arrow-id="aim"]')).to_have_count(0)
        guest.mouse.up()
        aimed = guest.evaluate("BattleStore.state.declare.targetSlotId")
        assert aimed == (None if stop else foe.get_attribute("data-slot-id")), (stop, aimed)
    guest.locator(CARD.format("E-00")).click()
    guest.wait_for_function("id => BattleStore.state.intents[id]?.committed", arg=source)
    act("next").click()
    assert guest.evaluate("BattleStore.state.declare.sourceSlotId") == next(s["slot_id"] for s in mine if s["slot_id"] != source)

    # 技だけ選んだ下書きは、ほかの人が宣言を取り消しても残る。
    guest.locator(CARD.format("Pp-03")).click()
    emit(page, "battle_intent_uncommit", {"room_id": room, "battle_id": battle, "slot_id": other[0]})
    guest.wait_for_function("id => !BattleStore.state.intents[id]?.committed", arg=other[0])
    expect(note).to_contain_text("突き崩す")

    # 書庫：検索して選ぶと手札へ戻る。
    guest.locator("[data-library]").click()
    guest.locator("#battle-library input[type=search]").fill("横振り")
    expect(guest.locator("#battle-library .skill-card")).to_have_count(1)
    guest.screenshot(path=OUT / "hand-library.png")
    guest.keyboard.press("Escape")
    expect(guest.locator("#battle-library")).to_be_hidden()

    # 即時発動とアイテム。宣言の下書きは残る。
    guest.locator(CARD.format("Ps-01")).click()
    guest.locator("#dock-immediate-icon").click()
    guest.locator('.supply-card[data-supply="ally0/B-01"]').click()
    guest.locator(".supply-detail > button").click()
    guest.wait_for_function("battleState.characters.find(char => char.id === 'ally0').mp === 1")
    expect(guest.locator(".supply-card:not(.is-off)")).to_have_count(0)
    guest.locator("#dock-item-icon").click()
    guest.locator(".supply-card").first.click()
    guest.screenshot(path=OUT / "hand-items.png")
    guest.locator(".supply-detail > button").click()
    guest.wait_for_function("id => (battleState.characters.find(char => char.id === 'ally0').inventory[id] || 0) === 1", arg=items[0])
    guest.locator(".supply-back").click()
    expect(note).to_contain_text("横振り")

    # 全員が宣言すると、解決を始められる。
    resolve = page.locator("#sr-resolve-confirm-btn")
    expect(resolve).to_be_disabled()
    for slot in slots:
        if not intent(page, slot["slot_id"]).get("committed"):
            foes = next(s["slot_id"] for s in slots if s["team"] != slot["team"])
            emit(page, "battle_intent_commit", {"room_id": room, "battle_id": battle, "slot_id": slot["slot_id"], "skill_id": "E-00",
                                                "target": {"type": "single_slot", "slot_id": foes}})
    expect(resolve).to_be_enabled()
    page.locator("#battle-chat-btn").click()   # チャットを開いていても押せる
    page.wait_for_timeout(300)
    page.screenshot(path=OUT / "hand-chat.png")
    resolve.click()
    for who, name in ((page, "gm"), (guest, "player")):
        expect(who.locator("#battle-replay")).to_be_visible(timeout=25000)
        expect(who.locator("#battle-hand .hand-main")).to_be_hidden()
        who.wait_for_timeout(600)
        who.screenshot(path=OUT / f"hand-resolve-{name}.png")
    guest.context.close()


def layout(page, base, count):
    """人数と画面の大きさを替えて、重なりと押した時の速さを見る。"""
    people = team("ally", count) + team("enemy", count)
    for char in people:
        char.update(mp=12, maxMp=12, commands="\n".join(FIRST + PALETTE + [f"5+1d6 【ZZ-{i:03} 増やした技{i}】" for i in range(500)]))
    open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    page.evaluate("for (let i = 0; i < 500; i++) window.allSkillData[`ZZ-${String(i).padStart(3, '0')}`] = { ...window.allSkillData['Ps-01'] }")
    start(page)
    page.locator('.map-token[data-id="ally0"] .slot-badge').first.click()
    problems = []
    for width, height in VIEWS:
        page.set_viewport_size({"width": width, "height": height})
        page.mouse.move(width / 2, 5)
        page.wait_for_timeout(350)
        bad = page.evaluate(OVERLAPS) + page.evaluate(TIDY)
        page.screenshot(path=OUT / f"hand-{count}-{width}.png")
        print(f"{count}対{count} {width}", bad or "重なりなし", flush=True)
        problems += bad
    page.set_viewport_size({"width": VIEWS[0][0], "height": VIEWS[0][1]})
    times = page.evaluate(SPEED)
    print("  押してから描き終わるまでms", times, flush=True)
    assert max(times) <= 100, times
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--only", choices=("declare", "layout"))
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors, problems = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")

        def fresh():
            page = browser.new_context(base_url=args.base, viewport={"width": VIEWS[0][0], "height": VIEWS[0][1]}).new_page()
            page.set_default_timeout(12000)
            page.on("pageerror", lambda error: errors.append(error.stack))
            return page
        if args.only != "layout":
            declaring(browser, fresh(), args.base, errors)
            print("宣言・即時発動・アイテム・解決の開始 合格", flush=True)
        if args.only != "declare":
            for count in (4, 6, 10):
                problems += layout(fresh(), args.base, count)
        browser.close()
    assert not errors and not problems, (errors, problems)
    print("合格", OUT)


if __name__ == "__main__":
    main()
