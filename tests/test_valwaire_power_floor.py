import pytest

from manager.battle import core
from tests.test_cost_payment_order import _setup
from manager import room_manager
from manager.game_logic import calculate_skill_preview
from manager.dice_roller import roll_dice
from tests.test_select_resolve_timing_normalization import _make_char, _patch_deterministic_clash, _patch_deterministic_one_sided


def _skill(skill_id, power):
    return {"id": skill_id, "スキルID": skill_id, "分類": "物理", "category": "物理", "tags": ["攻撃"],
            "基礎威力": str(power), "ダイス威力": "0", "チャットパレット": f"{power}+0 【{skill_id} test】", "rule_data": {"effects": []}}



def _dealt(power):
    # 衝突の値だけが1下がる。相手の威力は0なので、2以上なら勝って元の威力で当たる。
    return power if power >= 2 else 0


@pytest.mark.parametrize("power", [5, 2, 1, 0])
@pytest.mark.parametrize("origin", [0, 13])
def test_valwaire_clash_and_preview_apply_once_with_floor(monkeypatch, power, origin):
    attacker, defender = _make_char("A1", "ally"), _make_char("B1", "enemy")
    defender["params"].append({"label": "出身", "value": str(origin)})
    duel = _patch_deterministic_clash(monkeypatch)
    monkeypatch.setattr(core, "calculate_skill_preview", calculate_skill_preview)
    attack, defense = _skill("ATT", power), _skill("DEF", 1)
    state = {"characters": [attacker, defender], "timeline": []}
    monkeypatch.setattr(duel, "all_skill_data", {"ATT": attack, "DEF": defense})
    monkeypatch.setattr(room_manager, "active_room_states", {"room_t": state})
    monkeypatch.setattr(duel, "get_room_state", lambda _: state)
    expected = power - 1 if origin == 13 else power
    preview = calculate_skill_preview(attacker, defender, attack)
    assert preview["min_damage"] == preview["max_damage"] == expected
    result = core._resolve_clash_by_existing_logic("room_t", state, attacker, defender, attack, defense)
    assert result["ok"]
    assert result["summary"]["exchange"]["events"][0]["power"][0] == expected


@pytest.mark.parametrize("power", [5, 2, 1, 0])
@pytest.mark.parametrize("origin", [0, 13])
def test_valwaire_does_not_change_one_sided_damage(monkeypatch, power, origin):
    attacker, defender = _make_char("A1", "ally"), _make_char("B1", "enemy")
    defender["params"].append({"label": "出身", "value": str(origin)})
    _patch_deterministic_one_sided(monkeypatch)
    monkeypatch.setattr(core, "calculate_skill_preview", calculate_skill_preview)
    monkeypatch.setattr(core, "roll_dice", roll_dice)
    state = {"characters": [attacker, defender]}
    monkeypatch.setattr(room_manager, "active_room_states", {"room_t": state})
    result = core._resolve_one_sided_by_existing_logic("room_t", state, attacker, defender, _skill("ATT", power), None)
    assert result["ok"]
    assert defender["hp"] == 100 - power


def test_match_power_debuff_leaves_the_base():
    actor, target = _make_char("A1", "ally"), _make_char("B1", "enemy")
    actor["_match_power_bonus"] = -5
    preview = calculate_skill_preview(actor, target, _skill("ATT", 2))
    assert preview["dice_spec"]["base"] == 2
    assert preview["dice_spec"]["match_power"] == -5


@pytest.mark.parametrize("power", [5, 2, 1, 0])
def test_valwaire_lowers_only_the_clash_value(monkeypatch, power):
    attacker, defender = _make_char("A1", "ally"), _make_char("B1", "enemy")
    defender["params"].append({"label": "出身", "value": "13"})
    _patch_deterministic_clash(monkeypatch)
    monkeypatch.setattr(core, "calculate_skill_preview", calculate_skill_preview)
    state = {"characters": [attacker, defender], "timeline": []}
    monkeypatch.setattr(room_manager, "active_room_states", {"room_t": state})

    result = core._resolve_clash_by_existing_logic(
        "room_t", state, attacker, defender, _skill("ATT", power), _skill("DEF", 0),
    )

    assert result["ok"]
    assert result["summary"]["exchange"]["events"][0]["power"][0] == power - 1
    assert defender["hp"] == 100 - _dealt(power)


@pytest.mark.parametrize("mass_type", ["mass_individual", "mass_summation"])
@pytest.mark.parametrize("power", [5, 2, 1, 0])
def test_valwaire_lowers_only_the_clash_value_in_mass(monkeypatch, mass_type, power):
    state, routes = _setup(monkeypatch)
    attacker, defender, observer = state["characters"]
    defender["params"].append({"label": "出身", "value": "13"})
    # With one opposing actor, both modes roll against ヴァルヴァイレ.
    observer["post"] = None
    core.all_skill_data.update({"COST_A": _skill("COST_A", power), "COST_B": _skill("COST_B", 0)})
    battle_state = state["battle_state"]
    intent = battle_state["intents"]["A"]
    intent["tags"]["mass_type"] = intent["target"]["type"] = mass_type
    routes._consume_mass_costs_on_resolve_start("room_t", battle_state, set(battle_state["slots"]))
    battle_state["phase"] = "resolve_mass"

    core.run_select_resolve_auto("room_t", "battle_test")

    trace, = [trace for trace in battle_state["resolve"]["trace"] if trace["kind"] == mass_type]
    expected = _dealt(power)
    assert trace["outcome"] == ("attacker_win" if expected else "draw" if power == 1 else "defender_win")
    assert defender["hp"] == 100 - expected
