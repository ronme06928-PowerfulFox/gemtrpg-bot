"""演習場の見込みが、本物の戦闘を全部の出目で流した結果と一致する（計画74 PR74-5）。"""
from collections import Counter
import logging

import pytest

from extensions import all_skill_data
from manager.drill.match import calculate_match
from tests.battle_table import Table, char, skill

A = skill("ATK", 2, [2, 2], stat=True)
PAIRS = {
    "二連と単発": (A, skill("DEF", 3, [2], stat=True)),
    "強硬": (A, skill("DEF", 1, [2], stat=True, hard=[1])),
    "牽制": (skill("ATK", 2, [2, 3], tags=["牽制スキル"]), skill("DEF", 2, [2])),
    "防御": (A, skill("DEF", 2, [2], stat=True, kind="防御")),
    "回避": (A, skill("DEF", 3, [2], kind="回避")),
    "広域合算": (skill("ATK", 2, [2, 3], stat=True, tags=["広域"], 距離="広域-合算"), skill("DEF", 2, [2, 2])),
}
WEAK = [{"name": "weak", "delay": 0, "lasting": 2, "data": {"incoming_damage_multiplier": 1.5}}]


def _chars():
    return (char("A", "ally", states={"戦慄": 1, "亀裂": 1}, params={"物理補正": 2}),
            char("B", "enemy", states={"亀裂": 2, "バリア": 2}, buffs=WEAK, params={"物理補正": 2}))


def _every_battle(monkeypatch, attack, defense):
    monkeypatch.setattr(logging.root.manager, "disable", logging.CRITICAL)  # 何百回も流すので、記録を出さない
    damage, waiting = [Counter(), Counter()], [((), 1.0)]
    while waiting:
        prefix, chance = waiting.pop()
        table = Table(monkeypatch, *_chars())
        if attack.get("距離"):
            table.mass("a1", "A", attack, kind="summation", speed=6)
        else:
            table.slot("a1", "A", attack, "b1", speed=6)
        table.slot("b1", "B", defense, "a1").run(*prefix)
        if len(table.asked) > len(prefix):
            faces = table.asked[len(prefix)]
            waiting += [((*prefix, value), chance / faces) for value in range(1, faces + 1)]
            continue
        for index, value in enumerate(table.hp("A", "B")):
            damage[index][100 - value] += chance
    return damage


@pytest.mark.parametrize("name", PAIRS)
def test_damage_equals_every_roll_of_the_battle(monkeypatch, name):
    attack, defense = PAIRS[name]
    for data in (attack, defense):
        monkeypatch.setitem(all_skill_data, data["id"], data)
    forecast = calculate_match(*_chars(), "ATK", "DEF")["damage_distributions"]
    for side, real in zip(("actor", "target"), _every_battle(monkeypatch, attack, defense)):
        assert {row["value"]: row["probability"] for row in forecast[side]} == pytest.approx(dict(real))
