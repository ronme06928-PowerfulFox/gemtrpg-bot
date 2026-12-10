import pytest

from extensions import socketio
from manager import room_manager
from manager.battle import common_manager
from manager.battle.buff_power import calculate_buff_power_bonus_parts
from manager.battle.damage_context import build_damage_context
from manager.game_logic import get_status_value, process_skill_effects
from manager.hollow import relics, run as commands
from manager.hollow.relic_buffs import sync_expedition_buffs
from manager.hollow.runtime import prepare_rewards
from manager.units.repository import save
from tests.test_hollow_floor_events import configure_map, descend, events  # noqa: F401
from tests.test_hollow_party import ROOM, expedition, room_clients  # noqa: F401
from tests.test_hollow_run import dungeon  # noqa: F401
from tests.test_select_resolve_smoke import _add_slot, _base_state, _set_intent
from tests.test_select_resolve_timing_normalization import (
    _patch_deterministic_clash, _patch_deterministic_one_sided, _resolve_one_sided,
)
from tests.test_timed_buff_effects import fighter, row


STRIKE = {"source": "skill", "param": "属性", "operator": "EQUALS", "value": "打撃"}
DECLARED_STRIKE = {"source": "self", "param": "宣言属性", "operator": "CONTAINS", "value": "打撃"}
PARTY_STRIKE = {"source": "battle", "param": "出撃全員の宣言属性", "operator": "CONTAINS", "value": "打撃"}


def _buff(name, effect):
    return save("hollow_buff", None, {"name": name, "effect": effect})[0].entry_id


def _relic(name, effect, *, target=None, rank=1):
    payload = {"name": name, "category": "打撃", "rank": rank, "buff_id": _buff(name, effect)}
    if target:
        payload["target"] = target
    return save("relic", None, payload)[0].entry_id


@pytest.fixture
def party(dungeon):
    _, _, state, _ = dungeon
    commands.start_run(ROOM, "owner", seed=55)
    commands.choose_map(ROOM, "owner", "HM-01", 1)
    descend()
    run = state["hollow"]["run"]
    prepare_rewards()
    return state, run


def _equip(state, run, *keys):
    run["relics"].extend(keys)
    prepare_rewards()
    sync_expedition_buffs(state, run)


@pytest.fixture
def host_socket(dungeon):
    from events import socket_hollow, socket_main
    from events.battle import common_routes

    app, clients, _, _ = dungeon
    for event, handler in (
        ("connect", socket_main.handle_connect), ("join_room", socket_main.handle_join_room),
        ("disconnect", socket_main.handle_disconnect),
        ("hollow_resolve_miasma", socket_hollow.handle_resolve_miasma),
        ("battle_resolve_start", common_routes.on_battle_resolve_start),
    ):
        socketio.on_event(event, handler)
    conn = socketio.test_client(app, flask_test_client=clients["owner"])
    conn.emit("join_room", {"room": ROOM})
    conn.get_received()
    try:
        yield conn
    finally:
        conn.disconnect()


@pytest.mark.parametrize("outcome", ["reserve", "defeat", "success"])
def test_rockfall_socket(dungeon, events, host_socket, monkeypatch, outcome):
    _, _, state, _ = dungeon
    reward = _relic("奇妙な紋様の鉄鉱石", {})
    event, _ = save("hollow_event", None, {"name": "岩棚の亀裂", "choices": [
        {"label": "手を伸ばす", "skill": "運動", "difficulty": 8,
         "effect": {"kind": "relic", "id": reward}, "failure_effect": {"kind": "damage", "value": 10}},
        {"label": "足元を通る", "effect": {"kind": "damage", "value": 10}},
    ]})
    configure_map((event.entry_id, events[1]), "miasma")
    run = descend()
    state["characters"][0]["hp"] = 10
    if outcome == "defeat":
        for char in state["characters"][1:6]:
            char["hp"] = 0
    monkeypatch.setattr("manager.exploration_roll.randint", lambda *_: 1)
    answer = host_socket.emit("hollow_resolve_miasma", {"floor": 1, "choice_index": int(outcome == "success"),
                                                       "char_id": "0"}, callback=True)
    assert answer["ok"]
    result = answer["event_result"]
    assert result["success"] == (outcome == "success")
    assert result["gain"] == {"kind": "damage", "value": 10, "char_id": "0",
                              "hp_before": 10, "hp_after": 0, "down": True}
    assert state["characters"][0]["hp"] == 0
    logs = [packet["args"][0]["message"] for packet in host_socket.get_received() if packet["name"] == "new_log"]
    damage_log = next(line for line in logs if "10ダメージ" in line)
    if outcome == "defeat":
        assert run["result"]["outcome"] == "DEFEAT"
        print(next(line for line in logs if "敗北" in line))
    else:
        assert run["status"] == "in_progress"
        for node in run["map"]["rows"][2]:
            node["type"] = "battle"
        assert descend()["active"] == list("4123")
    print(damage_log)


