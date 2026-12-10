"""浮島の欠片の使用履歴と、Select/Resolve から見える最終威力。"""
from copy import deepcopy

import pytest

from manager.battle import core, duel_solver
from manager.battle.combat_session import conclude_combat_session, start_combat_session
from manager.game_logic import process_battle_start
from tests.test_cost_payment_order import _skill, _update_stat
from tests.test_hollow_floor_events import descend
from tests.test_hollow_party import ROOM, expedition, room_clients  # noqa: F401
from tests.test_hollow_run import dungeon  # noqa: F401
from tests.test_select_resolve_smoke import _add_slot, _base_state, _make_actor, _patch_room_and_socket, _set_intent


RULE = {"operation": "ATTRIBUTE_USAGE", "apply_to": "final", "value": 1, "min_bonus": 0, "max_bonus": 4}
BUFF = {"name": "浮島の欠片", "data": {"power_bonus": [RULE]}}
SKILLS = {key: _skill(key, 10) | {"属性": attr}
          for key, attr in (("slash", "斬撃"), ("strike", "打撃"), ("pierce", "貫通"), ("magic", "炎"))}


def _actor(key, team="ally", *, with_buff=True):
    char = _make_actor(key, team)
    char.update(hp=1000, maxHp=1000)
    if with_buff:
        char["special_buffs"] = [deepcopy(BUFF)]
        char["initial_state"] = {"special_buffs": [deepcopy(BUFF)]}
    return char


@pytest.fixture
def scene(monkeypatch):
    state = _base_state([_actor("A"), _actor("B", "enemy"), _actor("C")])
    _patch_room_and_socket(monkeypatch, state)
    monkeypatch.setattr(core, "all_skill_data", deepcopy(SKILLS))
    monkeypatch.setattr(core, "_update_char_stat", _update_stat)
    monkeypatch.setattr(duel_solver, "save_specific_room_state", lambda _: True)
    return state


def _begin(state, number, combat=True):
    from manager.battle import common_manager

    state["combat_phase"] = "active" if combat else "ready"
    state.update(round=number - 1, is_round_ended=True)
    assert common_manager.process_round_start("room_t", "tester")
    battle = state["battle_state"]
    battle.update(slots={}, timeline=[], intents={}, resolve_snapshot_intents={})
    return battle


def _round_actions(state, number, *skills):
    battle = _begin(state, number)
    _add_slot(state, "b", "B", "enemy", 1)
    for i, key in enumerate(skills):
        _add_slot(state, f"a{i}", "A", "ally", 20 - i, index_in_actor=i)
        _set_intent(state, f"a{i}", "A", key, "single_slot", "b")
    return battle


def _resolve(state, phase="resolve_single"):
    battle = state["battle_state"]
    battle["phase"] = phase
    core.run_select_resolve_auto("room_t", "battle_test")
    return [step for step in battle["resolve"]["trace"] if step["kind"] != "fizzle"]


def _preview(monkeypatch, state, actor="A", skill="slash", *, details=False):
    emitted = []
    monkeypatch.setattr(duel_solver, "get_room_state", lambda _: state)
    monkeypatch.setattr(duel_solver, "_safe_emit", lambda name, data, **_: emitted.append((name, data)))
    monkeypatch.setattr(duel_solver, "all_skill_data", core.all_skill_data)
    duel_solver.handle_skill_declaration("room_t", {
        "actor_id": actor, "target_id": "B", "skill_id": skill, "prefix": "declare_panel_a", "commit": False,
    }, "tester")
    result = emitted[0][1]
    return result["correction_details"] if details else result["power_breakdown"]["final_power_mod"]


def test_example_uses_current_preview_and_updates_only_after_each_real_roll(scene, monkeypatch):
    state = scene
    process_battle_start(None, state["characters"], state=state)
    battle = _round_actions(state, 1, "slash", "strike")
    before = deepcopy(battle.get("attribute_usage"))
    assert _preview(monkeypatch, state) == _preview(monkeypatch, state, skill="strike") == 1
    assert {"source": "属性使用の最終威力", "value": 1} in _preview(monkeypatch, state, details=True)
    assert battle["attribute_usage"] == before
    steps = _resolve(state)
    assert [step["rolls"]["power_breakdown"]["final_power_mod"] for step in steps] == [1, 2]
    assert (_preview(monkeypatch, state), _preview(monkeypatch, state, actor="C")) == (3, 1)
    battle = _round_actions(state, 2, "slash", "slash")
    assert [step["rolls"]["power_breakdown"]["final_power_mod"] for step in _resolve(state)] == [3, 2]
    assert battle["attribute_usage"]["A"]["value"] == 1
    _round_actions(state, 3)
    _resolve(state)
    battle = _round_actions(state, 4, "slash")
    assert [step["rolls"]["power_breakdown"]["final_power_mod"] for step in _resolve(state)] == [1]
    assert battle["attribute_usage"]["A"] == {
        "value": 1, "used": ["斬撃", "打撃"], "current": ["斬撃"], "previous": [], "round": 4, "slots": ["a0"]
    }


