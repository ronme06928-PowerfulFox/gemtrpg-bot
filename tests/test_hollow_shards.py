from copy import deepcopy

import pytest

from extensions import active_room_states, socketio
from manager.catalog.kinds import CatalogValidationError
from manager.hollow import run as commands
from manager.hollow.map import build_map, next_nodes, node_at
from manager.room_manager import build_participant_state, flush_room_state_now, get_room_state
from manager.units.repository import get, save
from tests.test_hollow_run import ROOM, _resolve_complete, dungeon, expedition, room_clients  # noqa: F401


def add(kind, name, **payload):
    return save(kind, None, {"name": name, **payload})[0].entry_id


def set_area(**fields):
    area = get("hollow_map", "HM-01")
    save("hollow_map", area.entry_id, area.payload | fields, base_revision=area.revision)


def start(state):
    commands.start_run(ROOM, "owner", seed=21)
    commands.choose_map(ROOM, "owner", "HM-01", 1)
    return state["hollow"]["run"]


def enter(state, kind, *, floor=1):
    run = state["hollow"]["run"]
    layout = run["map"]
    layout["current"] = layout["rows"][floor - 1][0]["id"]
    node = node_at(layout, next_nodes(layout)[0])
    assert node["floor"] == floor
    node["type"] = kind
    commands.select_node(ROOM, "owner", node["id"], 1)
    return state["hollow"]["run"]


@pytest.mark.parametrize(("kind", "decision", "expected"), [
    ("battle", None, 15), ("elite", "take", 30), ("elite", "skip", 60),
    ("elite", None, 30), ("boss", "take", 60), ("boss", "skip", 120), ("boss", None, 60),
])
def test_victory_credits_shards_once(dungeon, kind, decision, expected):
    _, _, state, _ = dungeon
    key = None
    if decision:
        buff = add("hollow_buff", "報酬の効果", effect={})
        key = add("relic", "札", category="斬撃", rank=1, buff_id=buff)
    assert start(state)["shards"] == 0
    run = enter(state, kind, floor=10 if kind == "boss" else 1)
    for char in state["characters"]:
        if char["type"] == "enemy":
            char["hp"] = 0
    assert _resolve_complete(state, "owner", 1)
    commands.after_round(ROOM, "owner")
    if decision:
        assert run["reward"]["shards"] == (60 if kind == "boss" else 30)
        assert run["shards"] == 0
        commands.choose_reward(ROOM, "owner", run["floor"], key if decision == "take" else None)
        with pytest.raises(ValueError):
            commands.choose_reward(ROOM, "owner", run["floor"], key)
    else:
        assert run["current_event"]["shards_gained"] == expected
    assert "reward" not in run
    assert run["shards"] == expected
    assert run["mana_load"] == 1 + int(decision == "take")


def win(state):
    for char in state["characters"]:
        if char["type"] == "enemy":
            char["hp"] = 0
    assert _resolve_complete(state, "owner", 1)


@pytest.mark.parametrize("kind", ["battle", "elite", "miasma", "chest", "camp"])
def test_boss_shop_opens_after_any_ninth_floor(dungeon, kind):
    _, _, state, _ = dungeon
    miasma = add("hollow_event", "魔素", choices=[{"label": "通過"}])
    table = add("drop_table", "核片の表", rows=[{"kind": "shards", "value": 6, "weight": 1}])
    chest = add("treasure_chest", "箱", drop_table_id=table)
    add("fixed_floor", "キャンプ", floor=9, type="camp")
    set_area(events=[{"event_id": miasma, "weight": 1}], chests=[{"chest_id": chest, "weight": 1}])
    start(state)
    run = enter(state, kind, floor=9)
    if kind in ("battle", "elite"):
        win(state)
    elif kind in ("miasma", "chest"):
        selection = 0 if kind == "miasma" else True
        commands.resolve_event(ROOM, "owner", kind, 9, selection, None)
    assert run["log"][-1]["type"] == kind
    assert run["current_event"]["type"] == "merchant" and not run["current_event"]["resolved"]
    assert run["fusion"]["floor"] == 9
    with pytest.raises(ValueError):
        commands.select_node(ROOM, "owner", "n10a", 1)
    commands.shop_action(ROOM, "owner", 9, "leave")
    assert run["current_event"]["resolved"] and "fusion" not in run
    commands.select_node(ROOM, "owner", "n10a", 1)


