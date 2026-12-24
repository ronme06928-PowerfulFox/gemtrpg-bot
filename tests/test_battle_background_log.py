"""戦闘の背景を変えたログは日本語で出す。"""
from manager.battle import common_manager


def test_background_change_is_logged_in_japanese(monkeypatch):
    state, logs = {"characters": []}, []
    monkeypatch.setattr(common_manager, "get_room_state", lambda room: state)
    monkeypatch.setattr(common_manager, "broadcast_state_update", lambda room: None)
    monkeypatch.setattr(common_manager, "broadcast_log", lambda *args: logs.append(args))

    common_manager.update_battle_background_logic("room", "bg.png", 1, 0, 0, "GM", "GM")

    assert state["battle_map_data"]["background_image"] == "bg.png"
    assert logs == [("room", "戦闘の背景を変更しました。", "system")]
