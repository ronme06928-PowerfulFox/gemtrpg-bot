"""的中確定時の誘発・一撃前の対象・マッチの敗北の記録・敗北時の軽減（計画35 PR35-26、B03 §8.6）。"""
import pytest

from manager.battle.condition_eval import check_condition
from manager.battle.match_losses import record_match_loss, reduce_match_loss_damage
from manager.json_rule_v2 import BUFF_EFFECT_TIMINGS, BUFF_TIMING_LABELS
from tests.test_timed_buff_effects import fighter, row

BEFORE_FISSURE = {"source": "hit_target_before", "param": "亀裂", "operator": "GTE", "value": 1}
STRIKE = {"source": "skill", "param": "属性", "operator": "EQUALS", "value": "打撃"}
SHIELD = {"name": "屹立する大楯", "data": {"match_loss_damage_reduction": {"value": 5, "condition": STRIKE}}}


def _confirmed(**fields):
    return row("HIT_CONFIRMED", target="target", **fields)


def _setup_resolve(monkeypatch, actor, enemy, mode, attack, extra=()):
    from manager.battle import core
    from tests.test_cost_payment_order import _update_stat
    from tests.test_select_resolve_smoke import _add_slot, _base_state, _patch_room_and_socket, _set_intent

    state = _base_state([actor, enemy, *extra])
    state["battle_state"]["phase"] = "resolve_single" if mode == "single" else "resolve_mass"
    _add_slot(state, "a", actor["id"], actor["type"], 10)
    _add_slot(state, "b", enemy["id"], enemy["type"], 5)
    _set_intent(state, "a", actor["id"], "atk", "single_slot" if mode == "single" else mode,
                "b" if mode == "single" else None, mass_type=None if mode == "single" else mode)
    _patch_room_and_socket(monkeypatch, state)
    monkeypatch.setattr(core, "all_skill_data", {"atk": attack})
    monkeypatch.setattr(core, "_update_char_stat", _update_stat)
    return state


def test_hit_confirmed_is_a_buff_timing():
    assert "HIT_CONFIRMED" in BUFF_EFFECT_TIMINGS
    assert BUFF_TIMING_LABELS["HIT_CONFIRMED"] == "的中確定時"


@pytest.mark.parametrize("mode", ["single", "clash", "mass_individual", "mass_summation"])
def test_hit_confirmed_runs_once_per_hit_target(monkeypatch, mode):
    from manager.battle import core
    from tests.test_cost_payment_order import _skill
    from tests.test_select_resolve_smoke import _make_actor, _state_value
    from tests.test_select_resolve_timing_normalization import _resolve_clash

    actor, enemy = _make_actor("A1", "ally"), _make_actor("B1", "enemy")
    actor["special_buffs"] = fighter("buff", effects=[_confirmed()])["special_buffs"]
    enemy["special_buffs"] = fighter("buff", effects=[_confirmed()])["special_buffs"]
    attack, defense = _skill("atk", 10), _skill("def", 1)
    if mode == "clash":
        assert _resolve_clash(monkeypatch, actor, enemy, attack, defense)["ok"]
    else:
        _setup_resolve(monkeypatch, actor, enemy, mode, attack)
        core.run_select_resolve_auto("room_t", "battle_test")
    assert _state_value(enemy, "出血") == 1
    assert _state_value(actor, "出血") == 0


def test_defensive_win_and_evaded_followup_do_not_confirm_a_hit(monkeypatch):
    from manager.battle import core
    from tests.test_cost_payment_order import _skill
    from tests.test_select_resolve_smoke import _make_actor, _state_value
    from tests.test_select_resolve_timing_normalization import _patch_deterministic_one_sided, _resolve_clash

    actor, enemy = _make_actor("A1", "ally"), _make_actor("B1", "enemy")
    actor["special_buffs"] = fighter("buff", effects=[_confirmed()])["special_buffs"]
    enemy["special_buffs"] = fighter("buff", effects=[_confirmed()])["special_buffs"]
    guard = _skill("guard", 1)
    guard["分類"], guard["tags"] = "防御", ["防御"]
    # 道具の威力は A1 が10、B1 が5。A1 の防御が B1 の攻撃に勝つので、どちらも的中しない。
    assert _resolve_clash(monkeypatch, actor, enemy, guard, _skill("atk", 10))["ok"]
    assert (_state_value(enemy, "出血"), _state_value(actor, "出血")) == (0, 0)

    _patch_deterministic_one_sided(monkeypatch, roll_total=3)
    evade = _skill("evade", 10)
    evade["分類"], evade["tags"] = "回避", ["回避"]
    result = core._resolve_hard_attack_followup("room_t", {"characters": [actor, enemy], "timeline": []},
                                                actor, enemy, _skill("atk", 3), evade)
    assert result["summary"]["rolls"]["blocked_by_evade"]
    assert _state_value(enemy, "出血") == 0


