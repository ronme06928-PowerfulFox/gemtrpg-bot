"""戦闘準備の入れ替え・整列・ボスの指定（計画73 73-3）。"""

import copy
from contextlib import nullcontext
from types import SimpleNamespace

import pytest

from events.battle import lineup_routes as routes
from manager import room_manager


@pytest.fixture
def table(monkeypatch):
    state = {
        "play_mode": "normal", "combat_phase": "ready", "character_owners": {"mine": "pl", "other": "friend"},
        "characters": [
            {"id": "mine", "name": "リオ", "type": "ally", "post": 0, "owner": "pl", "owner_id": "u1"},
            {"id": "other", "name": "ミレイ", "type": "ally", "post": 1, "owner": "friend", "owner_id": "u2"},
            {"id": "third", "name": "セナ", "type": "ally", "post": 2, "owner": "friend", "owner_id": "u2"},
            {"id": "foe", "name": "番兵", "type": "enemy", "post": 0},
            {"id": "foe2", "name": "斥候", "type": "enemy", "post": 1},
        ],
    }
    sent, user = [], {"username": "pl", "attribute": "Player", "user_id": "u1"}
    here = {"in": True}
    monkeypatch.setattr(routes, "request", SimpleNamespace(sid="sid"))
    monkeypatch.setattr(routes, "is_sid_in_room", lambda _sid, _room: here["in"])
    for module in (routes, room_manager):
        monkeypatch.setattr(module, "get_room_state", lambda _room: state)
    monkeypatch.setattr(routes, "get_user_info_from_sid", lambda _sid: user)
    monkeypatch.setattr(routes, "_get_round_transition_lock", lambda _room: nullcontext())
    monkeypatch.setattr(routes, "emit", lambda name, body, to: sent.append((name, body["message"])))
    monkeypatch.setattr(routes.socketio, "emit", lambda name, body, to: sent.append((name, body["message"])))
    monkeypatch.setattr(routes, "broadcast_state_update", lambda _room: sent.append("broadcast"))
    monkeypatch.setattr(routes, "save_specific_room_state", lambda _room: sent.append("save"))
    return SimpleNamespace(state=state, sent=sent, user=user, here=here)


def swap(first, second):
    routes.on_request_swap_posts({"room": "room_t", "character_id": first, "other_id": second})


def boss(char_id):
    routes.on_request_set_boss({"room": "room_t", "character_id": char_id})


def reset():
    routes.on_request_reset_posts({"room": "room_t"})


def posts(table):
    return {c["id"]: c["post"] for c in table.state["characters"]}


def test_player_swaps_an_own_piece_from_either_end_and_the_last_operation_wins(table):
    swap("mine", "other")
    assert table.sent == [("posts_changed", "リオ ⇄ ミレイ"), "broadcast", "save"]
    swap("third", "mine")
    assert posts(table) == {"mine": 2, "other": 0, "third": 1, "foe": 0, "foe2": 1}


@pytest.mark.parametrize("operate", [
    lambda: swap("other", "third"), lambda: swap("mine", "foe"), lambda: swap("mine", "mine"),
    lambda: swap("mine", "gone"), lambda: swap("mine", None), reset, lambda: boss("foe"), lambda: boss(None),
])
def test_refused_operations_change_nothing_and_tell_only_the_operator(table, operate):
    before = copy.deepcopy(table.state)
    operate()
    assert table.state == before
    assert [row[0] for row in table.sent] == ["character_operation_denied"]


@pytest.mark.parametrize("change", [
    {"combat_phase": "active"}, {"combat_phase": None}, {"play_mode": "hollow"},
])
def test_nothing_moves_outside_the_preparation_of_a_normal_room(table, change):
    table.user.update(username="gm", attribute="GM")
    table.state.update(change)
    before = copy.deepcopy(table.state)
    for operate in (lambda: swap("mine", "other"), reset, lambda: boss("foe2")):
        operate()
    assert table.state == before and {row[0] for row in table.sent} == {"character_operation_denied"}


def test_practice_rooms_and_people_outside_the_room_cannot_operate(table, monkeypatch):
    before = copy.deepcopy(table.state)
    monkeypatch.setattr(routes, "is_practice", lambda _room: True)
    swap("mine", "other")
    assert [row[0] for row in table.sent] == ["character_operation_denied"]
    table.here["in"] = False
    swap("mine", "other")
    routes.on_request_swap_posts(None)
    assert len(table.sent) == 1 and table.state == before


def test_gm_operates_everyone_and_the_boss(table):
    table.user.update(username="gm", attribute="GM")
    swap("other", "third")
    boss("foe2")
    assert table.state["boss_id"] == "foe2" and posts(table)["foe2"] == 0
    boss("mine")
    assert table.sent[-1][0] == "character_operation_denied" and table.state["boss_id"] == "foe2"
    reset()
    assert posts(table) == {"mine": 0, "other": 1, "third": 2, "foe": 1, "foe2": 0}
    boss(None)
    assert table.state["boss_id"] is None


def test_a_player_controlling_an_enemy_cannot_move_the_boss(table):
    table.state["character_owners"]["foe"] = "pl"
    table.state["boss_id"] = "foe2"
    table.state["characters"][3]["post"], table.state["characters"][4]["post"] = 1, 0
    swap("foe", "foe2")
    assert table.sent == [("character_operation_denied", "ボスの立ち位置を変えられるのはGMだけです。")]