def test_leftover_rations_heal_once_after_bleeding_in_party_order(party):
    state, run = party
    key = _relic("食べかけの非常食", {"effects": [row(
        "END_ROUND", state_name="HP", value=5, target="PARTY_HP_LOWEST", once_per_party=True)]})
    load = _buff("ラウンド終了の負荷", {"effects": [row(
        "END_ROUND", state_name="HP", value=-1,
        condition={"source": "self", "param": "HP", "operator": "EQUALS", "value": 9})]})
    save("hollow_load_stage", None, {"threshold": 14, "buff_id": load})
    run["mana_load"] = 14
    _equip(state, run, key)
    first, second, third, fourth, reserve = state["characters"][:5]
    first.update(hp=13, states=[{"name": "出血", "value": 5}])
    second["hp"] = 9
    third["hp"] = 30
    fourth["hp"] = 30
    reserve["hp"] = 1
    state["characters"][:2] = [second, first]
    state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
    assert common_manager.process_full_round_end(ROOM, "owner")
    assert [char["hp"] for char in (first, second, third, fourth, reserve)] == [13, 8, 30, 30, 1]


def test_miner_award_targets_first_two_positions(party):
    state, run = party
    key = _relic("最優秀炭鉱夫の証", {"effects": [row(
        "HIT", target="self", state_name="FP", condition=STRIKE, once_per_round=True)]},
        target={"type": "nth", "n": [1, 2]}, rank=2)
    run["active"] = list("4321")
    _equip(state, run, key)
    strike = {"属性": "打撃"}
    for char in state["characters"][:6]:
        context = {"room_state": state, "round": 1}
        first = process_skill_effects([], "HIT", char, None, context=context, actor_skill_data=strike)[-1]
        second = process_skill_effects([], "HIT", char, None, context=context, actor_skill_data=strike)[-1]
        assert bool(first) == (char["id"] in {"0", "1"})
        assert not second


@pytest.mark.parametrize("attribute,damage", [("打撃", 11), ("斬撃", 10)])
@pytest.mark.parametrize("mode", ["clash", "one_sided"])
def test_chipped_hammer_multiplier(monkeypatch, mode, attribute, damage):
    from manager.battle import core
    from manager.game_logic import compute_damage_multipliers
    from tests.test_cost_payment_order import _skill

    actor, enemy = fighter("A1"), fighter("B1", "enemy")
    actor["special_buffs"] = [{"name": "頭の欠けた金槌", "data": {
        "outgoing_damage_multiplier": 1.1, "condition": STRIKE}}]
    attack, defense = _skill("atk", 10), _skill("def", 1)
    attack["属性"] = attribute
    if mode == "clash":
        duel_solver = _patch_deterministic_clash(monkeypatch)
        state = {"characters": [actor, enemy], "timeline": []}
        monkeypatch.setattr(duel_solver, "compute_damage_multipliers", compute_damage_multipliers)
        monkeypatch.setattr(duel_solver, "all_skill_data", {"atk": attack, "def": defense})
        monkeypatch.setattr(duel_solver, "get_room_state", lambda _: state)
        monkeypatch.setattr(room_manager, "active_room_states", {"room_t": state})
        core._resolve_clash_by_existing_logic(
            "room_t", state, actor, enemy, attack, defense)
    else:
        _patch_deterministic_one_sided(monkeypatch)
        monkeypatch.setattr(core, "compute_damage_multipliers", compute_damage_multipliers)
        _resolve_one_sided(monkeypatch, actor, enemy, attack)
    assert enemy["hp"] == 20 - damage