def test_three_first_uses_cap_and_multiple_previous_attributes_reduce_to_zero(scene, monkeypatch):
    state = scene
    _round_actions(state, 1, "slash", "strike", "pierce", "magic", "slash")
    _resolve(state)
    assert _preview(monkeypatch, state) == 4
    battle = _round_actions(state, 2, "slash", "strike", "pierce", "slash", "strike")
    assert [step["rolls"]["power_breakdown"]["final_power_mod"] for step in _resolve(state)] == [4, 3, 2, 1, 0]
    assert battle["attribute_usage"]["A"]["value"] == 0
    assert {"source": "属性使用の最終威力", "value": 0} in _preview(monkeypatch, state, details=True)
    _round_actions(state, 3)
    _round_actions(state, 4, "pierce", "strike")
    _resolve(state)
    assert _preview(monkeypatch, state) == 0


@pytest.mark.parametrize("mode", ["single_slot", "mass_individual", "mass_summation"])
def test_clash_and_mass_count_only_normal_resolved_slots(scene, mode):
    state = scene
    outside = _actor("D", "enemy")
    state["characters"].append(outside)
    battle = _round_actions(state, 1)
    _add_slot(state, "a", "A", "ally", 20)
    _add_slot(state, "d", "D", "enemy", 2)
    _set_intent(state, "a", "A", "slash", mode, "b" if mode == "single_slot" else None,
                mass_type=mode if mode != "single_slot" else None)
    core.all_skill_data["strike"] = _skill("strike", 8) | {"属性": "打撃"}
    _set_intent(state, "b", "B", "strike", "single_slot", "a")
    steps = _resolve(state, "resolve_single" if mode == "single_slot" else "resolve_mass")
    records = battle["attribute_usage"]
    assert {char: (records[char]["value"], records[char]["slots"]) for char in ("A", "B")} == {
        "A": (2, ["a"]), "B": (2, ["b"]),
    }
    assert records.get("D", {}).get("used", []) == []
    assert steps[0]["outcome"] == ("attacker_win" if steps[0]["attacker_actor_id"] == "A" else "defender_win")
    if mode == "mass_individual":
        assert len(steps) == 2
        assert steps[0]["rolls"]["power_a"] == 11
        assert steps[1]["rolls"]["power_snapshot"]["final_power"] == 11


@pytest.mark.parametrize("exclusion", ["dead", "fizzle", "instant", "reuse"])
def test_unexecuted_and_virtual_slots_do_not_advance_history(scene, exclusion, monkeypatch):
    state = scene
    battle = _round_actions(state, 1, "slash")
    if exclusion == "dead":
        state["characters"][0]["hp"] = 0
    elif exclusion == "fizzle":
        battle["intents"]["a0"]["target"]["slot_id"] = "missing"
    elif exclusion == "instant":
        battle["intents"]["a0"]["tags"]["instant"] = True
    else:
        battle["intents"]["a0"]["reuse_virtual"] = True
        battle["slots"]["a0"]["virtual_reuse"] = True
    _resolve(state)
    assert _preview(monkeypatch, state) == 1
    assert battle.get("attribute_usage", {}).get("A", {}).get("used", []) == []


def test_battle_transients_are_reset_at_end_and_next_entry(scene, monkeypatch):
    state = scene
    _round_actions(state, 1, "slash")
    _resolve(state)
    assert _preview(monkeypatch, state) == 2
    record = conclude_combat_session(state, "tester", "VICTORY")
    assert "attribute_usage" not in record
    assert not state["battle_state"].get("attribute_usage")
    assert start_combat_session(state, "tester")
    process_battle_start(None, state["characters"], state=state)
    assert _preview(monkeypatch, state) == 1
    assert state["battle_state"]["attribute_usage"]["A"]["used"] == []


