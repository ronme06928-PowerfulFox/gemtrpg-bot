"""広域を対象ごとの対決として解決し、対象をまたいで分け合うものを確かめる（B03 §10）。"""
import pytest

from tests.battle_table import Table, char, skill
from tests.test_clash_host import _replay


def _state(name, value, timing="HIT", target="target", **fields):
    return {"timing": timing, "type": "APPLY_STATE", "target": target, "state_name": name, "value": value, **fields}


@pytest.fixture
def table(monkeypatch):
    return Table(monkeypatch, char("A", "enemy"), char("B", "ally"), char("C", "ally"), char("D", "ally"))


def _kinds(table):
    return [(step["kind"], step.get("resolution_kind"), step["defender_actor_id"], step["outcome"])
            for step in table.steps]


def test_each_target_matches_on_its_own(table):
    """応じた相手とは振り直して対決し、応じない相手には一方攻撃。応じない相手の枠は減らない。"""
    table.mass("a", "A", skill("wide", 3, [4, 4])).slot("b", "B", skill("one", 5, [4]), "a")
    table.slot("c", "C", skill("two", 1, [2]), "a").slot("d", "D", skill("own", 2, [2]), "a")
    table.battle["intents"]["d"]["target"]["slot_id"] = "b_other"
    table.battle["slots"]["b_other"] = {**table.battle["slots"]["a"], "slot_id": "b_other", "target_only": True}
    table.run(1, 1, 4,  2, 4,  4, 4, 1,  2, 3,  2)
    assert _kinds(table)[:3] == [("mass_individual", "clash", "B", "defender_win"),
                                 ("mass_individual", "clash", "C", "attacker_win"),
                                 ("mass_individual", "one_sided", "D", "attacker_win")]
    assert [event["lost"] for event in table.events("clash")] == [[[2], []], [[1], []]]
    assert table.damage(0) == [("A", "normal", 9)]
    assert table.damage(1) == [("C", "normal", 7), ("C", "normal", 11)]
    assert table.damage(2) == [("D", "normal", 5), ("D", "normal", 8)]
    assert [step["kind"] for step in table.steps[3:]] == ["one_sided"]  # D は自分の順番で攻撃する
    assert table.steps[3]["attacker_actor_id"] == "D"
    assert table.battle["resolve"]["step_total"] == len(table.steps)


def test_summation_clashes_once_and_the_loser_loses_everything(table):
    table.mass("a", "A", skill("wide", 5, [4, 4]), "summation")
    table.slot("b", "B", skill("weak", 1, [2, 2]), "a").slot("c", "C", skill("strong", 9, [4, 4], hard=[2]), "a")
    table.run(2, 2, 1, 1,  1, 1, 4, 4)
    assert _kinds(table) == [("mass_summation", "clash", "B", "attacker_win"),
                             ("mass_summation", "clash", "C", "defender_win"),
                             ("mass_summation", "one_sided", "D", "attacker_win")]
    assert [event["lost"] for event in table.events("clash", 0)] == [[[], [2, 1]]] or \
           [event["lost"] for event in table.events("clash", 0)] == [[[], [1, 2]]]
    assert table.damage(0) == [("B", "normal", 7), ("B", "normal", 9)]
    assert table.damage(1) == [] and not table.events("strike", 1)  # 受けた側が勝っても反撃しない
    assert table.value("C", "FP") == 6 and table.value("A", "FP") == 6 and table.hp("A") == 100


def test_curb_success_runs_for_each_beaten_hard_skill(table):
    table.mass("a", "A", skill("wide", 9, tags=["牽制スキル"], effects=[_state("破裂", 1, "CURB_SUCCESS")]))
    table.slot("b", "B", skill("one", 1, hard=[1]), "a").slot("c", "C", skill("two", 1, hard=[1]), "a").slot("d", "D", skill("three", 1), "a")
    table.run()
    assert [table.value(key, "破裂") for key in "BCD"] == [1, 1, 0]


def test_summation_tie_breaks_both_and_hard_dice_stay_down(table):
    table.mass("a", "A", skill("wide", 5, [4]), "summation")
    table.slot("b", "B", skill("even", 5, [4]), "a").slot("c", "C", skill("hard", 1, [2], hard=[1]), "a")
    table.run(2, 2,  4, 1)
    assert _kinds(table)[:2] == [("mass_summation", "clash", "B", "draw"),
                                 ("mass_summation", "clash", "C", "attacker_win")]
    assert table.damage(0) == [] and len(table.events("strike", 1)) == 1


def test_use_effects_run_once_except_rows_aimed_at_the_target(table):
    effects = [_state("蓄積", 1, "PRE_MATCH", "self"), _state("印", 2, "PRE_MATCH"),
               {"timing": "PRE_MATCH", "type": "MODIFY_BASE_POWER", "target": "self", "value": 4}]
    table.mass("a", "A", skill("wide", 3, effects=effects, cost=[("MP", 3)])).run()
    assert (table.chars["A"]["mp"], table.value("A", "蓄積")) == (20, 1)  # コストは解決開始時に済んでいる
    assert [table.value(who, "印") for who in "BCD"] == [2, 2, 2]
    assert [table.damage(step) for step in range(3)] == [[(who, "normal", 7)] for who in "BCD"]