def _resolve_declarations(state, selected):
    battle = _base_state(state["characters"])["battle_state"]
    state["battle_state"] = battle
    battle["round"] = state["round"]
    for number, (char, skill) in enumerate(selected):
        key = str(number)
        _add_slot(state, key, char["id"], char["type"], 10 - number)
        _set_intent(state, key, char["id"], skill, "none")
    battle["resolve_snapshot_intents"] = battle["intents"].copy()
    return battle


def test_helmet_protects_before_first_action_only_this_round(party, monkeypatch):
    from manager.battle import core
    from manager.battle.timed_buffs import run_resolve_start
    from tests.test_cost_payment_order import _skill
    from manager.game_logic import compute_damage_multipliers

    state, run = party
    wearer = state["characters"][0]
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    defense = _buff("労働者のヘルメットの軽減", {"incoming_damage_multiplier": 0.92})
    key = _relic("労働者のヘルメット", {"effects": [{
        "type": "APPLY_BUFF", "timing": "RESOLVE_START", "buff_id": defense,
        "lasting": 1, "condition": DECLARED_STRIKE}]})
    _equip(state, run, key)
    skills = {"strike": {"属性": "打撃"}, "slash": {"属性": "斬撃"}}
    battle = _resolve_declarations(state, [(enemy, "strike"), (wearer, "strike")])
    run_resolve_start(ROOM, state, battle, skills)
    assert not wearer["used_skills_this_round"]
    enemy["special_buffs"] = []
    with monkeypatch.context() as match:
        _patch_deterministic_one_sided(match, roll_total=25)
        match.setattr(core, "compute_damage_multipliers", compute_damage_multipliers)
        _resolve_one_sided(match, enemy, wearer, _skill("enemy_attack", 25))
    assert wearer["hp"] == wearer["maxHp"] - 23
    state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
    assert common_manager.process_full_round_end(ROOM, "owner")
    state["round"] += 1
    battle = _resolve_declarations(state, [(enemy, "strike"), (wearer, "slash")])
    run_resolve_start(ROOM, state, battle, skills)
    assert compute_damage_multipliers(enemy, wearer)["incoming"] == 1


def test_empty_cage_reserves_next_round_without_replacing_current_buff(party, buff_catalog_data):
    from manager.battle.runtime_actions import process_on_damage_buffs
    from manager.constants import DamageSource
    from manager.buffs.handlers.speed_mod import SpeedModBuff

    state, run = party
    actor = state["characters"][0]
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    bonus = _buff("カナリアのいない鳥籠の威力", {"power_bonus": [
        {"apply_to": "dice", "value": 1, "condition": STRIKE}]})
    key = _relic("カナリアのいない鳥籠", {"effects": [
        {"timing": "ON_DAMAGE", "type": "SCHEDULE_EFFECT", "target": "self", "once_per_round": True,
         "round_offset": 1, "effect": {"type": "APPLY_BUFF", "buff_id": buff_id, "lasting": 1, **extra}}
        for buff_id, extra in ((bonus, {}), ("Bu-11", {"count": 1}))]})
    _equip(state, run, key)
    cause = build_damage_context(enemy, {"id": "strike", "属性": "打撃"}, DamageSource.SKILL_EFFECT)

    def hit_twice():
        for _ in range(2):
            room_manager._update_char_stat(ROOM, actor, "HP", actor["hp"] - 1, damage_context=cause)
            process_on_damage_buffs(ROOM, actor, 1, "敵", [], attacker_char=enemy,
                                    context={"actor_skill_data": cause["skill_data"]})
        assert len(state["scheduled_effects"]) == 2

    hit_twice()
    assert calculate_buff_power_bonus_parts(actor, enemy, {"属性": "打撃"})["dice"] == 0
    state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
    assert common_manager.process_full_round_end(ROOM, "owner")
    assert common_manager.process_round_start(ROOM, "owner")
    assert SpeedModBuff.get_speed_modifier(actor) == 1
    assert calculate_buff_power_bonus_parts(actor, enemy, {"属性": "打撃"})["dice"] == 1
    assert any(buff["buff_id"] == "Bu-11" and buff["count"] == 1 and buff["delay"] == 0 for buff in actor["special_buffs"])
    hit_twice()
    assert calculate_buff_power_bonus_parts(actor, enemy, {"属性": "打撃"})["dice"] == 1
    assert calculate_buff_power_bonus_parts(actor, enemy, {"属性": "斬撃"})["dice"] == 0
    state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
    assert common_manager.process_full_round_end(ROOM, "owner")
    assert common_manager.process_round_start(ROOM, "owner")
    assert SpeedModBuff.get_speed_modifier(actor) == 1
    assert calculate_buff_power_bonus_parts(actor, enemy, {"属性": "打撃"})["dice"] == 1

    from manager.battle.combat_session import conclude_combat_session, start_combat_session

    conclude_combat_session(state, "owner", "VICTORY")
    assert start_combat_session(state, "owner")
    _equip(state, run)
    state["round"] = 1
    hit_twice()


