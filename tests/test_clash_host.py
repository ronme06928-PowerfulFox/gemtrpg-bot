"""計算部分（clash_engine）とアプリの接続（B03 §8.7）。"""
import json

import pytest

from tests.battle_table import Table, char, skill


@pytest.fixture
def table(monkeypatch):
    return Table(monkeypatch, char("A", "ally"), char("B", "enemy"))


def _state(name, value, timing="HIT", target="target", **fields):
    return {"timing": timing, "type": "APPLY_STATE", "target": target, "state_name": name, "value": value, **fields}


def _duel(table, attack, answer, speeds=(9, 5)):
    return table.slot("a", "A", attack, "b", speeds[0]).slot("b", "B", answer, "a", speeds[1])


# ---- 一方攻撃と対決 ----
def test_unopposed_blows_accumulate_with_the_stat_in_the_first_die(table):
    table.slot("a", "A", skill("atk", 3, [4, 6], stat=True), "b").slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run(7, 5)
    assert table.asked == [7, 6]
    assert table.damage() == [("B", "normal", 10), ("B", "normal", 15)]
    assert table.hp() == [100, 75]
    assert table.steps[0]["kind"] == "one_sided" and table.value("A", "FP") == 5


def test_one_step_per_match_with_single_rewards(table):
    counted = [_state("亀裂", 1, "END_MATCH"), _state("破裂", 1, "WIN"), _state("出血", 1, "LOSE")]
    _duel(table, skill("atk", 5, [4, 4], effects=counted, cost=[("MP", 2)]),
          skill("ans", 1, [4], effects=counted, cost=[("MP", 3)])).run(4, 4, 1)
    assert [step["kind"] for step in table.steps] == ["clash"]
    assert table.damage() == [("B", "normal", 9), ("B", "normal", 13)]
    assert (table.value("A", "FP"), table.value("B", "FP")) == (6, 5)
    assert [table.value("B", name) for name in ("亀裂", "破裂", "出血")] == [1, 1, 0]
    assert [table.value("A", name) for name in ("亀裂", "破裂", "出血")] == [1, 0, 1]
    assert (table.chars["A"]["mp"], table.chars["B"]["mp"]) == (18, 17)
    assert table.chars["A"]["used_skills_this_round"] == ["atk"]


def test_draw_runs_end_of_match_only(table):
    counted = [_state("亀裂", 1, "END_MATCH"), _state("破裂", 1, "WIN"), _state("出血", 1, "LOSE")]
    _duel(table, skill("atk", 2, effects=counted), skill("ans", 2, effects=counted)).run()
    assert table.steps[0]["outcome"] == "draw"
    assert [(table.value(side, "亀裂"), table.value(side, "破裂"), table.value(side, "出血"), table.value(side, "FP"))
            for side in "AB"] == [(1, 0, 0, 5)] * 2
    assert table.hp() == [100, 100]


def test_effects_on_die_and_limit(table):
    rows = [_state("破裂", 1, die=2), _state("出血", 2, limit=2)]
    table.slot("a", "A", skill("atk", 1, [2, 2, 2], effects=rows), "b").slot("b", "B", skill("idle"), "a")
    table.battle["intents"].pop("b")
    table.run()
    assert (table.value("B", "破裂"), table.value("B", "出血")) == (1, 4)