def test_unpaid_cost_is_paid_once(table):
    """自動戦闘は、解決開始時の先払いを通らない。"""
    table.mass("a", "A", skill("wide", 3, cost=[("MP", 3)])).battle["intents"]["a"].pop("cost_consumed_at_resolve_start")
    table.run()
    assert table.chars["A"]["mp"] == 17


def test_target_row_of_e13_raises_each_guard(table):
    effect = {"timing": "PRE_MATCH", "type": "MODIFY_BASE_POWER", "target": "target", "value": 3,
              "condition": {"source": "target_skill", "param": "tags", "operator": "CONTAINS", "value": "防御"}}
    table.mass("a", "A", skill("wide", 1, effects=[effect]))
    for slot, who in (("b", "B"), ("c", "C")):
        table.slot(slot, who, skill(f"guard_{who}", 5, kind="防御"), "a")
    table.run()
    assert [table.events("clash", step)[0]["power"] for step in (0, 1)] == [[1, 8], [1, 8]]


def test_effect_limit_is_shared_by_all_targets(table):
    table.mass("a", "A", skill("wide", 1, [2, 2], effects=[_state("破裂", 1, limit=3)])).run()
    assert [table.value(who, "破裂") for who in "BCD"] == [2, 1, 0]


def test_fear_shrinks_every_match_but_is_spent_once_at_the_end(monkeypatch):
    table = Table(monkeypatch, char("A", "enemy", states={"戦慄": 5}), char("B", "ally"), char("C", "ally"))
    table.mass("a", "A", skill("wide", 1, [4], effects=[_state("戦慄", 1, target="self")])).run()
    assert [step["exchange"]["attacker"]["dice"] for step in table.steps] == [[1], [1]]
    assert [event["value_after"] for event in table.events("status", 0) if event["name"] == "戦慄"] == [6]
    assert [event["value_after"] for event in table.events("status", 1) if event["name"] == "戦慄"] == [7, 4]


def test_thorns_and_the_stat_apply_per_target(monkeypatch):
    table = Table(monkeypatch, char("A", "enemy", states={"荊棘": 2, "荊棘重絡": 2}), char("B", "ally"),
                  char("C", "ally"), char("D", "ally"), char("E", "ally"))
    table.mass("a", "A", skill("wide", 1, [2], stat=True)).run()
    assert [table.damage(step) for step in range(4)] == [
        [(who, "normal", 6), ("A", "thorns", 2)] if who != "E" else [("E", "normal", 6)] for who in "BCDE"]


@pytest.mark.parametrize("speeds,answered", [((3, 7), "b2"), ((7, 3), "b1"), ((5, 5), "b1")])
def test_fastest_slot_answers_and_the_other_attacks_later(table, speeds, answered):
    table.mass("a", "A", skill("wide", 9, [2]))
    for index, (slot, speed) in enumerate(zip(("b1", "b2"), speeds)):
        table.slot(slot, "B", skill(f"s_{slot}", 1), "a", speed, index)
    table.run()
    assert [step["defender_slot"] for step in table.steps if step.get("resolution_kind") == "clash"] == [answered]
    assert [step["attacker_slot"] for step in table.steps if step["kind"] == "one_sided"] == [
        {"b1": "b2", "b2": "b1"}[answered]]


def test_unmatchable_wide_attack_leaves_every_slot(table):
    table.mass("a", "A", skill("wide", 2, tags=["マッチ不可"], effects=[_state("荊棘", 8)]), "summation")
    table.slot("b", "B", skill("atk", 4), "a").slot("c", "C", skill("def", 4, kind="防御"), "a").run()
    assert [(step["kind"], step["attacker_slot"]) for step in table.steps] == [
        ("mass_summation", "a")] * 3 + [("one_sided", "b")]
    assert table.hp() == [96, 90, 98, 98]  # B は荊棘8で自傷する
    assert table.battle["slots"]["c"]["cancelled_without_use"]


def test_waiting_guard_answers_a_wide_attack_but_a_planned_one_does_not(monkeypatch):
    table = Table(monkeypatch, char("A", "enemy"), char("E", "enemy"), char("B", "ally"), char("C", "ally"))
    table.mass("a", "A", skill("first", 6), speed=9).mass("e", "E", skill("second", 6), speed=8)
    table.slot("b", "B", skill("planned", 4, kind="防御"), "e", 7)
    table.slot("c", "C", skill("waiting", 4, kind="防御"), "gone", 6)
    table.run()
    assert _kinds(table) == [
        ("mass_individual", "one_sided", "B", "attacker_win"), ("mass_individual", "one_sided", "C", "attacker_win"),
        ("mass_individual", "clash", "B", "attacker_win"), ("mass_individual", "one_sided", "C", "attacker_win")]
    assert [event["slot"] for event in table.events("wait", 1)] == ["c"]
    assert table.hp("B", "C") == [92, 92]