def test_discarded_contract_extends_new_fissure(party):
    state, run = party
    key = _relic("破り棄てられた契約書", {"state_duration_bonus": [{"stat": "亀裂", "value": 2}]},
                 target={"type": "nth", "n": 1}, rank=3)
    _equip(state, run, key)
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    skill = [row("HIT", state_name="亀裂", value=1, rounds=2)]
    for char, expected in zip(state["characters"][:2], (4, 2)):
        changes = process_skill_effects(skill, "HIT", char, enemy)[-1]
        assert any(change[1] == "APPLY_BUFF" and change[-1]["lasting"] == expected for change in changes)


@pytest.mark.parametrize("everyone", [True, False])
def test_human_shaped_soot_checks_party_not_summons(party, host_socket, monkeypatch, everyone):
    from extensions import all_skill_data
    from tests.test_cost_payment_order import _skill

    state, run = party
    key = _relic("人型の煤", {"effects": [row(
        "RESOLVE_START", state_name="破裂", value=10, condition=PARTY_STRIKE,
        target="ALL_ENEMIES", once_per_party=True)]}, rank=3)
    _equip(state, run, key)
    summoned = fighter("召喚", x=8)
    summoned["is_summoned"] = True
    state["characters"].extend([summoned, fighter("敵2", "enemy", x=9)])
    active = state["characters"][:4]
    selected = [(char, "strike") for char in active[:3]]
    selected += [(active[3], "strike" if everyone else "slash"), (active[0], "slash"), (summoned, "slash")]
    skills = {key: {**_skill(key, 10), "属性": attribute}
              for key, attribute in (("strike", "打撃"), ("slash", "斬撃"))}
    for key, skill in skills.items():
        monkeypatch.setitem(all_skill_data, key, skill)
    battle = _resolve_declarations(state, selected)
    target = next(char for char in state["characters"] if char["type"] == "enemy")
    target_slot = "soot_target"
    _add_slot(state, target_slot, target["id"], "enemy", 0)
    battle["slots"][target_slot]["target_only"] = True
    for intent in battle["intents"].values():
        intent["target"] = {"type": "single_slot", "slot_id": target_slot}
    host_socket.emit("battle_resolve_start", {"room_id": ROOM, "battle_id": battle["battle_id"]})
    received = host_socket.get_received()
    assert not [packet for packet in received if packet["name"] == "battle_error"]
    assert any(step["kind"] == "one_sided" for step in battle["resolve"]["trace"])
    assert [get_status_value(char, "破裂") for char in state["characters"] if char["type"] == "enemy"] == (
        [10, 10] if everyone else [0, 0])
    logs = [packet["args"][0]["message"] for packet in received if packet["name"] == "new_log"]
    soot_logs = [line for line in logs if "[人型の煤]" in line]
    assert len(soot_logs) == (2 if everyone else 0)
    if everyone:
        print(soot_logs[0])
        for line in logs:
            if line.startswith("[破裂]"):
                print(line)


