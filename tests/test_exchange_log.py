"""戦闘ログの1件は、解決の記録（exchange・applied）だけから作る（B03 付録A-4）。"""
import re

import pytest

from manager.battle.exchange_log import step_log
from tests.battle_table import Table, char, skill


@pytest.fixture
def table(monkeypatch):
    return Table(monkeypatch, char("A", "ally"), char("B", "enemy", states=[("亀裂", 2)]))


def _state(name, value, timing="HIT", target="target"):
    return {"timing": timing, "type": "APPLY_STATE", "target": target, "state_name": name, "value": value}


def _lines(table, number=0):
    """解決で送った戦闘ログの、number 件目の行。"""
    logs = [payload for event, payload in table.sent if event == "new_log" and payload["type"] == "match"]
    return [re.sub("<[^>]+>", "", line) for line in logs[number]["message"].split("<br>")]


def test_clash_reads_from_top_to_bottom(table):
    table.slot("a", "A", skill("atk", 5, [4, 4], effects=[_state("出血", 2)]), "b", 9)
    table.slot("b", "B", skill("def", 2, [4]), "a", 5).run(3, 4, 2)
    assert _lines(table) == [
        "[マッチ] A「atk」 対 B「def」 → A の勝利／ダメージ B 24",
        "衝突1　12 対 4　A の勝ち",
        "1打目　威力8　B に 8、亀裂 2",
        "2打目　威力12　B に 12、亀裂 2",
        "A FP 5 → 6",
        "B 出血 0 → 4",
    ]


def test_one_sided(table):
    table.slot("a", "A", skill("atk", 3, [4]), "b", 9).slot("b", "B", skill("idle"), "a", 5).battle["intents"].pop("b")
    table.run(4)
    assert _lines(table)[:2] == ["[一方攻撃] A「atk」 → B／ダメージ B 9", "1打目　威力7　B に 7、亀裂 2"]


def test_draw(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))
    table.slot("a", "A", skill("atk", 2), "b", 9).slot("b", "B", skill("ans", 2), "a", 5).run()
    assert _lines(table) == ["[マッチ] A「atk」 対 B「ans」 → 引き分け", "衝突1　2 対 2　相打ち"]


def test_absorbed_evaded_and_waiting_events_are_written():
    exchange = {
        "attacker": {"actor_id": "a", "role": "attack", "base": 3, "dice": [4], "match_power": 0}, "defender": None,
        "start": {"a": {"hp": 9}, "b": {"hp": 9}},
        "events": [
            {"type": "wait", "side": "defender", "source": "reserved", "slot": "s2", "skill": {"base": 1, "dice": [5], "match_power": 0}},
            {"type": "strike", "side": "attacker", "dice": [1], "rolls": [4], "hard": False},
            {"type": "blow", "die": 1, "roll": 4, "power": 7, "restored": False, "reused": False},
            {"type": "evade", "rolls": [2], "power": 3, "evaded": False, "lost": [1]},
            {"type": "damage", "target": "b", "source": "normal", "amount": 7, "absorbed": 5, "hp_after": 7, "barrier_after": 0},
            {"type": "heal", "target": "a", "amount": 2, "hp_after": 9},
        ],
    }
    step = {"kind": "one_sided", "outcome": "attacker_win", "step_index": 0, "attacker_actor_id": "a", "defender_actor_id": "b",
            "attacker_slot_id": "s1", "defender_slot_id": "s2", "defender_skill_id": "ev", "exchange": exchange,
            "outcome_payload": {"skill_id": "atk", "delegate_summary": {"logs": [
                "[被弾反応] 乙 が<b>身構えた</b>", "[ダメージ]: 乙: HP (9) -> (7)",
                "[守り 付与]", "[守り スタック +1 (0->1)]", "[守り] が 乙 に付与されました。"]}},
            "applied": {"statuses": [{"target_id": "b", "name": "buff:守り", "before": 0, "after": 1}], "fired_effects": [{"kind": "effect", "name": "破裂爆発", "target_id": "b"}]}}
    state = {"characters": [{"id": "a", "name": "甲<"}, {"id": "b", "name": "乙", "commands": "1d5 【ev 見切り】"}],
             "battle_state": {"slots": {"s1": {"initiative": 7}, "s2": {"initiative": 4}}}}
    message, detail = step_log(step, state)
    assert message.split("<br>") == [
        "[一方攻撃] 甲&lt;「atk」 → 乙／ダメージ 乙 2",
        "乙 が「見切り」で応じる",
        "1打目　威力7　回避 3 失敗、乙 に 2（バリア 5）、甲&lt; が 2 回復",
        "乙 守り 0 → 1",
        "発動　破裂爆発（乙）",
        "[被弾反応] 乙 が身構えた",
    ]
    assert detail == {"kind_label": "一方攻撃", "outcome": "attacker_win",
                      "attacker": {"name": "甲<", "skill_id": "atk", "skill_name": "atk", "speed": 7, "base": 3, "dice": [4], "match_power": 0},
                      "defender": {"name": "乙", "skill_id": "ev", "skill_name": "見切り", "speed": 4, "base": 1, "dice": [5], "match_power": 0}}


def test_fizzle_says_why_and_an_empty_slot_is_silent(table):
    row = {"kind": "fizzle", "outcome": "no_effect", "attacker_actor_id": "A", "defender_actor_id": "B", "notes": "target_unplaced",
           "outcome_payload": {"skill_id": "atk"}}
    assert step_log(row, table.state)[0] == "[不発] A「atk」 → B／対象がいない"
    assert step_log({**row, "notes": "no_intent", "outcome_payload": {"skill_id": None}}, table.state) is None


def test_every_step_writes_one_log_with_its_number(table):
    table.slot("a", "A", skill("atk", 3, [4]), "b", 9).slot("b", "B", skill("ans", 1, [4]), "a", 5).run()
    logs = [payload for event, payload in table.sent if event == "new_log"]
    assert [log["type"] for log in logs] == ["match"] and logs[0]["resolve_step_index"] == 0
    assert logs[0]["resolve_trace_detail"]["attacker"]["skill_name"] == "atk"
    assert not {"rolls", "lines", "log_lines"} & set(table.steps[0])
