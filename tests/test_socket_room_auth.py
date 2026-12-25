"""
Plan 27: Socket room auth guard tests.

Verify that handlers reject SIDs not in the target room,
and that in-room SIDs can execute operations normally.
"""
from types import SimpleNamespace

import pytest

from events import socket_exploration, socket_char
from events.battle import common_routes


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _make_emit_capture():
    emits = []
    return emits, lambda event, payload=None, to=None: emits.append((event, payload or {}, to))


def _patch_exploration(monkeypatch, in_room: bool):
    emits, capture = _make_emit_capture()
    monkeypatch.setattr(socket_exploration, "request", SimpleNamespace(sid="sid_t"))
    monkeypatch.setattr(socket_exploration, "is_sid_in_room", lambda _sid, _room: in_room)
    monkeypatch.setattr(socket_exploration, "sid_has_room_role", lambda _sid, _room, _roles: in_room)
    monkeypatch.setattr(socket_exploration, "emit", capture)
    monkeypatch.setattr(socket_exploration, "get_room_state", lambda _r: {"mode": "exploration", "exploration": {}})
    monkeypatch.setattr(socket_exploration, "save_specific_room_state", lambda _r: None)
    monkeypatch.setattr(socket_exploration, "flush_room_state_now", lambda _r: True)
    monkeypatch.setattr(socket_exploration, "broadcast_state_update", lambda _r: None)
    monkeypatch.setattr(socket_exploration, "broadcast_log", lambda *_a, **_kw: None)
    return emits


# ---------------------------------------------------------------------------
# Phase A: socket_exploration.py
# ---------------------------------------------------------------------------

def test_exploration_change_mode_rejects_non_member(monkeypatch):
    emits = _patch_exploration(monkeypatch, in_room=False)
    socket_exploration.handle_change_mode({"room": "room_t", "mode": "battle"})
    assert any(e[0] == "error" for e in emits)


def test_exploration_change_mode_allows_member(monkeypatch):
    emits = _patch_exploration(monkeypatch, in_room=True)
    socket_exploration.handle_change_mode({"room": "room_t", "mode": "battle"})
    assert not any(e[0] == "error" for e in emits)


def test_exploration_roll_rejects_non_member(monkeypatch):
    emits = _patch_exploration(monkeypatch, in_room=False)
    socket_exploration.handle_exploration_roll({
        "room": "room_t", "char_id": "C1", "skill_name": "採取", "skill_level": 2
    })
    assert any(e[0] == "error" for e in emits)


# ---------------------------------------------------------------------------
# Phase B: socket_char.py
# ---------------------------------------------------------------------------