def test_boss_shop_trades_and_fuses_in_either_order(dungeon):
    from manager.hollow.pins import pin_scene

    _, _, state, _ = dungeon
    buff = add("hollow_buff", "効果", effect={})
    bought, crafted = [add("relic", name, rank=1, category=category, buff_id=buff)
                       for name, category in (("材料", "出血"), ("祈念の結果", "斬撃"))]
    set_area(category_weights={"出血": 1})
    start(state)
    run = enter(state, "battle", floor=9)
    win(state)
    run.update(shards=70, materials={"1": 1})
    assert pin_scene(state, run) == ("shop:9:0", [bought])
    commands.shop_action(ROOM, "owner", 9, "buy", relic_id=bought, rerolls=0)
    assert pin_scene(state, run) == ("shop:9:0", [])
    inputs = [{"relic_id": bought}, {"rank": 1}]
    assert commands.preview_fusion(ROOM, "owner", 9, inputs)["special"] is False
    assert commands.fuse_relics(ROOM, "owner", 9, inputs, "斬撃")["result"]["relic_id"] == crafted
    assert run["shards"] == 40 and run["mana_load"] == 2
    commands.shop_action(ROOM, "owner", 9, "sell", relic_id=crafted)
    assert run["shards"] == 50 and run["mana_load"] == 2
    commands.shop_action(ROOM, "owner", 9, "leave")
    with pytest.raises(ValueError):
        commands.preview_fusion(ROOM, "owner", 9, inputs)


def test_defeat_erases_balance_without_awarding_shards(dungeon):
    _, _, state, _ = dungeon
    start(state)["shards"] = 7
    run = enter(state, "battle")
    for char in state["characters"]:
        if char["type"] == "ally":
            char["hp"] = 0
    assert _resolve_complete(state, "owner", 1)
    assert run["result"]["outcome"] == "DEFEAT"
    assert "shards" not in run and "shards_gained" not in run["current_event"]


def test_merchant_guarantee_with_zero_weight_across_tiers():
    weighted = {"event_weights": {"normal": 1, "merchant": 100}}
    for seed in range(100):
        ninth = build_map({"tier": 1}, weighted, {}, seed)["rows"][9]
        assert {node["type"] for node in ninth} == {"battle"}
    area = {"event_weights": {"normal": 1, "merchant": 0}}
    fixed = {45: {"type": "camp"}}
    for tier in range(1, 6):
        for seed in range(100):
            args = {"tier": tier}, area, fixed, seed
            layout = build_map(*args)
            assert layout == build_map(*args)
            merchants = [node for row in layout["rows"][4:8] for node in row if node["type"] == "merchant"]
            assert len(merchants) == 1
            assert layout["rows"][10][0]["type"] == "boss"
            if tier == 5:
                assert layout["rows"][5][0]["type"] == "camp"


@pytest.fixture
def shop_room(dungeon):
    app, clients, state, _ = dungeon
    for rank, category, count in ((1, "出血", 5), (2, "出血", 5), (3, "出血", 1), (1, "出身強化", 1)):
        for index in range(count):
            buff = add("hollow_buff", f"恩恵{rank}-{category}-{index}", effect={})
            add("relic", f"店の品{rank}-{category}-{index}", category=category, rank=rank, buff_id=buff)
    set_area(category_weights={"出血": 1})
    run = start(state)
    run["shards"] = 500
    run = enter(state, "merchant")
    return app, clients, state, run


