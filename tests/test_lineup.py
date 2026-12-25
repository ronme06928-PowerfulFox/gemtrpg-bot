"""並びの番号（計画73 73-2）。"""

import copy

import pytest

from manager.battle import lineup


def person(char_id, side="ally", post=None, **extra):
    return {"id": char_id, "type": side, "hp": 10, "post": post, **extra}


def posts(state, side="ally"):
    return {c["id"]: c.get("post") for c in state["characters"] if c["type"] == side}


@pytest.mark.parametrize("post,expected", [
    (0, True), (9, True), (None, False), (-1, False), (True, False), ("0", False), (1.0, False),
])
def test_only_a_non_negative_integer_counts_as_deployed(post, expected):
    assert lineup.is_deployed({"post": post}) is expected
    assert lineup.is_deployed({"x": 3, "y": 4}) is False
    assert lineup.is_deployed(None) is False


def test_deploy_takes_the_smallest_free_post_of_its_side():
    a, b, c, e = person("a", post=0), person("b", post=2), person("c"), person("e", "enemy")
    state = {"characters": [a, b, c, e]}
    assert lineup.deploy(state, c) and c["post"] == 1
    assert lineup.deploy(state, e) and e["post"] == 0
    assert lineup.deploy(state, c) and c["post"] == 1, "配置済みなら場所を変えない"


def test_deploy_can_take_a_requested_post_only_when_it_is_free():
    a, b = person("a", post=0), person("b")
    state = {"characters": [a, b]}
    assert not lineup.deploy(state, b, 0) and b["post"] is None
    assert not lineup.deploy(state, b, lineup.MAX_POSTS)
    assert lineup.deploy(state, b, 4) and b["post"] == 4


@pytest.mark.parametrize("side", ["ally", "enemy"])
def test_the_eleventh_person_stays_out(side):
    people = [person(str(i), side) for i in range(11)]
    state = {"characters": people}
    assert [lineup.deploy(state, p) for p in people] == [True] * 10 + [False]
    assert people[10]["post"] is None
    lineup.withdraw(people[3])
    assert lineup.deploy(state, people[10]) and people[10]["post"] == 3


def test_a_person_outside_the_list_can_be_checked_before_joining():
    state = {"characters": [person(str(i), post=i) for i in range(10)]}
    assert not lineup.has_room(state, "ally") and lineup.has_room(state, "enemy")


def test_arrange_closes_gaps_in_order_and_repairs_duplicates():
    state = {"characters": [person("a", post=5), person("b", post=2), person("c"), person("d", post=2),
                            person("e", "enemy", 7)]}
    lineup.arrange(state)
    assert posts(state) == {"a": 2, "b": 0, "c": None, "d": 1}
    assert posts(state, "enemy") == {"e": 0}
    assert state["post_counts"] == {"ally": 3, "enemy": 1}
    before = copy.deepcopy(state)
    lineup.arrange(state)
    assert state == before


def test_empty_board():
    state = {"characters": []}
    lineup.arrange(state)
    assert state["post_counts"] == {"ally": 0, "enemy": 0}
    assert lineup.has_room({}, "ally")


def test_losing_the_last_person_keeps_the_shape_until_the_side_is_refilled():
    people = [person(str(i), "enemy", i) for i in range(4)]
    state = {"characters": people}
    lineup.arrange(state)
    lineup.withdraw(people[3])
    assert state["post_counts"]["enemy"] == 4
    reinforcement = person("new", "enemy")
    people.append(reinforcement)
    assert lineup.deploy(state, reinforcement) and state["post_counts"]["enemy"] == 4
    extra = person("extra", "enemy")
    people.append(extra)
    assert lineup.deploy(state, extra) and state["post_counts"]["enemy"] == 5
    for p in people:
        lineup.withdraw(p)
    assert lineup.deploy(state, extra) and state["post_counts"]["enemy"] == 1


def test_counts_are_not_kept_outside_a_battle():
    state = {"characters": [person("a")]}
    lineup.deploy(state, state["characters"][0])
    assert "post_counts" not in state


def test_battle_start_arranges_and_the_end_forgets_the_counts():
    from manager.battle.combat_session import conclude_combat_session, start_combat_session

    state = {"combat_phase": "ready", "characters": [person("a", post=3), person("b", "enemy", 1), person("late")]}
    assert start_combat_session(state, "gm")
    assert posts(state) == {"a": 0, "late": None} and posts(state, "enemy") == {"b": 0}
    assert state["post_counts"] == {"ally": 1, "enemy": 1}
    assert conclude_combat_session(state, "gm", "VICTORY")
    assert state["post_counts"] is None and posts(state)["a"] == 0


def test_random_targets_skip_people_waiting_off_the_board():
    from manager.battle.skill_effect_helpers import select_random_targets

    actor = person("a", post=0)
    state = {"characters": [actor, person("e", "enemy", 0), person("wait", "enemy")]}
    for _ in range(20):
        found = select_random_targets(actor, {"target_filter": "ENEMY", "target_count": 5},
                                      state["characters"])
        assert [c["id"] for c in found] == ["e"]