def test_hit_target_before_ignores_fissure_from_the_same_action(monkeypatch):
    from tests.test_select_resolve_smoke import _make_actor, _state_value
    from tests.test_select_resolve_timing_normalization import (
        _clash_skill, _patch_deterministic_one_sided, _resolve_one_sided,
    )

    actor, enemy = _make_actor("A1", "ally"), _make_actor("B1", "enemy")
    actor["special_buffs"] = fighter("buff", effects=[
        _confirmed(state_name="HP", value=-3, condition=BEFORE_FISSURE)])["special_buffs"]
    crack = _clash_skill("crack", [{"timing": "PRE_MATCH", "type": "APPLY_STATE", "target": "target",
                                    "state_name": "亀裂", "value": 1}])
    _patch_deterministic_one_sided(monkeypatch, roll_total=5)
    _resolve_one_sided(monkeypatch, actor, enemy, crack)
    assert _state_value(enemy, "亀裂") == 1
    assert enemy["hp"] == 100 - 5 - 1

    _resolve_one_sided(monkeypatch, actor, enemy, crack)
    assert enemy["hp"] == 94 - 5 - 2 - 3


def test_confirmed_damage_kill_counts_once_for_the_attacker(monkeypatch):
    from manager import room_manager
    from tests.test_select_resolve_smoke import _make_actor, _state_value
    from tests.test_select_resolve_timing_normalization import (
        _clash_skill, _patch_deterministic_one_sided, _resolve_one_sided,
    )

    actor, enemy = _make_actor("A1", "ally"), _make_actor("B1", "enemy")
    actor["special_buffs"] = fighter("buff", effects=[
        _confirmed(state_name="HP", value=-3, condition=BEFORE_FISSURE),
        row("ON_KILL", target="self", state_name="FP", value=1)])["special_buffs"]
    enemy["states"] = [{"name": "亀裂", "value": 1}]
    enemy["hp"] = 8
    from manager.battle import core, resolve_effect_runtime

    monkeypatch.setattr(room_manager, "broadcast_log", lambda *_a, **_k: None)
    _patch_deterministic_one_sided(monkeypatch, roll_total=5)
    # 道具は HP を0で止めない仮の更新に差し替えるので、撃破の判定には本物の更新を使う。
    for module in (core, resolve_effect_runtime):
        monkeypatch.setattr(module, "_update_char_stat", room_manager._update_char_stat)
    _resolve_one_sided(monkeypatch, actor, enemy, _clash_skill("hit", []))
    assert enemy["hp"] == 0
    assert _state_value(actor, "FP") == 1

    killed = _make_actor("B2", "enemy")
    killed["hp"] = 6
    killed["states"] = [{"name": "亀裂", "value": 1}]
    _resolve_one_sided(monkeypatch, actor, killed, _clash_skill("hit", []))
    assert killed["hp"] == 0
    assert _state_value(actor, "FP") == 2


def test_hit_confirmed_rows_follow_normal_load_relic_order():
    from manager.battle.timed_buffs import confirm_hit

    def step(before, order):
        effect = {"effects": [row("HIT_CONFIRMED", target="self", state_name="FP", value=1,
                                  condition={"source": "self", "param": "FP",
                                             "operator": "EQUALS", "value": before})]}
        return {"name": f"order{before}", "data": effect, **({"timed_order": order} if order else {})}

    actor, enemy = fighter("actor"), fighter("enemy", "enemy")
    actor["special_buffs"] = [step(2, [2, 0, 0]), step(1, [1, 14, 0]), step(0, None)]
    confirm_hit(None, {"characters": [actor, enemy]}, actor, enemy, {"id": "S"})
    assert next(row["value"] for row in actor["states"] if row["name"] == "FP") == 3


