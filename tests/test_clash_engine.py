"""計画74 PR74-2：複数ダイスの対決の計算。

シミュレーターが書き出した条件と出目を入れ、解決記録と終了時の状態が全件で一致するかを調べる。
"""
import ast
import json
from pathlib import Path

import pytest

from manager.battle import clash_engine
from manager.battle.clash_engine import Reaction, fear_faces, prepare, resolve

FIXTURES = Path(__file__).parent / "fixtures" / "multi_dice"
CASES = [case for name in ("samples", "cases")
         for case in json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))]
THORNS, TANGLE, FEAR, FISSURE, RUPTURE = "荊棘", "重絡", "戦慄", "亀裂", "破裂"


def skill_input(base, dice, **rest):
    return {"role": "attack", "base": base, "dice": dice, "stat_faces": 0, "match_power": 0, "hard": [], "curb": False,
            "flat": 0, "outgoing": [], "effects": [], **rest}


def actor_input(actor_id, **rest):
    return {"actor_id": actor_id, "hp": 120, "barrier": 0, "states": {}, "incoming": [], "reduction": 0, **rest}


class Table:
    """アプリの代わりに、見本の条件どおりにHP・状態・効果を処理する呼び出し側。"""

    def __init__(self, actors, reserve=()):
        self.actors = {actor["actor_id"]: json.loads(json.dumps(actor)) for actor in actors}
        self.reserve = sorted(reserve, key=lambda item: (-item["speed"], item["slot"]))
        self.reserve_owner = actors[-1]["actor_id"]
        self.evading = None
        self.effects = {}
        self.fear = {}
        self.spent = {}
        self.calls = []

    def use(self, actor_id, skill):
        keys = ("base", "dice", "stat_faces", "match_power", "hard", "curb")
        used = prepare(actor_id, skill["role"], fear=self.get(actor_id, FEAR), **{key: skill[key] for key in keys})
        self.effects[id(used)] = (skill, [0] * len(skill["effects"]))
        self.fear[id(used)] = (self.get(actor_id, FEAR), self.spent.get(actor_id, 0))
        return used

    def get(self, actor_id, name):
        return self.actors[actor_id]["states"].get(name, 0)

    def put(self, log, actor_id, name, value):
        self.actors[actor_id]["states"][name] = value
        log.status(actor_id, name, value)

    def hurt(self, log, actor_id, source, amount):
        actor = self.actors[actor_id]
        absorbed = min(actor["barrier"], amount)
        actor["barrier"] -= absorbed
        actor["hp"] = max(0, actor["hp"] - amount + absorbed)
        log.damage(actor_id, source, amount, absorbed, actor["hp"], actor["barrier"])

    # ---- clash_engine から呼ばれる関数 ----
    def state(self, actor_id):
        actor = self.actors[actor_id]
        return {"hp": actor["hp"], "barrier": actor["barrier"],
                "states": {name: value for name, value in actor["states"].items() if value}}

    def is_down(self, actor_id):
        return self.actors[actor_id]["hp"] <= 0

    def react(self, actor_id, evade_only):
        if actor_id != self.reserve_owner:
            return None
        if self.evading:
            return Reaction(self.evading, "again")
        for item in self.reserve:
            if not evade_only or item["skill"]["role"] == "evade":
                self.reserve.remove(item)
                return Reaction(self.use(actor_id, item["skill"]), "reserved", item["slot"])
        return None

    def clashed(self, log, winner, loser):
        self.calls.append(("clashed", winner.actor_id, loser.actor_id))

    def decided(self, log, winner, loser):
        self.calls.append(("decided", winner.actor_id, loser.actor_id))

    def guard(self, log, actor_id, amount):
        self.actors[actor_id]["barrier"] += amount
        log.barrier(actor_id, amount, self.actors[actor_id]["barrier"])

    def hit(self, log, skill, target_id, blow):
        source, used = self.effects[id(skill)]
        target = self.actors[target_id]
        fissure = self.get(target_id, FISSURE)
        outgoing = max(0, 100 + sum(source["outgoing"]) + blow.outgoing)
        incoming = max(0, 100 + sum(target["incoming"]))
        normal = (blow.power + source["flat"]) * outgoing * incoming // 10000 - target["reduction"]
        self.hurt(log, target_id, "normal", max(0, normal))
        if fissure:
            self.hurt(log, target_id, "fissure", fissure)
        again = False
        for index, effect in enumerate(source["effects"]):
            if effect.get("die", blow.die) != blow.die or fissure < effect.get("min_fissure", 0):
                continue
            if used[index] >= effect.get("limit", 99):
                continue
            used[index] += 1
            if effect["type"] == "reuse_die":
                again = True
            elif effect["type"] == "extra_damage":
                self.hurt(log, target_id, "extra", effect["value"])
            elif effect["type"] == "status":
                self.put(log, target_id, effect["name"], self.get(target_id, effect["name"]) + effect["value"])
            elif self.get(target_id, RUPTURE):
                amount = self.get(target_id, RUPTURE)
                self.put(log, target_id, RUPTURE, 0)
                self.hurt(log, target_id, "rupture", amount)
        return again

    def stat_damage(self, log, skill, target_id, amount):
        self.hurt(log, target_id, "stat", amount)

    def wither(self, log, actor_id):
        if self.get(actor_id, THORNS):
            tangle = self.get(actor_id, TANGLE)
            self.put(log, actor_id, *((TANGLE, tangle - 1) if tangle else (THORNS, 0)))

    def recoil(self, log, actor_id):
        if self.get(actor_id, THORNS):
            self.hurt(log, actor_id, "thorns", self.get(actor_id, THORNS))
            self.wither(log, actor_id)

    def finish(self, log, skill):
        self.calls.append(("finish", skill.actor_id, skill.role))
        if skill is not self.evading:
            if skill.role != "attack":
                self.wither(log, skill.actor_id)
            had, before = self.fear.get(id(skill), (0, 0))
            spent = min(skill.fear, max(0, had - (self.spent.get(skill.actor_id, 0) - before)))
            if spent:
                self.spent[skill.actor_id] = self.spent.get(skill.actor_id, 0) + spent
                self.put(log, skill.actor_id, FEAR, self.get(skill.actor_id, FEAR) - spent)
        if skill.role == "evade":
            self.evading = skill if skill.live else None