def _hollow_battle():
    party = [person(str(i), post=i if i < 4 else None) for i in range(6)]
    run = {"party_order": [p["id"] for p in party], "active": list("0123"),
           "positions": {str(i): i for i in range(4)}}
    return {"characters": party, "play_mode": "hollow", "combat_phase": "active", "round": 1}, run, party


def test_a_reserve_takes_over_the_post_of_the_fallen():
    from manager.hollow.floors import replace_fallen

    state, run, party = _hollow_battle()
    party[1].update(hp=0, post=None)
    assert replace_fallen(state, run) == [party[4]]
    assert party[4]["post"] == 1 and run["active"] == ["0", "4", "2", "3"] and run["positions"]["4"] == 1


def test_a_reserve_steps_beside_a_summon_that_took_the_empty_post():
    from manager.hollow.floors import replace_fallen

    state, run, party = _hollow_battle()
    party[1].update(hp=0, post=None)
    state["characters"].append(person("summon", post=1))
    assert replace_fallen(state, run) == [party[4]] and party[4]["post"] == 4
    assert run["positions"]["4"] == 4


def test_a_summon_does_not_appear_on_a_full_side(monkeypatch):
    from manager.summons import service

    monkeypatch.setattr(service, "get_summon_template", lambda _id: {"name": "召喚体", "hp": 5})
    state = {"round": 1, "characters": [person(str(i), post=i) for i in range(9)]}
    actor = state["characters"][0]
    call = lambda: service.apply_summon_change(None, state, actor, {"summon_template_id": "SMN"}, run_battle_start=False)
    assert call()["char"]["post"] == 9
    result = call()
    assert result["ok"] is False and "空き" in result["message"] and len(state["characters"]) == 10


def _bossed(count=4, **state):
    foes = [person(f"e{i}", "enemy", i) for i in range(count)]
    return {"characters": foes, **state}, foes


def test_swap_only_exchanges_two_deployed_people_of_one_side():
    a, b, wait, e = person("a", post=0), person("b", post=3), person("w"), person("e", "enemy", 0)
    state = {"characters": [a, b, wait, e]}
    for pair in ((a, a), (a, wait), (wait, a), (a, e)):
        before = copy.deepcopy(state)
        assert not lineup.swap(state, *pair) and state == before
    assert lineup.swap(state, a, b) and (a["post"], b["post"]) == (3, 0)
    assert not state.get("boss_id")


def test_the_boss_takes_the_first_enemy_post_and_can_be_cleared():
    state, foes = _bossed()
    assert lineup.set_boss(state, foes[2]) and [e["post"] for e in foes] == [2, 1, 0, 3]
    assert state["boss_id"] == "e2" and lineup.has_boss_frame(state)
    assert lineup.set_boss(state, None) and not lineup.has_boss_frame(state)
    lineup.withdraw(foes[2])
    assert lineup.set_boss(state, foes[3]) and foes[3]["post"] == 0
    ally = person("a", post=0)
    state["characters"].append(ally)
    assert not lineup.set_boss(state, ally) and not lineup.set_boss(state, foes[2])
    assert state["boss_id"] == "e3"


def test_whoever_moves_into_the_frame_becomes_the_boss():
    state, foes = _bossed(boss_id="e0")
    assert lineup.swap(state, foes[1], foes[2]) and state["boss_id"] == "e0"
    assert lineup.swap(state, foes[0], foes[3]) and state["boss_id"] == "e3"


def test_reset_restores_the_joining_order_behind_the_boss():
    state, foes = _bossed()
    ally = [person("a", post=4), person("b", post=1), person("w")]
    state["characters"] += ally
    lineup.set_boss(state, foes[2])
    lineup.reset_order(state)
    assert posts(state, "enemy") == {"e0": 1, "e1": 2, "e2": 0, "e3": 3}
    assert posts(state) == {"a": 0, "b": 1, "w": None}
    assert not state.get("post_counts")


def test_the_frame_stays_empty_in_battle_until_the_boss_returns():
    state, foes = _bossed(boss_id="e0")
    lineup.arrange(state)
    lineup.withdraw(foes[0])
    lineup.withdraw(foes[1])
    new = person("new", "enemy")
    state["characters"].append(new)
    assert lineup.deploy(state, new) and new["post"] == 1 and lineup.has_boss_frame(state)
    assert lineup.deploy(state, foes[0]) and foes[0]["post"] == 0
    for foe in state["characters"]:
        lineup.withdraw(foe)
    assert lineup.deploy(state, new) and new["post"] == 0 and state["boss_id"] is None
    assert state["post_counts"]["enemy"] == 1


def test_a_boss_taken_off_the_board_before_battle_loses_the_frame():
    state, foes = _bossed(boss_id="e0")
    lineup.withdraw(foes[0])
    assert not lineup.has_boss_frame(state)
    assert lineup.deploy(state, foes[0]) and state["boss_id"] is None

    state, foes = _bossed(boss_id="e0")
    lineup.withdraw(foes[0])
    lineup.arrange(state)
    assert state["boss_id"] is None and [e["post"] for e in foes] == [None, 0, 1, 2]
