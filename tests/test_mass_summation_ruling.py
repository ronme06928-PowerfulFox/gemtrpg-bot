import pytest

from manager.battle import core
from tests.test_cost_payment_order import _setup, _skill
from tests.test_select_resolve_smoke import _state_value


def _summation(monkeypatch, attack_power=40, participants=2, category="物理"):
    state, routes = _setup(monkeypatch, participants=participants)
    bs = state["battle_state"]
    bs["intents"]["A"]["tags"]["mass_type"] = "mass_summation"
    bs["intents"]["A"]["target"]["type"] = "mass_summation"
    catalog = core.all_skill_data
    catalog["COST_A"] = _skill("COST_A", attack_power, fp=2, mp=3)
    catalog["COST_B"].update({"分類": category, "tags": ["攻撃"] if category == "物理" else ["守備", category]})
    rows = routes._consume_mass_costs_on_resolve_start("room_t", bs, set(bs["slots"]))
    assert rows[0]["spent"] == {"hp": 0, "mp": 3, "fp": 2}
    assert routes._consume_mass_costs_on_resolve_start("room_t", bs, set(bs["slots"])) == []
    bs["phase"] = "resolve_mass"
    return state, routes


@pytest.mark.parametrize("attack_power,outcome", [(40, "attacker_win"), (10, "defender_win"), (15, "draw")])
@pytest.mark.parametrize("category", ["物理", "防御"])
def test_each_participant_pays_and_wins_on_its_own(monkeypatch, attack_power, outcome, category):
    """広域側は先に1回だけ払い、応じた側は自分の対決で払う。勝利のFPは対決ごとに入る。"""
    state, _ = _summation(monkeypatch, attack_power=attack_power, category=category)
    core.run_select_resolve_auto("room_t", "battle_test")
    a, b1, b2, observer = state["characters"]
    assert (a["mp"], _state_value(a, "FP"), a["hp"]) == (47, 18 + 2 * (outcome == "attacker_win" and category == "物理"), 100)
    for participant in [b1, b2]:
        assert participant["mp"] == 48
        assert _state_value(participant, "FP") == 19 + (outcome == "defender_win")
    assert (observer["mp"], _state_value(observer, "FP")) == (50, 20)
    traces = [t for t in state["battle_state"]["resolve"]["trace"] if t["kind"] == "mass_summation"]
    assert [(t["defender_actor_id"], t["outcome"], t["cost"]) for t in traces] == [
        ("B1", outcome, {"hp": 0, "mp": 2, "fp": 1}), ("B2", outcome, {"hp": 0, "mp": 2, "fp": 1}),
        ("B3", "attacker_win", {"hp": 0, "mp": 0, "fp": 0})]
    before = [(c["hp"], c["mp"], _state_value(c, "FP")) for c in state["characters"]]
    core.run_select_resolve_auto("room_t", "battle_test")
    assert [(c["hp"], c["mp"], _state_value(c, "FP")) for c in state["characters"]] == before


@pytest.mark.parametrize("reason", ["unplaced", "incapacitated"])
def test_mass_fizzle_after_prepayment_does_not_refund(monkeypatch, reason):
    state, _ = _summation(monkeypatch)
    a = state["characters"][0]
    if reason == "unplaced":
        a["post"] = None
    else:
        a["hp"] = 0
    core.run_select_resolve_auto("room_t", "battle_test")
    assert (a["mp"], _state_value(a, "FP")) == (47, 18)
    assert any(t["kind"] == "fizzle" and t["attacker_slot"] == "A"
               for t in state["battle_state"]["resolve"]["trace"])


@pytest.mark.parametrize("payment", ["free_cost", "hp"])
def test_mass_summation_uses_single_clash_payment_rules(monkeypatch, payment):
    state, _ = _summation(monkeypatch, attack_power=15)
    bs = state["battle_state"]
    skill = core.all_skill_data["COST_B"]
    if payment == "free_cost":
        skill["tags"].append("free_cost")
    else:
        skill["rule_data"]["cost"] = [{"type": "HP", "value": 3}]
    core.run_select_resolve_auto("room_t", "battle_test")
    for participant in state["characters"][1:3]:
        assert participant["hp"] == (97 if payment == "hp" else 100)
        assert participant["mp"] == 50
        assert _state_value(participant, "FP") == 20
    traces = [t for t in bs["resolve"]["trace"] if t["kind"] == "mass_summation"][:2]
    assert [t["cost"] for t in traces] == [{"hp": 3 if payment == "hp" else 0, "mp": 0, "fp": 0}] * 2


def test_mass_summation_win_effect_fp_is_separate_from_victory_fp(monkeypatch):
    import json
    state, _ = _summation(monkeypatch, attack_power=10)
    skill = core.all_skill_data["COST_B"]
    skill["rule_data"]["effects"] = [
        {"timing": "WIN", "type": "APPLY_STATE", "target": "self", "state_name": "FP", "value": 2}
    ]
    skill["特記処理"] = json.dumps(skill["rule_data"])
    core.run_select_resolve_auto("room_t", "battle_test")
    assert [_state_value(c, "FP") for c in state["characters"][1:3]] == [22, 22]