def test_shop_socket_permissions_transactions_pins_and_reload(shop_room):
    from events import socket_hollow, socket_main

    app, clients, state, run = shop_room
    for name, handler in (("connect", socket_main.handle_connect), ("join_room", socket_main.handle_join_room),
                          ("disconnect", socket_main.handle_disconnect), ("hollow_shop", socket_hollow.handle_shop),
                          ("hollow_pin", socket_hollow.handle_pin)):
        socketio.on_event(name, handler)
    owner, guest = [socketio.test_client(app, flask_test_client=clients[name]) for name in ("owner", "guest")]
    try:
        for client in (owner, guest):
            client.emit("join_room", {"room": ROOM})
        def act(action, client=owner, **payload):
            return client.emit("hollow_shop", {"floor": 1, "action": action, **payload}, callback=True)

        assert run["mana_load"] == 1 and state["combat_phase"] != "active"
        shop = run["current_event"]["shop"]
        initial = deepcopy(shop)
        stock = initial["stock"]
        ids = [line["relic_id"] for line in stock]
        assert len(set(ids)) == 3
        projection = build_participant_state(state)["hollow"]["run"]
        assert projection["shards"] == 500
        assert projection["current_event"]["shop"]["reroll_price"] == 10
        for item in projection["current_event"]["shop"]["stock"]:
            assert item["card"]["rank"] <= 2 and item["card"]["category"] == "出血"
            assert item["price"] in (30, 50)
        for action in ("buy", "sell", "rest", "reroll", "leave"):
            assert not act(action, guest, relic_id=ids[0], rerolls=0)["ok"]

        with pytest.raises(ValueError):
            commands.select_node(ROOM, "owner", next_nodes(run["map"])[0], 1)
        opts = [dict(relic_id=key, rerolls=0) for key in ids]
        assert guest.emit("hollow_pin", {"scene": "shop:1:0", "option": ids[0]}, callback=True)["ok"]
        run["shards"] = 1
        assert not act("buy", **opts[0])["ok"]
        assert run["shards"] == 1 and shop == initial
        run["shards"] = 500
        definition = get("relic", ids[0]).payload
        rank = definition["rank"]
        run["relics"].append(ids[0])
        assert act("buy", **opts[0])["ok"]
        assert run["shards"] == 500 - stock[0]["price"] and run["mana_load"] == 1 + rank
        assert run["materials"] == {str(rank): 1}
        assert shop["stock"][0]["sold"] and not act("buy", **opts[0])["ok"]
        assert build_participant_state(state)["hollow"]["run"]["pins"]["by_user"] == {}

        def reload_shop():
            assert flush_room_state_now(ROOM)
            active_room_states.pop(ROOM)
            loaded = get_room_state(ROOM)
            loaded_run = loaded["hollow"]["run"]
            assert loaded_run["current_event"]["shop"] == shop
            return loaded, loaded_run, loaded_run["current_event"]["shop"]

        state, run, shop = reload_shop()
        for index, hp, mp in ((0, 59, 9), (4, 4, 1), (5, 0, 1)):
            state["characters"][index].update(hp=hp, mp=mp)
        before = run["shards"]
        assert act("rest")["ok"] and not act("rest")["ok"]
        assert run["shards"] == before - 25
        assert [(state["characters"][i]["hp"], state["characters"][i]["mp"]) for i in (0, 4, 5)] == [
            (60, 10), (22, 4), (0, 1),
        ]
        assert guest.emit("hollow_pin", {"scene": "shop:1:0", "option": ids[1]}, callback=True)["ok"]
        for count, price in enumerate((10, 20, 30)):
            before = run["shards"]
            assert act("reroll", rerolls=count)["ok"]
            assert not act("reroll", rerolls=count)["ok"]
            assert run["shards"] == before - price and shop["rerolls"] == count + 1
        assert all(not line["sold"] for line in shop["stock"])
        assert shop["stock"] != initial["stock"] and shop["rest_bought"]
        assert build_participant_state(state)["hollow"]["run"]["pins"] == {"scene": "shop:1:3", "by_user": {}}
        assert not act("buy", **opts[1])["ok"]
        state, run, shop = reload_shop()

        from manager.hollow.relic_buffs import sync_expedition_buffs
        sync_expedition_buffs(state, run)
        buff_id = definition["buff_id"]
        assert buff_id in {row["buff_id"] for row in state["characters"][0]["special_buffs"]}
        before = run["shards"]
        assert not act("sell", relic_id=rank)["ok"]
        assert act("sell", relic_id=ids[0])["ok"]
        assert not act("sell", relic_id=ids[0])["ok"]
        assert run["shards"] == before + stock[0]["price"] // 3 and run["mana_load"] == 1 + rank
        assert act("leave")["ok"] and not act("leave")["ok"]
        enter(state, "battle", floor=2)
        assert buff_id not in {row["buff_id"] for row in state["characters"][0]["special_buffs"]}
    finally:
        for client in (owner, guest):
            client.disconnect()


def test_retreat_from_open_shop_erases_shards(shop_room):
    _, _, _, run = shop_room
    commands.retreat(ROOM, "owner")
    assert run["result"]["outcome"] == "RETREAT" and "shards" not in run