def dice(values):
    """決めた順に目を返す。面数に合わない目と、使い残しは失敗にする。"""
    left = list(values)

    def roll(faces):
        value = left.pop(0)
        assert 1 <= value <= faces
        return value
    roll.left = left
    return roll


def run(case):
    given = case["input"]
    roll = dice(case["rolls"])
    attacker = given["attacker"]
    steps, final = [], {}
    for target in given["targets"]:
        table = Table([{**attacker, **final.get(attacker["actor_id"], {})}, target], given["reserve"])
        for index, skill in enumerate([given["skill"], *given["follow"]]):
            if any(table.is_down(actor_id) for actor_id in table.actors):
                break
            used = table.use(attacker["actor_id"], skill)
            defender = table.use(target["actor_id"], target["skill"]) if index == 0 and target["skill"] else None
            exchange = resolve(used, target["actor_id"], defender, roll=roll, host=table,
                               summation=given["mode"] == "summation")
            kind = ("clash" if defender else "one_sided") if given["mode"] == "single" else f"mass_{given['mode']}"
            steps.append({"kind": kind, "exchange": exchange})
        final.update({actor_id: table.state(actor_id) for actor_id in table.actors})
    assert roll.left == []
    return steps, final


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["id"])
def test_the_engine_matches_the_simulator(case):
    steps, final = run(case)
    assert steps == case["steps"]
    assert final == case["final"]
    json.dumps(steps)


@pytest.mark.parametrize(("faces", "fear", "expected"), [
    ([6], 8, ([3], 3)), ([3], 8, ([0], 3)), ([4, 4], 8, ([1, 1], 6)), ([4, 4, 4], 5, ([3, 2, 2], 5)),
    ([3, 3, 3], 8, ([1, 0, 0], 8)), ([3, 3, 3], 10, ([0, 0, 0], 9)), ([0, 0], 5, ([0, 0], 0)), ([4], -1, ([4], 0)),
])
def test_fear_table(faces, fear, expected):
    """検討メモの「戦慄の照合表」。"""
    assert fear_faces(faces, fear) == expected


