"""勝率とダメージの見込みが、戦闘の計算を全部の出目で動かした結果と一致する（計画74 §6）。"""
import random
from collections import Counter
from fractions import Fraction

import pytest

from manager.battle.clash_engine import Reaction, prepare, resolve
from manager.battle.clash_host import blow_damage
from manager.drill.odds import MAX_WORK, Side, exchange_odds

EVEN = {"outgoing": 1.0, "incoming": 1.0}


class _Totals:
    """倒れない2人の間で、与えたダメージだけを数える。"""

    def __init__(self, sides, evader=None):
        self.sides, self.evader = sides, evader
        self.taken = {"A": 0, "D": 0}
        self.shield = {"A": sides["D"].barrier, "D": sides["A"].barrier}
        self.winner = None

    def state(self, actor_id):
        return {}

    def is_down(self, actor_id):
        return False

    def react(self, actor_id, evade_only):
        return Reaction(self.evader, "reserved") if self.evader and not evade_only else None

    def hurt(self, actor_id, amount):
        absorbed = min(self.shield[actor_id], amount)
        self.shield[actor_id] -= absorbed
        self.taken[actor_id] += amount - absorbed

    def hit(self, log, skill, target_id, blow):
        side = self.sides[skill.actor_id]
        if side.deals_damage:
            self.hurt(target_id, blow_damage(blow.power, side.rates, blow.outgoing))
            self.hurt(target_id, side.fissure)

    def stat_damage(self, log, skill, target_id, amount):
        if self.sides[skill.actor_id].deals_damage:
            self.hurt(target_id, amount)

    def guard(self, log, actor_id, amount):
        self.shield[actor_id] += amount

    def decided(self, log, winner, loser):
        self.winner = winner.actor_id

    def clashed(self, *args):
        pass

    recoil = finish = clashed


def _play(make, roll, summation):
    sides = make()
    attacker, defender = sides["A"].skill, sides["D"].skill
    evade = defender if defender and defender.role == "evade" else None
    host = _Totals(sides, evade)
    exchange = resolve(attacker, "D", None if evade else defender, roll=roll, host=host, summation=summation)
    winner = host.winner if any(event["type"] == "decision" for event in exchange["events"]) else "A"
    return {"A": "win", "D": "lose", None: "draw"}[winner], host.taken["A"], host.taken["D"]


def _every_roll(make, summation=False):
    result, waiting = Counter(), [((), Fraction(1))]
    while waiting:
        prefix, chance = waiting.pop()
        asked = []

        def roll(faces):
            asked.append(faces)
            return prefix[len(asked) - 1] if len(asked) <= len(prefix) else 1

        outcome = _play(make, roll, summation)
        if len(asked) > len(prefix):
            faces = asked[len(prefix)]
            waiting += [((*prefix, value), chance / faces) for value in range(1, faces + 1)]
        else:
            result[outcome] += chance
    return result


def _case(attacker, defender=None):
    def make():
        def side(actor_id, values):
            values = dict(values or {})
            rest = {key: values.pop(key) for key in ("rates", "fissure", "barrier", "deals_damage") if key in values}
            role = values.pop("role", "attack")
            skill = prepare(actor_id, role, **values) if values else None
            return Side(skill, **{"rates": EVEN, "deals_damage": role == "attack", **rest})
        return {"A": side("A", attacker), "D": side("D", defender)}
    return make