def _patch_char(monkeypatch, in_room: bool, attribute="GM"):
    state = {"characters": [], "presets": {}, "battle_state": {"behavior_runtime": {}}}
    emits, capture = _make_emit_capture()
    monkeypatch.setattr(socket_char, "request", SimpleNamespace(sid="sid_t"))
    monkeypatch.setattr(socket_char, "is_sid_in_room", lambda _sid, _room: in_room)
    monkeypatch.setattr(socket_char, "get_room_state", lambda _r: state)
    monkeypatch.setattr(socket_char, "save_specific_room_state", lambda _r: None)
    monkeypatch.setattr(socket_char, "set_character_owner", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(socket_char, "broadcast_state_update", lambda *_a, **_kw: None)
    monkeypatch.setattr(socket_char, "broadcast_log", lambda *_a, **_kw: None)
    monkeypatch.setattr(socket_char, "get_user_info_from_sid",
                        lambda _sid: {"username": "u1", "attribute": attribute})
    monkeypatch.setattr(socket_char, "session", {"user_id": None})
    monkeypatch.setattr(socket_char, "emit", capture)
    monkeypatch.setattr(socket_char.socketio, "emit",
                        lambda event, payload=None, to=None: emits.append((event, payload or {}, to)))
    return state, emits


def test_add_character_rejects_non_member(monkeypatch):
    _state, emits = _patch_char(monkeypatch, in_room=False)
    socket_char.handle_add_character({"room": "room_t", "charData": {"name": "Hero", "type": "ally"}})
    assert any(e[0] == "error" for e in emits)


def test_add_character_allows_member(monkeypatch):
    state, emits = _patch_char(monkeypatch, in_room=True)
    socket_char.handle_add_character({"room": "room_t", "charData": {"name": "Hero", "type": "ally"}})
    assert not any(e[0] == "error" for e in emits)
    assert len(state["characters"]) == 1


def test_debug_character_count_is_limited_to_gm(monkeypatch):
    state, emits = _patch_char(monkeypatch, in_room=True, attribute="GM")
    monkeypatch.setattr(socket_char, "all_skill_data", {
        "Ps-01": {"チャットパレット": "【Ps-01 テスト】"},
    })

    socket_char.handle_add_debug_character({"room": "room_t", "type": "enemy", "count": 3})

    assert not any(e[0] == "error" for e in emits)
    assert len(state["characters"]) == 3
    assert all(c["type"] == "enemy" for c in state["characters"])


def test_debug_character_rejects_non_gm(monkeypatch):
    state, emits = _patch_char(monkeypatch, in_room=True, attribute="Player")
    monkeypatch.setattr(socket_char, "all_skill_data", {
        "Ps-01": {"チャットパレット": "【Ps-01 テスト】"},
    })

    socket_char.handle_add_debug_character({"room": "room_t", "type": "ally", "count": 2})

    assert len(state["characters"]) == 0
    assert any(e[0] == "error" for e in emits)


def test_debug_character_count_is_capped(monkeypatch):
    state, _emits = _patch_char(monkeypatch, in_room=True, attribute="GM")
    monkeypatch.setattr(socket_char, "all_skill_data", {
        "Ps-01": {"チャットパレット": "【Ps-01 テスト】"},
    })

    socket_char.handle_add_debug_character({"room": "room_t", "type": "ally", "count": 99})

    assert len(state["characters"]) == 5


# ---------------------------------------------------------------------------
# Phase C: common_routes (simple handlers)
# ---------------------------------------------------------------------------

def _patch_common_routes(monkeypatch, in_room: bool, attribute="GM"):
    emits, capture = _make_emit_capture()
    calls = []
    monkeypatch.setattr(common_routes, "request", SimpleNamespace(sid="sid_t"))
    monkeypatch.setattr(common_routes, "is_sid_in_room", lambda _sid, _room: in_room)
    monkeypatch.setattr(common_routes, "get_user_info_from_sid",
                        lambda _sid: {"username": "u1", "attribute": attribute})
    monkeypatch.setattr(common_routes, "get_room_state",
                        lambda _r: {"play_mode": "normal", "is_round_ended": False})
    monkeypatch.setattr(common_routes, "emit", capture)
    monkeypatch.setattr(common_routes, "process_round_start", lambda _r, _u: calls.append("round_start"))
    monkeypatch.setattr(common_routes, "process_full_round_end", lambda _r, _u: calls.append("round_end"))
    monkeypatch.setattr(common_routes, "flush_room_state_now", lambda _r: True)
    return calls, emits


def test_end_round_rejects_non_member(monkeypatch):
    _calls, emits = _patch_common_routes(monkeypatch, in_room=False)
    common_routes.on_request_end_round({"room": "room_t"})
    assert any(e[0] == "error" for e in emits)


# ---------------------------------------------------------------------------
# Phase B-2: socket_char.request_deploy_character
# ---------------------------------------------------------------------------

def _patch_deploy(monkeypatch, username, attribute):
    from manager import room_manager
    state, emits = _patch_char(monkeypatch, in_room=True, attribute=attribute)
    state["character_owners"] = {"C_owner": "owner_user"}
    state["characters"] = [
        {"id": "C_owner", "name": "Hero", "type": "ally", "hp": 5, "post": 0},
        {"id": "C_enemy", "name": "Goblin", "type": "enemy", "hp": 5, "post": None},
    ]
    monkeypatch.setattr(room_manager, "get_room_state", lambda _r: state)
    monkeypatch.setattr(socket_char, "get_user_info_from_sid",
                        lambda _sid: {"username": username, "attribute": attribute})
    return state, emits


def _post(state, char_id):
    return next(c for c in state["characters"] if c["id"] == char_id)["post"]


def _deploy(char_id, deployed):
    socket_char.handle_deploy_character({"room": "room_t", "character_id": char_id, "deployed": deployed})


@pytest.mark.parametrize("char_id,deployed", [("C_owner", False), ("C_enemy", True)])
def test_deploy_rejects_non_owner_player(monkeypatch, char_id, deployed):
    state, emits = _patch_deploy(monkeypatch, "other_user", "Player")
    before = _post(state, char_id)
    _deploy(char_id, deployed)
    assert _post(state, char_id) == before
    assert [e[0] for e in emits] == ["character_operation_denied"]


@pytest.mark.parametrize("user,attribute,char_id", [
    ("owner_user", "Player", "C_owner"), ("gm_user", "GM", "C_owner"), ("gm_user", "GM", "C_enemy"),
])
def test_owner_and_gm_can_deploy_and_withdraw(monkeypatch, user, attribute, char_id):
    state, emits = _patch_deploy(monkeypatch, user, attribute)
    for deployed in (False, True, False):
        _deploy(char_id, deployed)
        assert _post(state, char_id) == (0 if deployed else None)
    assert not any(e[0] == "character_operation_denied" for e in emits)


def test_deploy_refuses_a_fallen_character_and_a_full_side(monkeypatch):
    state, emits = _patch_deploy(monkeypatch, "gm_user", "GM")
    enemy = state["characters"][1]
    enemy["hp"] = 0
    _deploy("C_enemy", True)
    assert enemy["post"] is None and "戦闘不能" in emits[-1][1]["message"]
    enemy["hp"] = 5
    state["characters"] += [{"id": f"e{i}", "type": "enemy", "hp": 5, "post": i} for i in range(10)]
    _deploy("C_enemy", True)
    assert enemy["post"] is None and "10人まで" in emits[-1][1]["message"]


@pytest.mark.parametrize("operation", ["delete", "scale"])
@pytest.mark.parametrize("char_id", ["C_owner", "C_enemy"])
def test_character_edit_rejects_non_owner_without_side_effects(monkeypatch, operation, char_id):
    import copy
    state, emits = _patch_deploy(monkeypatch, "other_user", "Player")
    before = copy.deepcopy(state)
    effects = []
    monkeypatch.setattr(socket_char, "save_specific_room_state", lambda _r: effects.append("save"))
    monkeypatch.setattr(socket_char, "broadcast_state_update", lambda _r: effects.append("update"))
    monkeypatch.setattr(socket_char, "broadcast_log", lambda *_a: effects.append("log"))

    _run_character_edit(operation, char_id)

    assert state == before
    assert effects == []
    assert emits == [("character_operation_denied", {"message": "このキャラクターを操作する権限がありません。"}, "sid_t")]


def _run_character_edit(operation, char_id):
    payload = {"room": "room_t", "charId": char_id, "scale": 1.5}
    if operation == "delete":
        socket_char.handle_delete_character(payload)
    else:
        socket_char.handle_update_token_scale(payload)


@pytest.mark.parametrize("operation", ["delete", "scale"])
@pytest.mark.parametrize("username,attribute,char_id", [
    ("owner_user", "Player", "C_owner"),
    ("gm_user", "GM", "C_owner"),
    ("gm_user", "GM", "C_enemy"),
])
def test_character_edit_allows_authorized_user(monkeypatch, operation, username, attribute, char_id):
    state, emits = _patch_deploy(monkeypatch, username, attribute)
    effects = []
    monkeypatch.setattr(socket_char, "save_specific_room_state", lambda _r: effects.append("save"))
    monkeypatch.setattr(socket_char, "broadcast_state_update", lambda _r: effects.append("update"))

    _run_character_edit(operation, char_id)

    char = next((c for c in state["characters"] if c["id"] == char_id), None)
    if operation == "delete":
        assert char is None
    else:
        assert char["tokenScale"] == 1.5
    assert effects == ["update", "save"]
    assert not any(e[0] == "error" for e in emits)


@pytest.mark.parametrize("operation", ["delete", "scale"])
def test_character_edit_rejects_non_member_before_loading_state(monkeypatch, operation):
    _state, emits = _patch_char(monkeypatch, in_room=False)
    def unexpected_state_read(_room):
        pytest.fail("Non-member must not read room state")
    monkeypatch.setattr(socket_char, "get_room_state", unexpected_state_read)
    _run_character_edit(operation, "C_owner")
    assert emits == [("error", {"message": "Not in this room"}, "sid_t")]


@pytest.mark.parametrize("operation", ["delete", "scale"])
def test_character_edit_missing_character_does_nothing(monkeypatch, operation):
    state, emits = _patch_deploy(monkeypatch, "gm_user", "GM")
    effects = []
    monkeypatch.setattr(socket_char, "save_specific_room_state", lambda _r: effects.append("save"))
    monkeypatch.setattr(socket_char, "broadcast_state_update", lambda _r: effects.append("update"))
    _run_character_edit(operation, "missing")
    assert len(state["characters"]) == 2
    assert effects == []
    assert emits == []


@pytest.mark.parametrize(("handler", "operation"), [
    (common_routes.on_request_end_round, "_complete_round_after_resolve"),
    (common_routes.on_request_reset_battle, "reset_battle_logic"),
    (common_routes.on_battle_resolve_start, "_start_select_resolve_if_ready"),
])
def test_battle_progression_rejects_player(monkeypatch, handler, operation):
    _calls, emits = _patch_common_routes(monkeypatch, in_room=True, attribute="Player")

    def unexpected_operation(*args, **kwargs):
        pytest.fail(f"Player invoked {operation}")

    monkeypatch.setattr(common_routes, operation, unexpected_operation)
    handler({"room": "room_t", "room_id": "room_t", "battle_id": "battle_t"})

    if handler is common_routes.on_battle_resolve_start:
        assert emits[-1][1]["message"] == "battle_resolve_start is GM only"