def test_a_skill_without_dice_has_one_blow_of_zero():
    used = prepare("a", "attack", base=9, dice=[])
    exchange = resolve(used, "b", None, roll=dice([]), host=table_for(used))
    assert exchange["attacker"]["dice"] == [0]
    assert [event["power"] for event in exchange["events"] if event["type"] == "blow"] == [9]


def test_negative_base_and_faces_stop_at_zero():
    used = prepare("a", "attack", base=-2, dice=[-1, 2], stat_faces=-1)
    assert (used.base, used.dice, used.stat_faces) == (0, [0, 2], 0)


def table_for(*skills, table=None, **actors):
    table = table or Table([actor_input("a", **actors.get("a", {})), actor_input("b", **actors.get("b", {}))])
    for used in skills:
        table.effects[id(used)] = (skill_input(used.base, used.dice), [])
    return table


def test_wins_are_reported_once_per_clash_and_match():
    attack = prepare("a", "attack", base=5, dice=[0, 0])
    defend = prepare("b", "attack", base=1, dice=[0, 0])
    table = table_for(attack, defend)
    resolve(attack, "b", defend, roll=dice([]), host=table)
    assert table.calls == [("clashed", "a", "b"), ("clashed", "a", "b"), ("decided", "a", "b"),
                           ("finish", "a", "attack"), ("finish", "b", "attack")]


def test_a_draw_reports_no_winner():
    attack, defend = (prepare(actor_id, "attack", base=5, dice=[0]) for actor_id in "ab")
    table = table_for(attack, defend)
    exchange = resolve(attack, "b", defend, roll=dice([]), host=table)
    assert exchange["events"][-1] == {"type": "decision", "winner": None}
    assert [call[0] for call in table.calls] == ["finish", "finish"]


def test_blows_continue_after_a_revival():
    """復活は呼び出し側が的中の処理の中で済ませる。HPが残っていれば、残りの打は続く。"""
    class Reviving(Table):
        def hit(self, log, skill, target_id, blow):
            again = super().hit(log, skill, target_id, blow)
            if self.is_down(target_id):
                self.actors[target_id]["hp"] = 50
            return again

    used = prepare("a", "attack", base=5, dice=[0, 0, 0])
    table = table_for(used, table=Reviving([actor_input("a"), actor_input("b", hp=8)]))
    events = resolve(used, "b", None, roll=dice([]), host=table)["events"]
    assert [event["die"] for event in events if event["type"] == "blow"] == [1, 2, 3]
    assert "stop" not in [event["type"] for event in events]
    assert table.state("b")["hp"] == 45


def test_the_first_attacker_can_also_react_to_a_hard_counterattack():
    """シミュレーターの待機は受け手だけ。アプリでは、先に攻撃した側の待機の回避も同じ規則で反応する。"""
    attack = prepare("a", "attack", base=9, dice=[0])
    defend = prepare("b", "attack", base=3, dice=[0], hard=[1])
    table = table_for(attack, defend)
    table.reserve_owner = "a"
    table.reserve = [{"slot": 7, "speed": 1, "skill": skill_input(6, [0], role="evade")}]
    events = resolve(attack, "b", defend, roll=dice([]), host=table)["events"]
    waited = next(event for event in events if event["type"] == "wait")
    assert (waited["side"], waited["source"], waited["slot"]) == ("attacker", "reserved", 7)
    assert [event["evaded"] for event in events if event["type"] == "evade"] == [True]
    assert events[-1] == {"type": "decision", "winner": "attacker"}
    assert table.state("a")["hp"] == 120


def test_the_engine_depends_on_nothing_but_the_standard_library():
    tree = ast.parse(Path(clash_engine.__file__).read_text(encoding="utf-8"))
    imported = {node.module if isinstance(node, ast.ImportFrom) else alias.name
                for node in ast.walk(tree) if isinstance(node, (ast.Import, ast.ImportFrom))
                for alias in node.names}
    assert imported <= {"dataclasses", "typing"}
