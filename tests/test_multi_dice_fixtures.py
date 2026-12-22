"""計画74 PR74-1：複数ダイスの解決記録の見本。

記録だけを順に再生して終了時の状態に着くか、威力と残ったダイスのつじつまが合うかを調べる。
条件から計算し直す照合は、PR74-2 の clash_engine のテストで行う。
"""
import json
from collections import Counter
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "multi_dice"
SAMPLES = json.loads((ROOT / "samples.json").read_text(encoding="utf-8"))
CASES = json.loads((ROOT / "cases.json").read_text(encoding="utf-8"))
SIDES = ("attacker", "defender")
SOURCES = {"normal", "stat", "fissure", "thorns", "rupture", "extra"}


def total(rolls):
    return sum(roll for roll in rolls if roll is not None)


class Viewer:
    """画面と同じ立場で、出来事を順に読むだけの再生役。"""

    def __init__(self, exchange):
        self.exchange = exchange
        self.skills = {side: exchange[side] for side in SIDES}
        self.state = json.loads(json.dumps(exchange["start"]))
        self.live = {side: self._alive(skill) for side, skill in self.skills.items()}
        self.lost_hard = {side: [] for side in SIDES}
        self.curbed = {side: [] for side in SIDES}
        self.last_clash = None
        self.strike = None

    @staticmethod
    def _alive(skill):
        return [index for index, faces in enumerate(skill["dice"], 1) if faces is not None] if skill else []

    def alive(self, side):
        return self.state[self.skills[side]["actor_id"]]["hp"] > 0

    def check_rolls(self, side, rolls):
        dice = self.skills[side]["dice"]
        assert len(rolls) == len(dice)
        for index, (roll, faces) in enumerate(zip(rolls, dice), 1):
            if index not in self.live[side]:
                assert roll is None
            else:
                assert roll == 0 if faces == 0 else 1 <= roll <= faces

    def lose(self, side, lost):
        count = len(self.live[side]) - len(lost)
        assert self.live[side][count:] == lost, "末尾から割れる"
        self.live[side] = self.live[side][:count]
        other = self.skills[SIDES[1 - SIDES.index(side)]]
        for die in lost:
            if die in self.skills[side]["hard"] and not other["curb"]:
                self.lost_hard[side].append(die)

    def clash(self, event):
        assert [len(event[key]) for key in ("rolls", "stat", "power", "lost")] == [2] * 4
        powers = []
        for side, rolls, stat, power in zip(SIDES, event["rolls"], event["stat"], event["power"]):
            skill = self.skills[side]
            self.check_rolls(side, rolls)
            assert stat == 0 if skill["stat_faces"] == 0 else 1 <= stat <= skill["stat_faces"]
            assert power == skill["base"] + total(rolls) + stat + skill["match_power"]
            powers.append(power)
        winner = None if powers[0] == powers[1] else SIDES[powers[1] > powers[0]]
        assert event["winner"] == winner
        for side, lost in zip(SIDES, event["lost"]):
            assert bool(lost) == (winner != side)
            self.lose(side, lost)
        self.last_clash = event

    def barrier(self, event):
        side = SIDES.index("defender")
        skill = self.skills["defender"]
        clash = self.last_clash
        assert skill["role"] == "guard"
        assert event["amount"] == skill["base"] + total(clash["rolls"][side]) + clash["stat"][side]
        actor = self.state[event["target"]]
        assert event["barrier_after"] == actor["barrier"] + event["amount"]
        actor["barrier"] = event["barrier_after"]

    def decision(self, event):
        down = not all(self.alive(side) for side in SIDES)
        standing = [side for side in SIDES if (self.alive(side) if down else self.live[side])]
        if self.skills["defender"]["role"] == "evade" and not self.live["defender"]:
            standing = ["attacker"]  # 回避が尽きた時点で攻撃側の勝ち
        elif self.skills["defender"]["role"] == "evade":
            standing = ["defender"]
        assert event["winner"] == (standing[0] if len(standing) == 1 else None)
        self.winner = event["winner"]

    def wait(self, event):
        assert event["source"] in ("reserved", "again")
        assert (event["slot"] is None) == (event["source"] == "again")
        self.skills[event["side"]] = event["skill"]
        self.live[event["side"]] = self._alive(event["skill"])

    def on_strike(self, event):
        side = event["side"]
        skill = self.skills[side]
        restored = self.lost_hard[side]
        assert event["dice"] == sorted((set() if event["hard"] else set(self.live[side])) | set(restored))
        assert len(event["rolls"]) == len(event["dice"])
        if self.last_clash and not event["hard"]:
            seen = self.last_clash["rolls"][SIDES.index(side)]
            assert event["rolls"] == [0 if die in restored else seen[die - 1] for die in event["dice"]]
        if self.last_clash:
            assert event["stat"] == self.last_clash["stat"][SIDES.index(side)]
        self.strike = {"side": side, "stat": event["stat"], "skill": skill, "queue": list(event["dice"]), "restored": restored,
                       "rolls": dict(zip(event["dice"], event["rolls"])), "power": skill["base"]}

    def blow(self, event):
        strike = self.strike
        die = event["die"]
        if event["reused"]:
            assert die == strike["last"]
        else:
            assert die == strike["queue"].pop(0)
            assert event["roll"] == strike["rolls"][die]
        assert event["restored"] == (die in strike["restored"])
        if event["restored"]:
            assert event["roll"] == 0
        strike["power"] += event["roll"]
        strike["last"] = die
        assert event["power"] == strike["power"]

    def evade(self, event):
        side = SIDES[1 - SIDES.index(self.strike["side"])]
        skill = self.skills[side]
        assert skill["role"] == "evade"
        self.check_rolls(side, event["rolls"])
        assert event["power"] == skill["base"] + total(event["rolls"])
        assert event["evaded"] == (event["power"] >= self.strike["power"])
        assert bool(event["lost"]) != event["evaded"]
        self.lose(side, event["lost"])

    def damage(self, event):
        assert event["source"] in SOURCES
        if event["source"] == "stat":
            assert event["amount"] == self.strike["stat"]
        actor = self.state[event["target"]]
        assert event["absorbed"] == min(actor["barrier"], event["amount"])
        assert event["barrier_after"] == actor["barrier"] - event["absorbed"]
        assert event["hp_after"] == max(0, actor["hp"] - event["amount"] + event["absorbed"])
        actor["hp"], actor["barrier"] = event["hp_after"], event["barrier_after"]

    def status(self, event):
        states = self.state[event["target"]]["states"]
        assert states.get(event["name"], 0) != event["value_after"], "変わらない値は出さない"
        assert event["value_after"] >= 0
        states.pop(event["name"], None)
        if event["value_after"]:
            states[event["name"]] = event["value_after"]

    def stop(self, event):
        assert any(actor["hp"] == 0 for actor in self.state.values())
        if self.strike:
            assert (event["side"], event["unused"]) == (self.strike["side"], self.strike["queue"])
        else:
            side = event["side"]
            assert side == self.winner
            assert event["unused"] == sorted(self.live[side] + self.lost_hard[side])

    def play(self):
        for event in self.exchange["events"]:
            getattr(self, "on_strike" if event["type"] == "strike" else event["type"])(event)
        return self.state


