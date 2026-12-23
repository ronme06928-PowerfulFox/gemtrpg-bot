"""防御・回避との同値と、勝った側のFP（B03 §8.5）。"""
import pytest

from tests.battle_table import Table, char, skill


@pytest.fixture
def table(monkeypatch):
    return Table(monkeypatch, char("A", "ally"), char("B", "enemy"))


def _run(table, kind, power, speed=5):
    table.slot("a", "A", skill("atk", 10), "b", 7).slot("b", "B", skill("ans", power, kind=kind), "a", speed)
    return table.run()


@pytest.mark.parametrize("speed", [5, 9])
@pytest.mark.parametrize("kind, power, hp, gains, outcome", [
    ("回避", 10, 100, (0, 1), "defender_win"),
    ("回避", 9, 90, (0, 0), "attacker_win"),
    ("防御", 11, 100, (0, 1), "defender_win"),
    ("防御", 10, 100, (0, 0), "draw"),  # 同値は双方のダイスが消え、引き分け。
    ("防御", 8, 98, (0, 0), "attacker_win"),
    ("物理", 10, 100, (0, 0), "draw"),
])
def test_ties_and_fp_do_not_depend_on_the_order(table, kind, power, hp, gains, outcome, speed):
    _run(table, kind, power, speed)
    step, = table.steps
    assert step["outcome"] == ({"attacker_win": "defender_win", "defender_win": "attacker_win"}.get(outcome, outcome)
                               if step["attacker_actor_id"] == "B" else outcome)
    assert table.hp() == [100, hp]
    assert (table.value("A", "FP") - 5, table.value("B", "FP") - 5) == gains