@pytest.mark.parametrize("row", [RULE | {"apply_to": "dice"}, RULE | {"value": True}, RULE | {"max_bonus": 0}])
def test_attribute_usage_rule_rejects_invalid_definition(row):
    from manager.catalog.kinds import inspect_buff_effect

    errors = []
    inspect_buff_effect({"effect": {"power_bonus": [row]}}, "Bu-99", "approve",
                        lambda field, message: errors.append((field, message)))
    assert errors and errors[0][0].startswith("effect.power_bonus")



def test_existing_fixed_bonus_and_unbuffed_rolls_remain_independent(scene, monkeypatch):
    state = scene
    actor = state["characters"][0]
    actor["special_buffs"] = [{"name": "既存の補正", "data": {
        "power_bonus": [{"operation": "FIXED", "apply_to": "final", "value": 2}]}}]
    _round_actions(state, 1, "slash", "strike")
    assert _preview(monkeypatch, state) == 2
    assert [step["rolls"]["power_snapshot"]["final_power"] for step in _resolve(state)] == [12, 12]
    assert "attribute_usage" not in state["battle_state"]
    actor["special_buffs"] = []
    _round_actions(state, 2, "slash")
    assert _preview(monkeypatch, state) == 0
    assert _resolve(state)[0]["rolls"]["power_snapshot"]["final_power"] == 10


def test_generated_reuse_does_not_reduce_previous_attribute_twice(scene):
    state = scene
    _round_actions(state, 1, "slash", "strike")
    _resolve(state)
    core.all_skill_data["slash"]["rule_data"]["effects"] = [
        {"timing": "HIT", "type": "USE_SKILL_AGAIN", "max_reuses": 1}]
    battle = _round_actions(state, 2, "slash")
    steps = _resolve(state)
    assert [step["attacker_slot"] for step in steps] == ["a0", "a0__EX1"]
    assert [step["rolls"]["power_snapshot"]["final_power"] for step in steps] == [13, 12]
    assert battle["attribute_usage"]["A"]["value"] == 2
    assert battle["attribute_usage"]["A"]["slots"] == ["a0"]


def test_inserted_evade_does_not_count_as_its_own_declaration(scene, monkeypatch):
    from manager.battle import common_manager

    state = scene
    battle = _round_actions(state, 1, "slash")
    _add_slot(state, "evade", "B", "enemy", 6, index_in_actor=1)
    core.all_skill_data["evade"] = _skill("evade", 9) | {"属性": "打撃", "分類": "回避", "tags": ["回避"]}
    common_manager_skills = {**core.all_skill_data}
    monkeypatch.setattr(common_manager, "all_skill_data", common_manager_skills)
    monkeypatch.setattr(common_manager, "is_dodge_lock_active", lambda _, actor_id: actor_id == "B")
    monkeypatch.setattr(common_manager, "get_dodge_lock_skill_id", lambda *_: None)
    _set_intent(state, "evade", "B", "evade", "single_slot", "a0")
    steps = _resolve(state)
    assert any(step["kind"] == "evade_insert" for step in steps)
    assert next(step for step in steps if step["kind"] == "clash")["defender_slot"] == "evade"
    assert battle["attribute_usage"]["A"]["used"] == ["斬撃"]
    assert battle["attribute_usage"].get("B", {}).get("used", []) == []


def test_hard_followup_does_not_count_a_second_use(scene):
    state = scene
    _round_actions(state, 1, "slash")
    _set_intent(state, "b", "B", "strike", "single_slot", "a0")
    _resolve(state)
    core.all_skill_data["strike"] = _skill("strike", 4) | {"属性": "打撃", "tags": ["攻撃", "強硬スキル"]}
    battle = _round_actions(state, 2, "slash")
    _set_intent(state, "b", "B", "strike", "single_slot", "a0")
    steps = _resolve(state)
    assert [step["kind"] for step in steps] == ["clash", "hard_attack"]
    assert battle["attribute_usage"]["B"]["value"] == 1
    assert battle["attribute_usage"]["B"]["slots"] == ["b"]