def test_fever_floor_and_order_with_reacquired_relic(party):
    state, run = party
    actor = state["characters"][0]
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    first = _relic("最初の遺物", {"effects": [row("PRE_MATCH", target="self", state_name="HP", value=3)]})
    second = _relic("次の遺物", {"effects": [row("PRE_MATCH", target="self", state_name="FP", value=1)]})
    for threshold, name in ((20, "発熱の悪化"), (14, "発熱")):
        effect = {"effects": [row("PRE_MATCH", target="self", state_name="HP", value=-1, min_hp=1)]}
        if threshold == 14:
            effect["power_bonus"] = [{"apply_to": "dice", "value": 1}]
        save("hollow_load_stage", None, {"threshold": threshold, "buff_id": _buff(name, effect)})
    run["mana_load"] = 20
    _equip(state, run, first, second)
    actor["hp"] = 1
    context = {"room_state": state, "characters": state["characters"]}
    heal = [row("PRE_MATCH", target="self", state_name="HP", value=1)]
    _, logs, changes = process_skill_effects(heal, "PRE_MATCH", actor, enemy, context=context, actor_skill_data={**STRIKE})
    assert [change[-1] for change in changes] == [1, -1, 3, 1]
    assert [line.split("]")[0] for line in logs] == ["[発熱", "[最初の遺物", "[次の遺物"]
    actor["hp"] = 10
    _, logs, _ = process_skill_effects(heal, "PRE_MATCH", actor, enemy, context=context, actor_skill_data={**STRIKE})
    assert [line.split("]")[0] for line in logs] == ["[発熱", "[発熱の悪化", "[最初の遺物", "[次の遺物"]
    relics.consume_materials(run, [first], {})
    relics.acquire(run, first, {"rank": 1})
    sync_expedition_buffs(state, run)
    _, logs, _ = process_skill_effects(heal, "PRE_MATCH", actor, enemy, context=context, actor_skill_data={**STRIKE})
    assert [line.split("]")[0] for line in logs] == ["[発熱", "[発熱の悪化", "[次の遺物", "[最初の遺物"]
    actor.update(hp=1, maxHp=1)
    _, logs, _ = process_skill_effects(heal, "PRE_MATCH", actor, enemy, context=context, actor_skill_data={"属性": "打撃"})
    assert not any(line.startswith("[発熱") for line in logs)

    from manager.battle.timed_buffs import run_timed_buffs

    run["relics"].clear()
    sync_expedition_buffs(state, run)
    actor.update(hp=2, maxHp=60)
    skill = {"属性": "打撃"}
    assert calculate_buff_power_bonus_parts(actor, enemy, skill)["dice"] == 1
    run_timed_buffs(ROOM, state, actor, "PRE_MATCH", target=enemy, skill=skill)
    assert actor["hp"] == 1


@pytest.mark.parametrize("chance", [-0.01, 1.01, True, "0.5", float("nan")])
def test_timed_buff_rejects_invalid_chance(chance):
    from manager.json_rule_v2 import JsonRuleV2Error, normalize_timed_buff_effects

    with pytest.raises(JsonRuleV2Error, match="chance"):
        normalize_timed_buff_effects([row("END_ROUND", state_name="MP", chance=chance)])


@pytest.mark.parametrize("eligibility", ["active", "reserve", "absent"])
def test_leaky_boots_roll_once_and_apply_only_next_round(party, monkeypatch, buff_catalog_data, eligibility):
    from manager.battle.combat_session import conclude_combat_session
    from manager.buffs.handlers.speed_mod import SpeedModBuff

    state, run = party
    key = _relic("穴の開いた長靴", {"effects": [{
        "timing": "END_ROUND", "type": "SCHEDULE_EFFECT", "target": "self",
        "once_per_round": True, "chance": 0.5, "round_offset": 1,
        "effect": {"type": "APPLY_BUFF", "buff_id": "Bu-11", "lasting": 1, "count": 1},
    }]}, target={"type": "nth", "n": 3})
    third = state["characters"][2]
    if eligibility == "reserve":
        run["active"] = list("0134")
        third.update(x=-1, y=-1)
    elif eligibility == "absent":
        run["party_order"] = list("01")
    _equip(state, run, key)
    calls = []
    rolls = iter((0.5, 0.499999, 0.0, 0.5, 0.0))

    def draw():
        calls.append(next(rolls))
        return calls[-1]

    monkeypatch.setattr("manager.battle.timed_buffs.random", draw)
    monkeypatch.setattr(common_manager, "emit", lambda *_: None)
    for i, expected in enumerate((0, 1, 1, 0, 1), start=1):
        state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
        assert common_manager.process_full_round_end(ROOM, "owner")
        assert not common_manager.process_full_round_end(ROOM, "owner")
        assert len(state.get("scheduled_effects", [])) == (expected if eligibility == "active" else 0)
        assert len(calls) == (i if eligibility == "active" else 0)
        if i == 5:
            conclude_combat_session(state, "owner", "VICTORY")
            assert not state.get("scheduled_effects")
        else:
            assert common_manager.process_round_start(ROOM, "owner")
            assert SpeedModBuff.get_speed_modifier(third) == (expected if eligibility == "active" else 0)
            assert all(SpeedModBuff.get_speed_modifier(char) == 0 for char in state["characters"] if char is not third)