def test_clash_losses_are_recorded_and_unopposed_attacks_are_not(monkeypatch):
    from tests.test_cost_payment_order import _skill
    from tests.test_select_resolve_smoke import _make_actor
    from tests.test_select_resolve_timing_normalization import (
        _patch_deterministic_one_sided, _resolve_clash, _resolve_one_sided,
    )

    actor, enemy = _make_actor("A1", "ally"), _make_actor("B1", "enemy")
    losses = []

    def clash(attack, defense):
        result = _resolve_clash(monkeypatch, actor, enemy, attack, defense)
        assert result["ok"]

    from manager.battle import duel_solver

    monkeypatch.setattr(duel_solver, "record_match_loss",
                        lambda state, char, skill: losses.append((char["id"], skill["id"])))
    clash(_skill("atk", 10), _skill("def", 1))
    guard = _skill("guard", 1)
    guard["分類"], guard["tags"] = "防御", ["防御"]
    clash(_skill("atk", 10), guard)
    assert losses == [("B1", "def"), ("B1", "guard")]

    losses.clear()
    _patch_deterministic_one_sided(monkeypatch)
    _resolve_one_sided(monkeypatch, actor, enemy, _skill("atk", 10))
    assert losses == []


def test_match_loss_record_shape_and_reset():
    from manager.battle.combat_session import clear_combat_transients

    loser = fighter("L1")
    state = {"round": 2, "characters": [loser], "battle_state": {"round": 2}}
    record_match_loss(state, loser, {"id": "S-1"})
    record_match_loss(state, loser, {"id": "S-2"})
    assert state["battle_state"]["match_losses"] == {"2": [{"char_id": "L1", "skill_id": "S-1"},
                                                             {"char_id": "L1", "skill_id": "S-2"}]}
    clear_combat_transients(state)
    assert state["battle_state"]["match_losses"] == {}


def test_other_ally_losses_exclude_self_summons_and_enemies():
    owner, friend, summon, enemy = fighter("O"), fighter("F"), fighter("S"), fighter("E", "enemy")
    summon["is_summoned"] = True
    state = {"round": 1, "characters": [owner, friend, summon, enemy], "battle_state": {"round": 1}}
    condition = {"source": "battle", "param": "other_ally_losses_this_round", "operator": "GTE", "value": 1}
    for char in (owner, summon, enemy):
        record_match_loss(state, char, {"id": "S"})
    assert not check_condition(condition, owner, None, context={"room_state": state})
    record_match_loss(state, friend, {"id": "S"})
    assert check_condition(condition, owner, None, context={"room_state": state})
    state["round"] = 2
    assert not check_condition(condition, owner, None, context={"room_state": state})


@pytest.mark.parametrize("damage,expected", [(4, 0), (5, 0), (6, 1)])
def test_loss_reduction_uses_the_losers_own_skill(damage, expected):
    loser = fighter("L1")
    loser["special_buffs"].append(SHIELD)
    assert reduce_match_loss_damage(loser, fighter("W"), {"属性": "打撃"}, damage, check_condition) == expected
    assert reduce_match_loss_damage(loser, fighter("W"), {"属性": "斬撃"}, damage, check_condition) == damage


@pytest.mark.parametrize("loser_attacks", [False, True])
def test_shield_reduces_clash_loss_damage_on_both_sides(monkeypatch, loser_attacks):
    from tests.test_cost_payment_order import _skill
    from tests.test_select_resolve_smoke import _make_actor
    from tests.test_select_resolve_timing_normalization import _resolve_clash

    actor, enemy = _make_actor("A1", "ally"), _make_actor("B1", "enemy")
    enemy["special_buffs"] = [SHIELD]
    strong, weak = _skill("strong", 10), _skill("weak", 1)
    weak["属性"] = "打撃"
    # 道具の威力は A1 が10、B1 が5。B1 は攻撃側でも防御側でも負け、勝者の威力10のダメージを受ける。
    if loser_attacks:
        _resolve_clash(monkeypatch, enemy, actor, weak, strong)
    else:
        _resolve_clash(monkeypatch, actor, enemy, strong, weak)
    assert enemy["hp"] == 100 - (10 - 5)