def test_auto_defense_consumes_charge_without_using_declared_attribute(scene, monkeypatch):
    from manager.battle import resolve_auto_single_phase

    state = scene
    battle = _round_actions(state, 1, "slash")
    defense = _skill("defense", 4) | {"属性": "打撃", "分類": "防御", "auto_defense": {"enabled": True}}
    core.all_skill_data["defense"] = defense
    _set_intent(state, "b", "B", "defense", "single_slot", "b")
    battle["timeline"].remove("b")
    battle["timeline"].insert(0, "b")
    monkeypatch.setattr(resolve_auto_single_phase, "get_system_skill", lambda _: defense)
    steps = _resolve(state)
    assert any(step.get("auto_defense") for step in steps)
    assert battle["attribute_usage"]["A"]["slots"] == ["a0"]
    assert battle["attribute_usage"].get("B", {}).get("used", []) == []


def test_durable_hollow_battle_equips_field_entrants_and_restores_history(dungeon, monkeypatch):
    from extensions import active_room_states
    from manager.battle.common_manager import process_round_start
    from manager.hollow import run as commands
    from manager.hollow.floors import advance_battle_after_round
    from manager.room_manager import flush_room_state_now, get_room_state
    from manager.summons import service
    from manager.units.repository import save

    _, _, state, _ = dungeon
    buff, _ = save("hollow_buff", None, {"name": "浮島の欠片", "effect": {"power_bonus": [RULE]}})
    relic, _ = save("relic", None, {"name": "浮島の欠片", "category": "汎用", "rank": 3,
                                    "buff_id": buff.entry_id, "target": {"type": "field_allies"}})
    commands.start_run(ROOM, "owner", seed=55)
    state["hollow"]["run"]["relics"].append(relic.entry_id)
    commands.choose_map(ROOM, "owner", "HM-01", 1)
    run = descend()
    battle = state["battle_state"]
    assert set(battle["attribute_usage"]) == set(run["active"])
    assert all(entry["value"] == 1 for entry in battle["attribute_usage"].values())
    actor, fallen = state["characters"][0:2]
    enemy = next(char for char in state["characters"] if char["type"] == "enemy")
    monkeypatch.setattr(service, "get_summon_template", lambda _: {"name": "召喚体", "hp": 10})
    friend = service.apply_summon_change(ROOM, state, actor, {"template_id": "test"})["char"]
    foe = service.apply_summon_change(ROOM, state, enemy, {"template_id": "test"})["char"]
    assert battle["attribute_usage"][friend["id"]]["value"] == 1
    assert foe["id"] not in battle["attribute_usage"]
    fallen["hp"] = 0
    assert advance_battle_after_round(ROOM, state, run) == (None, 1)
    reserve = state["characters"][4]
    assert reserve["id"] in run["active"]
    assert battle["attribute_usage"][reserve["id"]]["value"] == 1
    for char in (actor, friend, reserve):
        assert any(applied.get("buff_id") == buff.entry_id for applied in char["special_buffs"])

    def fight(candidate, slot):
        current = candidate["battle_state"]
        current.update(slots={}, timeline=[], intents={}, resolve_snapshot_intents={}, phase="resolve_single")
        _add_slot(candidate, slot, actor["id"], "ally", 20)
        _add_slot(candidate, "target", enemy["id"], "enemy", 1)
        current["slots"]["target"]["target_only"] = True
        _set_intent(candidate, slot, actor["id"], "slash", "single_slot", "target")
        core.run_select_resolve_auto(ROOM, "battle_test")
        step = current["resolve"]["trace"][-1]
        return step["rolls"]["power_breakdown"]["final_power_mod"]

    monkeypatch.setattr(core, "all_skill_data", deepcopy(SKILLS))
    assert fight(state, "a1") == 1
    saved = deepcopy(battle["attribute_usage"])
    assert saved[actor["id"]]["value"] == 2
    assert flush_room_state_now(ROOM)
    active_room_states.pop(ROOM)
    restored = get_room_state(ROOM)
    assert restored["battle_state"]["attribute_usage"] == saved
    restored["is_round_ended"] = True
    assert process_round_start(ROOM, "owner")
    assert fight(restored, "a2") == 2
    assert restored["battle_state"]["attribute_usage"][actor["id"]]["value"] == 1



def test_real_immediate_action_does_not_record_its_physical_attribute(monkeypatch):
    from tests.test_immediate_round_limit import _setup, _use

    state, actor, _, _ = _setup(monkeypatch)
    actor["special_buffs"] = [deepcopy(BUFF)]
    duel_solver.all_skill_data["INSTANT"]["属性"] = "斬撃"
    process_battle_start(None, [actor], state=state)
    history = deepcopy(state["battle_state"]["attribute_usage"])
    _use()
    assert actor["flags"]["immediate_action_used"]
    assert state["battle_state"]["attribute_usage"] == history