def test_wish_is_free_then_paid_and_rejects_insufficient_balance(dungeon):
    _, _, state, _ = dungeon
    buff = add("hollow_buff", "祈念の効果", effect={})
    add("relic", "出血の遺物", category="出血", rank=1, buff_id=buff)
    run = start(state)
    run = enter(state, "battle", floor=9)
    win(state)
    run.update(shards=40, materials={"1": 6})
    materials = [{"rank": 1}, {"rank": 1}]
    def wish_cost():
        return build_participant_state(state)["hollow"]["run"]["fusion"]["wish_cost"]
    assert wish_cost() == 0
    commands.fuse_relics(ROOM, "owner", 9, materials, "出血")
    assert run["shards"] == 40 and wish_cost() == 40
    commands.fuse_relics(ROOM, "owner", 9, materials, "出血")
    assert run["shards"] == 0 and wish_cost() == 40
    before = deepcopy(run)
    with pytest.raises(ValueError, match="核片"):
        commands.fuse_relics(ROOM, "owner", 9, materials, "出血")
    assert run == before


def test_miasma_payment_precedes_roll_and_chest_gives_shards(dungeon, monkeypatch):
    from manager.hollow import floor_events

    _, _, state, _ = dungeon
    miasma = add("hollow_event", "魔素", choices=[
        {"label": "探る", "cost_shards": 20, "difficulty": 10, "skill": "鑑定",
         "effect": {"kind": "shards", "value": 100}, "failure_effect": {"kind": "shards", "value": 3}},
        {"label": "集める", "effect": {"kind": "shards", "value": 25}},
    ])
    table = add("drop_table", "核片の表", rows=[{"kind": "shards", "value": 12, "weight": 1}])
    chest = add("treasure_chest", "箱", drop_table_id=table)
    set_area(events=[{"event_id": miasma, "weight": 1}], chests=[{"chest_id": chest, "weight": 1}])
    start(state)
    run = enter(state, "miasma")
    choices = build_participant_state(state)["hollow"]["run"]["current_event"]["choices"]
    assert choices[0] == {
        "label": "探る", "skill": "鑑定", "difficulty": 10, "needs_member": True, "cost_shards": 20,
        "effect_text": "核片＋100", "failure_effect_text": "核片＋3",
    }
    assert not choices[1]["needs_member"]
    with pytest.raises(ValueError, match="核片"):
        commands.resolve_event(ROOM, "owner", "miasma", 1, 0, "0")
    assert run["shards"] == 0 and not run["current_event"]["resolved"]
    run["shards"] = 20
    def fail_roll(level, difficulty):
        assert run["shards"] == 0
        return {"dice": [1, 1], "total": 2, "skill_level": level, "success": False}
    monkeypatch.setattr(floor_events, "roll_check", fail_roll)
    monkeypatch.setattr(floor_events, "roll_log", lambda *args, **kwargs: "判定に失敗")
    result = commands.resolve_event(ROOM, "owner", "miasma", 1, 0, "0")["event_result"]
    assert result["cost_shards"] == 20 and result["gain"]["value"] == run["shards"] == 3
    run = enter(state, "miasma", floor=2)
    commands.resolve_event(ROOM, "owner", "miasma", 2, 1, None)
    assert run["shards"] == 28
    run = enter(state, "chest", floor=3)
    view = build_participant_state(state)["hollow"]["run"]["current_event"]
    assert view["loot"] == {"kind": "shards", "value": 12}
    assert table not in str(view) and "rows" not in view
    commands.resolve_event(ROOM, "owner", "chest", 3, True, None)
    assert run["shards"] == 40


@pytest.mark.parametrize(("kind", "fields"), [
    ("hollow_event", {"choices": [{"label": "費用", "cost_shards": 0}]}),
    ("hollow_event", {"choices": [{"label": "費用", "cost_shards": True}]}),
    ("hollow_event", {"choices": [{"label": "取得", "effect": {"kind": "shards", "value": -1}}]}),
    ("hollow_event", {"choices": [{"label": "取得", "effect": {"kind": "shards", "value": 1, "id": "I-01"}}]}),
    ("hollow_event", {"choices": [{"label": "取得", "effect": {"kind": "shards", "value": 1}, "target": "selected"}]}),
    ("drop_table", {"rows": [{"kind": "shards", "value": 1, "id": "I-01", "weight": 1}]}),
    ("drop_table", {"rows": [{"kind": "shards", "value": 1.5, "weight": 1}]}),
])
def test_rejects_invalid_shard_fields(dungeon, kind, fields):
    with pytest.raises(CatalogValidationError):
        add(kind, "不正", **fields)