@pytest.mark.parametrize("case", [*SAMPLES, *CASES], ids=lambda case: case["id"])
def test_a_viewer_reaches_the_final_state_without_calculating(case):
    state = {}
    for step in case["steps"]:
        for actor_id, start in step["exchange"]["start"].items():
            assert state.get(actor_id, start) == start, "段の始めは前の段の終わりと同じ"
        state.update(Viewer(step["exchange"]).play())
    assert state == case["final"]


@pytest.mark.parametrize("case", [*SAMPLES, *CASES], ids=lambda case: case["id"])
def test_rolls_are_used_exactly_once_in_order(case):
    """記録に出る目を振った順に集めると、指定した出目の並びになる（1面と0面も振った目に数える）。"""
    seen = []
    for step in case["steps"]:
        skills = {side: step["exchange"][side] for side in SIDES}
        clashed = False
        for event in step["exchange"]["events"]:
            if event["type"] == "wait":
                skills[event["side"]] = event["skill"]
            if event["type"] == "clash":
                clashed = True
                for side, rolls, stat in zip(SIDES, event["rolls"], event["stat"]):
                    seen += [roll for roll in rolls if roll] + ([stat] if skills[side]["stat_faces"] else [])
            elif event["type"] == "strike" and not clashed:
                seen += [roll for roll in event["rolls"] if roll] + ([event["stat"]] if skills[event["side"]]["stat_faces"] else [])
            elif event["type"] == "evade":
                seen += [roll for roll in event["rolls"] if roll]
            elif event["type"] == "blow" and event["reused"] and event["roll"]:
                seen.append(event["roll"])
    assert seen == case["rolls"]


def test_samples_cover_every_event_and_kind():
    steps = [step for case in SAMPLES for step in case["steps"]]
    events = Counter(event["type"] for step in steps for event in step["exchange"]["events"])
    assert set(events) == {"clash", "barrier", "decision", "wait", "strike", "blow", "evade", "damage", "status", "stop"}
    assert {step["kind"] for step in steps} == {"clash", "one_sided", "mass_individual", "mass_summation"}
    damage = [event for step in steps for event in step["exchange"]["events"] if event["type"] == "damage"]
    assert {event["source"] for event in damage} == SOURCES
    assert len({case["id"] for case in [*SAMPLES, *CASES]}) == len(SAMPLES) + len(CASES)
    assert all(case["title"] and case["note"] for case in SAMPLES)


def test_plan_example_is_the_real_sample():
    plan = Path(__file__).resolve().parents[1] / "manuals" / "planned" / "74_Multi_Dice_Battle_Plan.md"
    section = plan.read_text(encoding="utf-8").split("### 解決記録", 1)[1]
    example = json.loads(section.split("```json", 1)[1].split("```", 1)[0])
    [step] = next(case for case in SAMPLES if case["id"] == "clash_basic")["steps"]
    assert example == step
