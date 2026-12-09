"""確認用の試遊DBで行商人と核片を2人で確かめ、画面を撮影する。

scripts.hollow_seed で空の確認用DBを用意し、そのパスを GEMTRPG_CHECK_DB に設定する。
Playwright 環境から python -m scripts.hollow_shop_check --app-python <アプリ用Python> を実行する。
写真の出力先は _local/pr35_23_shots/。
"""

import argparse
from itertools import combinations
from urllib.parse import urlencode
from uuid import uuid4

from playwright.sync_api import expect

from scripts.hollow_data_proto.check_app import BASE, CONTRAST, DB, ROOT, api, click, launch_and_verify, register
from scripts.hollow_event_ui_check import entry, field, save
from scripts.hollow_run_check import command, create_owned, enter_room, resolve_round, wait_for
from scripts.hollow_shards_check import disk_map, routes

OUT = ROOT / "_local/pr35_23_shots"
VIEW = "#hollow-map-view"


def photograph(page, name):
    for width in (1280, 700):
        page.set_viewport_size({"width": width, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), name
        if page.locator(".hollow-shop").is_visible():
            assert page.locator(".hollow-shop").evaluate("(el) => el.scrollWidth <= el.clientWidth + 1"), name
        page.screenshot(path=OUT / f"{width}-{name}.png", animations="disabled")
    page.set_viewport_size({"width": 1280, "height": 900})


def edit_library(page, measure):
    page.goto(BASE + "/#hollow-data")
    expect(page.get_by_role("button", name="＋ 新規", exact=True)).to_be_visible()
    expect(page.locator(".unit-workspace")).not_to_have_attribute("aria-busy", "true")
    event_tab = page.locator('.unit-tabs [data-kind="hollow_event"]')
    event_tab.click()
    expect(event_tab).to_have_attribute("aria-pressed", "true")
    click(page, "＋ 新規")
    field(page, "name").fill("核片の泉")
    field(page, "text").fill("光の下に核片が沈んでいる。")
    for index, (label, cost, amount) in enumerate((("灯に核片を供える", 10, 15),
                                                   ("水底の核片を拾う", None, 65),
                                                   ("奥の灯をともす", 9999, 1))):
        if index:
            click(page, "＋ 選択肢を追加")
        path = f"choices.{index}"
        field(page, path + ".label").fill(label)
        field(page, path + ".cost_shards").fill(str(cost or 1))
        if cost is None:
            field(page, path + ".cost_shards").fill("")
        if index == 0:
            field(page, path + ".check").select_option("yes")
            field(page, path + ".skill").select_option("五感")
            field(page, path + ".difficulty").fill("2")
        field(page, path + ".effect.kind").select_option("shards")
        field(page, path + ".effect.value").fill(str(amount))
        expect(field(page, path + ".target")).to_have_count(0)
    event = save(page, "hollow_event")["entry_id"]
    field(page, "choices.0.cost_shards").scroll_into_view_if_needed()
    photograph(page, "ホロウデータ-イベント")

    entry(page, "drop_table", "HD-01")
    field(page, "rows.0.weight").fill("0")
    field(page, "rows.1.weight").fill("0")
    field(page, "rows.2.kind").select_option("item")
    field(page, "rows.2.kind").select_option("shards")
    field(page, "rows.2.value").fill("35")
    expect(field(page, "rows.2.id")).to_have_count(0)
    expect(page.locator("[data-encounter-share]").last).to_have_text("100%")
    save(page, "drop_table", "HD-01")
    photograph(page, "ホロウデータ-ドロップ表")
    entry(page, "treasure_chest", "HC-01")
    expect(page.get_by_text("核片 35 · 100%", exact=True)).to_be_visible()

    entry(page, "hollow_map", "HM-01")
    page.locator('.unit-toc [data-section="events"]').click()
    for kind, weight in {"normal": 2, "elite": 5, "chest": 3, "miasma": 5, "merchant": 3}.items():
        field(page, f"event_weights.{kind}").fill(str(weight))
    field(page, "events.0.event_id").select_option(event)
    field(page, "events.1.weight").fill("0")
    save(page, "hollow_map", "HM-01")
    expect(page.locator('[data-event-share="merchant"]')).to_contain_text("16.7%")
    photograph(page, "ホロウデータ-マップ")
    measure(page, [('[data-event-share="merchant"]', None),
                   ('[data-event="merchant"] input', 'borderTopColor')])
    page.reload()
    expect(page.get_by_role("button", name="＋ 新規", exact=True)).to_be_visible()
    expect(page.locator(".unit-workspace")).not_to_have_attribute("aria-busy", "true")
    for kind, key, path, value in (
        ("hollow_map", "HM-01", "event_weights.merchant", "3"),
        ("hollow_event", event, "choices.0.cost_shards", "10"),
        ("hollow_event", event, "choices.1.cost_shards", ""),
        ("hollow_event", event, "choices.1.effect.value", "65"),
        ("drop_table", "HD-01", "rows.2.value", "35"),
    ):
        entry(page, kind, key)
        if kind == "hollow_map":
            page.locator('.unit-toc [data-section="events"]').click()
        expect(field(page, path)).to_have_value(value)


def route_for(layout):
    for path in routes(layout):
        kinds = [node["type"] for node in path]
        if not {"battle", "chest", "merchant"} <= set(kinds) or kinds.count("elite") < 3 or kinds.count("miasma") < 2:
            continue
        for take in combinations((node["floor"] for node in path if node["type"] == "elite"), 2):
            balance = 0
            paid = merchant = None
            for node in path:
                floor, kind = node["floor"], node["type"]
                if kind == "miasma" and paid is None and balance >= 10 and kinds[:floor - 1].count("miasma"):
                    paid = floor
                    balance += 5
                elif kind == "merchant" and merchant is None and balance >= 85:
                    merchant = floor
                    balance -= 75
                else:
                    balance += {"battle": 15, "elite": 30 if floor in take else 60,
                                "chest": 35, "miasma": 65}.get(kind, 0)
            if merchant and paid and balance >= 90:
                return path, take, paid, merchant
    return None


def begin(host, player, owned, suffix):
    for attempt in range(32):
        room = f"核片と行商人 {suffix}-{attempt}"
        code = api(host, "POST", "/api/hollow/rooms", room_name=room)["join_code"]
        api(player, "POST", "/api/join_room_by_code", room_name=room, join_code=code, play_mode="hollow")
        for page, key in zip((host, player), owned, strict=True):
            enter_room(page, room)
            command(page, "hollow_party_add_owned", owned_ids=[key])
        click(host, "ランを始める")
        host.locator(".hollow-choice-card").filter(has_text="鉄の坑道").click()
        click(host, "進む")
        layout = wait_for(lambda: disk_map(DB, room), bool)
        if route := route_for(layout):
            return room, route
        command(host, "hollow_retreat")
        for page in (host, player):
            click(page, "ダンジョンへ戻る")
            expect(page.get_by_role("heading", name="ホロウダンジョン", exact=True)).to_be_visible()
    raise AssertionError("試遊項目を通れる地図が見つかりません")


def action(page, key):
    return page.locator(f'{VIEW} [data-shop-action="{key}"]')


def tab(page, key):
    action(page, "tab").filter(has_text=key).click()


def item_button(page, action_name, item):
    return action(page, action_name).and_(page.locator(f'[data-key="{item}"]'))


def trade(page, kind, item=None, *, capture=False, measure=None):
    (item_button(page, kind, item) if item else action(page, kind)).click()
    dialog = page.locator("dialog.hollow-shop-confirm")
    expect(dialog).to_be_visible()
    expect(dialog.locator("dl")).to_contain_text("→")
    if capture:
        expect(dialog.locator(".hollow-shop-alert")).to_contain_text("発熱")
        photograph(page, "購入確認-負荷段階")
        measure(page, [(".hollow-shop-alert", None), (".hollow-shop-load", None),
                       (".hollow-shop-confirm .hollow-shards", None)])
    dialog.get_by_role("button", name="買う" if kind == "buy" else "売る", exact=True).click()


def merchant(host, player, state, measure):
    before = state()["hollow"]["run"]
    store = before["current_event"]["shop"]
    item = min((offer for offer in store["stock"] if offer["relic_id"] not in before["relics"]),
               key=lambda offer: offer["price"])
    key = item["relic_id"]
    expect(player.locator(".hollow-shop")).to_be_visible()
    expect(player.locator(f"{VIEW} [data-shop-action]")).to_have_count(0)
    photograph(host, "行商人-ホスト")
    measure(host, [(".hollow-merchant h3", None), (".hollow-merchant > p", None),
                   (".hollow-shop-purse .hollow-shards", None), (".hollow-shop-purse", "borderTopColor"),
                   (".hollow-shop-offer .hr-reward-card", "borderTopColor"),
                   (".hollow-shop-offer .hr-effect", None), (".hollow-depth-sub .hollow-shards", None)])
    player.locator(f'[data-pin="{key}"]').click()
    expect(host.locator(".hollow-shop-offer .hollow-pins")).to_have_count(1)
    photograph(player, "行商人-プレイヤー")
    player.locator(f'[data-pin="{key}"]').click()
    expect(host.locator(".hollow-shop-offer .hollow-pins")).to_have_count(0)
    trade(host, "buy", key, capture=True, measure=measure)
    expect(host.locator(".hollow-shop-sold")).to_be_visible()
    tab(host, "売る")
    item_button(host, "pick", key).click()
    photograph(host, "売却")
    trade(host, "sell")
    expect(item_button(host, "pick", key)).to_have_count(0)
    tab(host, "買う")
    # 休息の前なら全候補を推薦できる所持がある。
    player.locator(".hollow-shop [data-pin]").first.click()
    expect(host.locator(".hollow-shop-offer .hollow-pins")).to_have_count(1)
    action(host, "rest").click()
    expect(host.locator(".hollow-shop-service").first).to_contain_text("利用済み")
    action(host, "reroll").click()
    expect(host.locator(".hollow-shop-offer .hollow-pins")).to_have_count(0)
    expect(action(host, "reroll")).to_contain_text("核片 20")
    after = state()["hollow"]["run"]
    assert after["shards"] == before["shards"] - item["price"] + store["sell_prices"].get(key, item["price"] // 3) - 35
    assert after["mana_load"] == before["mana_load"] + item["card"]["rank"]


def boss_shop(host, player, state):
    expect(host.locator(".hollow-shop h2")).to_have_text("ボス前の店")
    expect(player.locator(".hr-fusion-title")).to_have_text("虚夢変転")
    expect(player.locator(".hollow-shop-tabs")).to_have_count(0)
    before = state()["hollow"]["run"]
    assert len(before["relics"]) >= 2
    offer = min((offer for offer in before["current_event"]["shop"]["stock"] if offer["relic_id"] not in before["relics"]),
                key=lambda offer: offer["price"])
    trade(host, "buy", offer["relic_id"])
    expect(host.locator(".hollow-shop-sold")).to_be_visible()
    tab(host, "虚夢変転")
    forge = host.locator(".hr-forge")
    expect(forge.locator(".hr-wish")).to_contain_text("無料 残り1回")

    def fuse(first, second, category):
        for item in (first, second):
            forge.locator(f'[data-relic-action="add"][data-key="{item}"]').click()
        forge.locator("[data-relic-wish]").check()
        forge.get_by_role("button", name=category, exact=True).click()
        click(host, "変転する")

    photograph(host, "ボス前の店-虚夢変転")
    fuse(offer["relic_id"], before["relics"][0], "斬撃")
    expect(forge.locator(".hr-wish")).to_contain_text("核片 40")
    first = state()["hollow"]["run"]
    assert first["shards"] == before["shards"] - offer["price"]
    fuse(first["fusion"]["result"]["relic_id"], before["relics"][1], "亀裂")
    expect(host.locator(".hr-result .hr-category")).to_contain_text("亀裂")
    second = state()["hollow"]["run"]
    assert second["shards"] == first["shards"] - 40
    result = second["fusion"]["result"]["relic_id"]
    tab(host, "売る")
    item_button(host, "pick", result).click()
    trade(host, "sell")
    expect(item_button(host, "pick", result)).to_have_count(0)
    action(host, "leave").click()
    expect(host.locator("#map-viewport")).to_be_visible()


def play(author, host, player, room, route, measure):
    path, take, pay, shop_floor = route
    get_state = lambda: api(host, "GET", "/load_room?" + urlencode({"name": room}))
    pages = host, player
    seen = set()
    for node in [*path, {"floor": 10, "type": "boss"}]:
        floor, kind = node["floor"], node["type"]
        before = get_state()["hollow"]["run"]
        if floor == shop_floor:
            row = api(author, "GET", "/api/units/hollow_load_stage/HL-01")
            api(author, "PUT", "/api/units/hollow_load_stage/HL-01", base_revision=row["revision"],
                payload={**row["payload"], "threshold": before["mana_load"] + 2})
        if floor < 10:
            control = host.locator(f'[data-node="{node["id"]}"]')
            if floor == shop_floor:
                control.scroll_into_view_if_needed()
                photograph(host, "地図-行商人")
                measure(host, [(".hollow-node.type-merchant", None),
                               (".hollow-node.type-merchant", "borderTopColor")])
            control.click()
            host.locator("dialog.hollow-map-entry").get_by_role("button", name="入場", exact=True).click()
        if kind in ("battle", "elite", "boss"):
            expect(host.locator("#map-viewport")).to_be_visible()
            for _ in range(6):
                if resolve_round(host, get_state, room)["combat_phase"] == "ready":
                    break
            run = get_state()["hollow"]["run"]
            assert any(row["floor"] == floor and row.get("outcome") == "VICTORY" for row in run["log"])
            if kind == "battle":
                expect(host.locator(".hollow-victory-banner")).to_contain_text("核片 +15")
                if kind not in seen:
                    photograph(host, "通常戦闘-制圧")
                    measure(host, [(".hollow-victory-gain .hollow-shards", None)])
                host.locator('[data-route-action="close-victory"]').click()
                expect(player.locator(".hollow-victory-banner")).to_be_visible()
                player.locator('[data-route-action="close-victory"]').click()
            else:
                heading = host.locator(".hr-reward-shards")
                amount = 60 if kind == "boss" else 30
                expect(heading).to_contain_text(f"勝利の核片 +{amount}")
                if kind == "elite" and kind not in seen:
                    photograph(host, "精鋭-報酬")
                    measure(host, [(".hr-reward-shards .hollow-shards", None)])
                if floor in take or kind == "boss":
                    card = next(card for card in run["reward"]["cards"] if card["id"] not in run["relics"])
                    host.locator(f'[data-relic-action="select"][data-key="{card["id"]}"]').click()
                    click(host, f"受け取る（核片 +{amount}）")
                else:
                    click(host, "見送って核片を +60（2倍）")
        elif kind == "merchant":
            expect(host.locator(".hollow-shop")).to_be_visible()
            if floor == shop_floor:
                merchant(host, player, get_state, measure)
                host.locator("#dock-hollow-relic").click()
                expect(host.locator(".hr-dialog .hollow-shards")).to_contain_text("核片")
                photograph(host, "深度計と淵遺物の窓")
                click(host, "閉じる")
                photograph(host, "深度計")
            action(host, "leave").click()
        else:
            expect(host.locator(".he-screen")).to_be_visible()
            if kind == "miasma":
                expect(host.locator('[data-event-choice="2"]')).to_be_disabled()
                host.locator(f'[data-event-choice="{0 if floor == pay else 1}"]').click()
                if floor == pay:
                    host.locator(".he-member:enabled").first.click()
                host.locator('[data-event-action="decide"]').click()
                expect(host.locator(".he-gain")).to_contain_text(f"核片 +{15 if floor == pay else 65}")
                if floor == pay:
                    expect(host.locator(".he-dice strong")).to_have_text("成功")
                    expect(host.locator(".he-actor .hollow-shards")).to_contain_text("支払い 核片 −10")
            else:
                expect(host.locator(".he-loot")).to_contain_text("核片 +35")
                expect(host.locator(".he-pick")).to_have_count(0)
                host.locator('[data-event-action="take"]').click()
            for page in pages:
                page.locator('[data-event-action="close"]').click()
        if floor == 9:
            boss_shop(host, player, get_state)
        if floor == 10:
            for page in pages:
                expect(page.locator(".he-rest")).to_be_visible()
                page.locator('[data-event-action="close"]').click()
                expect(page.locator(".hollow-choice-card").filter(has_text="古い晶脈")).to_be_visible()
            photograph(host, "町の後-マップ候補")
        seen.add(kind)
        print(f"{floor}F {kind} を確認", flush=True)


def verify(browser):
    suffix = uuid4().hex[:6]
    author = register(browser, "ShardAuthor" + suffix, author=True)
    host, player = [register(browser, name + suffix) for name in ("ShardHost", "ShardPlayer")]
    errors, contrast = [], []
    for page in (author, host, player):
        page.set_default_timeout(15000)
        page.on("pageerror", lambda error: errors.append(error.stack or str(error)))

    def measure(page, checks):
        contrast.extend(page.evaluate(CONTRAST, checks))

    OUT.mkdir(parents=True, exist_ok=True)
    try:
        edit_library(author, measure)
    except Exception:
        print("画面のエラー", errors, author.locator(".cat-message").all_text_contents(), flush=True)
        raise
    for key, threshold in (("HL-02", 100), ("HL-03", 200)):
        row = api(author, "GET", f"/api/units/hollow_load_stage/{key}")
        api(author, "PUT", f"/api/units/hollow_load_stage/{key}", base_revision=row["revision"],
            payload={**row["payload"], "threshold": threshold})
    skill = api(host, "GET", "/api/get_skill_data")["Ps-01"]["チャットパレット"]
    owned = [create_owned(page, name, skill, hp=250, strength=350, portrait=portrait)
             for page, name, portrait in ((host, "灯の剣士", "女冒険者"), (player, "晶の護衛", "男冒険者"))]
    room, route = begin(host, player, owned, suffix)
    print("試遊の経路", [(node["floor"], node["type"]) for node in route[0]], flush=True)
    play(author, host, player, room, route, measure)
    print("コントラスト", contrast, flush=True)
    assert all(ratio >= minimum for _, ratio, minimum in contrast), contrast
    assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app-python", required=True)
    launch_and_verify(parser.parse_args().app_python, exercise=verify)