def test_fissure_is_read_when_the_blow_lands(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", states={"亀裂": 2}))
    table.slot("a", "A", skill("atk", 1, [2, 2], effects=[_state("亀裂", 3, limit=1)]), "b")
    table.slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run()
    assert table.damage() == [("B", "normal", 3), ("B", "fissure", 2), ("B", "normal", 5), ("B", "fissure", 5)]


def test_zero_multiplier_stays_zero(monkeypatch):
    immune = {"name": "無敵", "delay": 0, "lasting": 1, "data": {"incoming_damage_multiplier": 0}}
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", buffs=[immune]))
    table.slot("a", "A", skill("atk", 10), "b").slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    assert table.run().hp("B") == 100


# ---- 守備 ----
@pytest.mark.parametrize("speeds", [(9, 5), (5, 9)])
def test_guard_gains_barrier_before_the_first_blow(table, speeds):
    _duel(table, skill("atk", 8, [4]), skill("def", 3, [4], kind="防御"), speeds).run(4, 2)
    step = table.steps[0]
    assert len(table.steps) == 1 and step["exchange"]["attacker"]["role"] == "attack"
    assert step["attacker_actor_id"] == "A"
    assert table.events("barrier")[0]["amount"] == 5
    assert table.hp() == [100, 93] and table.value("A", "FP") == 5


def test_two_guards_fizzle_without_cost(table):
    guard = dict(kind="防御", cost=[("MP", 3)])
    _duel(table, skill("g1", 3, **guard), skill("g2", 3, **guard)).run()
    assert [(step["kind"], step["notes"]) for step in table.steps] == [("fizzle", "defense_defense_fizzle")]
    assert table.chars["A"]["mp"] == 20


def _third(monkeypatch, *extra, **b_fields):
    return Table(monkeypatch, char("A", "ally"), char("C", "ally"), char("B", "enemy", **b_fields), *extra)


def test_guard_without_a_match_waits_for_the_next_attack(monkeypatch):
    table = _third(monkeypatch)
    table.slot("b", "B", skill("def", 6, kind="防御", cost=[("MP", 3)], デフォルト名称="守り"), "a", 9)
    table.slot("a", "A", skill("other", 1), "a", 1).battle["intents"].pop("a")
    table.slot("c", "C", skill("atk", 10), "b", 5).run()
    step = next(step for step in table.steps if step["kind"] == "one_sided")
    assert table.events("wait", table.steps.index(step))[0]["slot"] == "b"
    assert (step["defender_skill_id"], step["defender_skill_name"]) == ("def", "守り")
    assert table.hp("B") == 96 and table.chars["B"]["mp"] == 17
    assert sum(step["kind"] == "one_sided" for step in table.steps) == 1


def test_unused_waiting_slot_costs_nothing(monkeypatch):
    table = _third(monkeypatch)
    table.slot("b", "B", skill("def", 6, kind="防御", cost=[("MP", 3)]), "a", 9)
    table.slot("a", "A", skill("other", 1), "a", 1).battle["intents"].pop("a")
    table.run()
    assert table.chars["B"]["mp"] == 20
    assert table.battle["slots"]["b"]["cancelled_without_use"]
    assert table.battle["resolve"]["step_total"] == len(table.steps)


def test_a_match_still_possible_is_not_broken(monkeypatch):
    table = _third(monkeypatch)
    table.slot("c", "C", skill("first", 10), "b", 9)
    table.slot("a", "A", skill("atk", 10), "b", 5).slot("b", "B", skill("def", 6, kind="防御"), "a", 1).run()
    assert [step["kind"] for step in table.steps] == ["one_sided", "clash"]
    assert table.events("wait", 0) == []
    assert table.hp("B") == 86


def test_remaining_evade_dice_face_the_next_attack(monkeypatch):
    table = _third(monkeypatch)
    dodge = skill("eva", 3, [6, 6], kind="回避", cost=[("MP", 2)], effects=[_state("亀裂", 1, "PRE_MATCH", "self")])
    table.slot("a", "A", skill("atk", 5), "b", 9).slot("b", "B", dodge, "a", 1)
    table.slot("c", "C", skill("atk2", 8, [4]), "b", 5).run(1, 1, 2, 1, 1)
    # 1段目：3+1+1=5で回避。2段目：残った2個で8+2=10に負けて1個割れ、残り1個で終わる。
    assert [step["kind"] for step in table.steps] == ["clash", "one_sided"]
    assert table.events("wait", 1)[0]["source"] == "again"
    assert table.events("evade", 1)[0]["lost"] == [2]
    assert table.chars["B"]["mp"] == 18 and table.value("B", "亀裂") == 1
    assert table.hp("B") == 100 - 10 - 1
    assert table.battle["resolve"]["evading"] == {}


# ---- 強硬・牽制 ----
def test_beaten_hard_die_strikes_with_zero_roll(table):
    _duel(table, skill("atk", 9, [4]), skill("hard", 4, [6], hard=[1])).run(4, 6)
    assert [(event["side"], event["hard"]) for event in table.events("strike")] == [("attacker", False), ("defender", True)]
    assert table.damage() == [("B", "normal", 13), ("A", "normal", 4)]
    assert len(table.steps) == 1 and table.value("A", "FP") == 6


def test_waiting_evade_answers_the_hard_attack(table):
    _duel(table, skill("atk", 9), skill("hard", 4, [6], hard=[1]))
    table.slot("a2", "A", skill("eva", 5, kind="回避"), "x", 2, 1).slot("x", "B", skill("none"), "a", 1, 1)
    table.battle["intents"].pop("x")
    table.run(1)
    assert table.events("evade")[0]["evaded"] and table.hp("A") == 100


def test_feint_halves_and_stops_hard(table):
    _duel(table, skill("atk", 9, tags=["牽制スキル"]), skill("ans", 4)).run()
    assert table.hp() == [100, 96]


def test_feint_against_hard_is_not_halved_but_stops_the_strike(table):
    _duel(table, skill("atk", 9, tags=["牽制スキル"]), skill("ans", 4, [4], hard=[1])).run()
    assert table.hp() == [100, 91]


def test_unbroken_hit_skips_only_restored_hard_dice(table):
    rows = [_state("破裂", 1, "HIT_UNBROKEN"), _state("出血", 1), _state("荊棘", 1, "HIT_UNBROKEN", die=2), _state("戦慄", 1, "HIT_UNBROKEN", die=1)]
    _duel(table, skill("atk", 5, [6, 6], hard=[2], effects=rows), skill("ans", 7, [6])).run(1, 1, 1, 4, 1)
    assert [(event["die"], event["restored"]) for event in table.events("blow")] == [(1, False), (2, True)]
    assert [table.value("B", name) for name in ("破裂", "出血", "荊棘", "戦慄")] == [1, 2, 0, 1]


def test_beaten_hard_die_has_no_unbroken_hit(table):
    _duel(table, skill("atk", 9), skill("hard", 4, [6], hard=[1], effects=[_state("破裂", 1, "HIT_UNBROKEN"), _state("出血", 1)])).run(1)
    assert (table.value("A", "破裂"), table.value("A", "出血")) == (0, 1)


def test_unbroken_hit_counts_every_unopposed_blow_up_to_the_limit(table):
    rows = [_state("破裂", 1, "HIT_UNBROKEN"), _state("出血", 1, "HIT_UNBROKEN", limit=1)]
    table.slot("a", "A", skill("atk", 1, [2, 2], effects=rows), "b").slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run()
    assert (table.value("B", "破裂"), table.value("B", "出血")) == (2, 1)


CURB = [_state("亀裂", 2, "CURB_SUCCESS")]


def test_curb_success_runs_once_before_the_blows(table):
    _duel(table, skill("atk", 9, tags=["牽制スキル"], effects=CURB), skill("ans", 1, [2, 2], hard=[1, 2])).run(1, 1, 1)
    assert table.value("B", "亀裂") == 2
    assert table.damage() == [("B", "normal", 9), ("B", "fissure", 2)]


@pytest.mark.parametrize("mine, answer", [
    ({"tags": ["牽制スキル"]}, {}),                      # 強硬ダイスを持たない相手
    ({}, {"hard": [1]}),                                  # 牽制ではない技
    ({"tags": ["牽制スキル"], "base": 1}, {"hard": [1]}),  # 負けた
    ({"tags": ["牽制スキル"], "base": 4}, {"hard": [1], "dice": []}),  # 引き分け
])
def test_curb_success_needs_a_win_over_a_hard_skill(table, mine, answer):
    _duel(table, skill("atk", effects=CURB, **{"base": 9, **mine}), skill("ans", 4, **{"dice": [4], **answer})).run(1)
    assert table.value("B", "亀裂") == 0


def test_unmatchable_skills_strike_one_after_another(table):
    _duel(table, skill("atk", 9, tags=["マッチ不可"]), skill("ans", 4)).run()
    assert [step["kind"] for step in table.steps] == ["one_sided", "one_sided"]
    assert table.hp() == [96, 91]


# ---- 状態異常 ----
def test_thorns_hurt_each_clash_and_blow(monkeypatch):
    table = Table(monkeypatch, char("A", "ally", states={"荊棘": 3, "荊棘重絡": 1}), char("B", "enemy"))
    _duel(table, skill("atk", 9, [2, 2]), skill("ans", 1)).run()
    assert [row for row in table.damage() if row[1] == "thorns"] == [("A", "thorns", 3)] * 2
    assert (table.value("A", "荊棘"), table.value("A", "荊棘重絡")) == (0, 0)


def test_fear_shrinks_dice_and_only_used_part_is_spent(monkeypatch):
    table = Table(monkeypatch, char("A", "ally", states={"戦慄": 5}), char("B", "enemy"))
    table.slot("a", "A", skill("atk", 0, [4]), "b").slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run()
    assert table.asked == [1] and table.value("A", "戦慄") == 2


# ---- 再使用 ----
def test_skill_reuse_restores_everything_but_cost(table):
    again = {"timing": "HIT", "type": "USE_SKILL_AGAIN", "max_reuses": 1}
    table.slot("a", "A", skill("atk", 2, effects=[again], cost=[("MP", 4)]), "b")
    table.slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run()
    assert table.hp("B") == 96 and table.chars["A"]["mp"] == 16
    assert [step.get("display_label") for step in table.steps if step["kind"] == "one_sided"] == [None, "1-EX"]


def test_skill_reuse_after_a_clash_keeps_the_origin_label(table):
    again = {"timing": "HIT", "type": "USE_SKILL_AGAIN", "max_reuses": 2}
    _duel(table, skill("atk", 5, effects=[again]), skill("ans", 1)).run()
    assert [(step["kind"], step["attacker_slot"], step.get("display_label")) for step in table.steps] == [
        ("clash", "a", None), ("one_sided", "a__EX1", "1-EX"), ("one_sided", "a__EX2", "1-EX2")]
    assert table.hp("B") == 85 and table.value("A", "FP") == 6


@pytest.mark.parametrize("count, steps, left", [(8, 2, []), (17, 3, [1]), (7, 1, [7])])
def test_skill_reuse_needs_its_stack_cost(monkeypatch, count, steps, left):
    stack = {"name": "凝魔", "buff_id": "Bu-31", "count": count, "lasting": -1, "delay": 0, "data": {"count": count}}
    table = Table(monkeypatch, char("A", "ally", buffs=[stack]), char("B", "enemy"))
    again = {"timing": "HIT", "type": "USE_SKILL_AGAIN", "max_reuses": 2,
             "stack_reuse_cost": {"buff_name": "凝魔", "value": 8}}
    _duel(table, skill("atk", 5, effects=[again]), skill("ans", 1)).run()
    assert len(table.steps) == steps
    assert [row["count"] for row in table.chars["A"]["special_buffs"]] == left


def test_die_reuse_rolls_the_same_die_and_keeps_power(table):
    again = {"timing": "HIT", "type": "REUSE_DIE", "die": 1, "limit": 1}
    table.slot("a", "A", skill("atk", 1, [4], effects=[again]), "b")
    table.slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run(2, 3)
    assert table.damage() == [("B", "normal", 3), ("B", "normal", 6)]


# ---- 記録と、既存の反撃 ----
def test_record_matches_the_board_and_survives_json(table):
    rupture = {"timing": "WIN", "type": "CUSTOM_EFFECT", "value": "破裂爆発", "target": "target"}
    _duel(table, skill("atk", 5, [4], stat=True, effects=[rupture, _state("破裂", 2)]), skill("def", 2, [4], kind="防御"))
    table.chars["B"]["states"].append({"name": "破裂", "value": 4})
    table.run()
    record = table.steps[0]["exchange"]
    assert json.loads(json.dumps(record, ensure_ascii=False)) == record
    assert "exchange" not in table.steps[0]["outcome_payload"]["delegate_summary"]
    lost = sum(event["amount"] - event["absorbed"] for event in record["events"] if event["type"] == "damage")
    assert record["start"]["B"]["hp"] - lost == table.hp("B")
    assert [event for event in record["events"] if event["type"] == "damage"][-1]["hp_after"] == table.hp("B")
    sent = [payload for event, payload in table.sent if event == "battle_resolve_trace_appended"]
    assert sent and sent[0]["trace"][0]["exchange"] == record


def test_origin_counter_uses_the_last_clash(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", params={"出身": 8}))
    _duel(table, skill("atk", 2, [4]), skill("def", 9, kind="防御")).run(1)
    assert table.damage() == [("A", "extra", 6)]


def test_dead_target_ends_the_step_and_later_slots_fizzle(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("C", "ally"), char("B", "enemy", hp=5))
    table.slot("a", "A", skill("atk", 4, [2, 2, 2]), "b", 9).slot("b", "B", skill("idle"), "a", 1)
    table.slot("c", "C", skill("atk2", 4), "b", 5).battle["intents"].pop("b")
    table.run()
    assert table.events("stop")[0]["unused"] == [2, 3]
    assert table.hp("B") == 0
    assert "target_unplaced" in [step["notes"] for step in table.steps]


def test_mass_individual_grants_match_fp_once(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))
    table.slot("a", "A", skill("wide", 9, cost=[("MP", 4)]), "b", 9).slot("b", "B", skill("ans", 3), "a", 5)
    intent = table.battle["intents"]["a"]
    intent["tags"]["mass_type"] = intent["target"]["type"] = "mass_individual"
    intent["cost_consumed_at_resolve_start"] = True
    table.battle["phase"] = "resolve_mass"
    table.run()
    assert [step["kind"] for step in table.steps] == ["mass_individual"]
    assert table.value("A", "FP") == 6 and table.hp() == [100, 91] and table.chars["A"]["mp"] == 20


def _replay(record):
    """始まりの値に出来事を順に当てた、終わりの盤面。"""
    board = json.loads(json.dumps(record["start"]))
    for event in record["events"]:
        row = board.get(event.get("target"))
        if row is None:
            continue
        if event["type"] == "damage":
            assert (max(0, row["hp"] - event["amount"] + event["absorbed"]), row["barrier"] - event["absorbed"]) == (
                event["hp_after"], event["barrier_after"]), event
            row.update(hp=event["hp_after"], barrier=event["barrier_after"])
        elif event["type"] == "heal":
            assert row["hp"] + event["amount"] == event["hp_after"], event
            row["hp"] = event["hp_after"]
        elif event["type"] == "barrier":
            assert row["barrier"] + event["amount"] == event["barrier_after"], event
            row["barrier"] = event["barrier_after"]
        elif event["type"] == "status":
            row["states"][event["name"]] = event["value_after"]
            if not event["value_after"]:
                del row["states"][event["name"]]
    return board


@pytest.mark.parametrize("answer", [None, "Pp-00", "D-00", "D-01"])
def test_record_replays_every_real_skill(monkeypatch, answer):
    """本物のスキルをすべて流し、解決記録だけから終わりの盤面を組み立てられる。"""
    import random

    from manager.battle import clash_host, skill_rules
    from manager.json_rule_v2 import extract_and_normalize_skill_rule_data
    from tests.test_skill_catalog_smoke import _load_skill_catalog

    catalog = _load_skill_catalog()
    monkeypatch.setattr(clash_host, "broadcast_log", lambda *args, **kwargs: None)
    states = {"出血": 3, "破裂": 4, "亀裂": 2, "戦慄": 3, "荊棘": 2}
    steps = 0
    for number, skill_id in enumerate(sorted(catalog)):
        table = Table(monkeypatch, char("A", "ally", states=states), char("C", "ally"),
                      char("B", "enemy", hp=40, states=states, params={"出身": 8}))
        table.skills.update(catalog)
        dice = random.Random(number)
        table._roll = lambda command: {"total": dice.randint(1, int(command.removeprefix("1d")))}
        monkeypatch.setattr("manager.battle.core.roll_dice", table._roll)
        table.slot("a", "A", {**catalog[skill_id], "id": skill_id}, "b", 9)
        table.slot("b", "B", {**catalog[answer or "Pp-00"], "id": answer or "Pp-00"}, "a", 5)
        if not answer:
            table.battle["intents"].pop("b")
        ends = []
        monkeypatch.setattr(clash_host._Host, "result", _spy(clash_host._Host.result, ends))
        table.run()
        steps += len(ends)
        for record, board in ends:
            assert _replay(record) == board, (skill_id, answer)
    assert steps > 100
    # 使い回すスキルの定義を、戦闘が書き換えていない。
    assert skill_rules._rules
    for text, rule in skill_rules._rules.items():
        assert rule == extract_and_normalize_skill_rule_data({"rule_data": text})


def _spy(original, ends):
    original = getattr(original, "original", original)

    def result(host, exchange, logs):
        ends.append((json.loads(json.dumps(exchange, ensure_ascii=False)),
                     {actor_id: host.state(actor_id) for actor_id in exchange["start"]}))
        return original(host, exchange, logs)
    result.original = original
    return result


# ---- 既存の反撃・召喚と、保存 ----
def test_each_blow_triggers_the_existing_counter(monkeypatch):
    spikes = {"name": "棘の鎧", "delay": 0, "lasting": 1, "data": {
        "on_damage_reaction": {"target": "attacker", "damage": 2}}}
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", buffs=[spikes]))
    table.slot("a", "A", skill("atk", 3, [2, 2], stat=True), "b").slot("b", "B", skill("idle"), "a")
    table.battle["intents"].pop("b")
    table.run()
    assert table.damage() == [("B", "normal", 8), ("A", "extra", 2), ("B", "normal", 10), ("A", "extra", 2)]


def test_summoning_skill_still_summons_once(monkeypatch):
    from tests.test_skill_catalog_smoke import _load_skill_catalog

    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))
    calls = []
    monkeypatch.setattr("manager.battle.core.apply_summon_change",
                        lambda room, state, actor, payload: calls.append(actor["id"]) or {"ok": True, "message": "ok"})
    _duel(table, {**_load_skill_catalog()["E-19"], "id": "E-19"}, skill("ans", 1, [4, 4])).run()
    assert calls == ["A"]


