import pytest

from manager.battle import common_manager


def _patch_round_end(monkeypatch, state):
    emitted = []
    saved = []
    monkeypatch.setattr(common_manager, "get_room_state", lambda _room: state)
    monkeypatch.setattr(common_manager, "save_specific_room_state", saved.append)
    monkeypatch.setattr(common_manager, "broadcast_log", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(common_manager, "broadcast_state_update", lambda _room: None)
    monkeypatch.setattr(common_manager, "emit", lambda event, payload: emitted.append((event, payload)))
    monkeypatch.setattr(common_manager, "ensure_battle_state_vNext", lambda *_args, **_kwargs: {"resolve": {}})
    return emitted, saved


def _ally(char_id="a1", name="Ally"):
    return {"id": char_id, "name": name, "hp": 20, "x": 0, "y": 0, "states": [], "special_buffs": []}


def test_round_end_waits_for_pending_entries(monkeypatch):
    state = {
        "round": 1,
        "characters": [_ally()],
        "timeline": [{"char_id": "a1", "acted": True}, {"char_id": "a1", "acted": False}],
    }
    emitted, saved = _patch_round_end(monkeypatch, state)

    assert common_manager.process_full_round_end("room_t", "GM") is False
    assert emitted == [("new_log", {"type": "error", "message": "まだ行動していないキャラクターがいます: Ally"})]
    assert not state.get("is_round_ended")
    assert not saved

    state["timeline"][1]["acted"] = True
    assert common_manager.process_full_round_end("room_t", "GM") is True
    assert state["is_round_ended"]
    assert saved == ["room_t"]


@pytest.mark.parametrize("waits_in_pve", [False, True], ids=["revived-mid-round", "pve-wait"])
def test_round_end_ignores_actor_without_entries(monkeypatch, waits_in_pve):
    # 途中で戦闘不能から戻ったキャラや待機のみの敵には、ラウンドの途中で枠を足せない。
    other = _ally("b1", "Other")
    state = {
        "round": 1,
        "characters": [_ally(), other],
        "timeline": [{"char_id": "a1", "acted": True}],
    }
    if waits_in_pve:
        from manager.battle.action_slot_mode import INACTIVE_REASON_BEHAVIOR_NO_ACTION, build_non_action_anchor

        slot = build_non_action_anchor(other, 1, reason=INACTIVE_REASON_BEHAVIOR_NO_ACTION)
        state["battle_state"] = {"phase": "select", "slots": {slot["slot_id"]: slot}}
    emitted, saved = _patch_round_end(monkeypatch, state)

    assert common_manager.process_full_round_end("room_t", "GM") is True
    assert state["is_round_ended"]
    assert not emitted


def test_round_end_refuses_round_not_started(monkeypatch):
    state = {"round": 0, "characters": [_ally()], "timeline": []}
    emitted, saved = _patch_round_end(monkeypatch, state)

    assert common_manager.process_full_round_end("room_t", "GM") is False
    assert emitted == [("new_log", {"type": "error", "message": "ラウンドが始まっていません。"})]
    assert not state.get("is_round_ended")
    assert not saved


@pytest.mark.parametrize("summoned", [True, False])
def test_process_full_round_end_ignores_actor_waiting_until_next_round(monkeypatch, summoned):
    state = {
        "round": 1,
        "is_round_ended": False,
        "characters": [
            {
                "id": "a1",
                "name": "Ally",
                "type": "ally",
                "hp": 20,
                "x": 0,
                "y": 0,
                "is_escaped": False,
                "states": [],
                "special_buffs": [],
            },
            {
                "id": "sm1",
                "name": "鉄の小蜘蛛",
                "type": "ally",
                "hp": 30,
                "x": 1,
                "y": 0,
                "is_escaped": False,
                "is_summoned": summoned,
                "can_act_from_round": 2,
                "states": [],
                "special_buffs": [],
            },
        ],
        "timeline": [{"char_id": "a1", "acted": True}],
        "battle_state": {},
    }

    emitted = []

    monkeypatch.setattr(common_manager, "get_room_state", lambda _room: state)
    monkeypatch.setattr(common_manager, "save_specific_room_state", lambda _room: None)
    monkeypatch.setattr(common_manager, "broadcast_log", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(common_manager, "broadcast_state_update", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(common_manager, "emit", lambda event, payload=None, **_kwargs: emitted.append((event, payload)))
    monkeypatch.setattr(common_manager, "process_summon_round_end", lambda _state, room=None: [])
    monkeypatch.setattr(common_manager, "ensure_battle_state_vNext", lambda *_args, **_kwargs: {"resolve": {}})

    common_manager.process_full_round_end("room_t", "tester")

    assert state["is_round_ended"] is True
    assert not any("まだ行動していないキャラクターがいます" in str((p or {}).get("message", "")) for _e, p in emitted)


def test_process_full_round_end_ignores_unplaced_actor(monkeypatch):
    state = {
        "round": 1,
        "is_round_ended": False,
        "characters": [
            {"id": "placed", "name": "Placed", "hp": 20, "x": 0, "y": 0, "states": [], "special_buffs": []},
            {"id": "unplaced", "name": "Unplaced", "hp": 20, "x": 0, "y": -1, "states": [], "special_buffs": []},
        ],
        "timeline": [{"char_id": "placed", "acted": True}],
        "battle_state": {},
    }
    emitted = []

    monkeypatch.setattr(common_manager, "get_room_state", lambda _room: state)
    monkeypatch.setattr(common_manager, "save_specific_room_state", lambda _room: None)
    monkeypatch.setattr(common_manager, "broadcast_log", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(common_manager, "broadcast_state_update", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(common_manager, "emit", lambda event, payload=None, **_kwargs: emitted.append((event, payload)))
    monkeypatch.setattr(common_manager, "process_summon_round_end", lambda _state, room=None: [])
    monkeypatch.setattr(common_manager, "ensure_battle_state_vNext", lambda *_args, **_kwargs: {"resolve": {}})

    assert common_manager.process_full_round_end("room_t", "tester") is True
    assert state["is_round_ended"] is True
    assert not any("まだ行動していないキャラクターがいます" in str((p or {}).get("message", "")) for _e, p in emitted)