def test_leftover_evade_dice_carry_over_to_the_next_attack(monkeypatch):
    table = Table(monkeypatch, char("A", "enemy"), char("B", "ally"))
    table.mass("a", "A", skill("wide", 3, [2])).slot("b", "B", skill("dodge", 5, [4, 4], kind="回避"), "a", 4)
    table.slot("a2", "A", skill("poke", 3, [2]), "b", 3).run()
    assert [event["source"] for event in table.events("wait", 1)] == ["again"]
    assert table.hp("B") == 100


def test_fallen_user_stops_the_remaining_targets(monkeypatch):
    table = Table(monkeypatch, char("A", "enemy", hp=4), char("B", "ally"), char("C", "ally"))
    table.mass("a", "A", skill("wide", 1)).slot("b", "B", skill("counter", 9), "a").run()
    assert _kinds(table) == [("mass_individual", "clash", "B", "defender_win")]
    assert table.hp() == [0, 100, 100]


def test_target_that_already_fell_gets_no_step(monkeypatch):
    fall = {"timing": "HIT", "type": "APPLY_STATE", "target": "ALL_ENEMIES", "state_name": "HP", "value": -5}
    table = Table(monkeypatch, char("A", "enemy"), char("B", "ally"), char("C", "ally", hp=3))
    table.mass("a", "A", skill("wide", 1, effects=[fall])).run()
    assert [step["defender_actor_id"] for step in table.steps] == ["B"]


def test_answering_skill_reused_first_in_the_single_phase(table):
    again = {"timing": "HIT", "type": "USE_SKILL_AGAIN", "target": "target", "max_reuses": 1}
    table.mass("a", "A", skill("wide", 1)).slot("b", "B", skill("again", 5, effects=[again]), "a", 2)
    table.slot("c", "C", skill("fast", 1), "gone", 9)
    table.battle["slots"]["gone"] = {**table.battle["slots"]["a"], "slot_id": "gone", "target_only": True}
    table.run()
    singles = [step["attacker_slot"] for step in table.steps if not step["kind"].startswith("mass")]
    assert singles == ["b__EX1", "c"]


def test_self_destruct_waits_for_the_last_target(table):
    table.mass("a", "A", skill("wide", 2, tags=["自滅"])).run()
    assert [step["defender_actor_id"] for step in table.steps] == ["B", "C", "D"]
    assert [step["self_destructed"] for step in table.steps] == [[], [], ["A"]]
    assert table.hp() == [0, 98, 98, 98]


@pytest.mark.parametrize("kind", ["individual", "summation"])
def test_records_replay_to_the_next_step(table, kind):
    table.mass("a", "A", skill("wide", 5, [4, 4], stat=True, effects=[_state("破裂", 2)]), kind)
    table.slot("b", "B", skill("atk", 4, [6, 2], stat=True), "a").slot("c", "C", skill("def", 4, [4], kind="防御"), "a").run()
    for before, after in zip(table.steps, table.steps[1:]):
        assert _replay(before["exchange"])["A"] == after["exchange"]["start"]["A"]
    assert "exchange" not in table.steps[0]["outcome_payload"]["delegate_summary"]


@pytest.mark.parametrize("skill_id,kind", [("E-10", "individual"), ("E-11", "summation"), ("E-12", "summation"),
                                           ("E-13", "individual"), ("E-30", "individual"), ("E-33", "individual")])
def test_real_wide_skills(monkeypatch, skill_id, kind):
    """本物の広域スキル。攻撃・防御・回避・応じない相手に使い、記録だけから次の段の始まりを組み立てられる。"""
    from tests.test_skill_catalog_smoke import _load_skill_catalog

    catalog = _load_skill_catalog()
    states = {"出血": 3, "破裂": 4, "戦慄": 3, "荊棘": 2}
    table = Table(monkeypatch, char("A", "enemy", states=states), *[char(who, "ally", states=states) for who in "BCDE"])
    table.skills.update(catalog)
    monkeypatch.setattr("manager.battle.clash_host.broadcast_log", lambda *args, **kwargs: None)
    table.mass("a", "A", {**catalog[skill_id], "id": skill_id}, kind)
    for slot, who, answer in (("b", "B", "Pp-00"), ("c", "C", "D-00"), ("d", "D", "D-01")):
        table.slot(slot, who, {**catalog[answer], "id": answer}, "a")
    table.run()
    wide = [step for step in table.steps if step["kind"] == f"mass_{kind}"]
    assert [step["defender_actor_id"] for step in wide] == list("BCDE")
    assert [step["resolution_kind"] for step in wide] == (
        ["one_sided"] * 4 if skill_id == "E-12" else ["clash"] * 3 + ["one_sided"])
    assert not any("delegate_error" in str(step) or step["notes"] for step in wide)
    for before, after in zip(wide, wide[1:]):
        board = _replay(before["exchange"])
        assert {who: board[who] for who in after["exchange"]["start"] if who in board} == {
            who: row for who, row in after["exchange"]["start"].items() if who in board}
