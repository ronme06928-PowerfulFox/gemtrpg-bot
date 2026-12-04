"""PvE/PvP モード切り替えの Socket 登録と GM 権限を検証する。"""
import inspect
from types import SimpleNamespace

from events.battle import common_routes


def test_switch_battle_mode_has_socketio_decorator():
    source = inspect.getsource(common_routes)
    assert "@socketio.on('request_switch_battle_mode')\ndef on_request_switch_battle_mode(" in source


def test_switch_battle_mode_gm_only_updates_state(monkeypatch):
    state = {"battle_mode": "pvp"}
    calls = {"save": [], "broadcast": []}

    monkeypatch.setattr(common_routes, "request", SimpleNamespace(sid="sid_test"))
    monkeypatch.setattr(common_routes, "is_sid_in_room", lambda _sid, _room: True)
    monkeypatch.setattr(
        common_routes,
        "get_user_info_from_sid",
        lambda _sid: {"username": "gm_a", "attribute": "GM"},
    )

    import manager.battle.common_manager as common_manager
    monkeypatch.setattr(common_manager, "get_room_state", lambda _room: state)
    monkeypatch.setattr(common_manager, "save_specific_room_state", lambda _room: calls["save"].append(_room))
    monkeypatch.setattr(common_manager, "broadcast_state_update", lambda _room: calls["broadcast"].append(_room))
    monkeypatch.setattr(common_manager, "broadcast_log", lambda *_a, **_k: None)
    monkeypatch.setattr(common_routes, "flush_room_state_now", lambda _room: True)

    common_routes.on_request_switch_battle_mode({"room": "room_t", "mode": "pve"})

    assert state["battle_mode"] == "pve"
    assert calls["save"] == ["room_t"]


def test_switch_battle_mode_denies_non_gm(monkeypatch):
    state = {"battle_mode": "pvp"}

    monkeypatch.setattr(common_routes, "request", SimpleNamespace(sid="sid_test"))
    monkeypatch.setattr(common_routes, "is_sid_in_room", lambda _sid, _room: True)
    monkeypatch.setattr(
        common_routes,
        "get_user_info_from_sid",
        lambda _sid: {"username": "player_a", "attribute": "Player"},
    )

    import manager.battle.common_manager as common_manager
    monkeypatch.setattr(common_manager, "get_room_state", lambda _room: state)

    common_routes.on_request_switch_battle_mode({"room": "room_t", "mode": "pve"})

    assert state["battle_mode"] == "pvp"