@pytest.mark.parametrize("timing", ["PRE_MATCH", "HIT"])
def test_a_summoned_person_enters_the_record_with_looks(monkeypatch, timing):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))

    def summon(room, state, actor, payload):
        state["characters"].append({**char("S", "ally", hp=30), "name": "晶霊", "post": 1, "image": "/s.png"})
        return {"ok": True, "message": "ok"}

    monkeypatch.setattr("manager.battle.core.apply_summon_change", summon)
    effect = {"timing": timing, "type": "SUMMON_CHARACTER", "summon_template_id": "x"}
    table.slot("a", "A", skill("atk", 3, [4], effects=[effect]), "b").slot("b", "B", skill("idle"), "a")
    table.battle["intents"].pop("b")
    table.run()
    record = table.steps[0]["exchange"]
    called = [e for e in (record["opening"] if timing == "PRE_MATCH" else record)["events"] if e["type"] == "enter"]
    assert called == [{"type": "enter", "target": "S", "hp": 30}]
    assert table.steps[0]["actor_visuals"]["S"] == {
        "id": "S", "name": "晶霊", "type": "ally", "image": "/s.png", "post": 1, "maxHp": 100}
    assert set(table.steps[0]["actor_visuals"]) == {"A", "B", "S"}


def test_cost_and_use_effects_are_recorded_before_the_exchange(monkeypatch):
    """始めの値と、使用時に起きた変化が別に残り、倒れた人も元の番号で描ける。"""
    burn = {"timing": "PRE_MATCH", "type": "APPLY_STATE", "target": "target", "state_name": "HP", "value": -5}
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", hp=3))
    table.slot("a", "A", skill("burn", 9, cost=[("MP", 4)], effects=[burn]), "b").slot("b", "B", skill("idle"), "a", 3)
    table.run()
    opening = table.steps[0]["exchange"]["opening"]
    assert [opening["start"][who]["hp"] for who in "AB"] == [100, 3]
    assert {"type": "status", "target": "A", "name": "MP", "value_after": 16} in opening["events"]
    assert [(e["target"], e["hp_after"]) for e in opening["events"] if e["type"] == "damage"] == [("B", 0)]
    assert table.chars["B"]["post"] is None and table.steps[0]["actor_visuals"]["B"]["post"] == 0