CASES = {
    "単発どうし": ({"base": 1, "dice": [3], "stat_faces": 2}, {"base": 1, "dice": [2], "stat_faces": 3}),
    "二連と単発": ({"base": 0, "dice": [2, 2], "stat_faces": 2}, {"base": 1, "dice": [3], "stat_faces": 0}),
    "二連どうし": ({"base": 0, "dice": [2, 2]}, {"base": 0, "dice": [2, 3]}),
    "マッチ威力": ({"base": 0, "dice": [2, 2], "match_power": 1}, {"base": 1, "dice": [2, 2], "match_power": -1}),
    "一方攻撃": ({"base": 1, "dice": [3, 2], "stat_faces": 2, "fissure": 2}, None),
    "面数0の技": ({"base": 4, "dice": []}, {"base": 3, "dice": [2], "stat_faces": 1}),
    "防御": ({"base": 2, "dice": [3, 2], "stat_faces": 2}, {"role": "guard", "base": 1, "dice": [3], "stat_faces": 2}),
    "防御2個": ({"base": 2, "dice": [2, 2]}, {"role": "guard", "base": 1, "dice": [2, 2], "barrier": 0}),
    "回避": ({"base": 1, "dice": [2, 2], "stat_faces": 2}, {"role": "evade", "base": 2, "dice": [3]}),
    "回避2個": ({"base": 1, "dice": [2, 3, 2], "stat_faces": 2}, {"role": "evade", "base": 1, "dice": [2, 2]}),
    "強硬の敗者": ({"base": 2, "dice": [2, 2], "hard": [2], "stat_faces": 2}, {"base": 2, "dice": [3], "stat_faces": 2}),
    "強硬の勝者": ({"base": 2, "dice": [2, 2], "hard": [1, 2]}, {"base": 1, "dice": [2, 2], "hard": [1]}),
    "強硬と防御": ({"base": 1, "dice": [2, 2], "hard": [1], "stat_faces": 2}, {"role": "guard", "base": 1, "dice": [3]}),
    "牽制": ({"base": 1, "dice": [2, 2], "curb": True}, {"base": 1, "dice": [2, 2]}),
    "牽制と強硬": ({"base": 1, "dice": [2, 2], "curb": True}, {"base": 1, "dice": [2, 2], "hard": [2]}),
    "倍率と軽減": ({"base": 3, "dice": [2, 2], "stat_faces": 2, "rates": {"outgoing": 1.5, "incoming": 0.75}},
              {"base": 2, "dice": [2], "rates": {"outgoing": 0.5, "incoming": 1.25}, "fissure": 1}),
    "既存のバリア": ({"base": 3, "dice": [2, 2], "stat_faces": 2, "barrier": 5}, {"base": 2, "dice": [2], "barrier": 3}),
    "戦慄": ({"base": 1, "dice": [3, 4], "fear": 4}, {"base": 1, "dice": [2], "fear": 1}),
    "ダメージなし": ({"base": 1, "dice": [2], "deals_damage": False, "stat_faces": 2, "fissure": 2}, None),
}


@pytest.mark.parametrize("name", CASES)
@pytest.mark.parametrize("summation", [False, True])
def test_equals_every_roll_of_the_real_clash(name, summation):
    make = _case(*CASES[name])
    odds = exchange_odds(*make().values(), summation=summation)
    assert odds == _every_roll(make, summation)
    assert sum(odds.values()) == 1


@pytest.mark.parametrize("name,attacker,defender", [
    ("三連どうし", {"base": 1, "dice": [3, 4, 4], "stat_faces": 4}, {"base": 1, "dice": [3, 3, 4], "stat_faces": 3}),
    ("三連と回避", {"base": 1, "dice": [3, 4, 4], "stat_faces": 4}, {"role": "evade", "base": 3, "dice": [4, 4]}),
    ("強硬と防御", {"base": 2, "dice": [5, 5, 5], "hard": [3], "stat_faces": 4},
     {"role": "guard", "base": 4, "dice": [6, 4], "stat_faces": 3}),
])
def test_bigger_dice_agree_with_many_random_clashes(name, attacker, defender):
    make, dice, runs = _case(attacker, defender), random.Random(74), 8000
    seen = Counter(_play(make, lambda faces: dice.randint(1, faces), False) for _ in range(runs))
    odds = exchange_odds(*make().values())
    for index in range(3):
        for value in {key[index] for key in odds}:
            exact = float(sum(chance for key, chance in odds.items() if key[index] == value))
            observed = sum(count for key, count in seen.items() if key[index] == value) / runs
            assert abs(exact - observed) < 5 * (exact * (1 - exact) / runs) ** .5 + 1 / runs, (index, value)


def test_defender_perspective_is_not_changed_by_unused_dice():
    """計算で渡した技を書き換えない。"""
    make = _case(*CASES["強硬の勝者"])
    sides = make()
    exchange_odds(*sides.values())
    assert [side.skill.live for side in sides.values()] == [[1, 2], [1, 2]]


@pytest.mark.parametrize("dice", [[100000], [900] * 3])
def test_too_much_work_is_refused(dice):
    make = _case({"base": 0, "dice": dice}, {"base": 0, "dice": dice})
    with pytest.raises(ValueError, match="計算量"):
        exchange_odds(*make().values())
    assert MAX_WORK <= 2_000_000


def test_blow_damage_is_the_formula_of_the_battle():
    rates = {"outgoing": 1.25, "incoming": 0.8}
    assert [blow_damage(10, rates), blow_damage(10, rates, -50), blow_damage(-3, rates)] == [10, 6, 0]
    assert blow_damage(10, {"outgoing": 0.3, "incoming": 1.0}, -50) == 0
