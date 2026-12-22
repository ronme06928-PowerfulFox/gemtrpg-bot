"""負けた強硬ダイスの攻撃は、勝者の種類で決まり、枠の順番によらない。"""
import pytest

from tests.battle_table import Table, char, skill


@pytest.mark.parametrize("speeds", [(9, 5), (5, 9)])
@pytest.mark.parametrize("winner, strikes", [
    (dict(), True), (dict(hard=[1]), True), (dict(tags=["牽制スキル"]), False),
    (dict(kind="防御"), True), (dict(kind="回避"), False),
])
def test_hard_attack_depends_on_the_winner(monkeypatch, speeds, winner, strikes):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))
    table.slot("a", "A", skill("win", 20, **winner), "b", speeds[0])
    table.slot("b", "B", skill("hard", 5, hard=[1]), "a", speeds[1]).run()
    barrier = 20 if winner.get("kind") == "防御" else 0
    hits = [event for event in table.events("damage") if event["target"] == "A"]
    assert [(event["amount"], event["absorbed"]) for event in hits] == ([(5, min(5, barrier))] if strikes else [])


def test_draw_does_not_trigger_hard(monkeypatch):
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))
    table.slot("a", "A", skill("x", 5, hard=[1]), "b").slot("b", "B", skill("y", 5, hard=[1]), "a").run()
    assert table.hp() == [100, 100]
