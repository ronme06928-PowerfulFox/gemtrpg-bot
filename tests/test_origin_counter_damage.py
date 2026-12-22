"""ギァン・バルフの「反撃の石」：防御で勝った時、最後の衝突の威力差を与える。"""
import pytest

from tests.battle_table import Table, char, skill


@pytest.mark.parametrize("speed", [5, 9])
@pytest.mark.parametrize("origin, attack, guard, hp", [
    (8, 10, 16, [94, 100]), (8, 10, 10, [100, 100]), (8, 12, 10, [100, 98]), (0, 10, 16, [100, 100]),
])
def test_counter_needs_a_positive_defensive_win(monkeypatch, origin, attack, guard, hp, speed):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", params={"出身": origin}))
    table.slot("a", "A", skill("atk", attack), "b", 7).slot("b", "B", skill("def", guard, kind="防御"), "a", speed)
    assert table.run().hp() == hp


def test_counter_does_not_answer_an_evade(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", params={"出身": 8}))
    table.slot("a", "A", skill("atk", 10), "b", 7).slot("b", "B", skill("eva", 16, kind="回避"), "a")
    assert table.run().hp() == [100, 100]