@pytest.mark.parametrize("summons_only", [False, True])
def test_crystal_heals_current_field_allies_once_after_normal_and_load(party, monkeypatch, summons_only):
    state, run = party
    crystal = _relic("小粒の凝魔結晶", {"effects": [row(
        "END_ROUND", state_name="MP", value=1, target="FILTERED_CHARACTERS",
        character_filter={"team": "same_team"}, once_per_party=True)]}, target={"type": "field_allies"})
    load = _buff("ラウンド終了の負荷", {"effects": [row(
        "END_ROUND", state_name="MP", value=-1,
        condition={"source": "self", "param": "MP", "operator": "EQUALS", "value": 10})]})
    save("hollow_load_stage", None, {"threshold": 1, "buff_id": load})
    active, reserve = state["characters"][0], state["characters"][4]
    active["mp"] = 10
    _equip(state, run, crystal)
    run["active"].append(reserve["id"])
    reserve.update(x=0, y=0, mp=0, maxMp=10)
    fresh, expired, capped, enemy = [fighter(key, team) | {"is_summoned": True, "mp": mp, "maxMp": 10}
        for key, team, mp in (("fresh", "ally", 0), ("expired", "ally", 0), ("cap", "ally", 10), ("enemy_s", "enemy", 0))]
    escaped = fighter("escaped") | {"mp": 0, "maxMp": 10, "is_escaped": True}
    state["characters"].extend((expired, capped, enemy, escaped))
    if summons_only:
        for char in state["characters"][:6]:
            char.update(hp=0, x=-1, y=-1)

    def expire_and_spawn(candidate, **_):
        candidate["characters"].remove(expired)
        candidate["characters"].append(fresh)
        return [expired]

    monkeypatch.setattr(common_manager, "process_summon_round_end", expire_and_spawn)
    state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
    assert common_manager.process_full_round_end(ROOM, "owner")
    assert [char["mp"] for char in (fresh, expired, capped, enemy, escaped)] == [1, 0, 10, 0, 0]
    if not summons_only:
        assert (active["mp"], reserve["mp"]) == (10, 1)


def test_crystal_finds_ally_created_during_mana_load_phase(party, monkeypatch):
    from manager.battle import timed_buffs

    state, run = party
    crystal = _relic("小粒の凝魔結晶", {"effects": [row(
        "END_ROUND", state_name="MP", value=1, target="FILTERED_CHARACTERS",
        character_filter={"team": "same_team"}, once_per_party=True)]}, target={"type": "field_allies"})
    load = _buff("ラウンド終了の負荷", {"effects": [row(
        "END_ROUND", state_name="MP", value=-1, once_per_party=True)]})
    save("hollow_load_stage", None, {"threshold": 1, "buff_id": load})
    _equip(state, run, crystal)
    dispatch = timed_buffs.run_timed_buffs
    summon = fighter("load_summon") | {"is_summoned": True}

    def replace_allies(room, candidate, actor, timing, **kwargs):
        result = dispatch(room, candidate, actor, timing, **kwargs)
        rows = kwargs.get("rows") or []
        if rows and rows[0]["_timed_order"][0] == 1 and result[0]:
            for char in candidate["characters"]:
                if char["type"] == "ally":
                    char.update(hp=0, x=-1, y=-1)
            candidate["characters"].append(summon)
        return result

    monkeypatch.setattr(timed_buffs, "run_timed_buffs", replace_allies)
    state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
    assert common_manager.process_full_round_end(ROOM, "owner")
    assert summon["mp"] == 1