def test_nobody_strikes_when_use_effects_already_killed(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", hp=3))
    _duel(table, skill("atk", 9, effects=[_state("HP", -5, "PRE_MATCH")]), skill("ans", 1)).run()
    step, = table.steps
    assert (table.hp(), step["outcome"], table.value("A", "FP")) == ([100, 0], "no_effect", 5)
    assert not table.events("clash") and not table.events("strike")


def _told(events, *kinds):
    """画面の文字が読む項目だけにした出来事。"""
    keys = ("type", "target", "name", "gained", "harmful", "amount", "value_after", "timing")
    return [tuple(event[key] for key in keys if key in event) for event in events if event["type"] in kinds]


def _give(name, timing="HIT", target="target", **fields):
    return {"timing": timing, "type": "APPLY_BUFF", "target": target, "buff_name": name, "lasting": 2, **fields}


def test_buffs_are_recorded_when_they_happen(table, buff_catalog_data):
    """付いた時・消えた時に、いつの効果かと、受けた人に不利かを残す。"""
    table.chars["B"]["special_buffs"] = [{"name": "加速", "buff_id": "Bu-11", "lasting": 2, "delay": 0, "count": 1}]
    effects = [_give("攻撃威力アップ", "PRE_MATCH", "self", buff_id="Bu-32", data={"value": 2, "count": 1, "display_name": "筋力強化"}),
               _give("挑発", "WIN", buff_id="Bu-01"), _give("減速", buff_id="Bu-12", data={"count": 2}, limit=1),
               {"timing": "HIT", "type": "REMOVE_BUFF", "target": "target", "buff_id": "Bu-11", "buff_name": "加速", "die": 2}]
    _duel(table, skill("atk", 5, [4, 4], effects=effects), skill("ans", 1, [4])).run(4, 4, 1)
    record = table.steps[0]["exchange"]
    assert _told(record["opening"]["events"], "buff") == [("buff", "A", "筋力強化", True, False, None, "PRE_MATCH")]
    assert _told(record["events"], "buff") == [
        ("buff", "B", "挑発", True, True, None, "WIN"), ("buff", "B", "減速", True, True, 2, "HIT"),
        ("buff", "B", "加速", False, False, None, "HIT")]
    order = [event["type"] for event in record["events"] if event["type"] in ("decision", "blow", "buff")]
    assert order == ["decision", "buff", "blow", "buff", "blow", "buff"]


def test_effects_and_states_tell_when_they_happened(table):
    _duel(table, skill("atk", 5, [4], effects=[_state("破裂", 1, "WIN"), _state("出血", 2)], cost=[("MP", 2)]),
          skill("ans", 1, [4])).run(4, 1)
    record = table.steps[0]["exchange"]
    assert _told(record["opening"]["events"], "status") == [("status", "A", "MP", 18)]   # コストは効果ではない
    assert _told(record["events"], "status") == [
        ("status", "A", "FP", 6), ("status", "B", "破裂", 1, "WIN"), ("status", "B", "出血", 2, "HIT")]
    assert _told(record["events"], "effect") == [("effect", "WIN"), ("effect", "HIT")]


def test_named_effect_damage_carries_the_name(table, monkeypatch):
    import extensions
    monkeypatch.setitem(extensions.all_glossary_data, "W-01", {"display_name": "出血氾濫"})
    flood = {"timing": "HIT", "type": "CUSTOM_EFFECT", "target": "target", "value": "出血氾濫"}
    table.slot("a", "A", skill("atk", 3, [2], effects=[_state("出血", 8), flood]), "b").slot("b", "B", skill("idle"), "a")
    table.battle["intents"].pop("b")
    table.run()
    assert [(e["source"], e.get("name"), e.get("timing")) for e in table.events("damage")] == [
        ("normal", None, None), ("extra", "出血氾濫", "HIT")]
    fired = table.steps[0]["applied"]["fired_effects"]
    assert [fired[e["index"]]["name"] for e in table.events("effect")] == ["出血", "出血氾濫"]


def test_stacks_are_values_and_inner_buffs_are_not_told(table, buff_catalog_data):
    """凝魔・蓄力は数を持つ状態として残す。内部の印とパッシブの分は、付いても知らせない。"""
    passive = {"name": "鋭敏", "source": "passive", "lasting": -1, "delay": 0}
    table.chars["B"]["special_buffs"] = [passive]
    effects = [_give("蓄力", target="self", buff_id="Bu-30", data={"count": 3}), _give("再回避ロック", buff_id="Bu-05")]
    table.slot("a", "A", skill("atk", 3, [2], effects=effects), "b").slot("b", "B", skill("idle"), "a")
    table.battle["intents"].pop("b")
    table.run()
    record = table.steps[0]["exchange"]
    assert ("status", "A", "蓄力", 3, "HIT") in _told(record["events"], "status")
    assert not _told(record["events"], "buff")
    assert all("buffs" not in row for row in (*record["start"].values(), *record["opening"]["start"].values()))


@pytest.mark.parametrize("name, buff_id, harmful", [
    ("減速", "Bu-12", True), ("加速", "Bu-11", False), ("被ダメージアップ", "Bu-43", True), ("被ダメージダウン", "Bu-44", False),
    ("震盪", "Bu-29", True), ("鋭敏", "Bu-00", False), ("図鑑にない物", None, False)])
def test_which_buffs_are_harmful(name, buff_id, harmful, buff_catalog_data):
    from manager.buffs.catalog import is_harmful
    assert is_harmful({"name": name, "buff_id": buff_id}) is harmful


def test_events_survive_saving_and_reconnecting(table):
    from manager.battle.common_manager import build_select_resolve_state_payload

    _duel(table, skill("atk", 5, [4], stat=True), skill("def", 2, [4], kind="防御")).run()
    record = table.steps[0]["exchange"]
    saved = json.loads(json.dumps(table.state, ensure_ascii=False))
    assert saved["battle_state"]["resolve"]["trace"][0]["exchange"] == record
    payload = build_select_resolve_state_payload("room_t", battle_id="battle_test")
    assert payload["trace"][0]["exchange"] == record


# ---- マッチ威力とバフの回数制限（PR74-6） ----
def _buff(name, buff_id=None, **data):
    return {"name": name, "buff_id": buff_id, "delay": 0, "lasting": 1, "data": data}


def test_match_power_only_works_in_the_clash(table):
    table.chars["A"]["special_buffs"] = [_buff("攻撃威力アップ", "Bu-32", value=3, apply_to="match")]
    _duel(table, skill("atk", 1, [4]), skill("ans", 3, [4])).run(2, 2)
    assert table.events("clash")[0]["power"] == [6, 5]
    assert table.damage() == [("B", "normal", 3)]


def test_power_up_goes_to_the_base_by_default(table):
    table.chars["A"]["special_buffs"] = [_buff("攻撃威力アップ", "Bu-32", value=3)]
    _duel(table, skill("atk", 1, [4]), skill("ans", 3, [4])).run(2, 2)
    assert table.damage() == [("B", "normal", 6)]


@pytest.mark.parametrize("owner, timing, target", [("A", "HIT", "target"), ("A", "HIT_CONFIRMED", "target"), ("B", "ON_DAMAGE", "self")])
def test_buff_limit_counts_one_skill_use(table, owner, timing, target):
    rows = [_state("破裂", 1, timing, target, limit=2), _state("出血", 1, timing, target)]
    table.chars[owner]["special_buffs"] = [_buff("試し", effects=rows)]
    table.slot("a", "A", skill("atk", 1, [2, 2, 2]), "b", 9).slot("a2", "A", skill("atk", 1, [2, 2, 2]), "b", 8, index=1)
    table.slot("b", "B", skill("idle"), "a").battle["intents"].pop("b")
    table.run()
    assert (table.value("B", "破裂"), table.value("B", "出血")) == (4, 6)