CRACK_SKILL = {"source": "skill", "param": "tags", "operator": "CONTAINS", "value": "亀裂付与"}
BEFORE_FISSURE = {"source": "hit_target_before", "param": "亀裂", "operator": "GTE", "value": 1}


def _member(state, run, position):
    return next(char for char in state["characters"] if char["id"] == run["party_order"][position - 1])


def test_bottle_and_mycel_follow_confirmed_hits(party):
    from manager.battle.timed_buffs import confirm_hit

    state, run = party
    bottle = _relic("中身の漏れ出す酒瓶", {"effects": [row(
        "HIT_CONFIRMED", target="target", state_name="HP", value=-3, condition=BEFORE_FISSURE)]})
    mycel = _relic("黒いマイセル", {"effects": [row(
        "HIT_CONFIRMED", target="target", state_name="FP", value=-1, condition=CRACK_SKILL)]},
        target={"type": "nth", "n": [1]})
    _equip(state, run, bottle, mycel)
    first, second = _member(state, run, 1), _member(state, run, 2)
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    enemy["states"] = [{"name": "FP", "value": 1}]
    hp = enemy["hp"]
    crack, plain = {"id": "S-crack", "tags": ["攻撃", "亀裂付与"]}, {"id": "S-plain", "tags": ["攻撃"]}

    confirm_hit(ROOM, state, first, enemy, crack)
    assert (enemy["hp"], get_status_value(enemy, "FP")) == (hp, 0)

    enemy["states"].append({"name": "亀裂", "value": 1})
    confirm_hit(ROOM, state, first, enemy, crack)
    confirm_hit(ROOM, state, second, enemy, crack)
    confirm_hit(ROOM, state, first, enemy, plain)
    assert (enemy["hp"], get_status_value(enemy, "FP")) == (hp - 9, 0)


def test_shield_reduces_only_strike_losses(party):
    from manager.battle.condition_eval import check_condition
    from manager.battle.match_losses import reduce_match_loss_damage

    state, run = party
    shield = _relic("屹立する大楯", {"match_loss_damage_reduction": {"value": 5, "condition": STRIKE}}, rank=2)
    _equip(state, run, shield)
    wearer = _member(state, run, 1)
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    assert [reduce_match_loss_damage(wearer, enemy, {"属性": attribute}, 6, check_condition)
            for attribute in ("打撃", "斬撃")] == [1, 6]


def test_broken_sword_pauses_one_round_after_another_member_loses(party):
    from manager.battle.match_losses import record_match_loss

    state, run = party
    pause = _buff("へし折られた剣（停止）", {"power_bonus": [{"apply_to": "dice", "value": -2, "condition": CRACK_SKILL}]})
    sword = _relic("へし折られた剣", {
        "power_bonus": [{"apply_to": "dice", "value": 2, "condition": CRACK_SKILL}],
        "effects": [{"timing": "END_ROUND", "type": "APPLY_BUFF", "target": "self", "buff_id": pause, "lasting": 1,
                     "condition": {"source": "battle", "param": "other_ally_losses_this_round",
                                   "operator": "GTE", "value": 1}}]}, target={"type": "nth", "n": [4]}, rank=2)
    _equip(state, run, sword)
    wearer, other = _member(state, run, 4), _member(state, run, 1)
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    crack = {"id": "S-crack", "tags": ["攻撃", "亀裂付与"]}

    def dice():
        return calculate_buff_power_bonus_parts(wearer, enemy, crack)["dice"]

    def end_round(*losers):
        for loser in losers:
            record_match_loss(state, loser, {"id": "S"})
        state["timeline"] = [{"char_id": char["id"], "acted": True} for char in state["characters"]]
        assert common_manager.process_full_round_end(ROOM, "owner")
        state["round"] += 1
        state["battle_state"]["round"] = state["round"]
        state["is_round_ended"] = False
        return dice()

    assert dice() == 2
    assert calculate_buff_power_bonus_parts(wearer, enemy, {"id": "S-plain", "tags": ["攻撃"]})["dice"] == 0
    assert [end_round(wearer), end_round(other), end_round(other), end_round()] == [2, 0, 0, 2]
